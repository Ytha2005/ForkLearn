'use strict'
const {spawn,execFile}=require('node:child_process')
const {createHash,randomUUID}=require('node:crypto')
const fs=require('node:fs')
const {homedir,tmpdir,cpus}=require('node:os')
const {join,extname,basename}=require('node:path')
const {pathToFileURL}=require('node:url')

const isWin=process.platform==='win32'
const isMac=process.platform==='darwin'
const OFFICE_EXTS=new Set(['doc','docx','docm','dotx','dotm','ppt','pptx','pptm','pps','ppsx','odt','odp','rtf'])

function defaultDataDir() {
  return process.env.FORKLEARN_HOME||(
    isMac?join(homedir(),'Library/Application Support/ForkLearn'):
    isWin?join(process.env.APPDATA||join(homedir(),'AppData/Roaming'),'ForkLearn'):
    join(process.env.XDG_CONFIG_HOME||join(homedir(),'.config'),'ForkLearn')
  )
}

function findInPath(names) {
  const pathEnv=process.env.PATH||''
  const dirs=pathEnv.split(isWin?';':':').filter(Boolean)
  for(const d of dirs) {
    for(const n of names) {
      const p=join(d,n)
      try { if(fs.existsSync(p)&&fs.statSync(p).isFile()) return p } catch {}
    }
  }
  return ''
}

function findLibreOffice(dataDir=defaultDataDir()) {
  const candidates=isMac?[
    '/Applications/LibreOffice.app/Contents/MacOS/soffice',
    join(homedir(),'Applications/LibreOffice.app/Contents/MacOS/soffice'),
    join(dataDir,'tools/LibreOffice.app/Contents/MacOS/soffice'),
    '/opt/homebrew/bin/soffice',
    '/usr/local/bin/soffice'
  ]:isWin?[
    'C:\\Program Files\\LibreOffice\\program\\soffice.com',
    'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
    'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.com',
    'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
    join(process.env.LOCALAPPDATA||'','Programs\\LibreOffice\\program\\soffice.com'),
    join(process.env.LOCALAPPDATA||'','Programs\\LibreOffice\\program\\soffice.exe'),
    join(dataDir,'tools\\LibreOffice\\program\\soffice.com')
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
  const soffice=findLibreOffice(dataDir)
  if(soffice) return {available:true,engine:'libreoffice',bin:soffice,label:'LibreOffice 原生渲染',builtin:hasBuiltin}
  if(isWin) return {available:true,engine:hasBuiltin?'windows-com+builtin':'windows-com',bin:'powershell.exe',label:hasBuiltin?'本机 Office / WPS + 内置引擎':'本机 Office / WPS 原生渲染',builtin:hasBuiltin}
  if(hasBuiltin) return {
    available:true,
    engine:'builtin-electron',
    bin:'',
    label:'内置免安装渲染引擎（DOCX / PPTX）',
    builtin:true,
    legacyPptNeedsLibreOffice:true,
    canAutoInstall:isMac?!!findInPath(['brew'])||fs.existsSync('/opt/homebrew/bin/brew')||fs.existsSync('/usr/local/bin/brew'):false,
    downloadUrl:'https://www.libreoffice.org/download/download-libreoffice/'
  }
  return {
    available:false,
    engine:'none',
    bin:'',
    label:'未检测到本机 Office 转 PDF 引擎',
    canAutoInstall:isMac?!!findInPath(['brew'])||fs.existsSync('/opt/homebrew/bin/brew')||fs.existsSync('/usr/local/bin/brew'):false,
    downloadUrl:'https://www.libreoffice.org/download/download-libreoffice/'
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
  const confPath=join(cacheDir,'fonts-v2.conf')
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
    '  $pres = $app.Presentations.Open($env:FL_IN, $true, $false, $false)',
    '  $pres.SaveAs($env:FL_OUT, 32)',
    '} finally {',
    '  try { if ($pres) { $pres.Close() } } catch {}',
    '  try { if (-not $hadOpen -and $app.Presentations.Count -eq 0) { $app.Quit() } } catch {}',
    '}'
  ].join('\n'):[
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
    '  try { if ($doc) { $doc.Close($false) } } catch {}',
    '  try { if (-not $hadOpen -and $app.Documents.Count -eq 0) { $app.Quit($false) } } catch {}',
    '}'
  ].join('\n')
}

function runWindowsComPdf(inputPath,outPdfPath,ext,timeoutMs=90000) {
  const isPpt=['ppt','pptx','pptm','pps','ppsx','odp'].includes(ext)
  return withWinComLock(isPpt?'ppt':'word',()=>new Promise((resolve,reject)=>{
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
      reject(Error('Windows Office/WPS 转换失败：'+String(stderr||err?.message||'未检测到 Office/WPS').slice(0,180)))
    })
  }))
}

