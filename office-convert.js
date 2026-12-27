'use strict'
const {spawn,execFile,execFileSync}=require('node:child_process')
const {createHash,randomUUID}=require('node:crypto')
const fs=require('node:fs')
const {homedir,tmpdir,cpus}=require('node:os')
const {join,extname,basename}=require('node:path')
const {pathToFileURL}=require('node:url')
const {canRenderBuiltin}=require('./office-pdf')

const isWin=process.platform==='win32'
const isMac=process.platform==='darwin'
const OFFICE_EXTS=new Set(['doc','docx','docm','dotx','dotm','ppt','pptx','pptm','pps','ppsx','odt','odp','rtf'])
const LEGACY_OFFICE_EXTS=new Set(['ppt','pps','doc','rtf'])
const COM_PPT_EXTS=new Set(['ppt','pptx','pptm','pps','ppsx','odp'])

const REG_CACHE_TTL_MS=30000
const COM_MISSING_TTL_MS=30000
let regLoCache={at:0,paths:[]}
let regComCache={at:0,info:{ppt:false,word:false,pptApp:'',wordApp:''}}
const winComMissingAt={word:0,ppt:0}

function resetOfficeEngineCaches() {
  regLoCache={at:0,paths:[]}
  regComCache={at:0,info:{ppt:false,word:false,pptApp:'',wordApp:''}}
  winComMissingAt.word=0
  winComMissingAt.ppt=0
}

function defaultDataDir() {
  return process.env.FORKLEARN_HOME||(
    isMac?join(homedir(),'Library/Application Support/ForkLearn'):
    isWin?join(process.env.APPDATA||join(homedir(),'AppData/Roaming'),'ForkLearn'):
    join(process.env.XDG_CONFIG_HOME||join(homedir(),'.config'),'ForkLearn')
  )
}

function isExecutablePath(p,platform=process.platform) {
  if(!p) return false
  try {
    if(fs.statSync(p).isFile()) return true
  } catch {}
  if(platform==='win32') {
    try {
      const lst=fs.lstatSync(p)
      if(lst.isFile()||(lst.isSymbolicLink()&&!lst.isDirectory())) return true
    } catch {}
  }
  return false
}

function findInPath(names) {
  const pathEnv=process.env.PATH||''
  const dirs=pathEnv.split(isWin?';':':').filter(Boolean)
  if(isWin&&names.some(n=>String(n).toLowerCase()==='winget.exe'||String(n).toLowerCase()==='winget')) {
    const winApps=join(process.env.LOCALAPPDATA||'','Microsoft','WindowsApps')
    if(process.env.LOCALAPPDATA&&!dirs.some(d=>d.toLowerCase()===winApps.toLowerCase())) dirs.push(winApps)
  }
  for(const d of dirs) {
    for(const n of names) {
      const p=join(d,n)
      if(isExecutablePath(p)) return p
    }
  }
  return ''
}

function parseRegQueryValues(stdout) {
  const out=[]
  const text=String(stdout||'')
  for(const rawLine of text.split(/\r?\n/)) {
    const line=rawLine.trim()
    if(!line||/^HKEY_/i.test(line)) continue
    const m=line.match(/REG_(?:EXPAND_)?SZ\s+(.+)$/i)
    if(!m) continue
    let val=m[1].trim()
    if((val.startsWith('"')&&val.endsWith('"'))||(val.startsWith("'")&&val.endsWith("'"))) val=val.slice(1,-1).trim()
    if(val) out.push(val)
  }
  return out
}

function queryWinReg(keyPath,valueName='') {
  if(!isWin) return ''
  try {
    const args=valueName?['query',keyPath,'/v',valueName]:['query',keyPath,'/ve']
    return execFileSync('reg.exe',args,{encoding:'utf8',windowsHide:true,timeout:2500,stdio:['ignore','pipe','ignore']})
  } catch {
    return ''
  }
}

function expandWinLoCandidates(rawVal) {
  const v=String(rawVal||'').trim().replace(/^"+|"+$/g,'')
  if(!v) return []
  const lower=v.toLowerCase()
  if(lower.endsWith('soffice.exe')||lower.endsWith('soffice.com')) {
    const base=v.replace(/\.exe$/i,'.com')
    return lower.endsWith('soffice.exe')?[base,v]:[v]
  }
  return [
    join(v,'soffice.com'),
    join(v,'soffice.exe'),
    join(v,'program','soffice.com'),
    join(v,'program','soffice.exe')
  ]
}

