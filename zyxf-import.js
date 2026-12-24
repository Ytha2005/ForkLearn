'use strict'
// SSRF-safe importer for XJTU ZYXF (仲英学辅资料库) share links and forklearn://import deep links.
// Resolves file/folder metadata and streams files (preferring pre-converted shadow PDFs for Office docs)
// strictly from allowlisted ZYXF and R2 hosts.

const MAX_REDIRECTS=3
const DEFAULT_MAX_FILES=500
const DEFAULT_MAX_DEPTH=6
const DEFAULT_MAX_FILE_BYTES=256*1024*1024

const IMPORTABLE_EXTS=new Set([
  'pdf','ppt','pptx','pptm','pps','ppsx',
  'doc','docx','docm','dotx','dotm','odt','odp','rtf',
  'txt','md','markdown','epub',
  'png','jpg','jpeg','webp','bmp',
  'forklearn'
])

const OFFICE_PREVIEW_EXTS=new Set([
  'doc','docx','docm','dotx','dotm',
  'ppt','pptx','pptm','pps','ppsx',
  'odt','odp','rtf'
])

const ARCHIVE_HINT_EXTS=new Set(['zip','rar','7z','tar','gz','tgz'])

const ALLOWED_EXACT_HOSTS=new Set([
  'zyxf.top',
  'www.zyxf.top',
  'preview.zyxf.top',
  'zyxf-demo.ythqwq.workers.dev',
  'zyxf-demo.ythqwq.xyz'
])

function isLoopbackHost(host){
  const h=String(host||'').toLowerCase()
  return h==='127.0.0.1'||h==='localhost'||h==='::1'||h==='[::1]'
}

function isAllowedZyxfHost(host,{allowLocalHttp=false}={}){
  const h=String(host||'').toLowerCase()
  if(!h) return false
  if(ALLOWED_EXACT_HOSTS.has(h)) return true
  if(h.endsWith('.zyxf.top')&&/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.zyxf\.top$/.test(h)) return true
  if(allowLocalHttp&&isLoopbackHost(h)) return true
  return false
}

function isAllowedZyxfOrigin(rawOrigin,{allowLocalHttp=false}={}){
  try{
    const u=new URL(String(rawOrigin||''))
    if(u.username||u.password) return false
    if(u.protocol==='https:') return !u.port&&isAllowedZyxfHost(u.hostname)
    if(allowLocalHttp&&u.protocol==='http:'&&isLoopbackHost(u.hostname)) return true
    return false
  }catch{return false}
}

function isSafeZyxfDownloadUrl(rawUrl,apiOrigin,{allowLocalHttp=false}={}){
  try{
    const u=new URL(String(rawUrl||''),apiOrigin||undefined)
    if(u.username||u.password) return false
    if(u.protocol==='http:'){
      return !!(allowLocalHttp&&isLoopbackHost(u.hostname))
    }
    if(u.protocol!=='https:') return false
    if(u.port) return false
    const h=u.hostname.toLowerCase()
    if(apiOrigin){
      try{
        const ao=new URL(apiOrigin)
        if(u.origin===ao.origin) return true
      }catch{}
    }
    if(isAllowedZyxfHost(h)) return true
    if(h.endsWith('.r2.dev')&&/^[a-z0-9-]+\.r2\.dev$/.test(h)) return true
    if(h.endsWith('.r2.cloudflarestorage.com')&&/^[a-z0-9.-]+\.r2\.cloudflarestorage\.com$/.test(h)) return true
    return false
  }catch{return false}
}

function normalizeExt(rawExt,name=''){
  const clean=String(rawExt||'').replace(/^\./,'').trim().toLowerCase()
  if(clean) return clean
  const m=String(name||'').match(/\.([a-zA-Z0-9]+)$/)
  return m?m[1].toLowerCase():''
}

