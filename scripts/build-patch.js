#!/usr/bin/env node
'use strict'
// Builds a cross-platform (~1.1 MB) ForkLearn hot-update patch (.flpatch) + update.json
// that works on BOTH macOS and Windows without Apple code-signing or full reinstalls.
const {execFileSync}=require('node:child_process')
const {mkdirSync,readFileSync,writeFileSync}=require('node:fs')
const {join}=require('node:path')
const {collectPatchFiles,packHotPatch}=require('../hot-updater')
const {extractShortSummary}=require('./extract-changelog')

const root=join(__dirname,'..')
const args=process.argv.slice(2)
const argVal=flag=>{const i=args.indexOf(flag);return i>=0&&args[i+1]?args[i+1]:''}
const includeDemoPdf=args.includes('--include-demo-pdf')
const skipBuild=args.includes('--skip-build')
const mandatory=args.includes('--mandatory')

if(!skipBuild){
  execFileSync(process.execPath,[join(root,'scripts','build.js')],{cwd:root,stdio:'inherit'})
}

const pkg=JSON.parse(readFileSync(join(root,'package.json'),'utf8'))
const version=argVal('--version')||pkg.version||'1.0.0'
const minShellVersion=argVal('--min-shell')||'1.0.0'
const latestShellVersion=argVal('--latest-shell')||''
const shellNotes=argVal('--shell-notes')||''
const summary=argVal('--notes')||extractShortSummary(version)||`ForkLearn v${version}`
const notes=argVal('--notes')||(/感谢/.test(summary)?summary:`感谢各位小伙伴的反馈和建议！\n${summary}`)
const outDir=argVal('--out')||join(root,'release','v'+version)

const files=collectPatchFiles(root,{includeDemoPdf})
// Allow overriding version inside the packed package.json when testing synthetic versions.
if(version!==pkg.version){
  const p=files.find(f=>f.path==='package.json')
  if(p){
    const obj=JSON.parse(p.data.toString('utf8'))
    obj.version=version
    p.data=Buffer.from(JSON.stringify(obj,null,2)+'\n','utf8')
  }
}

const packed=packHotPatch({version,minShellVersion,files})
mkdirSync(outDir,{recursive:true})
const patchFile=`ForkLearn-${version}-patch.flpatch`
const patchPath=join(outDir,patchFile)
writeFileSync(patchPath,packed.buffer)

const manifest={
  version,
  mandatory,
  minShellVersion,
  ...(latestShellVersion?{latestShellVersion}:{}),
  ...(shellNotes?{shellNotes}:{}),
  publishedAt:new Date().toISOString().slice(0,10),
  notes,
  patch:{
    file:patchFile,
    size:packed.size,
    sha256:packed.sha256,
    urls:[
      `https://github.com/Ytha2005/ForkLearn/releases/download/v${version}/${patchFile}`
    ]
  },
  fullDownloadUrl:'https://forklearn.ythqwq.xyz/#download'
}
writeFileSync(join(outDir,'update.json'),JSON.stringify(manifest,null,2)+'\n')

console.log(`Built hot patch: ${patchPath}`)
console.log(`  version=${version}  minShell=${minShellVersion}  files=${packed.fileCount}`)
console.log(`  compressed=${(packed.size/1024/1024).toFixed(2)} MB  raw=${(packed.uncompressedSize/1024/1024).toFixed(2)} MB`)
console.log(`  sha256=${packed.sha256}`)
