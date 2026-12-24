'use strict'
const http=require('node:http')
const os=require('node:os')
const {execFileSync}=require('node:child_process')
const {readFileSync,writeFileSync,existsSync,mkdirSync,rmSync,lstatSync,realpathSync}=require('node:fs')
const {join,resolve:resolvePath,sep}=require('node:path')
const {randomUUID,createHash}=require('node:crypto')
const {agents,binary,check,login,runCLI,listModels,detectDeepSeekHarness,detectLocalCLI,installAgentCLI,dataDir,setTrace}=require('./agents')
const {detectOfficeEngine,convertOfficeBufferToPdf,installOfficeEngine,OFFICE_EXTS}=require('./office-convert')
const {providers,keychain}=require('./providers')
const {credentials}=require('./credentials')
const {handleCodexBridge,handleClaudeBridge}=require('./codex-bridge')
const {runDirectLLM}=require('./direct-llm')
const {proxyFetch}=require('./proxy-fetch')
const {createVaultStore}=require('./vault')
const {saveBackupSnapshot,listBackupSnapshots,readBackupSnapshot,buildSanitizedDiagnostics}=require('./diagnostics')
const {buildOfficeRenderPageHtml,OFFICE_RENDER_SCRIPT_JS}=require('./office-pdf')
const {DEFAULT_MANIFEST_URLS,checkForHotUpdate,downloadAndInstallHotUpdate,readUpdateState}=require('./hot-updater')
const {resolveZyxfImport,fetchZyxfFile}=require('./zyxf-import')
const {library}=require('./history')
const {tracer}=require('./trace')
const BASE_ROOT=process.env.FORKLEARN_BASE_ROOT||__dirname
const APP_VERSION=(()=>{try{return JSON.parse(readFileSync(join(__dirname,'package.json'),'utf8')).version||'1.0.0'}catch{return '1.0.0'}})()
const SHELL_VERSION=process.env.FORKLEARN_SHELL_VERSION||APP_VERSION
const types={'/study.js':'text/javascript','/study-lib.js':'text/javascript','/office-view.js':'text/javascript','/theme-usage.js':'text/javascript','/github-markdown.css':'text/css','/study.css':'text/css','/render.js':'text/javascript','/':'text/html','/style.css':'text/css','/core.js':'text/javascript','/app.js':'text/javascript'}

// What "allow for this session" remembers: a command's program name, or a whole kind.
const signature=r=>r.kind==='execute'?'execute:'+(String(r.title).trim().split(/\s+/)[0]||''):r.kind

// On macOS, os.freemem() only counts unallocated free pages and ignores reclaimable file cache (inactive/speculative),
// which would falsely report < 1.5 GB free on a healthy 32 GB Mac and over-throttle batch concurrency.
let darwinMemCache={at:0,gb:0}
function readAvailableMemGB() {
  const rawFreeGB=os.freemem()/(1024**3)
  if(process.platform!=='darwin') return Math.round(rawFreeGB*10)/10
  const now=Date.now()
  if(darwinMemCache.gb>0&&now-darwinMemCache.at<2500) return darwinMemCache.gb
  try{
    const out=execFileSync('/usr/bin/vm_stat',{encoding:'utf8',timeout:350})
    const ps=Number(out.match(/page size of (\d+) bytes/)?.[1]||16384)
    const pg=k=>Number(out.match(new RegExp('Pages '+k+':\\s+(\\d+)'))?.[1]||0)
    const avail=(pg('free')+pg('inactive')+pg('speculative'))*ps/(1024**3)
    const gb=Math.round(Math.max(rawFreeGB,avail)*10)/10
    darwinMemCache={at:now,gb}
    return gb
  }catch{
    return Math.round(rawFreeGB*10)/10
  }
}

// Hardware-aware concurrency calculator: distinguishes heavy OS CLI subprocesses (~300 MB/proc)
// from lightweight in-process HTTP calls so batching never freezes or swaps the user's machine.
function readSystemStats() {
  const cpus=Math.max(1,os.cpus()?.length||4)
  const totalMemGB=Math.round((os.totalmem()/(1024**3))*10)/10
  const freeMemGB=readAvailableMemGB()
  const load1=Math.round(((os.loadavg?.()?.[0])||0)*100)/100
  return {cpus,totalMemGB,freeMemGB,load1}
}
function computeConcurrencyCaps(sys=readSystemStats()) {
  const cpus=Math.max(1,Number(sys.cpus)||4)
  const totalMemGB=Math.max(4,Number(sys.totalMemGB)||8)
  const freeMemGB=Math.max(0,Number(sys.freeMemGB)||2)
  const load1=Math.max(0,Number(sys.load1)||0)
  // LLM CLI workers spend >90% of wall time waiting on network SSE; cap default auto CLI workers at 12 so heavy multimodal batches avoid upstream 429 stall storms while staying responsive.
  const cliRecommended=Math.max(4,Math.min(12,Math.round(cpus*1.1),Math.floor(Math.max(4,totalMemGB-3)/1.1)))
  const cliHardCap=Math.max(10,Math.min(32,Math.round(cpus*2.4),Math.floor(Math.max(6,totalMemGB-3)/0.8)))
  const apiRecommended=Math.max(8,Math.min(28,cpus*2))
  const apiHardCap=Math.max(16,Math.min(48,cpus*4))
  const loadRatio=Math.round((load1/cpus)*100)/100
  const underPressure=loadRatio>1.7||freeMemGB<1.3
  return {cpus,totalMemGB,freeMemGB,load1,loadRatio,underPressure,cliRecommended,cliHardCap,apiRecommended,apiHardCap}
}

