'use strict'
// Cross-platform (macOS & Windows) zero-signature incremental hot-updater for ForkLearn.
// Keeps the Electron app bundle (.app / Programs\ForkLearn) completely untouched and stores
// verified business-code overlays under userData/updates/<version>/ with atomic install and
// automatic crash rollback.
const {createHash,randomUUID,verify:cryptoVerify}=require('node:crypto')
const {existsSync,mkdirSync,readdirSync,readFileSync,renameSync,rmSync,statSync,writeFileSync}=require('node:fs')
const {dirname,join,resolve}=require('node:path')
const {gunzipSync,gzipSync}=require('node:zlib')

const PATCH_MAGIC=Buffer.from('FLPATCH1','ascii')
const PATCH_FORMAT='forklearn-hot-patch-v1'
const MAX_COMPRESSED_BYTES=32*1024*1024
const MAX_UNCOMPRESSED_BYTES=96*1024*1024
const MAX_BOOT_ATTEMPTS=2

const DEFAULT_MANIFEST_URLS=[
  'https://cnb.cool/Ytha2005/ForkLearn/-/releases/latest/download/update.json',
  'https://forklearn.ythqwq.xyz/update.json',
  'https://pub-0bcec5e9a5f14388942210b643be958d.r2.dev/update.json',
  'https://github.com/Ytha2005/ForkLearn/releases/latest/download/update.json'
]
const DEFAULT_FULL_DOWNLOAD_URL='https://forklearn.ythqwq.xyz/#download'

function sha256Hex(buf){
  return createHash('sha256').update(buf).digest('hex')
}

function parseSemver(v){
  const m=String(v||'').trim().replace(/^v/i,'').match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/)
  if(!m) return null
  return {major:Number(m[1]),minor:Number(m[2]),patch:Number(m[3]),pre:m[4]||''}
}

function compareSemver(a,b){
  const pa=parseSemver(a), pb=parseSemver(b)
  if(!pa||!pb) return 0
  if(pa.major!==pb.major) return pa.major-pb.major
  if(pa.minor!==pb.minor) return pa.minor-pb.minor
  if(pa.patch!==pb.patch) return pa.patch-pb.patch
  if(pa.pre===pb.pre) return 0
  if(!pa.pre) return 1
  if(!pb.pre) return -1
  return pa.pre<pb.pre?-1:1
}

function isAllowedPatchPath(rel){
  if(typeof rel!=='string'||!rel||rel.length>200) return false
  if(rel.includes('\\')||rel.includes('\0')||rel.startsWith('/')||/^[a-zA-Z]:/.test(rel)) return false
  const segs=rel.split('/')
  if(segs.some(s=>!s||s==='.'||s==='..')) return false
  if(rel==='package.json') return true
  if(segs.length===1&&/^[a-zA-Z0-9._-]+\.js$/.test(rel)) return true
  if(segs[0]==='web'&&segs.length>=2&&segs.every(s=>/^[a-zA-Z0-9._-]+$/.test(s))) return true
  return false
}

function isSafeRemoteUrl(raw,{allowLocalHttp=false}={}){
  try{
    const u=new URL(String(raw||''))
    if(u.protocol==='https:') return true
    if(allowLocalHttp&&u.protocol==='http:'&&(u.hostname==='127.0.0.1'||u.hostname==='localhost')) return true
    return false
  }catch{return false}
}

function collectPatchFiles(rootDir,{includeDemoPdf=false}={}){
  const out=[]
  const addFile=(rel,abs)=>{
    if(!isAllowedPatchPath(rel)) return
    const data=readFileSync(abs)
    out.push({path:rel,data})
  }
  const pkgAbs=join(rootDir,'package.json')
  if(!existsSync(pkgAbs)) throw Error('缺少 package.json')
  addFile('package.json',pkgAbs)
  for(const name of readdirSync(rootDir).sort()){
    if(!name.endsWith('.js')) continue
    const abs=join(rootDir,name)
    if(statSync(abs).isFile()) addFile(name,abs)
  }
  const walkWeb=(relDir)=>{
    const absDir=join(rootDir,relDir)
    if(!existsSync(absDir)) return
    for(const name of readdirSync(absDir).sort()){
      const rel=relDir+'/'+name
      const abs=join(rootDir,rel)
      const st=statSync(abs)
      if(st.isDirectory()) walkWeb(rel)
      else if(st.isFile()){
        if(!includeDemoPdf&&/^web\/demo\/.*\.pdf$/i.test(rel)) continue
        addFile(rel,abs)
      }
    }
  }
  walkWeb('web')
  return out
}