function findLibreOfficeFromWinRegistry({forceRefresh=false}={}) {
  if(!isWin) return []
  const now=Date.now()
  if(!forceRefresh&&regLoCache.at&&now-regLoCache.at<REG_CACHE_TTL_MS) return regLoCache.paths
  const keys=[
    'HKLM\\SOFTWARE\\LibreOffice\\UNO\\InstallPath',
    'HKLM\\SOFTWARE\\WOW6432Node\\LibreOffice\\UNO\\InstallPath',
    'HKCU\\SOFTWARE\\LibreOffice\\UNO\\InstallPath',
    'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\soffice.exe',
    'HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\soffice.exe'
  ]
  const found=[]
  for(const k of keys) {
    const out=queryWinReg(k)
    for(const val of parseRegQueryValues(out)) {
      for(const cand of expandWinLoCandidates(val)) {
        if(cand&&!found.includes(cand)) found.push(cand)
      }
    }
  }
  regLoCache={at:now,paths:found}
  return found
}

function detectWindowsComApps({forceRefresh=false}={}) {
  if(!isWin) return {ppt:false,word:false,pptApp:'',wordApp:''}
  const now=Date.now()
  if(!forceRefresh&&regComCache.at&&now-regComCache.at<REG_CACHE_TTL_MS) return regComCache.info
  const hasPptMs=/REG_(?:EXPAND_)?SZ\s+\{[0-9A-Fa-f-]+\}/i.test(queryWinReg('HKCR\\PowerPoint.Application\\CLSID'))
  const hasPptWps=!hasPptMs&&/REG_(?:EXPAND_)?SZ\s+\{[0-9A-Fa-f-]+\}/i.test(queryWinReg('HKCR\\KWPP.Application\\CLSID'))
  const hasWordMs=/REG_(?:EXPAND_)?SZ\s+\{[0-9A-Fa-f-]+\}/i.test(queryWinReg('HKCR\\Word.Application\\CLSID'))
  const hasWordWps=!hasWordMs&&/REG_(?:EXPAND_)?SZ\s+\{[0-9A-Fa-f-]+\}/i.test(queryWinReg('HKCR\\KWPS.Application\\CLSID'))
  const info={
    ppt:hasPptMs||hasPptWps,
    word:hasWordMs||hasWordWps,
    pptApp:hasPptMs?'PowerPoint':(hasPptWps?'WPS':''),
    wordApp:hasWordMs?'Word':(hasWordWps?'WPS':'')
  }
  regComCache={at:now,info}
  return info
}

function findLibreOffice(dataDir=defaultDataDir(),{forceRefresh=false}={}) {
  const candidates=isMac?[
    '/Applications/LibreOffice.app/Contents/MacOS/soffice',
    join(homedir(),'Applications/LibreOffice.app/Contents/MacOS/soffice'),
    join(dataDir,'tools/LibreOffice.app/Contents/MacOS/soffice'),
    '/opt/homebrew/bin/soffice',
    '/usr/local/bin/soffice'
  ]:isWin?[
    ...['C','D','E','F'].flatMap(drv=>[
      `${drv}:\\Program Files\\LibreOffice\\program\\soffice.com`,
      `${drv}:\\Program Files\\LibreOffice\\program\\soffice.exe`,
      `${drv}:\\Program Files (x86)\\LibreOffice\\program\\soffice.com`,
      `${drv}:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe`,
      `${drv}:\\LibreOffice\\program\\soffice.com`,
      `${drv}:\\LibreOffice\\program\\soffice.exe`
    ]),
    join(process.env.LOCALAPPDATA||'','Programs\\LibreOffice\\program\\soffice.com'),
    join(process.env.LOCALAPPDATA||'','Programs\\LibreOffice\\program\\soffice.exe'),
    join(dataDir,'tools\\LibreOffice\\program\\soffice.com'),
    join(dataDir,'tools\\LibreOffice\\program\\soffice.exe'),
    ...findLibreOfficeFromWinRegistry({forceRefresh})
  ]:[
    '/usr/bin/soffice',
    '/usr/local/bin/soffice',
    '/usr/bin/libreoffice',
    '/snap/bin/libreoffice'
  ]
  for(const c of candidates) {
    if(c&&fs.existsSync(c)) return c
  }
  return findInPath(isWin?['soffice.com','soffice.exe','libreoffice.exe']:['soffice','libreoffice'])
}