function createServer(run=runCLI,sessions=library(),keys=providers(proxyFetch),{approvalTimeout=300000,batchCooldownMs=2000,trace=()=>{},creds=credentials(null,proxyFetch),workspaces=join(dataDir,'workspaces'),backupDir=dataDir,system=readSystemStats,models=(e,extra)=>listModels(e,undefined,undefined,undefined,undefined,undefined,extra),directLlm=(run===runCLI?runDirectLLM:null),directFetch=proxyFetch,builtinOfficeRenderer=null,appVersion=APP_VERSION,shellVersion=SHELL_VERSION,baseRoot=BASE_ROOT,updatesDir=process.env.FORKLEARN_UPDATES_DIR||'',updateManifestUrls=null,onRestartForUpdate=null,allowLocalZyxfHttp=false}={}) {
  if(process.platform==='darwin') {
    try {
      mkdirSync(workspaces,{recursive:true})
      const wsNoIdx=join(workspaces,'.metadata_never_index')
      if(!existsSync(wsNoIdx)) writeFileSync(wsNoIdx,'')
      if(workspaces.startsWith(dataDir)) {
        const rootNoIdx=join(dataDir,'.metadata_never_index')
        if(!existsSync(rootNoIdx)) writeFileSync(rootNoIdx,'')
      }
    } catch {}
  }
  const busy=new Set(), batchBusy=new Set(), modelCache=new Map(), warmPrefixes=new Map(), mediaCache=new Map()
  const directHistory=new Map(), officeRenderJobs=new Map()
  const approvals=new Map(), allowed=new Map()
  let lastUpdateCheck=null
  const isHotPatched=Boolean(baseRoot&&resolvePath(baseRoot)!==resolvePath(__dirname))
  const resolvedManifestUrls=()=>{
    if(updateManifestUrls) return Array.isArray(updateManifestUrls)?updateManifestUrls:[updateManifestUrls]
    const envUrl=String(process.env.FORKLEARN_UPDATE_URL||'').trim()
    return envUrl?envUrl.split(',').map(s=>s.trim()).filter(Boolean):DEFAULT_MANIFEST_URLS
  }
  const allowLocalUpdateHttp=()=>Boolean(updateManifestUrls||process.env.FORKLEARN_UPDATE_URL)
  const bridgeToken=randomUUID()+'-'+randomUUID()
  let serverRef=null
  const resolveDirectUpstream=eng=>{
    // Validate configured key via creds.forEngine first so unconfigured keys return the standard user message.
    creds.forEngine(eng)
    const plat=eng==='claude'?'anthropic':eng==='dsh'?'deepseek':'openai'
    return creds.bridgeUpstream?.(plat)||null
  }
  const makeBuiltinOfficeHook=()=>{
    if(typeof builtinOfficeRenderer!=='function') return null
    return async(inPath,ext,timeoutMs)=>{
      const port=serverRef?.address?.()?.port
      if(!port) throw Error('本地服务未就绪')
      const token=randomUUID()+'-'+randomUUID()
      const jobUrl=`http://127.0.0.1:${port}/internal/office-render?token=${encodeURIComponent(token)}`
      officeRenderJobs.set(token,{inPath,ext,createdAt:Date.now()})
      try {
        return await builtinOfficeRenderer({jobUrl,inPath,ext,timeoutMs})
      } finally {
        officeRenderJobs.delete(token)
      }
    }
  }
  const resolveEngineKey=eng=>{
    const k=creds.forEngine(eng)
    const port=serverRef?.address?.()?.port
    if(!port) return k
    if(eng==='codex') {
      const customResp=k.base&&!/^https:\/\/api\.openai\.com(?:\/|$)/i.test(k.base)
      if(k.wireFormat==='chat'||k.wireFormat==='anthropic'||customResp) {
        return {...k,base:'http://127.0.0.1:'+port+'/internal/codex-bridge',apiKey:undefined,env:{FORKLEARN_OPENAI_API_KEY:bridgeToken}}
      }
    }
    if(eng==='claude') {
      const customBase=k.base||k.env?.ANTHROPIC_BASE_URL
      const isCustomRelay=customBase&&!/^https:\/\/api\.anthropic\.com(?:\/|$)/i.test(customBase)
      if(k.wireFormat==='chat'||k.wireFormat==='responses'||isCustomRelay) {
        return {...k,base:customBase||'',env:{...k.env,ANTHROPIC_BASE_URL:'http://127.0.0.1:'+port+'/internal/claude-bridge'}}
      }
    }
    return k
  }
  const isPathWithin=(rootDir,candidate)=>{
    if(!rootDir||!candidate||typeof candidate!=='string') return true
    const text=candidate.trim()
    if(!text) return true
    const looksLikePath=/[\\/]|^\.\.?$|\.\.[\\/]|^[a-zA-Z]:/.test(text)
    if(!looksLikePath) return true
    try {
      const base=realpathSync(rootDir)
      const resolved=resolvePath(base,text)
      return resolved===base||resolved.startsWith(base+sep)
    } catch {
      const base=resolvePath(rootDir)
      const resolved=resolvePath(base,text)
      return resolved===base||resolved.startsWith(base+sep)
    }
  }
  const allowStudyTool=(cwd,reqObj)=>{
    if(reqObj.kind!=='read'&&reqObj.kind!=='search') return false
    return isPathWithin(cwd,reqObj.detail||'')
  }
  const loadStagedImages=(tree,names)=>{
    if(!Array.isArray(names)||!names.length) return []
    if(!/^[a-zA-Z0-9-]{1,80}$/.test(tree||'')) throw Error('主题编号无效')
    const baseDir=resolvePath(workspaces,tree)
    const out=[], seen=new Set()
    let totalBytes=0
    for(const rawName of names.slice(0,16)) {
      const name=String(rawName||'').trim()
      if(!name||seen.has(name)) continue
      if(!/^figure-[a-f0-9-]+\.(?:png|jpe?g)$/i.test(name)) throw Error('图片名称无效')
      seen.add(name)
      const fullPath=resolvePath(baseDir,name)
      if(!fullPath.startsWith(baseDir+sep)) throw Error('图片路径无效')
      const st=lstatSync(fullPath)
      if(!st.isFile()||st.size>16*1024*1024) throw Error('暂存图片无效或超过大小上限')
      totalBytes+=st.size
      if(totalBytes>24*1024*1024) throw Error('单次附图总大小超过 24 MB 上限')
      const buf=readFileSync(fullPath)
      const mimeType=/\.jpe?g$/i.test(name)?'image/jpeg':'image/png'
      out.push({name,path:fullPath,mimeType,base64:buf.toString('base64')})
    }
    return out
  }
  const parseImageHeader=hdr=>{
    if(!hdr||typeof hdr!=='string') return []
    const s=hdr.trim()
    if(!s) return []
    if(s.startsWith('[')) {
      const arr=JSON.parse(s)
      if(!Array.isArray(arr)) throw Error('图片参数格式无效')
      return arr
    }
    return s.split(',').map(x=>x.trim()).filter(Boolean)
  }
  const pdfStaticCache=new Map()
  const server=http.createServer(async(req,res)=>{
    // Loopback names only: guards against DNS rebinding. Origin must match the same name.
    const host=['127.0.0.1','localhost'].map(h=>h+':'+req.socket.localPort).find(h=>h===req.headers.host)||'127.0.0.1:'+req.socket.localPort
    function json(code,data) {
      if(res.destroyed) return
      res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'})
      res.end(JSON.stringify(data))
    }
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; font-src 'self' blob: data:; img-src 'self' blob: data: https:; frame-ancestors 'none'; base-uri 'self'; form-action 'none'; object-src 'none'")
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Cache-Control','no-store')
    if(req.headers.host!==host) return json(403,{error:'请使用本机地址'})
    const staticPath=req.method==='GET'&&req.url.startsWith('/?')?'/':req.url
    if(req.method==='GET' && Object.hasOwn(types,staticPath)) {
      const body=readFileSync(join(__dirname,'web',staticPath==='/'?'index.html':staticPath))
      res.writeHead(200,{'Content-Type':types[staticPath]+'; charset=utf-8'})
      return res.end(body)
    }
    if(req.method==='GET' && !req.url.includes('..') && /^\/demo\/[\w.-]+\.(?:pdf|js)$/.test(req.url)){
      try{
        const rel=req.url.slice(1)
        const localFile=join(__dirname,'web',rel)
        const filePath=existsSync(localFile)?localFile:join(baseRoot,'web',rel)
        const body=readFileSync(filePath)
        const ct=req.url.endsWith('.pdf')?'application/pdf':'text/javascript; charset=utf-8'
        res.writeHead(200,{'Content-Type':ct,'Cache-Control':'public, max-age=86400'})
        return res.end(body)
      }catch{return json(404,{})}
    }
    if(req.method==='GET' && !req.url.includes('..') && /^\/pdf\/(?:build\/pdf(?:\.worker\.min)?\.mjs|cmaps\/[\w.-]+\.bcmap|iccs\/[\w.-]+\.icc|standard_fonts\/[\w.-]+\.(?:pfb|ttf)|wasm\/[\w.-]+\.(?:wasm|m?js))$/.test(req.url)){
      try{
        let cached=pdfStaticCache.get(req.url)
        if(!cached){
          const body=readFileSync(join(baseRoot,'node_modules/pdfjs-dist',req.url.slice(5)))
          const ct=req.url.endsWith('.wasm')?'application/wasm':/\.m?js$/.test(req.url)?'text/javascript; charset=utf-8':'application/octet-stream'
          cached={body,ct}
          if(pdfStaticCache.size<96) pdfStaticCache.set(req.url,cached)
        }
        res.writeHead(200,{'Content-Type':cached.ct,'Cache-Control':'public, max-age=86400'})
        return res.end(cached.body)
      }catch{return json(404,{})}
    }
    if(req.method==='GET' && !req.url.includes('..') && /^\/katex\/(?:katex\.min\.css|fonts\/KaTeX_[\w-]+\.woff2)$/.test(req.url)){
      try{
        const body=readFileSync(join(baseRoot,'node_modules/katex/dist',req.url.slice(7)))
        const ct=req.url.endsWith('.css')?'text/css; charset=utf-8':'font/woff2'
        res.writeHead(200,{'Content-Type':ct,'Cache-Control':'public, max-age=86400'})
        return res.end(body)
      }catch{return json(404,{})}
    }
    if(req.method==='GET' && req.url==='/internal/office-render-script.js') {
      res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8'})
      return res.end(OFFICE_RENDER_SCRIPT_JS)
    }
    if(req.method==='GET' && req.url.startsWith('/internal/office-render?')) {
      const u=new URL('http://127.0.0.1'+req.url)
      const tok=u.searchParams.get('token')||''
      const job=officeRenderJobs.get(tok)
      if(!job) return json(404,{error:'渲染任务已过期'})
      res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
      return res.end(buildOfficeRenderPageHtml(tok,job.ext))
    }
    if(req.method==='GET' && req.url.startsWith('/internal/office-render-data?')) {
      const u=new URL('http://127.0.0.1'+req.url)
      const tok=u.searchParams.get('token')||''
      const job=officeRenderJobs.get(tok)
      if(!job||!existsSync(job.inPath)) return json(404,{error:'渲染数据不存在'})
      const buf=readFileSync(job.inPath)
      res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':buf.length})
      return res.end(buf)
    }
    if(req.method!=='POST') return json(404,{})
    if(req.url==='/internal/codex-bridge/responses'||req.url==='/internal/codex-bridge/no-tools/responses') {
      if(req.headers.authorization!=='Bearer '+bridgeToken) return json(401,{error:{message:'Unauthorized'}})
      const up=creds.bridgeUpstream?.('openai')
      if(!up?.key) return json(400,{error:{message:'Bridge upstream key not configured'}})
      const noTools=req.url==='/internal/codex-bridge/no-tools/responses'
      let bridgeRaw=''
      req.setEncoding('utf8')
      for await(const chunk of req) {
        bridgeRaw+=chunk
        if(bridgeRaw.length>16*1024*1024) return json(413,{error:{message:'Body too large'}})
      }
      return await handleCodexBridge(req,res,{upstream:up,rawBody:bridgeRaw,sendFetch:directFetch,trace,noTools})
    }
    if(req.url.startsWith('/internal/claude-bridge/v1/messages/count_tokens')) {
      const up=creds.bridgeUpstream?.('anthropic')
      const authOk=req.headers['x-api-key']===bridgeToken||req.headers.authorization==='Bearer '+bridgeToken||(up?.key&&(req.headers['x-api-key']===up.key||req.headers.authorization==='Bearer '+up.key))
      if(!authOk) return json(401,{error:{message:'Unauthorized'}})
      let bridgeRaw=''
      req.setEncoding('utf8')
      for await(const chunk of req) {
        bridgeRaw+=chunk
        if(bridgeRaw.length>16*1024*1024) return json(413,{error:{message:'Body too large'}})
      }
      return json(200,{input_tokens:Math.max(1,Math.round(bridgeRaw.length/3))})
    }
    if(req.url.startsWith('/internal/claude-bridge/v1/messages')) {
      const up=creds.bridgeUpstream?.('anthropic')
      const authOk=req.headers['x-api-key']===bridgeToken||req.headers.authorization==='Bearer '+bridgeToken||(up?.key&&(req.headers['x-api-key']===up.key||req.headers.authorization==='Bearer '+up.key))
      if(!authOk) return json(401,{error:{message:'Unauthorized'}})
      if(!up?.key) return json(400,{error:{message:'Bridge upstream key not configured'}})
      let bridgeRaw=''
      req.setEncoding('utf8')
      for await(const chunk of req) {
        bridgeRaw+=chunk
        if(bridgeRaw.length>16*1024*1024) return json(413,{error:{message:'Body too large'}})
      }
      return await handleClaudeBridge(req,res,{upstream:up,rawBody:bridgeRaw,sendFetch:directFetch,trace})
    }
    const engine=req.headers['x-forklearn-agent']
    if(req.headers.origin!=='http://'+host||(!Object.hasOwn(agents,engine)&&engine!=='api')) return json(403,{error:'请刷新 ForkLearn 页面'})
    let raw=''
    try {
      if(req.url==='/api/material'){
        const tree=req.headers['x-forklearn-tree'],docId=req.headers['x-forklearn-doc'],ext=(req.headers['x-forklearn-ext']||'bin').toLowerCase()
        if(!/^[a-zA-Z0-9-]{1,80}$/.test(tree||'')||!/^[a-zA-Z0-9-]{1,80}$/.test(docId||'')||!/^[a-z0-9]{1,10}$/.test(ext))
          return json(400,{error:'资料暂存参数无效'})
        const fsSync=require('node:fs')
        const fsp=require('node:fs/promises')
        const dir=join(workspaces,tree,'materials')
        await fsp.mkdir(dir,{recursive:true,mode:0o700})
        const relPath='materials/doc-'+docId+'.'+ext
        const dest=join(workspaces,tree,relPath)
        const tmp=dest+'.'+randomUUID().slice(0,8)+'.tmp'
        const ws=fsSync.createWriteStream(tmp,{mode:0o600})
        let total=0,tooBig=false
        try {
          for await(const chunk of req){
            total+=chunk.length
            if(total>268435456){tooBig=true;break}
            if(!ws.write(chunk)) await new Promise(ok=>ws.once('drain',ok))
          }
          await new Promise((ok,bad)=>{ws.on('error',bad);ws.end(ok)})
          if(tooBig){
            await fsp.rm(tmp,{force:true}).catch(()=>{})
            return json(413,{error:'暂存文件超过 256 MB 上限'})
          }
          await fsp.rename(tmp,dest)
          return json(200,{relPath})
        } catch(writeErr) {
          ws.destroy()
          await fsp.rm(tmp,{force:true}).catch(()=>{})
          throw writeErr
        }
      }
      if(req.url==='/api/workspace-clean'){
        const tree=req.headers['x-forklearn-tree']
        if(!/^[a-zA-Z0-9-]{1,80}$/.test(tree||'')) return json(400,{error:'主题编号无效'})
        const target=resolvePath(workspaces,tree)
        const root=resolvePath(workspaces)
        if(!target.startsWith(root+sep)) return json(400,{error:'主题目录无效'})
        rmSync(target,{recursive:true,force:true})
        return json(200,{ok:true})
      }
      if(req.url==='/api/convert-office'){
        const ext=String(req.headers['x-forklearn-ext']||'').replace(/^\./,'').toLowerCase()
        if(!OFFICE_EXTS.has(ext)) return json(400,{error:'不支持的 Office 文档格式'})
        const chunks=[]
        let size=0
        for await(const chunk of req){
          if((size+=chunk.length)>128*1024*1024) return json(413,{error:'文档超过 128 MB 上限'})
          chunks.push(chunk)
        }
        try{
          const builtinHook=makeBuiltinOfficeHook()
          const forceBuiltin=req.headers['x-forklearn-force-builtin']==='1'&&!!builtinHook
          const out=await convertOfficeBufferToPdf(Buffer.concat(chunks),ext,{dataDir,builtinRenderer:builtinHook,forceBuiltin})
          res.writeHead(200,{
            'Content-Type':'application/pdf',
            'Content-Length':out.pdf.length,
            'X-ForkLearn-Office-Engine':out.engine,
            'X-ForkLearn-Office-Cached':out.cached?'1':'0',
            'Cache-Control':'no-store'
          })
          return res.end(out.pdf)
        }catch(err){
          const status=err?.code==='NO_OFFICE_ENGINE'?503:(err?.code==='ENCRYPTED_FILE'?422:500)
          return json(status,{error:err.message,code:err?.code||'CONVERT_FAILED',engine:detectOfficeEngine(dataDir,{hasBuiltin:typeof builtinOfficeRenderer==='function'})})
        }
      }
      if(req.url==='/api/office-engine'){
        return json(200,detectOfficeEngine(dataDir,{hasBuiltin:typeof builtinOfficeRenderer==='function'}))
      }
      if(req.url==='/api/office-engine/install'){
        try{
          return json(200,await installOfficeEngine(dataDir))
        }catch(err){
          return json(500,{ok:false,error:err.message,engine:detectOfficeEngine(dataDir)})
        }
      }
      if(req.url==='/api/ocr'||req.url==='/api/figure'){
        const {readPng,recognize}=require('./ocr')
        if(req.url==='/api/ocr') {
          const png=await readPng(req)
          return json(200,await recognize(png))
        }
        const ct=String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase()
        if(ct!=='image/png'&&ct!=='image/jpeg') return json(400,{error:'仅支持 PNG 或 JPEG 图片'})
        const tree=req.headers['x-forklearn-tree']
        if(!/^[a-zA-Z0-9-]{1,80}$/.test(tree||''))return json(400,{error:'主题编号无效'})
        const chunks=[]
        let size=0
        for await(const chunk of req){
          if((size+=chunk.length)>16*1024*1024) return json(413,{error:'图片过大'})
          chunks.push(chunk)
        }
        const imgBuf=Buffer.concat(chunks)
        const isPng=imgBuf.length>=8&&imgBuf[0]===0x89&&imgBuf[1]===0x50&&imgBuf[2]===0x4E&&imgBuf[3]===0x47
        const isJpg=imgBuf.length>=3&&imgBuf[0]===0xFF&&imgBuf[1]===0xD8&&imgBuf[2]===0xFF
        if((ct==='image/png'&&!isPng)||(ct==='image/jpeg'&&!isJpg)) return json(400,{error:'图片格式与内容不符'})
        const dir=join(workspaces,tree),ext=ct==='image/jpeg'?'jpg':'png',name='figure-'+randomUUID()+'.'+ext
        const fs=require('node:fs/promises')
        await fs.mkdir(dir,{recursive:true,mode:0o700})
        if(!(await fs.lstat(dir)).isDirectory())throw Error('工作目录无效')
        await fs.writeFile(join(dir,name),imgBuf,{flag:'wx',mode:0o600})
        return json(200,{name,mimeType:ct})
      }
      // Model requests leave a trace of their steps (no content), so a hang shows where it stopped.
      const traced=req.url==='/api/ask'||req.url==='/api/batch'
      const rid=traced?randomUUID().slice(0,8):'', t0=Date.now()
      if(traced) {
        trace('recv',{rid,route:req.url.slice(5),engine,auth:req.headers['x-forklearn-auth'],stream:req.headers['x-forklearn-stream']})
        res.on('close',()=>trace(res.writableEnded?'end':'aborted',{rid,status:res.statusCode,ms:Date.now()-t0}))
      }
      req.setEncoding('utf8')
      const limit=req.url==='/api/batch'?67108864:req.url==='/api/backup/save'?50331648:req.url==='/api/ask'?786432:32000
      for await(const chunk of req) {
        raw+=chunk
        if(raw.length>limit) return json(413,{error:'内容太长，请缩短选段'})
      }
      if(traced) trace('body',{rid,chars:raw.length,ms:Date.now()-t0})
      if(req.url==='/api/client-log') {
        try {
          const payload=JSON.parse(raw||'{}')
          const level=String(payload.level||'warn').slice(0,16)
          const event=String(payload.event||'client').slice(0,48)
          const count=Number.isFinite(Number(payload.count))?Number(payload.count):undefined
          const detail=String(payload.detail||'').slice(0,300)
          trace('client_'+level,{event,...(count!==undefined?{count}:{}),...(detail?{detail}:{})})
        } catch {}
        return json(200,{ok:true})
      }
      if(req.url==='/api/media-search') {
        let query=''
        try { query=String(JSON.parse(raw||'{}').query||'').trim().slice(0,120) } catch {}
        if(!query) return json(400,{ok:false,error:'缺少图片关键词'})
        const cacheKey=query.toLowerCase()
        if(mediaCache.has(cacheKey)) return json(200,mediaCache.get(cacheKey))
        try {
          const apiUrl='https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=6&prop=imageinfo&iiprop=url|mime|extmetadata&iiurlwidth=640&gsrsearch='+encodeURIComponent(query)
          const r1=await fetch(apiUrl,{signal:AbortSignal.timeout(5500),headers:{'User-Agent':'ForkLearn/1.0 (Educational Study Reader)'}})
          if(!r1.ok) throw Error('Wikimedia HTTP '+r1.status)
          const j1=await r1.json()
          const pages=Object.values(j1?.query?.pages||{})
          pages.sort((a,b)=>(a.index??99)-(b.index??99))
          const allowedMimes=new Set(['image/jpeg','image/png','image/webp','image/svg+xml'])
          let picked=null
          for(const pg of pages) {
            const ii=pg?.imageinfo?.[0]
            if(!ii||!allowedMimes.has(String(ii.mime||'').toLowerCase())) continue
            const thumb=String(ii.thumburl||ii.url||'')
            if(!thumb) continue
            try {
              const tu=new URL(thumb)
              if(tu.protocol!=='https:'||tu.hostname.toLowerCase()!=='upload.wikimedia.org') continue
              picked={
                ok:true,
                url:String(ii.url||thumb),
                thumbUrl:thumb,
                title:String(pg.title||'').replace(/^File:/i,'').replace(/\.[^.]+$/,''),
                attribution:String(ii.extmetadata?.LicenseShortName?.value||'Wikimedia Commons').replace(/<[^>]+>/g,'').trim().slice(0,60)
              }
              break
            } catch {}
          }
          const out=picked||{ok:false,error:'未找到匹配的教学图片'}
          if(mediaCache.size>=200) mediaCache.delete(mediaCache.keys().next().value)
          mediaCache.set(cacheKey,out)
          return json(200,out)
        } catch(err) {
          return json(200,{ok:false,error:err?.message||'联网查图暂不可用'})
        }
      }
      if(req.url==='/api/video') {
        const {url:rawUrl}=JSON.parse(raw||'{}')
        if(typeof rawUrl!=='string'||!rawUrl.trim()) return json(400,{error:'请填写视频链接'})
        let u
        try {u=new URL(rawUrl.trim())} catch {return json(400,{error:'视频链接格式无效'})}
        if(u.protocol!=='https:'||u.username||u.password) return json(400,{error:'请使用 https:// 视频链接'})
        const hostName=u.hostname.toLowerCase()
        if(hostName==='b23.tv') {
          const r0=await fetch(u.href,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(5000),headers:{'User-Agent':'Mozilla/5.0'}})
          const loc=r0.headers.get('location')||''
          try {
            const next=new URL(loc,u.href)
            if(next.protocol==='https:'&&/(?:^|\.)bilibili\.com$/i.test(next.hostname)) u=next
          } catch {}
        }
        if(/(?:^|\.)bilibili\.com$/i.test(u.hostname)) {
          const bvid=(u.pathname.match(/\b(BV[0-9A-Za-z]{10})\b/)||[])[1]
          if(!bvid) return json(400,{error:'未在链接中识别到 B 站 BV 号（形如 https://www.bilibili.com/video/BV...）'})
          const pNum=Math.max(0,parseInt(u.searchParams.get('p')||'0',10)||0)
          const canonicalUrl='https://www.bilibili.com/video/'+bvid+(pNum>1?'?p='+pNum:'')
          const apiUrl='https://api.bilibili.com/x/web-interface/view?bvid='+encodeURIComponent(bvid)
          const r1=await fetch(apiUrl,{signal:AbortSignal.timeout(6000),headers:{'User-Agent':'Mozilla/5.0'}})
          const j1=await r1.json()
          if(j1.code!==0||!j1.data) return json(200,{ok:false,bvid,canonicalUrl,error:j1.message||'无法拉取视频信息'})
          const d=j1.data
          const parts=Array.isArray(d.pages)?d.pages.map(p=>({page:p.page,title:p.part||'',duration:p.duration||0})):[]
          let subtitleText=''
          const subEntry=(d.subtitle?.list||[]).find(s=>typeof s?.subtitle_url==='string'&&s.subtitle_url.trim())
          if(subEntry) {
            try {
              const su=new URL(subEntry.subtitle_url.startsWith('//')?'https:'+subEntry.subtitle_url:subEntry.subtitle_url)
              if(su.protocol==='https:'&&/(?:^|\.)(?:hdslb|bilibili)\.com$/i.test(su.hostname)) {
                const sr=await fetch(su.href,{signal:AbortSignal.timeout(5000)})
                if(sr.ok) subtitleText=await sr.text()
              }
            } catch {}
          }
          return json(200,{ok:true,bvid,canonicalUrl,title:d.title||bvid,desc:d.desc||'',duration:d.duration||0,parts,subtitleText})
        }
        return json(200,{ok:false,canonicalUrl:u.href,title:'',desc:'',duration:0,parts:[],subtitleText:''})
      }
      if(engine==='api'&&req.url==='/api/zyxf/resolve') {
        const body=JSON.parse(raw||'{}')
        try {
          const info=await resolveZyxfImport(body,{
            fetchImpl:directFetch,
            allowLocalHttp:allowLocalZyxfHttp,
            recursive:Boolean(body?.recursive)
          })
          return json(200,info)
        } catch(err) {
          return json(err?.status||400,{ok:false,error:err?.message||'解析资料链接失败'})
        }
      }
      if(engine==='api'&&req.url==='/api/zyxf/fetch') {
        const body=JSON.parse(raw||'{}')
        try {
          const out=await fetchZyxfFile(body,{fetchImpl:directFetch,allowLocalHttp:allowLocalZyxfHttp})
          res.writeHead(200,{
            'Content-Type':out.contentType||'application/octet-stream',
            'Content-Length':out.buffer.length,
            'X-ForkLearn-Filename':encodeURIComponent(out.name),
            'X-ForkLearn-Ext':out.ext,
            'X-ForkLearn-Orig-Ext':out.origExt,
            'X-ForkLearn-Converted-Pdf':out.usedShadowPdf?'1':'0',
            'Cache-Control':'no-store'
          })
          return res.end(out.buffer)
        } catch(err) {
          return json(err?.status||502,{ok:false,error:err?.message||'下载远端资料失败'})
        }
      }
      if(req.url==='/api/permission') {
        const [id,decision]=raw.split('\n')
        const wait=approvals.get(id)
        if(!wait||!['allow','allow_session','deny'].includes(decision)) return json(404,{error:'这次审批已结束'})
        wait.settle(decision)
        return json(200,{ok:true})
      }
      if(engine==='api'&&req.url==='/api/backup/save') {
        return json(200,saveBackupSnapshot(backupDir,raw))
      }
      if(engine==='api'&&req.url==='/api/backup/list') {
        return json(200,{backups:listBackupSnapshots(backupDir)})
      }
      if(engine==='api'&&req.url==='/api/backup/restore') {
        const {id}=JSON.parse(raw||'{}')
        return json(200,{snapshot:readBackupSnapshot(backupDir,id)})
      }
      if(engine==='api'&&req.url==='/api/diagnostics') {
        let clientInfo=null
        try { clientInfo=raw?JSON.parse(raw):null } catch {}
        return json(200,buildSanitizedDiagnostics({
          dataDir:backupDir,
          appVersion,
          officeEngine:detectOfficeEngine(dataDir,{hasBuiltin:typeof builtinOfficeRenderer==='function'}),
          systemCaps:computeConcurrencyCaps(system()),
          credStatus:creds.status(),
          clientInfo
        }))
      }
      if(engine==='api'&&req.url==='/api/update/status') {
        const st=updatesDir?readUpdateState(updatesDir):null
        return json(200,{
          ok:true,
          version:appVersion,
          shellVersion,
          isHotPatched,
          canHotUpdate:Boolean(updatesDir),
          canRestart:typeof onRestartForUpdate==='function',
          pendingVersion:st?.pendingVersion||''
        })
      }
      if(engine==='api'&&req.url==='/api/update/check') {
        const resObj=await checkForHotUpdate({
          currentVersion:appVersion,
          shellVersion,
          updatesDir,
          manifestUrls:resolvedManifestUrls(),
          fetchImpl:directFetch,
          allowLocalHttp:allowLocalUpdateHttp()
        })
        lastUpdateCheck=resObj
        return json(200,{
          ok:true,
          available:resObj.available,
          mode:resObj.mode,
          currentVersion:resObj.currentVersion,
          shellVersion:resObj.shellVersion,
          latestVersion:resObj.latestVersion,
          notes:resObj.notes,
          publishedAt:resObj.publishedAt,
          size:resObj.size||0,
          reason:resObj.reason||'',
          fullDownloadUrl:resObj.fullDownloadUrl,
          canHotUpdate:Boolean(updatesDir)
        })
      }
      if(engine==='api'&&req.url==='/api/update/apply') {
        if(!updatesDir) return json(400,{error:'当前运行模式不支持内置增量更新，请前往官网下载桌面版'})
        let bodyObj={}
        try{bodyObj=raw?JSON.parse(raw):{}}catch{}
        const checkObj=(lastUpdateCheck?.available&&lastUpdateCheck.mode==='hot')
          ?lastUpdateCheck
          :await checkForHotUpdate({
            currentVersion:appVersion,
            shellVersion,
            updatesDir,
            manifestUrls:resolvedManifestUrls(),
            fetchImpl:directFetch,
            allowLocalHttp:allowLocalUpdateHttp()
          })
        if(!checkObj.available||checkObj.mode!=='hot') {
          return json(400,{error:checkObj.reason||'当前暂无可安装的增量更新'})
        }
        const installed=await downloadAndInstallHotUpdate({
          checkResult:checkObj,
          updatesDir,
          shellVersion,
          fetchImpl:directFetch,
          allowLocalHttp:allowLocalUpdateHttp()
        })
        const shouldRestart=bodyObj.restart!==false&&typeof onRestartForUpdate==='function'
        json(200,{ok:true,version:installed.version,fileCount:installed.fileCount,size:installed.size,restarting:shouldRestart})
        if(shouldRestart) setTimeout(()=>{try{onRestartForUpdate(installed.version)}catch{}},300)
        return
      }
      if(engine==='api'&&req.url==='/api/harness') {
        return json(200,{
          platform:process.platform,
          deepseek:detectDeepSeekHarness(),
          localCLI:detectLocalCLI(),
          installed:{claude:!!binary('claude'),codex:!!binary('codex'),agy:!!binary('agy'),dsh:!!binary('dsh')}
        })
      }
      if(engine==='api'&&req.url==='/api/install-cli') {
        const {target}=JSON.parse(raw||'{}')
        const out=await installAgentCLI(target)
        modelCache.clear()
        const st=await check(target).catch(()=>'login')
        return json(200,{...out,status:st,installed:{claude:!!binary('claude'),codex:!!binary('codex'),agy:!!binary('agy'),dsh:!!binary('dsh')}})
      }
      if(engine==='api'&&req.url==='/api/keys') {
        if(!raw) return json(200,{keys:creds.status()})
        const {platform,config,action}=JSON.parse(raw)
        // "discover" lists models for a key in the form; "refresh" saves the list for the stored key.
        if(action==='discover') return json(200,{models:await creds.discover(platform,config||{})})
        if(action==='verify_vision') return json(200,await creds.verifyVision(platform,config||{}))
        if(action==='refresh') {
          const models=await creds.discover(platform)
          modelCache.clear()
          return json(200,{keys:creds.setModels(platform,models),models})
        }
        const status=creds.configure(platform,config)
        modelCache.clear()
        return json(200,{keys:status})
      }
      // "key" runs the platform agent with a ForkLearn-held API key instead of the user's sign-in.
      const auth=req.headers['x-forklearn-auth']==='key'?'key':'account'
      if(engine==='api') {
        if(req.url==='/api/status') return json(200,{config:keys.status()})
        if(req.url==='/api/config') {
          const parsed=raw?JSON.parse(raw):null
          if(parsed&&parsed.action==='discover') {
            return json(200,{models:await keys.discover(parsed.config||{})})
          }
          if(parsed&&parsed.action==='verify_vision') {
            return json(200,await keys.verifyVision(parsed.config||{}))
          }
          const cfg=keys.configure(parsed)
          return json(200,{config:cfg})
        }
        if(req.url==='/api/system') {
          return json(200,computeConcurrencyCaps(system()))
        }
        if(req.url==='/api/batch') {
        const payload=JSON.parse(raw||'{}')
        const items=Array.isArray(payload.items)?payload.items:[]
        if(!items.length||items.length>600) return json(400,{error:'批量任务数量须在 1–600 之间'})
        const isCliBatch=items.some(it=>it?.agent&&it.agent!=='api'&&!(directLlm&&it.auth==='key'&&(!it.mode||it.mode==='chat')))
        const initCaps=computeConcurrencyCaps(system())
        const hardCap=isCliBatch?initCaps.cliHardCap:initCaps.apiHardCap
        const autoRec=isCliBatch?initCaps.cliRecommended:initCaps.apiRecommended
        const isAuto=payload.auto===true||payload.concurrency==='auto'||!Number.isFinite(Number(payload.concurrency))
        const requested=isAuto?hardCap:Math.max(1,Math.min(hardCap,Math.round(Number(payload.concurrency))))
        const maxWorkers=Math.max(1,Math.min(hardCap,requested))
        res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8'})
        req.socket?.setNoDelay?.(true)
        const emit=event=>{if(!res.destroyed&&!res.writableEnded) res.write(JSON.stringify(event)+'\n')}
        const controller=new AbortController()
        res.on('close',()=>{if(!res.writableEnded) controller.abort()})
        const nonRetryableRe=/(?:401|403|invalid[_\s-]?api[_\s-]?key|API Key 无效|没有权限|没有访问权限|未配置 API Key|还没有为 .* 配置 API Key|助手未登录|登录授权失效|没有找到对应的本机助手|批量项参数无效|模型或思考强度无效|不支持 API Key|工具操作需要授权|工具操作未获授权)/i
        const throttleRe=/(?:429|rate[_\s-]?limit|too many requests|overloaded|502|503|504|529|ETIMEDOUT|timeout|temporarily unavailable|等待超时|频率受限|额度或频率受限)/i
        // Hardware + AI-Rate AIMD adaptive concurrency governor + Prefix-Affinity Warm-Start Scheduling:
        // - Shares KV prefix cache across same-chapter/same-course siblings by holding duplicates ONLY until
        //   the first item of that prefix finishes prefill (first-token or <=4.5s), while running distinct prefixes in parallel!
        // - Automatically retries all non-auth runtime glitches up to 3 times; halves concurrency on 429/overload/timeout.
        const now0=Date.now()
        for(const [pk,ts] of warmPrefixes.entries()) if(now0-ts>300000) warmPrefixes.delete(pk)
        const prefixKeyOf=p=>typeof p==='string'&&p.length>=2400?createHash('sha1').update(p.slice(0,2048)).digest('hex').slice(0,12):''
        const queue=items.map(item=>({item,attempt:0,prefixKey:prefixKeyOf(item?.prompt)}))
        const prefixWarming=new Map() // prefixKey -> deadlineMs
        const warmHoldMs=Math.min(7000,Math.max(80,batchCooldownMs*3))
        let effectiveLimit=Math.min(isAuto?autoRec:maxWorkers,items.length)
        if(isCliBatch&&initCaps.underPressure&&effectiveLimit>2) effectiveLimit=Math.max(2,Math.min(3,Math.floor(effectiveLimit/3)))
        let inFlight=0, cleanStreak=0, cooldownUntil=0, launched=0, wakeTimer=null, finished=false
        const maxRetries=3
        const staggerMs=(batchCooldownMs>=500&&isCliBatch)?90:(maxWorkers>12?20:0)
        emit({type:'throttle',direction:'init',effectiveLimit,maxWorkers,hardCap,auto:isAuto,cpus:initCaps.cpus,totalMemGB:initCaps.totalMemGB})
        let settleAll
        const allDone=new Promise(ok=>{settleAll=ok})
        const finishIfReady=()=>{
          if(finished) return
          if(controller.signal.aborted||(queue.length===0&&inFlight===0)){
            finished=true
            clearTimeout(wakeTimer)
            settleAll()
          }
        }
        const schedulePump=(delayMs)=>{
          if(finished||controller.signal.aborted) return
          clearTimeout(wakeTimer)
          wakeTimer=setTimeout(pump,Math.max(10,delayMs))
        }
        const markPrefixWarm=(pk)=>{
          if(!pk) return
          warmPrefixes.set(pk,Date.now())
          if(prefixWarming.has(pk)){
            prefixWarming.delete(pk)
            if(!finished&&queue.length>0) schedulePump(10)
          }
        }
        const runEntry=async(entry)=>{
          const {item,attempt,prefixKey}=entry
          const id=String(item?.id||'')
          const eng=item?.agent
          const prompt=typeof item?.prompt==='string'?item.prompt:''
          if(!id||(!Object.hasOwn(agents,eng)&&eng!=='api')||!prompt.trim()||prompt.length>786432){
            markPrefixWarm(prefixKey)
            emit({id,type:'error',error:'批量项参数无效'});return 'fatal'
          }
          const itemAuth=item.auth==='key'?'key':'account'
          const itemMode=item.mode||'chat'
          if(!['chat','read','ask','auto','all'].includes(itemMode)){
            markPrefixWarm(prefixKey)
            emit({id,type:'error',error:'批量项模式无效'});return 'fatal'
          }
          const itemModel=item.model, itemEffort=item.effort
          if(itemModel&&!/^[\w.:/@+\-[\]",]{1,160}$/.test(itemModel)||itemEffort&&!/^(none|off|low|medium|high|xhigh|max)$/.test(itemEffort)){
            markPrefixWarm(prefixKey)
            emit({id,type:'error',error:'模型或思考强度无效'});return 'fatal'
          }
          const tune={...(itemModel?{model:itemModel}:{}),...(itemEffort?{effort:itemEffort}:{})}
          if(itemAuth==='key'){
            if(!['codex','claude','dsh'].includes(eng)){markPrefixWarm(prefixKey);emit({id,type:'error',error:'该助手不支持 API Key'});return 'fatal'}
            try{tune.key=resolveEngineKey(eng)}catch(err){markPrefixWarm(prefixKey);emit({id,type:'error',error:err.message});return 'fatal'}
          }
          const validTree=/^[a-zA-Z0-9-]{1,80}$/.test(item.tree||'')?item.tree:''
          let cwd, stagedImages=[]
          if(Array.isArray(item.images)&&item.images.length){
            try{stagedImages=loadStagedImages(validTree,item.images)}catch(err){markPrefixWarm(prefixKey);emit({id,type:'error',error:err.message});return 'fatal'}
          }
          if(itemMode!=='chat'){
            if(eng==='api'){markPrefixWarm(prefixKey);emit({id,type:'error',error:'直连 API 不支持工具模式'});return 'fatal'}
            if(!validTree){markPrefixWarm(prefixKey);emit({id,type:'error',error:'缺少会话树编号'});return 'fatal'}
            cwd=join(workspaces,validTree)
            mkdirSync(cwd,{recursive:true,mode:0o700})
          }
          const studyTools=!!item.studyTools
          const slot=Symbol()
          batchBusy.add(slot)
          emit({id,type:'start',attempt})
          let lastProg=0, deltaBuf='', firstTokenSeen=false
          const minGap=effectiveLimit>=4?240:120
          const flushProg=(p={})=>{
            const payloadProg={...p}
            if(deltaBuf){payloadProg.delta=deltaBuf;deltaBuf=''}
            lastProg=Date.now()
            emit({id,type:'progress',...payloadProg})
          }
          const onProgress=p=>{
            if(!firstTokenSeen&&((p?.tokens||0)>0||(p?.thinkTokens||0)>0||(p?.chars||0)>0||p?.delta)){
              firstTokenSeen=true
              markPrefixWarm(prefixKey)
            }
            if(typeof p?.delta==='string'&&p.delta) deltaBuf+=p.delta
            if(p?.reset){deltaBuf='';flushProg(p);return}
            const now=Date.now()
            if(now-lastProg>=minGap) flushProg(p)
          }
          try{
            if(controller.signal.aborted) throw Error('已停止')
            let data
            if(eng==='api'){
              data=await keys.ask(prompt,undefined,controller.signal,onProgress,stagedImages)
            }else if(directLlm&&itemAuth==='key'&&itemMode==='chat'){
              const upstream=resolveDirectUpstream(eng)
              const reqTimeout=Number(item.timeoutMs)
              const itemTimeoutMs=Number.isFinite(reqTimeout)&&reqTimeout>=30000
                ?Math.min(360000,Math.round(reqTimeout))
                :((itemEffort==='off'||itemEffort==='none')?90000:(itemEffort==='low'?120000:300000))
              data=await directLlm({
                upstream,prompt,engine:eng,model:itemModel,effort:itemEffort,
                images:stagedImages,signal:controller.signal,timeoutMs:itemTimeoutMs,
                onProgress,trace,sendFetch:directFetch
              })
            }else{
              const effectiveMode=studyTools&&itemMode==='all'?'read':itemMode
              const approve=effectiveMode!=='chat'?(reqObj=>{
                if(studyTools) return allowStudyTool(cwd,reqObj)?'allow':'deny'
                return effectiveMode==='all'?'allow':'deny'
              }):undefined
              const reqTimeout=Number(item.timeoutMs)
              const itemTimeoutMs=Number.isFinite(reqTimeout)&&reqTimeout>=30000
                ?Math.min(360000,Math.round(reqTimeout))
                :((itemEffort==='off'||itemEffort==='none')?75000:(itemEffort==='low'?90000:360000))
              data=await run(eng,prompt,undefined,controller.signal,undefined,{
                ...tune,timeout:itemTimeoutMs,ephemeral:true,...(validTree?{tree:validTree}:{}),
                ...(stagedImages.length?{images:stagedImages}:{}),onProgress,
                ...(effectiveMode!=='chat'?{mode:effectiveMode,cwd,approve,onEvent:()=>{},...(studyTools?{allowedTools:'Read,Grep,Glob'}:{})}:{})
              })
            }
            markPrefixWarm(prefixKey)
            emit({id,type:'done',...data})
            return 'ok'
          }catch(err){
            markPrefixWarm(prefixKey)
            const msg=String(err?.message||err)
            if(!controller.signal.aborted&&!err?.code&&!nonRetryableRe.test(msg)){
              return {transient:true,shouldThrottle:throttleRe.test(msg),id,msg}
            }
            emit({id,type:'error',error:err?.code?'本地文件或助手不可用，请重试':msg})
            return 'fatal'
          }finally{batchBusy.delete(slot)}
        }
        const pump=()=>{
          if(finished) return
          if(controller.signal.aborted){finishIfReady();return}
          const now=Date.now()
          if(cooldownUntil>now){schedulePump(cooldownUntil-now);return}
          const activeLimit=busy.size>0?Math.min(effectiveLimit,Math.max(2,Math.floor(effectiveLimit/2)),4):effectiveLimit
          while(!controller.signal.aborted&&queue.length>0&&inFlight<activeLimit){
            // Live hardware pressure guard before spawning another heavy CLI child process
            if(isCliBatch&&inFlight>=2){
              const liveCaps=computeConcurrencyCaps(system())
              if(liveCaps.underPressure){
                const prev=effectiveLimit
                effectiveLimit=Math.max(2,Math.min(effectiveLimit,Math.floor(effectiveLimit*0.7)))
                if(effectiveLimit<prev){
                  emit({type:'throttle',direction:'down',prevLimit:prev,effectiveLimit,maxWorkers,reason:'电脑负载较高，自动降载防卡顿'})
                }
                if(inFlight>=effectiveLimit){schedulePump(Math.max(200,Math.min(800,batchCooldownMs)));break}
              }
            }
            if(staggerMs&&launched>0){
              const gap=cooldownUntil-Date.now()
              if(gap>0){schedulePump(gap);break}
              cooldownUntil=Date.now()+staggerMs
            }
            // Pick first queued item whose prefix isn't actively cold-warming so sibling tasks share KV cache
            const tNow=Date.now()
            let pickIdx=-1, earliestWarmUntil=Infinity
            for(let qi=0;qi<queue.length;qi++){
              const pk=queue[qi].prefixKey
              const until=pk?prefixWarming.get(pk):0
              if(!until||until<=tNow){
                if(until&&until<=tNow) prefixWarming.delete(pk)
                pickIdx=qi;break
              }
              if(until<earliestWarmUntil) earliestWarmUntil=until
            }
            if(pickIdx<0){
              schedulePump(Math.max(25,earliestWarmUntil-tNow))
              break
            }
            const [entry]=queue.splice(pickIdx,1)
            if(entry.prefixKey&&!warmPrefixes.has(entry.prefixKey)&&queue.some(q=>q.prefixKey===entry.prefixKey)){
              prefixWarming.set(entry.prefixKey,Date.now()+warmHoldMs)
            }
            inFlight++
            launched++
            runEntry(entry).then(outcome=>{
              inFlight--
              if(outcome==='ok'){
                cleanStreak++
                if(effectiveLimit<maxWorkers&&cleanStreak>=2){
                  const liveCaps=computeConcurrencyCaps(system())
                  if(!isCliBatch||(!liveCaps.underPressure&&liveCaps.loadRatio<1.45)){
                    cleanStreak=0
                    const prev=effectiveLimit
                    effectiveLimit=Math.min(maxWorkers,effectiveLimit+2)
                    if(effectiveLimit>prev) emit({type:'throttle',direction:'up',prevLimit:prev,effectiveLimit,maxWorkers})
                  }
                }
              }else if(outcome&&outcome.transient){
                cleanStreak=0
                const prev=effectiveLimit
                if(outcome.shouldThrottle) effectiveLimit=Math.max(1,Math.floor(effectiveLimit/2))
                const baseWait=outcome.shouldThrottle?batchCooldownMs:Math.min(900,Math.max(250,Math.round(batchCooldownMs*0.45)))
                const pauseMs=Math.round(baseWait*(1+entry.attempt*0.6+Math.random()*0.4))
                if(outcome.shouldThrottle) cooldownUntil=Math.max(cooldownUntil,Date.now()+pauseMs)
                if(entry.attempt<maxRetries){
                  queue.push({item:entry.item,attempt:entry.attempt+1,prefixKey:entry.prefixKey})
                  emit({type:'throttle',direction:outcome.shouldThrottle?'down':'retry',prevLimit:prev,effectiveLimit,maxWorkers,retryingId:outcome.id,attempt:entry.attempt+1,reason:outcome.msg.slice(0,80)})
                }else{
                  emit({id:outcome.id,type:'error',error:outcome.msg})
                }
              }
              if(!controller.signal.aborted&&queue.length>0&&busy.size>0&&inFlight<effectiveLimit){
            schedulePump(450)
          }
          finishIfReady()
              if(!finished) schedulePump(Math.max(10,cooldownUntil-Date.now()))
            })
            if(staggerMs&&launched<maxWorkers&&queue.length>0&&inFlight<effectiveLimit){
              schedulePump(staggerMs)
              break
            }
          }
          if(!controller.signal.aborted&&queue.length>0&&busy.size>0&&inFlight<effectiveLimit){
            schedulePump(450)
          }
          finishIfReady()
        }
        controller.signal.addEventListener('abort',finishIfReady)
        pump()
        await allDone
        if(!res.destroyed&&!res.writableEnded) res.end()
        return
      }
      if(req.url!=='/api/ask') return json(404,{})
      }
      if(req.url==='/api/status') return json(200,{status:await check(engine)})
      if(req.url==='/api/models') {
        const slot=engine+'@'+auth
        const hit=modelCache.get(slot)
        if(hit&&Date.now()-hit.at<3600000&&raw!=='refresh') return json(200,{models:hit.models})
        let list
        // A compatible endpoint behind Claude Code serves the model IDs the user entered.
        // A compatible endpoint or relay serves the model IDs the user entered.
        if(auth==='key'&&creds.models(engine)?.length) list=creds.models(engine).map(id=>({id,name:id,efforts:[]}))
        else list=await models(engine,auth==='key'?creds.forEngine(engine).env:undefined)
        modelCache.set(slot,{at:Date.now(),models:list})
        return json(200,{models:list})
      }
      if(req.url==='/api/login') {const r=await login(engine);return json(200,r||{started:true})}
      if(req.url==='/api/list') return json(200,await sessions.list(engine,Math.max(0,parseInt(raw,10)||0)))
      if(req.url==='/api/read') {
        const [key,version]=raw.split('\n')
        if(!/^[a-f0-9]{64}$/.test(key)) return json(400,{error:'无效会话'})
        return json(200,await sessions.get(engine,key,version))
      }
      if(req.url!=='/api/ask') return json(404,{})
      if(!raw.trim()||!req.headers['content-type']?.startsWith('text/plain')) return json(400,{error:'问题应为纯文本'})
      const key=req.headers['x-forklearn-thread']
      const source=req.headers['x-forklearn-source']
      const mode=req.headers['x-forklearn-mode']||'chat'
      const model=req.headers['x-forklearn-model'], effort=req.headers['x-forklearn-effort']
      if(model&&!/^[\w.:/@+\-[\]",]{1,160}$/.test(model)||effort&&!/^(none|off|low|medium|high|xhigh|max)$/.test(effort)) return json(400,{error:'模型或思考强度无效'})
      const tune={...(model?{model}:{}),...(effort?{effort}:{})}
      if(auth==='key') {
        if(source||!['codex','claude','dsh'].includes(engine)) return json(400,{error:'这个来源不能使用 API Key'})
        try {tune.key=resolveEngineKey(engine)} catch(err) {return json(400,{error:err.message})}
      }
      if(source && (key||engine==='api'||!/^[a-f0-9]{64}$/.test(source))) return json(400,{error:'无法识别原始会话'})
      let cwd,scope
      const tree=req.headers['x-forklearn-tree']
      const validTree=/^[a-zA-Z0-9-]{1,80}$/.test(tree||'')?tree:''
      let stagedImages=[]
      try {
        const imgNames=parseImageHeader(req.headers['x-forklearn-images'])
        if(imgNames.length) stagedImages=loadStagedImages(validTree,imgNames)
      } catch(imgErr) {return json(400,{error:imgErr.message})}
      if(mode!=='chat') {
        if(!['read','ask','auto','all'].includes(mode)||engine==='api') return json(400,{error:'该助手不支持审批模式'})
        // Each conversation tree gets its own folder; the agent works there.
        if(!validTree) return json(400,{error:'缺少会话树编号'})
        cwd=join(workspaces,validTree)
        mkdirSync(cwd,{recursive:true,mode:0o700})
        scope=req.headers['x-forklearn-scope']
        if(!/^[a-zA-Z0-9-]{1,80}$/.test(scope||'')) return json(400,{error:'缺少会话范围'})
      }
      const studyTools=req.headers['x-forklearn-study-tools']==='1'
      const effectiveMode=studyTools&&mode==='all'?'read':mode
      if((source||key)&&busy.has(source||key)) return json(409,{error:'本分支还在等待回答'})
      if(busy.size>=75) return json(409,{error:'并发任务已达上限，请稍后重试'})
      const slot=source||key||Symbol()
      busy.add(slot)
      const controller=new AbortController()
      res.on('close',()=>{if(!res.writableEnded) controller.abort()})
      const wantStream=req.headers['x-forklearn-stream']==='1'
      try {
        if(engine==='api'&&!wantStream) return json(200,await keys.ask(raw,key,controller.signal,null,stagedImages))
        if(effectiveMode!=='chat'||wantStream) return await stream(engine,raw,key,controller,{mode:effectiveMode,cwd,scope,tune,source,validTree,studyTools,stagedImages,auth})
        if(directLlm&&auth==='key'&&!source) {
          const upstream=resolveDirectUpstream(engine)
          return json(200,await directLlm({
            upstream,prompt:raw,threadKey:key,historyMap:directHistory,engine,
            model:tune.model,effort:tune.effort,images:stagedImages,
            signal:controller.signal,trace,sendFetch:directFetch
          }))
        }
        const native=source?await sessions.resume(engine,source):undefined
        json(200,await run(engine,raw,key,controller.signal,native,source?{}:{...tune,...(validTree?{tree:validTree}:{}),...(stagedImages.length?{images:stagedImages}:{})}))
      }
      finally {busy.delete(slot)}
    } catch(err) {
      json(502,{error:err instanceof SyntaxError?'输入格式无效':err.code?'本地文件或助手不可用，请刷新重试':err.message})
    }

    // Tool runs (and X-ForkLearn-Stream=1 chat runs) answer as NDJSON so approval cards & live progress can appear while waiting.
    async function stream(engine,raw,key,controller,{mode,cwd,scope,tune,source,validTree,studyTools,stagedImages=[],auth='account'}) {
      if(engine==='api') {
        res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8'})
        req.socket?.setNoDelay?.(true)
        const emit=event=>{if(!res.destroyed&&!res.writableEnded) res.write(JSON.stringify(event)+'\n')}
        emit({type:'progress',phase:'thinking',tokens:0,thinkTokens:0,chars:0})
        try {
          const data=await keys.ask(raw,key,controller.signal,p=>emit({type:'progress',...p}),stagedImages)
          emit({type:'done',...data})
        } catch(err) {
          emit({type:'error',error:err.code?'本地文件或助手不可用，请刷新重试':err.message})
        } finally {
          res.end()
        }
        return
      }
      if(directLlm&&auth==='key'&&mode==='chat'&&!source) {
        res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8'})
        req.socket?.setNoDelay?.(true)
        res.flushHeaders()
        const emit=event=>{if(!res.destroyed&&!res.writableEnded) res.write(JSON.stringify(event)+'\n')}
        try {
          const upstream=resolveDirectUpstream(engine)
          const askTimeoutMs=(tune.effort==='off'||tune.effort==='none')?90000:(tune.effort==='low'?120000:240000)
          const data=await directLlm({
            upstream,prompt:raw,threadKey:key,historyMap:directHistory,engine,
            model:tune.model,effort:tune.effort,images:stagedImages,
            signal:controller.signal,timeoutMs:askTimeoutMs,
            onProgress:p=>emit({type:'progress',...p}),trace,sendFetch:directFetch
          })
          emit({type:'done',...data})
        } catch(err) {
          emit({type:'error',error:err.code?'本地文件或助手不可用，请刷新重试':err.message})
        } finally {
          res.end()
        }
        return
      }
      // An imported session continues natively; Claude must run in the original project folder.
      const native=source?await sessions.resume(engine,source):undefined
      if(mode!=='chat'&&native?.cwd&&engine==='claude') cwd=native.cwd
      res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8'})
      // Headers go out now: the page takes them as proof the request arrived, before the assistant starts.
      res.flushHeaders()
      const emit=event=>{if(!res.destroyed&&!res.writableEnded) res.write(JSON.stringify(event)+'\n')}
      const mine=new Set()
      const approve=request=>{
        const sig=signature(request)
        if(studyTools) {
          const ok=allowStudyTool(cwd,request)
          emit({type:'auto',decision:ok?'allow':'deny',...request})
          return ok?'allow':'deny'
        }
        if(mode==='read') {emit({type:'auto',decision:'deny',...request});return 'deny'}
        if(mode==='all') {emit({type:'auto',decision:'allow',...request});return 'allow'}
        if(allowed.get(scope)?.has(sig)) {emit({type:'auto',decision:'allow',...request});return 'allow'}
        if(controller.signal.aborted) return 'deny'
        const id=randomUUID()
        return new Promise(resolve=>{
          const timer=setTimeout(()=>settle('deny'),approvalTimeout)
          function settle(decision) {
            if(!approvals.has(id)) return
            approvals.delete(id)
            mine.delete(id)
            clearTimeout(timer)
            if(decision==='allow_session') {
              if(!allowed.has(scope)&&allowed.size>=500) allowed.delete(allowed.keys().next().value)
              allowed.set(scope,(allowed.get(scope)||new Set()).add(sig))
            }
            emit({type:'resolved',id,decision})
            resolve(decision)
          }
          approvals.set(id,{settle})
          mine.add(id)
          emit({type:'permission',id,...request,remember:request.kind==='execute'?sig.slice(8):request.kind})
        })
      }
      controller.signal.addEventListener('abort',()=>{for(const id of [...mine]) approvals.get(id)?.settle('deny')})
      try {
        const askTimeoutMs=(!native&&mode==='chat')
          ?((tune.effort==='off'||tune.effort==='none')?75000:(tune.effort==='low'?95000:180000))
          :undefined
        const runOpts=mode!=='chat'
          ?{...(native?{}:tune),mode,cwd,approve,onEvent:emit,onProgress:p=>emit({type:'progress',...p}),...(studyTools?{allowedTools:'Read,Grep,Glob'}:{}),...(stagedImages.length?{images:stagedImages}:{})}
          :{...(native?{}:{...tune,...(validTree?{tree:validTree}:{}),...(askTimeoutMs?{timeout:askTimeoutMs}:{})}),...(stagedImages.length?{images:stagedImages}:{}),onProgress:p=>emit({type:'progress',...p})}
        const data=await run(engine,raw,key,controller.signal,native,runOpts)
        emit({type:'done',...data})
      } catch(err) {
        emit({type:'error',error:err.code?'本地文件或助手不可用，请刷新重试':err.message})
      } finally {
        for(const id of [...mine]) approvals.get(id)?.settle('deny')
        res.end()
      }
    }
  })
  serverRef=server
  return server
}
if(require.main===module) {
  const port=Number(process.env.PORT||4817)
  const trace=tracer(join(dataDir,'logs'))
  setTrace(trace)
  const ipcRenderPending=new Map()
  let desktopCfg={vaultKeyHex:'',hasBuiltinOffice:false}
  const waitDesktopInit=()=>new Promise(resolve=>{
    if(typeof process.send!=='function') return resolve()
    let settled=false
    const done=()=>{if(!settled){settled=true;clearTimeout(t);resolve()}}
    const t=setTimeout(done,1200)
    process.on('message',msg=>{
      if(msg?.type==='init-desktop') {
        desktopCfg={vaultKeyHex:String(msg.vaultKeyHex||''),hasBuiltinOffice:!!msg.hasBuiltinOffice}
        done()
      } else if(msg?.type==='office-render-pdf-done'&&msg.id) {
        const entry=ipcRenderPending.get(msg.id)
        if(!entry) return
        ipcRenderPending.delete(msg.id)
        if(msg.ok&&msg.pdfPath) {
          try {
            const buf=readFileSync(msg.pdfPath)
            try { rmSync(msg.pdfPath,{force:true}) } catch {}
            entry.resolve(buf)
          } catch(e) { entry.reject(e) }
        } else {
          const err=Error(msg.error||'内置 Office 渲染失败')
          if(msg.code) err.code=msg.code
          entry.reject(err)
        }
      }
    })
    try { process.send({type:'server-boot'}) } catch { done() }
  })
  waitDesktopInit().then(()=>{
    const builtinOfficeRenderer=desktopCfg.hasBuiltinOffice&&typeof process.send==='function'
      ?({jobUrl,inPath,ext,timeoutMs})=>new Promise((resolve,reject)=>{
          const id=randomUUID()
          const timer=setTimeout(()=>{
            ipcRenderPending.delete(id)
            reject(Error('内置 Office 渲染超时'))
          },Math.max(20000,(timeoutMs||75000)+5000))
          ipcRenderPending.set(id,{
            resolve:v=>{clearTimeout(timer);resolve(v)},
            reject:e=>{clearTimeout(timer);reject(e)}
          })
          try { process.send({type:'office-render-pdf',id,jobUrl,inPath,ext,timeoutMs}) }
          catch(e) { clearTimeout(timer); ipcRenderPending.delete(id); reject(e) }
        })
      :null
    const apiStore=createVaultStore('default',dataDir,{masterKeyHex:desktopCfg.vaultKeyHex,legacyStore:keychain(undefined,'default',dataDir)})
    const platformStore=createVaultStore('platform-keys',dataDir,{masterKeyHex:desktopCfg.vaultKeyHex,legacyStore:keychain(undefined,'platform-keys',dataDir)})
    const onRestartForUpdate=typeof process.send==='function'
      ?(version)=>{try{process.send({type:'relaunch-for-update',version})}catch{}}
      :null
    createServer(runCLI,library(),providers(proxyFetch,apiStore),{
      creds:credentials(platformStore,proxyFetch),
      trace,
      builtinOfficeRenderer,
      onRestartForUpdate
    }).listen(port,'127.0.0.1',()=>console.log('ForkLearn  http://127.0.0.1:'+port))
  })
}
module.exports={createServer,runCLI,computeConcurrencyCaps}