function packHotPatch({version,minShellVersion='1.0.0',files,createdAt=new Date().toISOString()}){
  if(!parseSemver(version)) throw Error('非法版本号: '+version)
  if(!parseSemver(minShellVersion)) throw Error('非法最低底座版本号: '+minShellVersion)
  if(!Array.isArray(files)||!files.length) throw Error('补丁文件列表为空')
  const seen=new Set(), meta=[], chunks=[]
  for(const f of files){
    const rel=String(f.path||'')
    if(!isAllowedPatchPath(rel)) throw Error('不允许打包的路径: '+rel)
    if(seen.has(rel)) throw Error('重复路径: '+rel)
    seen.add(rel)
    const buf=Buffer.isBuffer(f.data)?f.data:Buffer.from(f.data)
    meta.push({path:rel,size:buf.length,sha256:sha256Hex(buf)})
    chunks.push(buf)
  }
  if(!seen.has('server.js')||!seen.has('package.json')) throw Error('补丁缺少 server.js 或 package.json')
  const headerBuf=Buffer.from(JSON.stringify({format:PATCH_FORMAT,version,minShellVersion,createdAt,files:meta}),'utf8')
  const lenBuf=Buffer.alloc(4)
  lenBuf.writeUInt32BE(headerBuf.length,0)
  const raw=Buffer.concat([PATCH_MAGIC,lenBuf,headerBuf,...chunks])
  if(raw.length>MAX_UNCOMPRESSED_BYTES) throw Error('补丁解压体积超过上限')
  const gz=gzipSync(raw,{level:9})
  if(gz.length>MAX_COMPRESSED_BYTES) throw Error('补丁压缩体积超过上限')
  return {buffer:gz,sha256:sha256Hex(gz),size:gz.length,uncompressedSize:raw.length,fileCount:meta.length}
}

function unpackHotPatch(gzBuf,targetDir,{expectedSha256='',expectedVersion='',publicKeyPem='',signature=''}={}){
  if(!Buffer.isBuffer(gzBuf)||gzBuf.length<16) throw Error('补丁文件为空或格式损坏')
  if(gzBuf.length>MAX_COMPRESSED_BYTES) throw Error('补丁文件体积超过安全上限')
  if(expectedSha256){
    const actual=sha256Hex(gzBuf)
    if(actual!==String(expectedSha256).trim().toLowerCase()) throw Error('补丁 SHA-256 校验失败，已中止安装')
  }
  if(publicKeyPem){
    if(!signature) throw Error('补丁缺少数字签名')
    const ok=cryptoVerify(null,gzBuf,publicKeyPem,Buffer.from(String(signature),'base64'))
    if(!ok) throw Error('补丁数字签名验证失败')
  }
  let raw
  try{
    raw=gunzipSync(gzBuf,{maxOutputLength:MAX_UNCOMPRESSED_BYTES})
  }catch(err){
    throw Error('补丁解压失败：'+(err?.message||'文件损坏'))
  }
  if(raw.length<12||!raw.subarray(0,8).equals(PATCH_MAGIC)) throw Error('不是有效的 ForkLearn 增量补丁')
  const hdrLen=raw.readUInt32BE(8)
  if(!hdrLen||hdrLen>2*1024*1024||12+hdrLen>raw.length) throw Error('补丁头长度异常')
  let hdr
  try{hdr=JSON.parse(raw.subarray(12,12+hdrLen).toString('utf8'))}catch{throw Error('补丁头 JSON 损坏')}
  if(hdr?.format!==PATCH_FORMAT||!parseSemver(hdr.version)||!parseSemver(hdr.minShellVersion)||!Array.isArray(hdr.files))
    throw Error('补丁元信息无效')
  if(expectedVersion&&hdr.version!==expectedVersion) throw Error(`补丁版本不匹配（期望 ${expectedVersion}，实际 ${hdr.version}）`)

  let offset=12+hdrLen
  const seen=new Set(), entries=[]
  for(const f of hdr.files){
    const rel=String(f?.path||''), size=Number(f?.size)
    if(!isAllowedPatchPath(rel)||seen.has(rel)) throw Error('补丁包含非法路径: '+rel)
    if(!Number.isInteger(size)||size<0||offset+size>raw.length) throw Error('补丁文件边界越界: '+rel)
    const slice=raw.subarray(offset,offset+size)
    offset+=size
    if(f.sha256&&sha256Hex(slice)!==String(f.sha256).toLowerCase()) throw Error('补丁内文件校验失败: '+rel)
    seen.add(rel)
    entries.push({path:rel,data:slice})
  }
  if(offset!==raw.length) throw Error('补丁存在未声明的尾部字节')
  if(!seen.has('server.js')||!seen.has('package.json')) throw Error('补丁缺少核心启动文件')

  const pkgEntry=entries.find(e=>e.path==='package.json')
  let pkgVer=''
  try{pkgVer=JSON.parse(pkgEntry.data.toString('utf8')).version||''}catch{}
  if(pkgVer!==hdr.version) throw Error('补丁内 package.json 版本与头声明不一致')

  const rootAbs=resolve(targetDir)
  mkdirSync(rootAbs,{recursive:true})
  for(const e of entries){
    const dest=resolve(rootAbs,e.path)
    if(dest!==rootAbs&&!dest.startsWith(rootAbs+require('node:path').sep)) throw Error('路径逃逸拦截: '+e.path)
    mkdirSync(dirname(dest),{recursive:true})
    writeFileSync(dest,e.data)
  }
  return {version:hdr.version,minShellVersion:hdr.minShellVersion,fileCount:entries.length}
}