function parsePositiveInt(val){
  const s=String(val??'').trim()
  if(!/^\d+$/.test(s)) return 0
  const n=Number(s)
  return Number.isSafeInteger(n)&&n>0?n:0
}

function stripExt(name){
  return String(name||'').replace(/\.[a-zA-Z0-9]{1,12}$/,'').trim()
}

function unsupportedReason(ext){
  if(ARCHIVE_HINT_EXTS.has(ext)) return '压缩包请解压后通过本地文件导入'
  return ext?`暂不支持直接导入 .${ext} 文件`:'不支持的文件类型'
}

/**
 * Parses either:
 *  - a forklearn://import?source=zyxf&origin=...&fileId=... (or folderId=...) deep link
 *  - a ZYXF share URL (https://zyxf.top/folder/82?preview=300, /folder/82, /api/files/300/url, etc.)
 *  - a structured object { url, origin, fileId, folderId, title }
 */
function parseZyxfImportTarget(input,opts={}){
  const allowLocalHttp=!!opts.allowLocalHttp
  if(input&&typeof input==='object'&&!Array.isArray(input)){
    if(typeof input.url==='string'&&input.url.trim()){
      return parseZyxfImportTarget(input.url.trim(),opts)
    }
    const rawOrigin=String(input.origin||'https://zyxf.top').trim()
    if(!isAllowedZyxfOrigin(rawOrigin,{allowLocalHttp})){
      throw Object.assign(new Error('暂不支持该域名的链接导入'),{status:400})
    }
    const origin=new URL(rawOrigin).origin
    const fileId=parsePositiveInt(input.fileId)
    const folderId=parsePositiveInt(input.folderId)
    const title=String(input.title||'').trim().slice(0,120)
    if(fileId>0) return {source:'zyxf',origin,kind:'file',fileId,folderId,title}
    if(folderId>0) return {source:'zyxf',origin,kind:'folder',fileId:0,folderId,title}
    throw Object.assign(new Error('缺少具体的文件编号（fileId）或目录编号（folderId）'),{status:400})
  }

  const raw=String(input||'').trim()
  if(!raw) throw Object.assign(new Error('请粘贴资料或目录链接'),{status:400})
  if(raw.length>2048) throw Object.assign(new Error('链接过长，无法解析'),{status:400})

  let u
  try{u=new URL(raw)}catch{
    throw Object.assign(new Error('链接格式无效，请粘贴完整的 https:// 或 forklearn:// 链接'),{status:400})
  }

  if(u.protocol==='forklearn:'){
    const action=(u.hostname||u.pathname.replace(/^\/+/,'')).toLowerCase()
    if(action!=='import'){
      throw Object.assign(new Error('不支持的 ForkLearn 协议动作：'+action),{status:400})
    }
    const source=(u.searchParams.get('source')||'zyxf').trim().toLowerCase()
    if(source!=='zyxf'){
      throw Object.assign(new Error('暂不支持该来源的协议导入：'+source),{status:400})
    }
    const rawOrigin=(u.searchParams.get('origin')||'https://zyxf.top').trim()
    if(!isAllowedZyxfOrigin(rawOrigin,{allowLocalHttp})){
      throw Object.assign(new Error('协议链接中的来源域名不在允许列表中'),{status:400})
    }
    const origin=new URL(rawOrigin).origin
    const fileId=parsePositiveInt(u.searchParams.get('fileId'))
    const folderId=parsePositiveInt(u.searchParams.get('folderId'))
    const title=String(u.searchParams.get('title')||'').trim().slice(0,120)
    if(fileId>0) return {source:'zyxf',origin,kind:'file',fileId,folderId,title}
    if(folderId>0) return {source:'zyxf',origin,kind:'folder',fileId:0,folderId,title}
    throw Object.assign(new Error('协议链接缺少 fileId 或 folderId'),{status:400})
  }

  if(u.username||u.password||!isAllowedZyxfOrigin(u.href,{allowLocalHttp})){
    throw Object.assign(new Error('暂不支持该站点的链接导入'),{status:400})
  }

  const origin=u.origin
  const folderMatch=u.pathname.match(/^\/folder\/(\d+)\/?$/)
  const folderId=folderMatch?parsePositiveInt(folderMatch[1]):0
  const previewId=parsePositiveInt(u.searchParams.get('preview'))
  if(previewId>0){
    return {source:'zyxf',origin,kind:'file',fileId:previewId,folderId,title:''}
  }
  const apiFileMatch=u.pathname.match(/^\/api\/files\/(\d+)\/(?:url|raw|preview-raw)(?:\/.*)?$/)
  if(apiFileMatch){
    const fileId=parsePositiveInt(apiFileMatch[1])
    if(fileId>0) return {source:'zyxf',origin,kind:'file',fileId,folderId:0,title:''}
  }
  if(folderId>0){
    return {source:'zyxf',origin,kind:'folder',fileId:0,folderId,title:''}
  }
  throw Object.assign(new Error('请粘贴具体的课程目录或资料预览链接（如 /folder/82 或 ?preview=300），暂不支持直接导入全站根目录'),{status:400})
}