function detectOfficeEngine(dataDir=defaultDataDir(),opts={}) {
  const hasBuiltin=!!opts.hasBuiltin
  const forceRefresh=!!opts.forceRefresh
  const platform=opts._platform||process.platform
  const probe=opts._winProbe||null
  const isWinEff=platform==='win32'
  const isMacEff=platform==='darwin'

  const soffice=probe?(probe.libreofficeBin||''):findLibreOffice(dataDir,{forceRefresh})
  const hasLibreOffice=!!soffice

  if(isWinEff) {
    const com=probe?{
      ppt:!!probe.hasWindowsCom?.ppt,
      word:!!probe.hasWindowsCom?.word,
      pptApp:probe.hasWindowsCom?.pptApp||(probe.hasWindowsCom?.ppt?'PowerPoint':''),
      wordApp:probe.hasWindowsCom?.wordApp||(probe.hasWindowsCom?.word?'Word':'')
    }:detectWindowsComApps({forceRefresh})
    const hasAnyCom=!!(com.ppt||com.word)
    const engines=[]
    if(hasAnyCom) engines.push('windows-com')
    if(hasLibreOffice) engines.push('libreoffice')
    if(hasBuiltin) engines.push('builtin-electron')
    const canInstallWin=probe?!!probe.canAutoInstall:!!findInPath(['winget.exe','winget'])
    const downloadUrl='https://www.libreoffice.org/download/download-libreoffice/'
    const baseCaps={
      libreofficeBin:soffice,
      hasLibreOffice,
      hasWindowsCom:{ppt:!!com.ppt,word:!!com.word,pptApp:com.pptApp||'',wordApp:com.wordApp||''},
      canConvertLegacyPpt:hasLibreOffice||!!com.ppt,
      canConvertLegacyDoc:hasLibreOffice||!!com.word,
      engines,
      builtin:hasBuiltin,
      canAutoInstall:canInstallWin,
      downloadUrl
    }
    if(hasAnyCom&&hasLibreOffice) {
      return {available:true,engine:'windows-com+libreoffice',bin:soffice,label:'本机 Office / WPS + LibreOffice 原生渲染',...baseCaps}
    }
    if(hasLibreOffice) {
      return {available:true,engine:'libreoffice',bin:soffice,label:'LibreOffice 原生渲染',...baseCaps}
    }
    if(hasAnyCom) {
      return {
        available:true,
        engine:hasBuiltin?'windows-com+builtin':'windows-com',
        bin:'powershell.exe',
        label:hasBuiltin?'本机 Office / WPS + 内置引擎':'本机 Office / WPS 原生渲染',
        ...(com.ppt?{}:{legacyPptNeedsLibreOffice:true}),
        ...baseCaps
      }
    }
    if(hasBuiltin) {
      return {
        available:true,
        engine:'builtin-electron',
        bin:'',
        label:'内置免安装渲染引擎（DOCX / PPTX）',
        legacyPptNeedsLibreOffice:true,
        ...baseCaps
      }
    }
    return {
      available:false,
      engine:'none',
      bin:'',
      label:'未检测到本机 Office 转 PDF 引擎',
      legacyPptNeedsLibreOffice:true,
      ...baseCaps
    }
  }

  const canInstallMac=isMacEff?(probe?!!probe.canAutoInstall:(!!findInPath(['brew'])||fs.existsSync('/opt/homebrew/bin/brew')||fs.existsSync('/usr/local/bin/brew'))):false
  const downloadUrl='https://www.libreoffice.org/download/download-libreoffice/'
  const engines=[]
  if(hasLibreOffice) engines.push('libreoffice')
  if(hasBuiltin) engines.push('builtin-electron')
  const baseCaps={
    libreofficeBin:soffice,
    hasLibreOffice,
    canConvertLegacyPpt:hasLibreOffice,
    canConvertLegacyDoc:hasLibreOffice||(isMacEff&&hasBuiltin),
    engines,
    builtin:hasBuiltin,
    canAutoInstall:canInstallMac,
    downloadUrl
  }
  if(hasLibreOffice) return {available:true,engine:'libreoffice',bin:soffice,label:'LibreOffice 原生渲染',...baseCaps}
  if(hasBuiltin) return {
    available:true,
    engine:'builtin-electron',
    bin:'',
    label:'内置免安装渲染引擎（DOCX / PPTX）',
    legacyPptNeedsLibreOffice:true,
    ...baseCaps
  }
  return {
    available:false,
    engine:'none',
    bin:'',
    label:'未检测到本机 Office 转 PDF 引擎',
    legacyPptNeedsLibreOffice:true,
    ...baseCaps
  }
}

// Bounded parallel conversion pool with persistent per-slot LibreOffice profiles (3-5x faster than cold profile init!)
const MAX_CONCURRENT=Math.max(2,Math.min(6,Math.floor((cpus()?.length||4)*0.6)))
const freeSlots=Array.from({length:MAX_CONCURRENT},(_,i)=>i)
const waitQueue=[]
function withSlot(fn) {
  return new Promise((resolve,reject)=>{
    const run=async(slotId)=>{
      try { resolve(await fn(slotId)) }
      catch(e) { reject(e) }
      finally {
        freeSlots.push(slotId)
        if(waitQueue.length&&freeSlots.length) waitQueue.shift()(freeSlots.shift())
      }
    }
    if(freeSlots.length) run(freeSlots.shift())
    else waitQueue.push(run)
  })
}