const statePath=updatesDir=>join(updatesDir,'state.json')
const versionDir=(updatesDir,ver)=>join(updatesDir,'v-'+ver)

function readUpdateState(updatesDir){
  const empty={activeVersion:'',previousVersion:'',pendingVersion:'',bootAttempts:0,badVersions:[]}
  try{
    const raw=JSON.parse(readFileSync(statePath(updatesDir),'utf8'))
    return {
      activeVersion:typeof raw.activeVersion==='string'?raw.activeVersion:'',
      previousVersion:typeof raw.previousVersion==='string'?raw.previousVersion:'',
      pendingVersion:typeof raw.pendingVersion==='string'?raw.pendingVersion:'',
      bootAttempts:Number.isInteger(raw.bootAttempts)?raw.bootAttempts:0,
      badVersions:Array.isArray(raw.badVersions)?raw.badVersions.filter(v=>typeof v==='string'):[]
    }
  }catch{return empty}
}

function writeUpdateState(updatesDir,st){
  mkdirSync(updatesDir,{recursive:true})
  const tmp=statePath(updatesDir)+'.'+randomUUID().slice(0,8)+'.tmp'
  writeFileSync(tmp,JSON.stringify(st,null,2))
  renameSync(tmp,statePath(updatesDir))
}

function readInstalledVersion(dir,fallback='1.0.0'){
  try{return JSON.parse(readFileSync(join(dir,'package.json'),'utf8')).version||fallback}catch{return fallback}
}

function isValidOverlayDir(dir,shellVersion){
  if(!existsSync(join(dir,'server.js'))||!existsSync(join(dir,'package.json'))) return false
  try{
    const meta=existsSync(join(dir,'.patch-meta.json'))?JSON.parse(readFileSync(join(dir,'.patch-meta.json'),'utf8')):null
    if(meta?.minShellVersion&&compareSemver(shellVersion,meta.minShellVersion)<0) return false
  }catch{return false}
  return true
}

