'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const os=require('node:os')
const {join}=require('node:path')
const {
  APP_IDENTIFIER,
  collectMachOFiles,
  resolveSigningOrder,
  adHocSignMacApp
}=require('../scripts/after-pack-mac')

test('after-pack-mac collects non-symlink native binaries and orders signing inside-out',()=>{
  const tmp=fs.mkdtempSync(join(os.tmpdir(),'fl-mac-sign-'))
  try{
    const app=join(tmp,'ForkLearn.app')
    const nativeDir=join(app,'Contents','Resources','app','node_modules','onnxruntime-node','bin')
    const fwLibDir=join(app,'Contents','Frameworks','Electron Framework.framework','Versions','A','Libraries')
    const fwHelpDir=join(app,'Contents','Frameworks','Electron Framework.framework','Versions','A','Helpers')
    const helperApp=join(app,'Contents','Frameworks','ForkLearn Helper.app')
    fs.mkdirSync(nativeDir,{recursive:true})
    fs.mkdirSync(fwLibDir,{recursive:true})
    fs.mkdirSync(fwHelpDir,{recursive:true})
    fs.mkdirSync(helperApp,{recursive:true})

    const dylib=join(nativeDir,'libonnxruntime.1.31.1.dylib')
    const soFile=join(nativeDir,'extra.so')
    const nodeAddon=join(nativeDir,'onnxruntime_binding.node')
    const symlink=join(nativeDir,'libonnxruntime.1.dylib')
    fs.writeFileSync(dylib,'bin')
    fs.writeFileSync(soFile,'bin')
    fs.writeFileSync(nodeAddon,'bin')
    fs.symlinkSync('libonnxruntime.1.31.1.dylib',symlink)
    fs.writeFileSync(join(nativeDir,'readme.txt'),'not-binary')

    const innerDylib=join(fwLibDir,'libEGL.dylib')
    const innerHelper=join(fwHelpDir,'chrome_crashpad_handler')
    fs.writeFileSync(innerDylib,'bin')
    fs.writeFileSync(innerHelper,'bin')

    const natives=collectMachOFiles(join(app,'Contents','Resources','app'))
    assert.deepEqual(natives,[dylib,soFile,nodeAddon].sort())
    assert.equal(natives.includes(symlink),false,'symlinks must not be signed directly')

    const steps=resolveSigningOrder(app,{detectMachO:p=>p===innerHelper})
    const kinds=steps.map(s=>s.kind)
    assert.equal(steps[steps.length-1].path,app)
    assert.equal(steps[steps.length-1].identifier,APP_IDENTIFIER)
    const idxInner=steps.findIndex(s=>s.path===innerDylib)
    const idxFw=steps.findIndex(s=>s.kind==='framework')
    const idxHelper=steps.findIndex(s=>s.path===helperApp)
    const idxApp=steps.length-1
    assert.ok(idxInner>=0&&idxInner<idxFw,'framework internals must be signed before framework bundle')
    assert.ok(idxFw<idxApp,'frameworks must be signed before app bundle')
    assert.ok(idxHelper>=0&&idxHelper<idxApp,'helper apps must be signed before app bundle')
    assert.ok(kinds.includes('native'))
    assert.ok(steps.some(s=>s.path===innerHelper),'Mach-O helper executables must be signed')

    // CSC_LINK skips ad-hoc signing
    const calls=[]
    const skipped=adHocSignMacApp(app,{
      env:{CSC_LINK:'base64-cert'},
      exec:(cmd,args)=>calls.push({cmd,args}),
      log:()=>{}
    })
    assert.equal(skipped.skipped,true)
    assert.equal(calls.length,0)

    // Ad-hoc signing clears xattr, signs inside-out, verifies --deep --strict, and validates metadata
    const execCalls=[]
    const signed=adHocSignMacApp(app,{
      env:{},
      detectMachO:p=>p===innerHelper,
      log:()=>{},
      exec:(cmd,args)=>{
        execCalls.push([cmd,...args])
        if(cmd==='codesign'&&args[0]==='-dvvv'){
          return `Identifier=${APP_IDENTIFIER}\nSealed Resources version=2 rules=13 files=100\n`
        }
        return ''
      }
    })
    assert.equal(signed.skipped,false)
    assert.deepEqual(execCalls[0],['xattr','-cr',app])
    assert.ok(execCalls.some(c=>c[0]==='codesign'&&c[1]==='--verify'&&c[2]==='--deep'&&c[3]==='--strict'))
    assert.ok(execCalls.some(c=>c[0]==='codesign'&&c.includes('--identifier')&&c.includes(APP_IDENTIFIER)))
  }finally{
    fs.rmSync(tmp,{recursive:true,force:true})
  }
})

test('macOS packaging config enables afterPack hook, disables unsigned hardenedRuntime, and gates CI DMG',()=>{
  const root=join(__dirname,'..')
  const yml=fs.readFileSync(join(root,'electron-builder.yml'),'utf8')
  assert.match(yml,/^afterPack:\s*scripts\/after-pack-mac\.js$/m)
  assert.match(yml,/hardenedRuntime:\s*false/)

  const ci=fs.readFileSync(join(root,'.github','workflows','ci.yml'),'utf8')
  assert.match(ci,/macos-15-intel/)
  assert.match(ci,/--x64/)
  assert.match(ci,/lipo -archs/)
  assert.match(ci,/--smoke/)
  assert.match(ci,/Verify macOS DMG code signature/)
  assert.match(ci,/codesign --verify --deep --strict/)
  assert.match(ci,/Identifier=local\.forklearn\.desktop/)
  assert.match(ci,/Sealed Resources version=2/)

  const pkg=JSON.parse(fs.readFileSync(join(root,'package.json'),'utf8'))
  assert.equal(pkg.dependencies['onnxruntime-node'],'1.23.2','onnxruntime-node 必须固定为 1.23.2 以包含 darwin/x64 原生库')

  const buildSh=fs.readFileSync(join(root,'desktop','build.sh'),'utf8')
  assert.match(buildSh,/xattr -cr "\$built"/)
  assert.match(buildSh,/codesign --verify --deep --strict "\$built"/)
})