function ensureMacFontConfig(cacheDir,sofficeBin) {
  if(!isMac) return ''
  const confPath=join(cacheDir,'fonts-v3.conf')
  const fcCache=join(cacheDir,'fc-cache')
  fs.mkdirSync(fcCache,{recursive:true,mode:0o700})
  const loFonts=join(sofficeBin,'..','..','Resources','fonts','truetype')
  const userFonts=join(homedir(),'Library/Fonts')
  const xml=[
    '<?xml version="1.0"?>',
    '<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">',
    '<fontconfig>',
    '  <dir>/System/Library/Fonts</dir>',
    '  <dir>/System/Library/Fonts/Supplemental</dir>',
    '  <dir>/Library/Fonts</dir>',
    fs.existsSync(userFonts)?`  <dir>${userFonts}</dir>`:'',
    fs.existsSync(loFonts)?`  <dir>${loFonts}</dir>`:'',
    `  <cachedir>${fcCache}</cachedir>`,
    '  <alias><family>SimSun</family><prefer><family>Songti SC</family><family>STSong</family><family>Hiragino Sans GB</family></prefer></alias>',
    '  <alias><family>宋体</family><prefer><family>Songti SC</family><family>STSong</family><family>Hiragino Sans GB</family></prefer></alias>',
    '  <alias><family>NSimSun</family><prefer><family>Songti SC</family><family>STSong</family><family>Hiragino Sans GB</family></prefer></alias>',
    '  <alias><family>新宋体</family><prefer><family>Songti SC</family><family>STSong</family><family>Hiragino Sans GB</family></prefer></alias>',
    '  <alias><family>FangSong</family><prefer><family>STFangsong</family><family>Songti SC</family><family>Hiragino Sans GB</family></prefer></alias>',
    '  <alias><family>仿宋</family><prefer><family>STFangsong</family><family>Songti SC</family><family>Hiragino Sans GB</family></prefer></alias>',
    '  <alias><family>仿宋_GB2312</family><prefer><family>STFangsong</family><family>Songti SC</family><family>Hiragino Sans GB</family></prefer></alias>',
    '  <alias><family>KaiTi</family><prefer><family>Kaiti SC</family><family>STKaiti</family><family>Songti SC</family></prefer></alias>',
    '  <alias><family>楷体</family><prefer><family>Kaiti SC</family><family>STKaiti</family><family>Songti SC</family></prefer></alias>',
    '  <alias><family>楷体_GB2312</family><prefer><family>Kaiti SC</family><family>STKaiti</family><family>Songti SC</family></prefer></alias>',
    '  <alias><family>SimHei</family><prefer><family>Heiti SC</family><family>STHeiti</family><family>Hiragino Sans GB</family></prefer></alias>',
    '  <alias><family>黑体</family><prefer><family>Heiti SC</family><family>STHeiti</family><family>Hiragino Sans GB</family></prefer></alias>',
    '  <alias><family>Microsoft YaHei</family><prefer><family>Hiragino Sans GB</family><family>Heiti SC</family><family>PingFang SC</family></prefer></alias>',
    '  <alias><family>微软雅黑</family><prefer><family>Hiragino Sans GB</family><family>Heiti SC</family><family>PingFang SC</family></prefer></alias>',
    '  <alias><family>DengXian</family><prefer><family>Hiragino Sans GB</family><family>Heiti SC</family></prefer></alias>',
    '  <alias><family>等线</family><prefer><family>Hiragino Sans GB</family><family>Heiti SC</family></prefer></alias>',
    '  <alias><family>Euclid Symbol</family><prefer><family>Symbol</family><family>OpenSymbol</family></prefer></alias>',
    '  <alias><family>MT Extra</family><prefer><family>OpenSymbol</family><family>Symbol</family></prefer></alias>',
    '  <alias><family>Euclid Extra</family><prefer><family>OpenSymbol</family><family>Symbol</family></prefer></alias>',
    '  <alias><family>Wingdings</family><prefer><family>Wingdings</family><family>OpenSymbol</family></prefer></alias>',
    '</fontconfig>',
    ''
  ].filter(Boolean).join('\n')
  try {
    if(!fs.existsSync(confPath)||fs.readFileSync(confPath,'utf8')!==xml) {
      fs.writeFileSync(confPath,xml,{mode:0o600})
    }
  } catch { return '' }
  return confPath
}