// Called on desktop startup BEFORE spawning server.js.
// Handles crash-loop rollback & shell-upgrade superseding automatically.
function prepareBootTarget({baseRoot,updatesDir,shellVersion}){
  const builtInVer=shellVersion||readInstalledVersion(baseRoot,'1.0.0')
  if(!updatesDir) return {root:baseRoot,version:builtInVer,shellVersion:builtInVer,isHotPatched:false,rolledBackFrom:''}
  const st=readUpdateState(updatesDir)
  let rolledBackFrom=''

  // If the pending hot-update failed to reach healthy state twice, quarantine it and roll back!
  if(st.activeVersion&&st.pendingVersion===st.activeVersion&&st.bootAttempts>=MAX_BOOT_ATTEMPTS){
    rolledBackFrom=st.activeVersion
    if(!st.badVersions.includes(st.activeVersion)) st.badVersions.push(st.activeVersion)
    const prev=st.previousVersion
    st.activeVersion=(prev&&prev!==rolledBackFrom&&!st.badVersions.includes(prev))?prev:''
    st.previousVersion=''
    st.pendingVersion=''
    st.bootAttempts=0
    try{writeUpdateState(updatesDir,st)}catch{}
  }

  // Only boot overlay if strictly newer than the installed shell binary AND valid.
  if(st.activeVersion&&compareSemver(st.activeVersion,builtInVer)>0&&!st.badVersions.includes(st.activeVersion)){
    const dir=versionDir(updatesDir,st.activeVersion)
    if(isValidOverlayDir(dir,builtInVer)){
      if(st.pendingVersion===st.activeVersion){
        st.bootAttempts=(st.bootAttempts||0)+1
        try{writeUpdateState(updatesDir,st)}catch{}
      }
      return {root:dir,version:st.activeVersion,shellVersion:builtInVer,isHotPatched:true,rolledBackFrom}
    }
    // Corrupt or missing overlay folder: clear pointer safely and fall back to built-in shell.
    st.activeVersion=''
    st.pendingVersion=''
    st.bootAttempts=0
    try{writeUpdateState(updatesDir,st)}catch{}
  }

  return {root:baseRoot,version:builtInVer,shellVersion:builtInVer,isHotPatched:false,rolledBackFrom}
}

function markBootHealthy({updatesDir,activeVersion}){
  if(!updatesDir) return
  const st=readUpdateState(updatesDir)
  let changed=false
  if(st.pendingVersion&&st.pendingVersion===activeVersion){
    st.pendingVersion=''
    st.bootAttempts=0
    changed=true
  }else if(st.bootAttempts>0){
    st.bootAttempts=0
    changed=true
  }
  if(changed){
    try{writeUpdateState(updatesDir,st)}catch{}
  }
  pruneOldUpdates(updatesDir,st)
}

function rollbackActiveUpdate({updatesDir,failedVersion,baseRoot,shellVersion}){
  const builtInVer=shellVersion||readInstalledVersion(baseRoot,'1.0.0')
  if(!updatesDir) return {root:baseRoot,version:builtInVer,isHotPatched:false}
  const st=readUpdateState(updatesDir)
  const bad=failedVersion||st.activeVersion
  if(bad&&!st.badVersions.includes(bad)) st.badVersions.push(bad)
  const prev=st.previousVersion
  if(prev&&prev!==bad&&!st.badVersions.includes(prev)&&compareSemver(prev,builtInVer)>0&&isValidOverlayDir(versionDir(updatesDir,prev),builtInVer)){
    st.activeVersion=prev
    st.previousVersion=''
    st.pendingVersion=''
    st.bootAttempts=0
    try{writeUpdateState(updatesDir,st)}catch{}
    return {root:versionDir(updatesDir,prev),version:prev,isHotPatched:true}
  }
  st.activeVersion=''
  st.previousVersion=''
  st.pendingVersion=''
  st.bootAttempts=0
  try{writeUpdateState(updatesDir,st)}catch{}
  return {root:baseRoot,version:builtInVer,isHotPatched:false}
}

function pruneOldUpdates(updatesDir,st=readUpdateState(updatesDir)){
  if(!updatesDir||!existsSync(updatesDir)) return
  const keep=new Set()
  if(st.activeVersion) keep.add('v-'+st.activeVersion)
  if(st.previousVersion) keep.add('v-'+st.previousVersion)
  for(const name of readdirSync(updatesDir)){
    if((name.startsWith('v-')||name.startsWith('.staging-'))&&!keep.has(name)){
      try{rmSync(join(updatesDir,name),{recursive:true,force:true})}catch{}
    }
  }
}

const MAX_REDIRECTS=5