async function safeFetchWithRedirects(url,apiOrigin,{fetchImpl=fetch,allowLocalHttp=false,timeoutMs=20000,headers={}}={}){
  let currentUrl=url
  for(let hop=0;hop<=MAX_REDIRECTS;hop++){
    if(!isSafeZyxfDownloadUrl(currentUrl,apiOrigin,{allowLocalHttp})){
      throw Object.assign(new Error('下载地址不在允许的安全域名范围内'),{status:400})
    }
    const res=await fetchImpl(currentUrl,{
      method:'GET',
      redirect:'manual',
      signal:AbortSignal.timeout(timeoutMs),
      headers:{'User-Agent':'ForkLearn/1.0',...headers}
    })
    if(res.status>=300&&res.status<400){
      const loc=res.headers?.get?.('location')||''
      if(!loc) throw Object.assign(new Error('远端重定向缺少目标地址'),{status:502})
      try{res.body?.cancel?.()}catch{}
      currentUrl=new URL(loc,currentUrl).href
      continue
    }
    return res
  }
  throw Object.assign(new Error('下载地址重定向次数过多'),{status:502})
}

async function fetchZyxfJson(url,apiOrigin,opts){
  const res=await safeFetchWithRedirects(url,apiOrigin,{...opts,timeoutMs:15000,headers:{Accept:'application/json'}})
  const text=await res.text()
  let data=null
  try{data=JSON.parse(text)}catch{}
  if(!res.ok){
    const msg=data?.error||`远端资料库返回 HTTP ${res.status}`
    throw Object.assign(new Error(msg),{status:res.status===404?404:502})
  }
  if(!data||typeof data!=='object'){
    throw Object.assign(new Error('远端资料库返回的数据格式异常'),{status:502})
  }
  return data
}

async function readResponseBufferLimited(res,maxBytes){
  const cl=Number(res.headers?.get?.('content-length')||0)
  if(Number.isFinite(cl)&&cl>maxBytes){
    try{res.body?.cancel?.()}catch{}
    throw Object.assign(new Error(`单个文件超过 ${Math.round(maxBytes/(1024*1024))} MB 上限`),{status:413})
  }
  if(res.body&&typeof res.body.getReader==='function'){
    const reader=res.body.getReader()
    const chunks=[]
    let total=0
    while(true){
      const {done,value}=await reader.read()
      if(done) break
      if(!value||!value.byteLength) continue
      total+=value.byteLength
      if(total>maxBytes){
        try{await reader.cancel()}catch{}
        throw Object.assign(new Error(`单个文件超过 ${Math.round(maxBytes/(1024*1024))} MB 上限`),{status:413})
      }
      chunks.push(Buffer.from(value.buffer,value.byteOffset,value.byteLength))
    }
    return Buffer.concat(chunks,total)
  }
  const ab=await res.arrayBuffer()
  if(ab.byteLength>maxBytes){
    throw Object.assign(new Error(`单个文件超过 ${Math.round(maxBytes/(1024*1024))} MB 上限`),{status:413})
  }
  return Buffer.from(ab)
}

