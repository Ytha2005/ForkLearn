#!/usr/bin/env node
'use strict'
// Extracts clean per-version Release Notes from CHANGELOG.md for GitHub Releases,
// CNB Releases, and hot-update manifests (update.json).
const {existsSync,mkdirSync,readFileSync,writeFileSync}=require('node:fs')
const {dirname,join}=require('node:path')

const DEFAULT_CHANGELOG=join(__dirname,'..','CHANGELOG.md')

function normalizeVer(v){
  return String(v||'').trim().replace(/^refs\/tags\//i,'').replace(/^v/i,'')
}

function extractReleaseNotes(version,changelogPath=DEFAULT_CHANGELOG){
  const target=normalizeVer(version)
  if(!target||!existsSync(changelogPath)) return ''
  const raw=readFileSync(changelogPath,'utf8').replace(/\r\n/g,'\n')
  const headingRe=/^##\s+v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\b[^\n]*$/gm
  const matches=[]
  let m
  while((m=headingRe.exec(raw))!==null){
    matches.push({ver:m[1],index:m.index,bodyStart:m.index+m[0].length})
  }
  const hitIdx=matches.findIndex(x=>x.ver===target)
  if(hitIdx<0) return ''
  const start=matches[hitIdx].bodyStart
  const end=hitIdx+1<matches.length?matches[hitIdx+1].index:raw.length
  return raw.slice(start,end).replace(/\n---\s*$/,'').trim()
}

function extractShortSummary(version,changelogPath=DEFAULT_CHANGELOG){
  const body=extractReleaseNotes(version,changelogPath)
  if(!body) return ''
  const bullets=[]
  for(const line of body.split('\n')){
    const m=/^\s*-\s+\*\*([^*]+)\*\*[：:]?\s*(.*)$/.exec(line)
    if(m) bullets.push(m[1].trim())
    if(bullets.length>=3) break
  }
  return bullets.length?bullets.join('；'):`ForkLearn v${normalizeVer(version)}`
}

if(require.main===module){
  const args=process.argv.slice(2)
  const ver=args.find(a=>!a.startsWith('--'))||''
  const outIdx=args.indexOf('--out')
  const outPath=outIdx>=0&&args[outIdx+1]?args[outIdx+1]:''
  const short=args.includes('--short')
  const text=short?extractShortSummary(ver):extractReleaseNotes(ver)
  const finalText=text||`ForkLearn v${normalizeVer(ver)||'1.0.0'}`
  if(outPath){
    mkdirSync(dirname(outPath),{recursive:true})
    writeFileSync(outPath,finalText+'\n','utf8')
  }else{
    process.stdout.write(finalText+'\n')
  }
}

module.exports={
  extractReleaseNotes,
  extractShortSummary
}
