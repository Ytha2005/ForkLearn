'use strict'
// Inside-out ad-hoc code signing hook for unsigned macOS electron-builder builds.
// Without this hook, CSC_IDENTITY_AUTO_DISCOVERY=false leaves Electron's pre-signed
// Mach-O seal broken ("code has no resources but signature indicates they must be present"
// / Identifier=Electron / Sealed Resources=none), causing macOS to report the app as damaged.
// When CSC_LINK is provided, skips ad-hoc signing so electron-builder can sign & notarize
// with a Developer ID certificate.
const {execFileSync}=require('node:child_process')
const {existsSync,lstatSync,readdirSync}=require('node:fs')
const {join}=require('node:path')

const APP_IDENTIFIER='local.forklearn.desktop'
const NATIVE_EXT_RE=/\.(?:dylib|so|node)$/i

function isRealFile(p){
  try{return lstatSync(p).isFile()}catch{return false}
}

function isRealDir(p){
  try{return lstatSync(p).isDirectory()}catch{return false}
}

function collectMachOFiles(rootDir){
  const out=[]
  if(!rootDir||!existsSync(rootDir)) return out
  const walk=dir=>{
    let entries=[]
    try{entries=readdirSync(dir)}catch{return}
    entries.sort()
    for(const name of entries){
      const full=join(dir,name)
      let st
      try{st=lstatSync(full)}catch{continue}
      if(st.isSymbolicLink()) continue
      if(st.isDirectory()) walk(full)
      else if(st.isFile()&&NATIVE_EXT_RE.test(name)) out.push(full)
    }
  }
  walk(rootDir)
  return out
}

function isMachOBinary(filePath){
  if(!isRealFile(filePath)) return false
  try{
    const out=execFileSync('file',['-b',filePath],{encoding:'utf8'})
    return /Mach-O/i.test(out)
  }catch{return false}
}

function collectFrameworkInternals(fwPath,detectMachO=isMachOBinary){
  const targets=[]
  const versionsDir=join(fwPath,'Versions')
  const roots=isRealDir(versionsDir)
    ? readdirSync(versionsDir).sort().filter(n=>n!=='Current').map(n=>join(versionsDir,n)).filter(isRealDir)
    : [fwPath]
  const walk=dir=>{
    let entries=[]
    try{entries=readdirSync(dir)}catch{return}
    entries.sort()
    for(const name of entries){
      const full=join(dir,name)
      let st
      try{st=lstatSync(full)}catch{continue}
      if(st.isSymbolicLink()) continue
      if(st.isDirectory()){
        if(name.endsWith('.app')||name.endsWith('.framework')) continue
        walk(full)
      }else if(st.isFile()){
        if(NATIVE_EXT_RE.test(name)||detectMachO(full)){
          targets.push(full)
        }
      }
    }
  }
  for(const r of roots){
    // Sign nested dylibs/helpers/executables inside Libraries, Helpers, Resources, etc.
    for(const sub of ['Libraries','Helpers','Resources']){
      const p=join(r,sub)
      if(isRealDir(p)) walk(p)
    }
  }
  return [...new Set(targets)]
}

function resolveSigningOrder(appPath,{detectMachO=isMachOBinary}={}){
  const steps=[]
  const appResourcesDir=join(appPath,'Contents','Resources','app')
  for(const f of collectMachOFiles(appResourcesDir)){
    steps.push({path:f,kind:'native'})
  }

  const fwDir=join(appPath,'Contents','Frameworks')
  if(existsSync(fwDir)&&isRealDir(fwDir)){
    const names=readdirSync(fwDir).sort()
    const frameworks=[]
    const helperApps=[]
    for(const name of names){
      const full=join(fwDir,name)
      if(!isRealDir(full)) continue
      if(name.endsWith('.framework')) frameworks.push(full)
      else if(name.endsWith('.app')) helperApps.push(full)
    }
    for(const fw of frameworks){
      for(const inner of collectFrameworkInternals(fw,detectMachO)){
        steps.push({path:inner,kind:'framework-inner'})
      }
      steps.push({path:fw,kind:'framework'})
    }
    for(const helper of helperApps){
      steps.push({path:helper,kind:'helper-app'})
    }
  }

  steps.push({path:appPath,kind:'app',identifier:APP_IDENTIFIER})
  return steps
}

function defaultExec(cmd,args){
  return execFileSync(cmd,args,{encoding:'utf8',stdio:['ignore','pipe','pipe']})
}

function adHocSignMacApp(appPath,{env=process.env,exec=defaultExec,log=console.log,detectMachO=isMachOBinary}={}){
  if(env.CSC_LINK){
    log(`[after-pack-mac] CSC_LINK detected; skipping ad-hoc signing for ${appPath}`)
    return {skipped:true,steps:[]}
  }
  if(!existsSync(appPath)){
    throw new Error(`[after-pack-mac] App bundle not found: ${appPath}`)
  }

  log(`[after-pack-mac] Clearing extended attributes on ${appPath}`)
  exec('xattr',['-cr',appPath])

  const steps=resolveSigningOrder(appPath,{detectMachO})
  for(const step of steps){
    const args=['--force','--sign','-']
    if(step.identifier) args.push('--identifier',step.identifier)
    args.push(step.path)
    exec('codesign',args)
  }

  log(`[after-pack-mac] Verifying ${appPath} (${steps.length} signed items)`)
  exec('codesign',['--verify','--deep','--strict','--verbose=2',appPath])

  let info=''
  try{
    info=exec('codesign',['-dvvv',appPath])||''
  }catch(err){
    info=String(err?.stderr||err?.stdout||'')
  }
  // `codesign -dvvv` writes metadata to stderr; when using execFileSync capture stderr via shell if empty.
  if(!info.includes('Identifier=')&&exec===defaultExec){
    try{
      execFileSync('/bin/sh',['-c','codesign -dvvv "$1" 2>&1','--',appPath],{encoding:'utf8'})
    }catch(err){
      info=String(err?.stdout||err?.stderr||'')
    }
    if(!info.includes('Identifier=')){
      info=execFileSync('/bin/sh',['-c','codesign -dvvv "$1" 2>&1','--',appPath],{encoding:'utf8'})
    }
  }
  if(!info.includes(`Identifier=${APP_IDENTIFIER}`)){
    throw new Error(`[after-pack-mac] Expected Identifier=${APP_IDENTIFIER}, got:\n${info}`)
  }
  if(!info.includes('Sealed Resources version=2')){
    throw new Error(`[after-pack-mac] Expected Sealed Resources version=2, got:\n${info}`)
  }

  log(`[after-pack-mac] OK: ${APP_IDENTIFIER} verified with Sealed Resources version=2`)
  return {skipped:false,steps}
}

async function afterPack(context){
  if(!context||context.electronPlatformName!=='darwin') return {skipped:true}
  const product=context.packager?.appInfo?.productFilename||'ForkLearn'
  const appPath=join(context.appOutDir,`${product}.app`)
  return adHocSignMacApp(appPath,{env:process.env})
}

module.exports=afterPack
module.exports.default=afterPack
module.exports.APP_IDENTIFIER=APP_IDENTIFIER
module.exports.collectMachOFiles=collectMachOFiles
module.exports.resolveSigningOrder=resolveSigningOrder
module.exports.adHocSignMacApp=adHocSignMacApp
