'use strict'
// Automatic rolling local snapshot backup & strictly sanitized diagnostic log exporter.
// Diagnostics NEVER include API keys, prompts, answers, private URLs, or personal file paths.
const fs=require('node:fs')
const os=require('node:os')
const {join}=require('node:path')
const {randomUUID}=require('node:crypto')

const MAX_SNAPSHOTS=6
const MAX_BACKUP_BYTES=48*1024*1024

function backupsDir(dataDir) {
  return join(dataDir,'backups')
}

function sanitizeLogLine(line) {
  return String(line||'')
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g,'sk-***')
    .replace(/\bBearer\s+[A-Za-z0-9._-]{8,}\b/gi,'Bearer ***')
    .replace(/(?:\/Users\/|\/home\/)[^/\s]+/g,'/~')
    .replace(/[A-Za-z]:\\Users\\[^\\\s]+/g,'C:\\Users\\~')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,'***@***')
}

function saveBackupSnapshot(dataDir,rawJson) {
  if(!dataDir) throw Error('缺少数据目录')
  const text=typeof rawJson==='string'?rawJson:JSON.stringify(rawJson)
  if(!text||text.length>MAX_BACKUP_BYTES) throw Error('快照体积超出限制')
  let parsed
  try { parsed=JSON.parse(text) } catch { throw Error('快照格式无效') }
  if(!parsed||!Array.isArray(parsed.nodes)) throw Error('快照缺少有效节点数据')

  const dir=backupsDir(dataDir)
  fs.mkdirSync(dir,{recursive:true,mode:0o700})
  const now=new Date()
  const stamp=now.toISOString().replace(/[-:T]/g,'').slice(0,14)
  const fileName='auto-'+stamp+'.json'
  const target=join(dir,fileName)
  const latest=join(dir,'auto-latest.json')
  const tmp=target+'.'+randomUUID().slice(0,6)+'.tmp'
  fs.writeFileSync(tmp,text,{mode:0o600})
  fs.renameSync(tmp,target)
  const tmpLatest=latest+'.'+randomUUID().slice(0,6)+'.tmp'
  fs.writeFileSync(tmpLatest,text,{mode:0o600})
  fs.renameSync(tmpLatest,latest)

  // Keep only the newest MAX_SNAPSHOTS timestamped snapshots
  try {
    const entries=fs.readdirSync(dir)
      .filter(f=>/^auto-\d{14}\.json$/.test(f))
      .sort()
    while(entries.length>MAX_SNAPSHOTS) {
      const oldest=entries.shift()
      try { fs.unlinkSync(join(dir,oldest)) } catch {}
    }
  } catch {}

  const topics=parsed.nodes.filter(n=>!n.parent&&n.study&&!n.archived).length
  const chats=parsed.nodes.filter(n=>!n.parent&&!n.study&&!n.archived).length
  return {ok:true,id:fileName,updatedAt:now.toISOString(),size:Buffer.byteLength(text,'utf8'),topics,chats,nodeCount:parsed.nodes.length}
}

function listBackupSnapshots(dataDir) {
  if(!dataDir) return []
  const dir=backupsDir(dataDir)
  if(!fs.existsSync(dir)) return []
  const files=fs.readdirSync(dir)
    .filter(f=>/^auto-(?:\d{14}|latest)\.json$/.test(f))
    .sort()
    .reverse()
  const out=[]
  for(const f of files) {
    try {
      const full=join(dir,f)
      const st=fs.statSync(full)
      if(!st.isFile()) continue
      let nodeCount=0, topics=0, updated=st.mtimeMs
      try {
        const parsed=JSON.parse(fs.readFileSync(full,'utf8'))
        if(Array.isArray(parsed.nodes)) {
          nodeCount=parsed.nodes.length
          topics=parsed.nodes.filter(n=>!n.parent&&n.study&&!n.archived).length
        }
        if(Number.isFinite(parsed.updated)) updated=parsed.updated
      } catch {}
      out.push({id:f,latest:f==='auto-latest.json',updatedAt:new Date(updated).toISOString(),size:st.size,topics,nodeCount})
    } catch {}
  }
  return out
}

function readBackupSnapshot(dataDir,id='auto-latest.json') {
  if(!dataDir) throw Error('缺少数据目录')
  const name=String(id||'auto-latest.json').trim()
  if(!/^auto-(?:\d{14}|latest)\.json$/.test(name)) throw Error('快照编号无效')
  const full=join(backupsDir(dataDir),name)
  if(!fs.existsSync(full)) throw Error('未找到对应的本地快照')
  return JSON.parse(fs.readFileSync(full,'utf8'))
}