async function resolveZyxfImport(input,opts={}){
  const fetchImpl=opts.fetchImpl||fetch
  const allowLocalHttp=!!opts.allowLocalHttp
  const recursive=!!opts.recursive
  const maxFiles=Math.max(1,Math.min(1000,Number(opts.maxFiles)||DEFAULT_MAX_FILES))
  const maxDepth=Math.max(0,Math.min(8,Number(opts.maxDepth??DEFAULT_MAX_DEPTH)))
  const target=parseZyxfImportTarget(input,{allowLocalHttp})
  const reqOpts={fetchImpl,allowLocalHttp}

  const normalizeBreadcrumbs=(rawData,fallbackName='')=>{
    const rawList=Array.isArray(rawData?.breadcrumbs)?rawData.breadcrumbs:(Array.isArray(rawData?.breadcrumb)?rawData.breadcrumb:[])
    const list=rawList
      .map(b=>({id:parsePositiveInt(b?.id),name:String(b?.name||'').trim()}))
      .filter(b=>b.id>0&&b.name)
    if(list.length) return list
    const fid=parsePositiveInt(rawData?.folder?.id)
    const fname=String(rawData?.folder?.name||fallbackName||'').trim()
    return fid>0&&fname?[{id:fid,name:fname}]:[]
  }

  const mapFileEntry=(f,relPrefix='',folderIdHint=0)=>{
    const id=parsePositiveInt(f?.id)
    if(!id) return null
    const name=String(f.name||`file-${id}`).trim()
    const ext=normalizeExt(f.ext,name)
    const supported=IMPORTABLE_EXTS.has(ext)
    const relPath=relPrefix?`${relPrefix}/${name}`:name
    return {
      id,
      name,
      ext,
      size:Math.max(0,Number(f.size)||0),
      folderId:parsePositiveInt(f.folder_id)||folderIdHint||0,
      relPath,
      hasPreview:Boolean((f.has_preview||f.preview_url)&&OFFICE_PREVIEW_EXTS.has(ext)),
      isArchive:ext==='forklearn',
      supported,
      ...(supported?{}:{reason:unsupportedReason(ext)})
    }
  }

  if(target.kind==='file'){
    const meta=await fetchZyxfJson(`${target.origin}/api/files/${target.fileId}/url`,target.origin,reqOpts)
    let breadcrumbs=[]
    if(target.folderId>0){
      try{
        const folderData=await fetchZyxfJson(`${target.origin}/api/folders/${target.folderId}/contents`,target.origin,reqOpts)
        breadcrumbs=normalizeBreadcrumbs(folderData)
      }catch{}
    }
    const name=String(meta.name||target.title||`file-${target.fileId}`).trim()
    const ext=normalizeExt(meta.ext,name)
    const supported=IMPORTABLE_EXTS.has(ext)
    const hasPreview=Boolean(meta.preview_url&&OFFICE_PREVIEW_EXTS.has(ext))
    const relPrefix=breadcrumbs.length>1?breadcrumbs.slice(1).map(b=>b.name).join('/'):''
    const suggestedTitle=(breadcrumbs[0]?.name||stripExt(name)||target.title||'导入资料').slice(0,80)
    const files=[{
      id:target.fileId,
      name,
      ext,
      size:Math.max(0,Number(meta.size)||0),
      folderId:target.folderId,
      relPath:relPrefix?`${relPrefix}/${name}`:'',
      hasPreview,
      isArchive:ext==='forklearn',
      supported,
      ...(supported?{}:{reason:unsupportedReason(ext)})
    }]
    return {
      ok:true,
      source:'zyxf',
      origin:target.origin,
      kind:'file',
      fileId:target.fileId,
      folderId:target.folderId,
      suggestedTitle,
      breadcrumbs,
      breadcrumb:breadcrumbs.map(b=>b.name).join(' / '),
      folders:[],
      files,
      supportedCount:supported?1:0,
      skippedCount:supported?0:1,
      truncated:false
    }
  }

  // Folder resolution: single-level directory view by default (for interactive folder browser UI),
  // or recursive collection when recursive=true (e.g. "全选此夹").
  const rootData=await fetchZyxfJson(`${target.origin}/api/folders/${target.folderId}/contents`,target.origin,reqOpts)
  const breadcrumbs=normalizeBreadcrumbs(rootData,target.title)
  const folderName=String(rootData.folder?.name||breadcrumbs.at(-1)?.name||target.title||'').trim()
  const parentId=parsePositiveInt(rootData.folder?.parent_id)||null
  const suggestedTitle=(breadcrumbs[0]?.name||folderName||'导入课程').slice(0,80)
  const baseRelPrefix=breadcrumbs.length>1?breadcrumbs.slice(1).map(b=>b.name).join('/'):''

  const folders=(Array.isArray(rootData.folders)?rootData.folders:[])
    .map(sub=>({
      id:parsePositiveInt(sub?.id),
      name:String(sub?.name||'').trim(),
      parentId:parsePositiveInt(sub?.parent_id)||target.folderId,
      size:Math.max(0,Number(sub?.size)||0)
    }))
    .filter(s=>s.id>0&&s.name)

  if(!recursive){
    const files=[]
    for(const f of (Array.isArray(rootData.files)?rootData.files:[])){
      const entry=mapFileEntry(f,baseRelPrefix,target.folderId)
      if(entry) files.push(entry)
    }
    const supportedCount=files.filter(f=>f.supported).length
    return {
      ok:true,
      source:'zyxf',
      origin:target.origin,
      kind:'folder',
      folderId:target.folderId,
      parentId,
      folderName,
      suggestedTitle,
      breadcrumbs,
      breadcrumb:breadcrumbs.map(b=>b.name).join(' / '),
      folders,
      files,
      supportedCount,
      skippedCount:files.length-supportedCount,
      truncated:false
    }
  }

  const files=[]
  const visited=new Set([target.folderId])
  let truncated=false

  const collectFiles=(list,prefix,fid)=>{
    for(const f of (Array.isArray(list)?list:[])){
      if(files.length>=maxFiles){
        truncated=true
        return false
      }
      const entry=mapFileEntry(f,prefix,fid)
      if(entry) files.push(entry)
    }
    return true
  }

  collectFiles(rootData.files,baseRelPrefix,target.folderId)
  let queue=folders
    .map(sub=>({
      id:sub.id,
      prefix:baseRelPrefix?`${baseRelPrefix}/${sub.name}`:sub.name,
      depth:1
    }))
    .filter(s=>s.id>0&&!visited.has(s.id))

  while(queue.length&&!truncated){
    const batch=queue.splice(0,4)
    const results=await Promise.all(batch.map(async item=>{
      if(visited.has(item.id)) return null
      visited.add(item.id)
      try{
        const data=await fetchZyxfJson(`${target.origin}/api/folders/${item.id}/contents`,target.origin,reqOpts)
        return {item,data}
      }catch{
        return null
      }
    }))
    for(const entry of results){
      if(!entry||truncated) continue
      const {item,data}=entry
      collectFiles(data.files,item.prefix,item.id)
      if(!truncated&&item.depth<maxDepth&&Array.isArray(data.folders)){
        for(const sub of data.folders){
          const sid=parsePositiveInt(sub?.id)
          const sname=String(sub?.name||'').trim()
          if(sid>0&&sname&&!visited.has(sid)){
            queue.push({id:sid,prefix:item.prefix?`${item.prefix}/${sname}`:sname,depth:item.depth+1})
          }
        }
      }
    }
  }

  const supportedCount=files.filter(f=>f.supported).length
  return {
    ok:true,
    source:'zyxf',
    origin:target.origin,
    kind:'folder',
    folderId:target.folderId,
    parentId,
    folderName,
    suggestedTitle,
    breadcrumbs,
    breadcrumb:breadcrumbs.map(b=>b.name).join(' / '),
    folders,
    files,
    supportedCount,
    skippedCount:files.length-supportedCount,
    truncated
  }
}