const inflight=new Map()
const winComMissing={word:false,ppt:false}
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
  const builtinRenderer=typeof opts.builtinRenderer==='function'?opts.builtinRenderer:null
  const forceBuiltin=!!opts.forceBuiltin
  const cacheDir=join(dataDir,'office-pdf-cache')
  fs.mkdirSync(cacheDir,{recursive:true,mode:0o700})
  const detected0=forceBuiltin?{available:!!builtinRenderer,engine:'builtin-electron'}:detectOfficeEngine(dataDir,{hasBuiltin:!!builtinRenderer})
  const cacheTag=detected0.engine==='builtin-electron'?'v2-builtin:':'v2:'
  const hash=createHash('sha256').update(cacheTag+cleanExt+':').update(buf).digest('hex')
  const cachePath=join(cacheDir,hash+'.pdf')
  try {
    if(fs.existsSync(cachePath)) {
      const cached=fs.readFileSync(cachePath)
      if(cached.length>32&&cached.subarray(0,5).toString('ascii')==='%PDF-') {
        return {pdf:cached,engine:detected0.engine==='builtin-electron'?'builtin-electron':'cache',cached:true,sha256:hash}
      }
    }
  } catch {}

  if(inflight.has(hash)) return inflight.get(hash)

  const job=withSlot(async(slotId)=>{
    const detected=detected0
    if(!detected.available) {
      const err=Error('未检测到本机 LibreOffice / Office 渲染引擎')
      err.code='NO_OFFICE_ENGINE'
      throw err
    }
    const workDir=join(tmpdir(),'fl-off-'+process.pid+'-'+randomUUID().slice(0,8))
    fs.mkdirSync(workDir,{recursive:true,mode:0o700})
    const inPath=join(workDir,'source.'+cleanExt)
    const outPdf=join(workDir,'source.pdf')
    try {
      fs.writeFileSync(inPath,buf)
      let pdfBuf=null, usedEngine=detected.engine
      if(detected.engine==='libreoffice') {
        const slotProfile=join(cacheDir,'profiles','worker-'+slotId)
        const fontConf=ensureMacFontConfig(cacheDir,detected.bin)
        try {
          pdfBuf=await runLibreOfficePdf(detected.bin,inPath,workDir,opts.timeoutMs||90000,slotProfile,fontConf)
        } catch(firstErr) {
          // Recover from concurrent multi-process profile locks, stale `.lock`, or LibreOffice cold-start exit 81
          try { fs.rmSync(join(slotProfile,'.lock'),{force:true}) } catch {}
          pdfBuf=await runLibreOfficePdf(detected.bin,inPath,workDir,opts.timeoutMs||90000,'',fontConf)
        }
      } else if(detected.engine==='windows-com'||detected.engine==='windows-com+builtin') {
        const comGroup=['ppt','pptx','pptm','pps','ppsx','odp'].includes(cleanExt)?'ppt':'word'
        if(winComMissing[comGroup]&&builtinRenderer) {
          pdfBuf=await withBuiltinLock(()=>builtinRenderer(inPath,cleanExt,opts.timeoutMs||75000))
          usedEngine='builtin-electron'
        } else {
          try {
            pdfBuf=await runWindowsComPdf(inPath,outPdf,cleanExt,opts.timeoutMs||90000)
            usedEngine='windows-com'
          } catch(comErr) {
            if(/NO_COM_(?:WORD|PPT)/i.test(String(comErr?.message||''))) winComMissing[comGroup]=true
            if(builtinRenderer) {
              pdfBuf=await withBuiltinLock(()=>builtinRenderer(inPath,cleanExt,opts.timeoutMs||75000))
              usedEngine='builtin-electron'
            } else {
              throw comErr
            }
          }
        }
      } else if(detected.engine==='builtin-electron'&&builtinRenderer) {
        pdfBuf=await withBuiltinLock(()=>builtinRenderer(inPath,cleanExt,opts.timeoutMs||75000))
        usedEngine='builtin-electron'
      }
      if(!pdfBuf) throw Error('Office 文档转 PDF 未生成有效结果')
      const tmpCache=cachePath+'.'+randomUUID().slice(0,6)+'.tmp'
      try {
        fs.writeFileSync(tmpCache,pdfBuf,{mode:0o600})
        fs.renameSync(tmpCache,cachePath)
      } catch {
        try { fs.rmSync(tmpCache,{force:true}) } catch {}
      }
      return {pdf:pdfBuf,engine:usedEngine,cached:false,sha256:hash}
    } finally {
      try { fs.rmSync(workDir,{recursive:true,force:true}) } catch {}
    }
  }).finally(()=>{
    if(inflight.get(hash)===job) inflight.delete(hash)
  })

  inflight.set(hash,job)
  return job
}