function runLibreOfficePdf(sofficeBin,inputPath,outDir,timeoutMs=90000,profileDir='',fontConf='') {
  return new Promise((resolve,reject)=>{
    const ownedProfile=!profileDir
    const pDir=profileDir||join(tmpdir(),'fl-lo-'+process.pid+'-'+randomUUID().slice(0,8))
    fs.mkdirSync(pDir,{recursive:true,mode:0o700})
    const userUrl=pathToFileURL(pDir).href
    const args=[
      '-env:UserInstallation='+userUrl,
      '--headless',
      '--nologo',
      '--nodefault',
      '--nofirststartwizard',
      '--norestore',
      '--convert-to','pdf',
      '--outdir',outDir,
      inputPath
    ]
    const childEnv={...process.env}
    if(fontConf) childEnv.FONTCONFIG_FILE=fontConf
    const child=spawn(sofficeBin,args,{
      windowsHide:true,
      stdio:['ignore','pipe','pipe'],
      env:childEnv
    })
    let stderr='', settled=false
    const done=(err,val)=>{
      if(settled) return
      settled=true
      clearTimeout(timer)
      if(ownedProfile) { try { fs.rmSync(pDir,{recursive:true,force:true}) } catch {} }
      if(err) reject(err)
      else resolve(val)
    }
    const timer=setTimeout(()=>{
      try { child.kill('SIGKILL') } catch {}
      done(Error('Office 文档转 PDF 超时'))
    },timeoutMs)
    child.stderr?.setEncoding('utf8').on('data',d=>{stderr=(stderr+d).slice(-2000)})
    child.on('error',err=>done(Error('无法启动 LibreOffice：'+err.message)))
    child.on('close',code=>{
      const stem=basename(inputPath,extname(inputPath))
      const outPdf=join(outDir,stem+'.pdf')
      if(code===0&&fs.existsSync(outPdf)) {
        const buf=fs.readFileSync(outPdf)
        if(buf.length>32&&buf.subarray(0,5).toString('ascii')==='%PDF-') return done(null,buf)
      }
      done(Error('LibreOffice 转换失败'+(stderr?'：'+stderr.trim().slice(0,180):'')))
    })
  })
}

const winComLocks={ppt:Promise.resolve(),word:Promise.resolve()}
function withWinComLock(group,fn) {
  const key=group==='ppt'?'ppt':'word'
  const next=winComLocks[key].then(fn,fn)
  winComLocks[key]=next.catch(()=>{})
  return next
}

let builtinLock=Promise.resolve()
function withBuiltinLock(fn) {
  const next=builtinLock.then(fn,fn)
  builtinLock=next.catch(()=>{})
  return next
}

function buildWindowsComScript(isPpt) {
  return isPpt?[
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    '$ErrorActionPreference = "Stop"',
    '$app = $null',
    'foreach ($prog in @("PowerPoint.Application","KWPP.Application")) { try { $app = New-Object -ComObject $prog; break } catch {} }',
    'if (-not $app) { throw "NO_COM_PPT" }',
    'try { $app.DisplayAlerts = 1 } catch {}',
    'try { $app.AutomationSecurity = 3 } catch {}',
    '$hadOpen = $false',
    'try { $hadOpen = ($app.Presentations.Count -gt 0) } catch {}',
    '$pres = $null',
    'try {',
    '  try {',
    '    $pres = $app.Presentations.Open($env:FL_IN, -1, 0, 0)',
    '  } catch {',
    '    try { $app.Visible = -1 } catch {}',
    '    try { $app.WindowState = 2 } catch {}',
    '    $pres = $app.Presentations.Open($env:FL_IN, -1, 0, -1)',
    '  }',
    '  $exported = $false',
    '  try {',
    '    $pres.ExportAsFixedFormat($env:FL_OUT, 2)',
    '    if (Test-Path $env:FL_OUT) { $exported = $true }',
    '  } catch {}',
    '  if (-not $exported) {',
    '    $pres.SaveAs($env:FL_OUT, 32)',
    '  }',
    '} finally {',
    '  try { if ($pres) { $pres.Close(); [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($pres) } } catch {}',
    '  try { if (-not $hadOpen -and $app.Presentations.Count -eq 0) { $app.Quit() } } catch {}',
    '  try { if ($app) { [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($app) } } catch {}',
    '  [GC]::Collect(); [GC]::WaitForPendingFinalizers()',
    '}'
  ].join('\n'):[
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    '$ErrorActionPreference = "Stop"',
    '$app = $null',
    'foreach ($prog in @("Word.Application","KWPS.Application")) { try { $app = New-Object -ComObject $prog; break } catch {} }',
    'if (-not $app) { throw "NO_COM_WORD" }',
    'try { $app.DisplayAlerts = 0 } catch {}',
    'try { $app.AutomationSecurity = 3 } catch {}',
    '$hadOpen = $false',
    'try { $hadOpen = ($app.Documents.Count -gt 0) } catch {}',
    'try { if (-not $hadOpen) { $app.Visible = $false } } catch {}',
    '$doc = $null',
    'try {',
    '  $doc = $app.Documents.Open($env:FL_IN, $false, $true)',
    '  $doc.ExportAsFixedFormat($env:FL_OUT, 17)',
    '} finally {',
    '  try { if ($doc) { $doc.Close($false); [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($doc) } } catch {}',
    '  try { if (-not $hadOpen -and $app.Documents.Count -eq 0) { $app.Quit($false) } } catch {}',
    '  try { if ($app) { [void][System.Runtime.InteropServices.Marshal]::FinalReleaseComObject($app) } } catch {}',
    '  [GC]::Collect(); [GC]::WaitForPendingFinalizers()',
    '}'
  ].join('\n')
}