function buildSanitizedDiagnostics({dataDir='',appVersion='0.4.0',officeEngine=null,systemCaps=null,credStatus=null,clientInfo=null,queueStatus=null}={}) {
  const safeOffice=officeEngine?{
    available:!!officeEngine.available,
    engine:officeEngine.engine||'none',
    builtin:!!officeEngine.builtin,
    legacyPptNeedsLibreOffice:!!officeEngine.legacyPptNeedsLibreOffice
  }:null
  const safeCreds={}
  if(credStatus&&typeof credStatus==='object') {
    for(const [k,v] of Object.entries(credStatus)) {
      safeCreds[k]={
        set:!!v?.set,
        remembered:!!v?.remembered,
        wireFormat:v?.wireFormat||'',
        preset:v?.preset||'',
        modelCount:Array.isArray(v?.models)?v.models.length:0,
        visionVerified:!!v?.visionVerified
      }
    }
  }
  const safeRenderStats=clientInfo?.renderStats&&typeof clientInfo.renderStats==='object'?{
    rasterCacheCount:Number(clientInfo.renderStats.rasterCacheCount)||0,
    rasterCacheMB:Number.isFinite(Number(clientInfo.renderStats.rasterCacheMB))?Number(clientInfo.renderStats.rasterCacheMB):0,
    officeCacheCount:Number(clientInfo.renderStats.officeCacheCount)||0,
    figureCacheCount:Number(clientInfo.renderStats.figureCacheCount)||0,
    pdfPoolCount:Number(clientInfo.renderStats.pdfPoolCount)||0,
    fileBlobCacheMB:Number.isFinite(Number(clientInfo.renderStats.fileBlobCacheMB))?Number(clientInfo.renderStats.fileBlobCacheMB):0,
    activeRasters:Number(clientInfo.renderStats.activeRasters)||0,
    gpuResets:Number(clientInfo.renderStats.gpuResets)||0
  }:null
  const safeRenderErrors=Array.isArray(clientInfo?.recentRenderErrors)?clientInfo.recentRenderErrors.slice(-30).map(ev=>({
    ts:String(ev?.ts||'').slice(0,32),
    kind:String(ev?.kind||'').slice(0,32),
    code:sanitizeLogLine(String(ev?.code||'')).slice(0,90),
    ext:String(ev?.ext||'').replace(/[^a-z0-9]/gi,'').slice(0,12)
  })):[]
  const safeClient=clientInfo&&typeof clientInfo==='object'?{
    theme:String(clientInfo.theme||'').slice(0,24),
    topicCount:Number(clientInfo.topicCount)||0,
    nodeCount:Number(clientInfo.nodeCount)||0,
    storageUsageMB:Number.isFinite(Number(clientInfo.storageUsageMB))?Number(clientInfo.storageUsageMB):null,
    storageQuotaMB:Number.isFinite(Number(clientInfo.storageQuotaMB))?Number(clientInfo.storageQuotaMB):null,
    usageSummary:clientInfo.usageSummary&&typeof clientInfo.usageSummary==='object'?{
      calls:Number(clientInfo.usageSummary.calls)||0,
      input:Number(clientInfo.usageSummary.input)||0,
      output:Number(clientInfo.usageSummary.output)||0,
      cached:Number(clientInfo.usageSummary.cached)||0
    }:null,
    ...(safeRenderStats?{renderStats:safeRenderStats}:{}),
    ...(safeRenderErrors.length?{recentRenderErrors:safeRenderErrors}:{})
  }:null

  let recentLog=[]
  if(dataDir) {
    const logFile=join(dataDir,'logs','requests.log')
    try {
      if(fs.existsSync(logFile)) {
        const lines=fs.readFileSync(logFile,'utf8').split('\n').filter(Boolean)
        recentLog=lines.slice(-350).map(sanitizeLogLine)
      }
    } catch {}
  }

  const report={
    generatedAt:new Date().toISOString(),
    app:'ForkLearn',
    version:appVersion,
    runtime:{
      platform:process.platform,
      arch:process.arch,
      osRelease:os.release(),
      node:process.version,
      electron:process.versions?.electron||null
    },
    system:systemCaps||null,
    officeEngine:safeOffice,
    credentials:safeCreds,
    queue:queueStatus||null,
    client:safeClient,
    recentTraceLines:recentLog
  }

  const text=[
    '=== ForkLearn Sanitized Diagnostic Report ===',
    'Generated: '+report.generatedAt,
    'Version:   '+report.version,
    'Runtime:   '+report.runtime.platform+' '+report.runtime.arch+' (OS '+report.runtime.osRelease+', Node '+report.runtime.node+(report.runtime.electron?', Electron '+report.runtime.electron:'')+')',
    '',
    '--- System & Capabilities ---',
    JSON.stringify({system:report.system,officeEngine:report.officeEngine,credentials:report.credentials,queue:report.queue,client:report.client},null,2),
    '',
    '--- Recent Sanitized Request Trace (last '+recentLog.length+' lines) ---',
    ...(recentLog.length?recentLog:['(empty)']),
    ''
  ].join('\n')

  return {report,text}
}

module.exports={
  saveBackupSnapshot,
  listBackupSnapshots,
  readBackupSnapshot,
  buildSanitizedDiagnostics,
  sanitizeLogLine
}