async function fetchWithTimeout(fetchImpl,url,timeoutMs=15000,{allowLocalHttp=false}={}){
  const ctrl=new AbortController()
  const t=setTimeout(()=>ctrl.abort(),timeoutMs)
  try{
    let cur=url
    for(let hop=0;hop<=MAX_REDIRECTS;hop++){
      if(!isSafeRemoteUrl(cur,{allowLocalHttp})) throw Error('拒绝不安全的下载地址: '+cur)
      const res=await fetchImpl(cur,{cache:'no-store',redirect:'manual',signal:ctrl.signal})
      if(res.status>=300&&res.status<400){
        const loc=res.headers?.get?.('location')
        if(!loc) return res
        const next=new URL(loc,cur).toString()
        if(!isSafeRemoteUrl(next,{allowLocalHttp})) throw Error('拒绝降级或不安全的重定向目标')
        cur=next
        continue
      }
      return res
    }
    throw Error('重定向次数过多')
  }
  finally{clearTimeout(t)}
}

async function fetchManifest({manifestUrls=DEFAULT_MANIFEST_URLS,fetchImpl=fetch,allowLocalHttp=false,timeoutMs=7000}={}){
  const urls=(Array.isArray(manifestUrls)?manifestUrls:[manifestUrls]).filter(u=>isSafeRemoteUrl(u,{allowLocalHttp}))
  let lastErr='未配置合法的更新清单地址'
  for(const u of urls){
    try{
      const sep=u.includes('?')?'&':'?'
      const res=await fetchWithTimeout(fetchImpl,u+sep+'_t='+Date.now(),timeoutMs,{allowLocalHttp})
      if(!res.ok){lastErr=`HTTP ${res.status}`;continue}
      const data=await res.json()
      if(data&&parseSemver(data.version)) return {manifest:data,sourceUrl:u}
      lastErr='更新清单格式无效'
    }catch(err){
      lastErr=err?.message||'网络请求失败'
    }
  }
  throw Error('检查更新失败：'+lastErr)
}

async function checkForHotUpdate({currentVersion,shellVersion,updatesDir,manifestUrls,fetchImpl=fetch,allowLocalHttp=false,timeoutMs=7000}){
  const {manifest,sourceUrl}=await fetchManifest({manifestUrls,fetchImpl,allowLocalHttp,timeoutMs})
  const latest=String(manifest.version)
  const minShell=String(manifest.minShellVersion||'1.0.0')
  const latestShell=parseSemver(manifest.latestShellVersion)?String(manifest.latestShellVersion):''
  const shellNotes=String(manifest.shellNotes||'').trim()
  const fullDownloadUrl=isSafeRemoteUrl(manifest.fullDownloadUrl,{allowLocalHttp})?manifest.fullDownloadUrl:DEFAULT_FULL_DOWNLOAD_URL
  const mandatory=manifest.mandatory===true
  const base={
    ok:true,
    mandatory,
    currentVersion,
    shellVersion,
    latestVersion:latest,
    minShellVersion:minShell,
    latestShellVersion:latestShell,
    shellNotes,
    notes:String(manifest.notes||''),
    publishedAt:String(manifest.publishedAt||''),
    fullDownloadUrl,
    sourceUrl
  }
  if(compareSemver(latest,currentVersion)<=0){
    if(latestShell&&compareSemver(latestShell,shellVersion)>0){
      return {
        ...base,
        available:true,
        mandatory:false,
        mode:'shell',
        latestVersion:latestShell,
        notes:shellNotes||base.notes,
        reason:'新版完整安装包已发布，包含底层运行环境与启动体验改进，建议前往官网下载更新。'
      }
    }
    return {...base,available:false,mode:'none'}
  }
  if(updatesDir){
    const st=readUpdateState(updatesDir)
    if(st.badVersions.includes(latest)){
      return {...base,available:true,mode:'full',reason:'该增量版本曾在本机启动异常，建议下载完整安装包'}
    }
  }
  if(compareSemver(shellVersion,minShell)<0){
    return {...base,available:true,mode:'full',reason:'包含底层运行环境升级，请下载新版完整安装包'}
  }
  const p=manifest.patch
  const patchUrls=(Array.isArray(p?.urls)?p.urls:(p?.url?[p.url]:[])).filter(u=>isSafeRemoteUrl(u,{allowLocalHttp}))
  if(!p||!patchUrls.length||!/^[a-f0-9]{64}$/i.test(String(p.sha256||''))){
    return {...base,available:true,mode:'full',reason:'暂无增量补丁，请前往官网下载完整安装包'}
  }
  return {
    ...base,
    available:true,
    // Hot incremental updates always allow temporary skip (with slower in-session reminders & prompt on every launch).
    mandatory:false,
    mode:'hot',
    size:Number(p.size)||0,
    patch:{urls:patchUrls,sha256:String(p.sha256).toLowerCase(),signature:String(p.sig||''),size:Number(p.size)||0}
  }
}