const COM_RPC_TRANSIENT_RE=/0x80010001|0x80010108|0x80080005|0x800706BA|RPC_E_|CO_E_SERVER_EXEC_FAILURE|Call was rejected by callee/i

function runWindowsComOnce(inputPath,outPdfPath,isPpt,timeoutMs=90000) {
  return new Promise((resolve,reject)=>{
    const script=buildWindowsComScript(isPpt)
    execFile('powershell.exe',['-NoProfile','-NonInteractive','-WindowStyle','Hidden','-Command',script],{
      timeout:timeoutMs,
      windowsHide:true,
      env:{...process.env,FL_IN:inputPath,FL_OUT:outPdfPath}
    },(err,stdout,stderr)=>{
      if(!err&&fs.existsSync(outPdfPath)) {
        const buf=fs.readFileSync(outPdfPath)
        if(buf.length>32&&buf.subarray(0,5).toString('ascii')==='%PDF-') return resolve(buf)
      }
      reject(Error('Windows Office/WPS 转换失败：'+String(stderr||err?.message||'未检测到 Office/WPS').trim().slice(0,220)))
    })
  })
}

function runWindowsComPdf(inputPath,outPdfPath,ext,timeoutMs=90000) {
  const isPpt=COM_PPT_EXTS.has(ext)
  return withWinComLock(isPpt?'ppt':'word',async()=>{
    try {
      const buf=await runWindowsComOnce(inputPath,outPdfPath,isPpt,timeoutMs)
      await new Promise(ok=>setTimeout(ok,400))
      return buf
    } catch(firstErr) {
      if(COM_RPC_TRANSIENT_RE.test(String(firstErr?.message||''))) {
        await new Promise(ok=>setTimeout(ok,1200))
        const buf=await runWindowsComOnce(inputPath,outPdfPath,isPpt,timeoutMs)
        await new Promise(ok=>setTimeout(ok,400))
        return buf
      }
      throw firstErr
    }
  })
}

const inflight=new Map()
const ENCRYPTED_OFFICE_MSG='文件已加密或设有打开密码，请先解除密码或导出为 PDF 后再导入'

function isEncryptedOfficeBuffer(buf) {
  if(!buf||buf.length<64) return false
  // OLE2 CFB header (`D0 CF 11 E0 A1 B1 1A E1`) wraps both encrypted legacy Office (.ppt/.doc) and encrypted OOXML (.pptx/.docx)
  if(buf[0]!==0xD0||buf[1]!==0xCF||buf[2]!==0x11||buf[3]!==0xE0) return false
  const utf16=buf.toString('utf16le')
  if(utf16.includes('EncryptedPackage')||utf16.includes('EncryptionInfo')||utf16.includes('EncryptedSummary')) return true
  // MS-PPT CurrentUserAtom encrypted headerToken (0xF3D1C4DF little-endian)
  if(buf.includes(Buffer.from([0xDF,0xC4,0xD1,0xF3]))) return true
  return false
}

function buildEnginePlan({cleanExt,detected,platform,builtinRenderer,forceBuiltin,bypassCache}) {
  const builtinOk=!!builtinRenderer&&canRenderBuiltin(cleanExt,platform)
  if(forceBuiltin) return builtinOk?['builtin-electron']:[]
  const isWinEff=platform==='win32'
  const isLegacy=LEGACY_OFFICE_EXTS.has(cleanExt)
  const loOk=!!detected.libreofficeBin
  if(isWinEff) {
    const comGroup=COM_PPT_EXTS.has(cleanExt)?'ppt':'word'
    const missingTs=winComMissingAt[comGroup]||0
    const isRecentlyMissing=!bypassCache&&missingTs>0&&(Date.now()-missingTs<COM_MISSING_TTL_MS)
    const comOk=(detected.hasWindowsCom?!!detected.hasWindowsCom[comGroup]:false)&&!isRecentlyMissing
    if(isLegacy) {
      return [
        ...(comOk?['windows-com']:[]),
        ...(loOk?['libreoffice']:[]),
        ...(builtinOk?['builtin-electron']:[])
      ]
    }
    return [
      ...(loOk?['libreoffice']:[]),
      ...(comOk?['windows-com']:[]),
      ...(builtinOk?['builtin-electron']:[])
    ]
  }
  return [
    ...(loOk?['libreoffice']:[]),
    ...(builtinOk?['builtin-electron']:[])
  ]
}