function installOfficeEngine(dataDir=defaultDataDir()) {
  return new Promise((resolve,reject)=>{
    const cur=detectOfficeEngine(dataDir)
    if(cur.available&&cur.engine==='libreoffice') return resolve({ok:true,...cur})
    if(isMac) {
      const brew=fs.existsSync('/opt/homebrew/bin/brew')?'/opt/homebrew/bin/brew':(fs.existsSync('/usr/local/bin/brew')?'/usr/local/bin/brew':findInPath(['brew']))
      if(!brew) return reject(Error('本机未安装 Homebrew，请前往 https://www.libreoffice.org 下载安装免费开源 LibreOffice 后重启即可自动启用'))
      execFile(brew,['install','--cask','libreoffice'],{timeout:420000},(err,stdout,stderr)=>{
        const after=detectOfficeEngine(dataDir)
        if(after.available) return resolve({ok:true,...after})
        reject(Error('安装 LibreOffice 未完成：'+String(stderr||err?.message||'请手动安装').slice(0,220)))
      })
      return
    }
    if(isWin) {
      const winget=findInPath(['winget.exe','winget'])
      if(!winget) return reject(Error('请前往 https://www.libreoffice.org 下载安装免费开源 LibreOffice（或使用已安装的 Office / WPS）'))
      execFile(winget,['install','--id','TheDocumentFoundation.LibreOffice','-e','--silent','--accept-package-agreements','--accept-source-agreements'],{timeout:420000,windowsHide:true},(err,stdout,stderr)=>{
        const after=detectOfficeEngine(dataDir)
        if(after.available) return resolve({ok:true,...after})
        reject(Error('安装 LibreOffice 未完成：'+String(stderr||err?.message||'请手动安装').slice(0,220)))
      })
      return
    }
    reject(Error('请通过系统包管理器安装 LibreOffice（如 apt install libreoffice）'))
  })
}

module.exports={
  OFFICE_EXTS,
  findLibreOffice,
  detectOfficeEngine,
  isEncryptedOfficeBuffer,
  buildWindowsComScript,
  withBuiltinLock,
  convertOfficeBufferToPdf,
  installOfficeEngine
}