async function downloadAndInstallHotUpdate({checkResult,updatesDir,shellVersion,fetchImpl=fetch,allowLocalHttp=false,publicKeyPem='',timeoutMs=60000}){
  if(!checkResult?.available||checkResult.mode!=='hot'||!checkResult.patch) throw Error('当前无可用的增量更新')
  if(!updatesDir) throw Error('未配置更新目录')
  const {urls,sha256,signature}=checkResult.patch
  const safeUrls=urls.filter(u=>isSafeRemoteUrl(u,{allowLocalHttp}))
  if(!safeUrls.length) throw Error('无有效的 HTTPS 补丁下载地址')

  let gzBuf=null, lastErr='下载失败', usedUrl=''
  for(const u of safeUrls){
    try{
      const res=await fetchWithTimeout(fetchImpl,u,timeoutMs,{allowLocalHttp})
      if(!res.ok){lastErr=`HTTP ${res.status}`;continue}
      const ab=await res.arrayBuffer()
      const buf=Buffer.from(ab)
      if(buf.length>MAX_COMPRESSED_BYTES){lastErr='补丁体积超限';continue}
      if(sha256Hex(buf)!==sha256){lastErr='补丁 SHA-256 校验失败';continue}
      gzBuf=buf; usedUrl=u; break
    }catch(err){
      lastErr=err?.message||'下载超时'
    }
  }
  if(!gzBuf) throw Error('增量更新下载失败：'+lastErr)

  mkdirSync(updatesDir,{recursive:true})
  const staging=join(updatesDir,'.staging-'+randomUUID().slice(0,10))
  const finalDir=versionDir(updatesDir,checkResult.latestVersion)
  try{
    const unpacked=unpackHotPatch(gzBuf,staging,{
      expectedSha256:sha256,
      expectedVersion:checkResult.latestVersion,
      publicKeyPem,
      signature
    })
    if(compareSemver(shellVersion,unpacked.minShellVersion)<0){
      throw Error(`当前桌面底座 v${shellVersion} 低于补丁要求 v${unpacked.minShellVersion}`)
    }
    writeFileSync(join(staging,'.patch-meta.json'),JSON.stringify({
      version:unpacked.version,
      minShellVersion:unpacked.minShellVersion,
      installedAt:new Date().toISOString(),
      sha256
    },null,2))

    if(existsSync(finalDir)) rmSync(finalDir,{recursive:true,force:true})
    renameSync(staging,finalDir)

    const st=readUpdateState(updatesDir)
    const prev=(st.activeVersion&&st.activeVersion!==unpacked.version)?st.activeVersion:st.previousVersion
    st.previousVersion=prev||''
    st.activeVersion=unpacked.version
    st.pendingVersion=unpacked.version
    st.bootAttempts=0
    st.badVersions=st.badVersions.filter(v=>v!==unpacked.version)
    writeUpdateState(updatesDir,st)
    pruneOldUpdates(updatesDir,st)
    return {ok:true,version:unpacked.version,fileCount:unpacked.fileCount,size:gzBuf.length,usedUrl}
  }catch(err){
    try{rmSync(staging,{recursive:true,force:true})}catch{}
    throw err
  }
}

module.exports={
  DEFAULT_MANIFEST_URLS,
  DEFAULT_FULL_DOWNLOAD_URL,
  PATCH_FORMAT,
  sha256Hex,
  parseSemver,
  compareSemver,
  isAllowedPatchPath,
  isSafeRemoteUrl,
  collectPatchFiles,
  packHotPatch,
  unpackHotPatch,
  readUpdateState,
  writeUpdateState,
  prepareBootTarget,
  markBootHealthy,
  rollbackActiveUpdate,
  pruneOldUpdates,
  fetchManifest,
  checkForHotUpdate,
  downloadAndInstallHotUpdate
}