async function convertOfficeBufferToPdf(bytes,ext,opts={}) {
  const cleanExt=String(ext||'').replace(/^\./,'').toLowerCase()
  if(!OFFICE_EXTS.has(cleanExt)) throw Error('不支持转换的文档类型：'+cleanExt)
  const buf=Buffer.isBuffer(bytes)?bytes:Buffer.from(bytes)
  if(!buf.length) throw Error('文档内容为空')
  if(isEncryptedOfficeBuffer(buf)) {
    const err=Error(ENCRYPTED_OFFICE_MSG)
    err.code='ENCRYPTED_FILE'
    throw err
  }
  const dataDir=opts.dataDir||defaultDataDir()
  const platform=opts._platform||process.platform
  const builtinRenderer=typeof opts.builtinRenderer==='function'?opts.builtinRenderer:null
  const forceBuiltin=!!opts.forceBuiltin
  const bypassCache=!!opts.bypassCache
  const customRunners=opts._engineRunners||null
  const cacheDir=join(dataDir,'office-pdf-cache')
  fs.mkdirSync(cacheDir,{recursive:true,mode:0o700})

  const detected0=forceBuiltin
    ?{available:!!builtinRenderer,engine:'builtin-electron',libreofficeBin:'',hasLibreOffice:false}
    :detectOfficeEngine(dataDir,{hasBuiltin:!!builtinRenderer,forceRefresh:bypassCache,_platform:platform,_winProbe:opts._winProbe})
  const cacheTag=detected0.engine==='builtin-electron'?'v2-builtin:':'v2:'
  const hash=createHash('sha256').update(cacheTag+cleanExt+':').update(buf).digest('hex')
  const cachePath=join(cacheDir,hash+'.pdf')
  if(!bypassCache) {
    try {
      if(fs.existsSync(cachePath)) {
        const cached=fs.readFileSync(cachePath)
        if(cached.length>32&&cached.subarray(0,5).toString('ascii')==='%PDF-') {
          return {pdf:cached,engine:detected0.engine==='builtin-electron'?'builtin-electron':'cache',cached:true,sha256:hash,attempted:[]}
        }
      }
    } catch {}
  } else {
    winComMissingAt.word=0
    winComMissingAt.ppt=0
  }

  if(!bypassCache&&inflight.has(hash)) return inflight.get(hash)

  const plan=buildEnginePlan({cleanExt,detected:detected0,platform,builtinRenderer,forceBuiltin,bypassCache})
  if(!plan.length) {
    const isLegacyPpt=['ppt','pps'].includes(cleanExt)
    const msg=isLegacyPpt
      ?'当前未检测到支持旧版 .'+cleanExt+' 的转换引擎（请安装 Microsoft Office / WPS 或免费开源 LibreOffice，或先在 PowerPoint 中另存为 .pptx / 导出 PDF）'
      :'未检测到本机 LibreOffice / Office 渲染引擎'
    const err=Error(msg)
    err.code='NO_OFFICE_ENGINE'
    err.engine='none'
    err.attempted=[]
    throw err
  }

  const job=withSlot(async(slotId)=>{
    const workDir=join(tmpdir(),'fl-off-'+process.pid+'-'+randomUUID().slice(0,8))
    fs.mkdirSync(workDir,{recursive:true,mode:0o700})
    const inPath=join(workDir,'source.'+cleanExt)
    const outPdf=join(workDir,'source.pdf')
    const attempted=[]
    try {
      fs.writeFileSync(inPath,buf)
      let pdfBuf=null, usedEngine=''
      for(const eng of plan) {
        try {
          if(eng==='libreoffice') {
            if(customRunners?.libreoffice) {
              pdfBuf=await customRunners.libreoffice(inPath,outPdf,cleanExt)
            } else {
              const slotProfile=join(cacheDir,'profiles','worker-'+slotId)
              const fontConf=ensureMacFontConfig(cacheDir,detected0.libreofficeBin||detected0.bin)
              try {
                pdfBuf=await runLibreOfficePdf(detected0.libreofficeBin||detected0.bin,inPath,workDir,opts.timeoutMs||90000,slotProfile,fontConf)
              } catch {
                try { fs.rmSync(join(slotProfile,'.lock'),{force:true}) } catch {}
                pdfBuf=await runLibreOfficePdf(detected0.libreofficeBin||detected0.bin,inPath,workDir,opts.timeoutMs||90000,'',fontConf)
              }
            }
          } else if(eng==='windows-com') {
            const comGroup=COM_PPT_EXTS.has(cleanExt)?'ppt':'word'
            try {
              if(customRunners?.windowsCom) {
                pdfBuf=await customRunners.windowsCom(inPath,outPdf,cleanExt)
              } else {
                pdfBuf=await runWindowsComPdf(inPath,outPdf,cleanExt,opts.timeoutMs||90000)
              }
              winComMissingAt[comGroup]=0
            } catch(comErr) {
              if(/NO_COM_(?:WORD|PPT)/i.test(String(comErr?.message||''))) winComMissingAt[comGroup]=Date.now()
              throw comErr
            }
          } else if(eng==='builtin-electron') {
            if(customRunners?.builtin) {
              pdfBuf=await customRunners.builtin(inPath,cleanExt,opts.timeoutMs||75000)
            } else if(builtinRenderer) {
              pdfBuf=await withBuiltinLock(()=>builtinRenderer(inPath,cleanExt,opts.timeoutMs||75000))
            } else {
              continue
            }
          }
          if(pdfBuf&&pdfBuf.length>32&&pdfBuf.subarray(0,5).toString('ascii')==='%PDF-') {
            usedEngine=eng
            break
          }
          throw Error(eng+' 未生成有效 PDF')
        } catch(engErr) {
          attempted.push({engine:eng,error:String(engErr?.message||engErr||'转换失败').trim().slice(0,220)})
          pdfBuf=null
        }
      }
      if(!pdfBuf||!usedEngine) {
        const allNoCom=attempted.length>0&&attempted.every(a=>/NO_COM_(?:WORD|PPT)/i.test(a.error))
        const summary=attempted.map(a=>`${a.engine}: ${a.error}`).join('；')||'Office 文档转 PDF 未生成有效结果'
        const err=Error(summary)
        err.code=allNoCom?'NO_OFFICE_ENGINE':'CONVERT_FAILED'
        err.engine=attempted.length?attempted[attempted.length-1].engine:'none'
        err.attempted=attempted
        throw err
      }
      const tmpCache=cachePath+'.'+randomUUID().slice(0,6)+'.tmp'
      try {
        fs.writeFileSync(tmpCache,pdfBuf,{mode:0o600})
        fs.renameSync(tmpCache,cachePath)
      } catch {
        try { fs.rmSync(tmpCache,{force:true}) } catch {}
      }
      return {pdf:pdfBuf,engine:usedEngine,cached:false,sha256:hash,attempted}
    } finally {
      try { fs.rmSync(workDir,{recursive:true,force:true}) } catch {}
    }
  }).finally(()=>{
    if(!bypassCache&&inflight.get(hash)===job) inflight.delete(hash)
  })

  if(!bypassCache) inflight.set(hash,job)
  return job
}