async function fetchZyxfFile({origin:rawOrigin,fileId:rawFileId,preferPreview=true},opts={}){
  const fetchImpl=opts.fetchImpl||fetch
  const allowLocalHttp=!!opts.allowLocalHttp
  const maxBytes=Math.max(1024,Number(opts.maxBytes)||DEFAULT_MAX_FILE_BYTES)
  if(!isAllowedZyxfOrigin(rawOrigin,{allowLocalHttp})){
    throw Object.assign(new Error('来源域名不在允许列表中'),{status:400})
  }
  const origin=new URL(rawOrigin).origin
  const fileId=parsePositiveInt(rawFileId)
  if(!fileId) throw Object.assign(new Error('无效的文件编号'),{status:400})

  const reqOpts={fetchImpl,allowLocalHttp}
  const meta=await fetchZyxfJson(`${origin}/api/files/${fileId}/url`,origin,reqOpts)
  const name=String(meta.name||`file-${fileId}`).trim()
  const origExt=normalizeExt(meta.ext,name)
  if(!IMPORTABLE_EXTS.has(origExt)){
    throw Object.assign(new Error(unsupportedReason(origExt)),{status:400})
  }

  const wantsShadow=preferPreview!==false&&OFFICE_PREVIEW_EXTS.has(origExt)&&typeof meta.preview_url==='string'&&meta.preview_url.trim().length>0
  let buffer=null
  let usedShadowPdf=false
  let contentType='application/octet-stream'

  if(wantsShadow){
    try{
      const shadowUrl=new URL(meta.preview_url.trim(),origin).href
      const res=await safeFetchWithRedirects(shadowUrl,origin,{...reqOpts,timeoutMs:120000})
      if(res.ok){
        const buf=await readResponseBufferLimited(res,maxBytes)
        if(buf.length>=5&&buf.subarray(0,5).toString('ascii')==='%PDF-'){
          buffer=buf
          usedShadowPdf=true
          contentType='application/pdf'
        }
      }
    }catch{}
  }

  if(!buffer){
    if(typeof meta.url!=='string'||!meta.url.trim()){
      throw Object.assign(new Error('远端资料库未返回文件下载地址'),{status:502})
    }
    const origUrl=new URL(meta.url.trim(),origin).href
    const res=await safeFetchWithRedirects(origUrl,origin,{...reqOpts,timeoutMs:180000})
    if(!res.ok){
      throw Object.assign(new Error(`下载文件失败（HTTP ${res.status}）`),{status:res.status===404?404:502})
    }
    buffer=await readResponseBufferLimited(res,maxBytes)
    contentType=(res.headers?.get?.('content-type')||'application/octet-stream').split(';')[0].trim()||'application/octet-stream'
  }

  return {
    buffer,
    name,
    ext:usedShadowPdf?'pdf':origExt,
    origExt,
    usedShadowPdf,
    contentType,
    size:buffer.length
  }
}

module.exports={
  IMPORTABLE_EXTS,
  OFFICE_PREVIEW_EXTS,
  isAllowedZyxfOrigin,
  isSafeZyxfDownloadUrl,
  parseZyxfImportTarget,
  resolveZyxfImport,
  fetchZyxfFile
}