function installOfficeEngine(dataDir=defaultDataDir()) {
  return new Promise((resolve,reject)=>{
    const cur=detectOfficeEngine(dataDir,{forceRefresh:true})
    if(cur.available&&cur.hasLibreOffice) return resolve({ok:true,...cur})
    if(isMac) {
      const brew=fs.existsSync('/opt/homebrew/bin/brew')?'/opt/homebrew/bin/brew':(fs.existsSync('/usr/local/bin/brew')?'/usr/local/bin/brew':findInPath(['brew']))
      if(!brew) return reject(Error('本机未安装 Homebrew，请前往 https://www.libreoffice.org 下载安装免费开源 LibreOffice 后重启即可自动启用'))
      execFile(brew,['install','--cask','libreoffice'],{timeout:420000},(err,stdout,stderr)=>{
        const after=detectOfficeEngine(dataDir,{forceRefresh:true})
        if(after.available&&after.hasLibreOffice) return resolve({ok:true,...after})
        reject(Error('安装 LibreOffice 未完成：'+String(stderr||err?.message||'请手动安装').slice(0,220)))
      })
      return
    }
    if(isWin) {
      const winget=findInPath(['winget.exe','winget'])
      if(!winget) return reject(Error('请前往 https://www.libreoffice.org 下载安装免费开源 LibreOffice（或使用已安装的 Office / WPS）'))
      execFile(winget,['install','--id','TheDocumentFoundation.LibreOffice','-e','--silent','--accept-package-agreements','--accept-source-agreements'],{timeout:420000,windowsHide:true},(err,stdout,stderr)=>{
        const after=detectOfficeEngine(dataDir,{forceRefresh:true})
        if(after.available&&after.hasLibreOffice) return resolve({ok:true,...after})
        reject(Error('安装 LibreOffice 未完成：'+String(stderr||err?.message||'请手动安装').slice(0,220)))
      })
      return
    }
    reject(Error('请通过系统包管理器安装 LibreOffice（如 apt install libreoffice）'))
  })
}

module.exports={
  OFFICE_EXTS,
  isExecutablePath,
  findInPath,
  parseRegQueryValues,
  detectWindowsComApps,
  findLibreOffice,
  detectOfficeEngine,
  isEncryptedOfficeBuffer,
  buildWindowsComScript,
  withBuiltinLock,
  resetOfficeEngineCaches,
  convertOfficeBufferToPdf,
  installOfficeEngine
}
