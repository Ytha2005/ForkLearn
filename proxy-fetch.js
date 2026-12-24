'use strict'
// Zero-dependency proxy-aware fetch for Node 22/24 (works inside hot-update overlays too).
// Automatically honors HTTP_PROXY/HTTPS_PROXY/NO_PROXY env vars AND OS System Proxy
// (Windows Registry Internet Settings + macOS scutil --proxy) so overseas/Cloudflare relays
// (e.g. aihub.top) route cleanly through Clash / v2rayN / Mihomo just like Codex CLI.
// Falls back cleanly to direct fetch if no proxy is active or if a stale local proxy refuses connection.
const http=require('node:http')
const https=require('node:https')
const net=require('node:net')
const tls=require('node:tls')
const zlib=require('node:zlib')
const {Readable}=require('node:stream')
const {execFileSync}=require('node:child_process')

const DEFAULT_USER_AGENT='ForkLearn/1.0'
const MAX_REDIRECTS=3

function isLoopbackHost(host='') {
  const h=String(host||'').toLowerCase().replace(/^\[|\]$/g,'')
  return !h||h==='localhost'||h==='127.0.0.1'||h==='::1'||h.endsWith('.localhost')
}

function parseNoProxyList(raw='') {
  return String(raw||'')
    .split(/[;,\s]+/)
    .map(s=>s.trim().toLowerCase())
    .filter(Boolean)
}

function parseIpv4(ip) {
  const m=/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip)
  if(!m) return null
  let n=0
  for(let i=1;i<=4;i++) {
    const o=Number(m[i])
    if(o>255) return null
    n=(n<<8)|o
  }
  return n>>>0
}

function hostMatchesCidr(host,cidr) {
  const slash=cidr.indexOf('/')
  if(slash<=0) return false
  const bits=Number(cidr.slice(slash+1))
  if(!Number.isInteger(bits)||bits<0||bits>32) return false
  const ipNum=parseIpv4(host)
  const netNum=parseIpv4(cidr.slice(0,slash))
  if(ipNum===null||netNum===null) return false
  const mask=bits===0?0:((0xffffffff<<(32-bits))>>>0)
  return (ipNum&mask)===(netNum&mask)
}

function hostMatchesNoProxy(hostname,noProxyEntries=[]) {
  const host=String(hostname||'').toLowerCase().replace(/^\[|\]$/g,'')
  if(isLoopbackHost(host)) return true
  for(const raw of noProxyEntries) {
    if(raw==='*'||raw==='<local>') {
      if(raw==='*') return true
      if(!host.includes('.')) return true
      continue
    }
    if(raw.includes('/')&&hostMatchesCidr(host,raw)) return true
    const rule=raw.replace(/:\d+$/,'')
    if(!rule) continue
    if(rule.startsWith('*.')) {
      const sfx=rule.slice(1)
      if(host.endsWith(sfx)||host===rule.slice(2)) return true
    } else if(rule.startsWith('.')) {
      if(host.endsWith(rule)||host===rule.slice(1)) return true
    } else if(host===rule||host.endsWith('.'+rule)) {
      return true
    }
  }
  return false
}

function normalizeProxyUrl(raw) {
  let s=String(raw||'').trim()
  if(!s) return ''
  if(!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(s)) s='http://'+s
  try {
    const u=new URL(s)
    if(u.protocol!=='http:'&&u.protocol!=='https:') return ''
    if(!u.hostname) return ''
    return u.href.replace(/\/+$/,'')
  } catch {
    return ''
  }
}

function parseWinProxyServer(raw='',targetProtocol='https:') {
  const s=String(raw||'').trim()
  if(!s) return ''
  if(!s.includes('=')) return normalizeProxyUrl(s)
  const map={}
  for(const part of s.split(';')) {
    const eq=part.indexOf('=')
    if(eq<=0) continue
    const k=part.slice(0,eq).trim().toLowerCase()
    const v=part.slice(eq+1).trim()
    if(k&&v) map[k]=v
  }
  const want=targetProtocol==='http:'?'http':'https'
  return normalizeProxyUrl(map[want]||map.https||map.http||'')
}

function parseWinRegOutput(text='') {
  const enableM=/ProxyEnable\s+REG_DWORD\s+(?:0x)?([0-9a-f]+)/i.exec(text)
  const enabled=enableM?parseInt(enableM[1],16)!==0:false
  if(!enabled) return {enabled:false,server:'',noProxy:[]}
  const srvM=/ProxyServer\s+REG_SZ\s+([^\r\n]+)/i.exec(text)
  const ovrM=/ProxyOverride\s+REG_SZ\s+([^\r\n]+)/i.exec(text)
  return {
    enabled:true,
    server:srvM?srvM[1].trim():'',
    noProxy:parseNoProxyList(ovrM?ovrM[1]:'')
  }
}

function parseMacScutilOutput(text='') {
  const getVal=k=>{
    const m=new RegExp(`^\\s*${k}\\s*:\\s*(.+)$`,'m').exec(text)
    return m?m[1].trim():''
  }
  const httpsEn=getVal('HTTPSEnable')==='1'
  const httpEn=getVal('HTTPEnable')==='1'
  const httpsProxy=httpsEn&&getVal('HTTPSProxy')&&getVal('HTTPSPort')
    ?normalizeProxyUrl(`${getVal('HTTPSProxy')}:${getVal('HTTPSPort')}`):''
  const httpProxy=httpEn&&getVal('HTTPProxy')&&getVal('HTTPPort')
    ?normalizeProxyUrl(`${getVal('HTTPProxy')}:${getVal('HTTPPort')}`):''
  const noProxy=[]
  const exBlock=/ExceptionsList\s*:\s*<array>\s*\{([\s\S]*?)\}/m.exec(text)
  if(exBlock) {
    for(const line of exBlock[1].split('\n')) {
      const m=/^\s*\d+\s*:\s*(.+)$/.exec(line)
      if(m) noProxy.push(m[1].trim().toLowerCase())
    }
  }
  return {httpsProxy,httpProxy,noProxy}
}

let sysProxyCache={at:0,data:null}
let proxyProbeCache=new Map()
function readSystemProxy(platform=process.platform,run=execFileSync) {
  const now=Date.now()
  if(sysProxyCache.data&&now-sysProxyCache.at<4000) return sysProxyCache.data
  let data={httpsProxy:'',httpProxy:'',noProxy:[]}
  try {
    if(platform==='win32') {
      const out=run('reg.exe',['query','HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'],{
        encoding:'utf8',timeout:600,windowsHide:true,stdio:['ignore','pipe','ignore']
      })
      const parsed=parseWinRegOutput(out)
      if(parsed.enabled&&parsed.server) {
        data={
          httpsProxy:parseWinProxyServer(parsed.server,'https:'),
          httpProxy:parseWinProxyServer(parsed.server,'http:'),
          noProxy:parsed.noProxy
        }
      }
    } else if(platform==='darwin') {
      const out=run('/usr/sbin/scutil',['--proxy'],{
        encoding:'utf8',timeout:600,stdio:['ignore','pipe','ignore']
      })
      data=parseMacScutilOutput(out)
    }
  } catch {}
  sysProxyCache={at:now,data}
  return data
}

function resolveProxyForUrl(targetUrl,{env=process.env,platform=process.platform,readSys=readSystemProxy}={}) {
  let u
  try { u=new URL(String(targetUrl)) } catch { return '' }
  if(u.protocol!=='https:'&&u.protocol!=='http:') return ''
  if(isLoopbackHost(u.hostname)) return ''

  const envNoProxy=parseNoProxyList(env.NO_PROXY||env.no_proxy||'')
  const envHttps=normalizeProxyUrl(env.HTTPS_PROXY||env.https_proxy||'')
  const envHttp=normalizeProxyUrl(env.HTTP_PROXY||env.http_proxy||'')
  const envAll=normalizeProxyUrl(env.ALL_PROXY||env.all_proxy||'')
  if(envHttps||envHttp||envAll) {
    if(hostMatchesNoProxy(u.hostname,envNoProxy)) return ''
    return u.protocol==='https:'?(envHttps||envHttp||envAll):(envHttp||envHttps||envAll)
  }

  const sys=readSys(platform)
  if(!sys||( !sys.httpsProxy && !sys.httpProxy )) return ''
  if(hostMatchesNoProxy(u.hostname,sys.noProxy||[])) return ''
  return u.protocol==='https:'?(sys.httpsProxy||sys.httpProxy):(sys.httpProxy||sys.httpsProxy)
}

function toPlainHeaders(raw) {
  const out={}
  if(!raw) return out
  if(typeof raw.forEach==='function') {
    raw.forEach((v,k)=>{ out[k]=v })
    return out
  }
  if(Array.isArray(raw)) {
    for(const [k,v] of raw) out[k]=v
    return out
  }
  for(const [k,v] of Object.entries(raw)) {
    if(v!==undefined&&v!==null) out[k]=String(v)
  }
  return out
}

function buildHeadersObject(rawHeaders) {
  const h=new Headers()
  for(const [k,v] of Object.entries(rawHeaders||{})) {
    if(v===undefined) continue
    if(Array.isArray(v)) {
      for(const item of v) h.append(k,String(item))
    } else {
      h.set(k,String(v))
    }
  }
  return h
}

function bodyToBuffer(body) {
  if(body==null) return null
  if(Buffer.isBuffer(body)) return body
  if(typeof body==='string') return Buffer.from(body,'utf8')
  if(body instanceof Uint8Array) return Buffer.from(body.buffer,body.byteOffset,body.byteLength)
  if(body instanceof ArrayBuffer) return Buffer.from(body)
  return Buffer.from(String(body),'utf8')
}

function tunnelFetchOnce(targetUrl,proxyUrl,init={}) {
  return new Promise((resolve,reject)=>{
    const u=new URL(targetUrl)
    const p=new URL(proxyUrl)
    const method=String(init.method||'GET').toUpperCase()
    const reqHeaders=toPlainHeaders(init.headers)
    if(!Object.keys(reqHeaders).some(k=>k.toLowerCase()==='user-agent')) {
      reqHeaders['User-Agent']=DEFAULT_USER_AGENT
    }
    const payload=bodyToBuffer(init.body)
    if(payload&&!Object.keys(reqHeaders).some(k=>k.toLowerCase()==='content-length')) {
      reqHeaders['Content-Length']=String(payload.length)
    }
    const signal=init.signal||null
    if(signal?.aborted) return reject(signal.reason||Object.assign(Error('This operation was aborted'),{name:'AbortError'}))

    let settled=false
    let connectReq=null, innerReq=null, tunnelSock=null, tlsSock=null
    const cleanupAbort=()=>{ if(signal) signal.removeEventListener('abort',onAbort) }
    const fail=(err,isProxyConnErr=false)=>{
      if(settled) return
      settled=true
      cleanupAbort()
      try{connectReq?.destroy()}catch{}
      try{innerReq?.destroy()}catch{}
      try{tlsSock?.destroy()}catch{}
      try{tunnelSock?.destroy()}catch{}
      if(isProxyConnErr&&err&&typeof err==='object') err._proxyConnectFailed=true
      reject(err)
    }
    const onAbort=()=>{
      const reason=signal?.reason||Object.assign(Error('This operation was aborted'),{name:'AbortError'})
      fail(reason,false)
    }
    if(signal) signal.addEventListener('abort',onAbort,{once:true})

    const proxyAuth=p.username||p.password
      ?'Basic '+Buffer.from(decodeURIComponent(p.username)+':'+decodeURIComponent(p.password)).toString('base64')
      :''
    const proxyPort=Number(p.port)||(p.protocol==='https:'?443:80)
    const proxyTransport=p.protocol==='https:'?https:http

    const finishResponse=res=>{
      if(settled) return
      settled=true
      cleanupAbort()
      const status=res.statusCode||502
      const headers=buildHeadersObject(res.headers)
      const nullBody=status===204||status===205||status===304||method==='HEAD'
      const closeTransport=()=>{
        try{tlsSock?.end?.();tlsSock?.destroy?.()}catch{}
        try{tunnelSock?.end?.();tunnelSock?.destroy?.()}catch{}
      }
      if(nullBody) {
        try{res.resume()}catch{}
        res.once('end',closeTransport)
        res.once('close',closeTransport)
        const resp=new Response(null,{status,statusText:res.statusMessage||'',headers})
        try{Object.defineProperty(resp,'url',{value:targetUrl})}catch{}
        return resolve(resp)
      }
      let bodyStream=res
      const enc=String(res.headers['content-encoding']||'').trim().toLowerCase()
      let decoder=null
      if(enc==='gzip'||enc==='x-gzip') decoder=zlib.createGunzip()
      else if(enc==='deflate') decoder=zlib.createInflate()
      else if(enc==='br') decoder=zlib.createBrotliDecompress()
      if(decoder) {
        res.pipe(decoder)
        res.on('error',err=>decoder.destroy(err))
        bodyStream=decoder
        headers.delete('content-encoding')
        headers.delete('content-length')
      }
      bodyStream.once('end',closeTransport)
      bodyStream.once('close',closeTransport)
      if(signal) {
        const abortStream=()=>{ try{bodyStream.destroy()}catch{}; try{res.destroy()}catch{}; closeTransport() }
        if(signal.aborted) abortStream()
        else {
          signal.addEventListener('abort',abortStream,{once:true})
          bodyStream.once('close',()=>signal.removeEventListener('abort',abortStream))
        }
      }
      const webBody=Readable.toWeb(bodyStream)
      const resp=new Response(webBody,{status,statusText:res.statusMessage||'',headers})
      try{Object.defineProperty(resp,'url',{value:targetUrl})}catch{}
      resolve(resp)
    }

    if(u.protocol==='http:') {
      const h={...reqHeaders,Host:u.host,Connection:'close'}
      if(proxyAuth) h['Proxy-Authorization']=proxyAuth
      innerReq=proxyTransport.request({
        hostname:p.hostname,
        port:proxyPort,
        method,
        path:u.href,
        headers:h,
        agent:false
      },finishResponse)
      innerReq.on('error',err=>fail(err,true))
      if(payload) innerReq.write(payload)
      innerReq.end()
      return
    }

    const targetPort=Number(u.port)||443
    const authority=`${u.hostname}:${targetPort}`
    const connectHeaders={Host:authority,'Proxy-Connection':'close'}
    if(proxyAuth) connectHeaders['Proxy-Authorization']=proxyAuth

    connectReq=proxyTransport.request({
      hostname:p.hostname,
      port:proxyPort,
      method:'CONNECT',
      path:authority,
      headers:connectHeaders,
      agent:false
    })
    connectReq.on('connect',(res,socket,head)=>{
      if(settled) { try{socket.destroy()}catch{}; return }
      if(res.statusCode!==200) {
        try{socket.destroy()}catch{}
        return fail(Error('Proxy CONNECT failed: HTTP '+res.statusCode),true)
      }
      tunnelSock=socket
      if(head&&head.length) socket.unshift(head)
      tlsSock=tls.connect({
        socket,
        servername:u.hostname,
        ALPNProtocols:['http/1.1']
      })
      tlsSock.on('error',err=>fail(err,false))
      // Use http.request with createConnection (and NO agent:false) so Node writes HTTP/1.1 strictly
      // over the already-upgraded TLSSocket instead of spawning an https.Agent that dials target directly.
      innerReq=http.request({
        hostname:u.hostname,
        port:targetPort,
        path:u.pathname+u.search,
        method,
        headers:{Host:u.host,Connection:'close',...reqHeaders},
        createConnection:()=>tlsSock
      },finishResponse)
      innerReq.on('error',err=>fail(err,false))
      if(payload) innerReq.write(payload)
      innerReq.end()
    })
    connectReq.on('error',err=>fail(err,true))
    connectReq.end()
  })
}

function stripSensitiveHeaders(rawHeaders) {
  const plain=toPlainHeaders(rawHeaders)
  for(const k of Object.keys(plain)) {
    const low=k.toLowerCase()
    if(low==='authorization'||low==='x-api-key'||low==='x-goog-api-key'||low==='cookie') delete plain[k]
  }
  return plain
}

async function proxyFetch(input,init={},opts={}) {
  const rawUrl=typeof input==='string'?input:(input instanceof URL?input.href:String(input?.url||input||''))
  const redirectMode=init.redirect||'follow'
  const directFetch=opts.directFetch||globalThis.fetch
  const resolveFn=opts.resolveProxy||resolveProxyForUrl

  let curUrl=rawUrl
  let curInit=init
  for(let hop=0;hop<=MAX_REDIRECTS;hop++) {
    const proxyUrl=resolveFn(curUrl)
    const directInit=redirectMode==='manual'?curInit:{...curInit,redirect:'manual'}
    let res
    if(!proxyUrl) {
      res=await directFetch(curUrl,directInit)
    } else {
      try {
        res=await tunnelFetchOnce(curUrl,proxyUrl,curInit)
      } catch(err) {
        // Stale OS proxy pointing to a closed local port (e.g. Clash exited): fall back cleanly to direct!
        if(err?._proxyConnectFailed&&!curInit.signal?.aborted) {
          res=await directFetch(curUrl,directInit)
        } else {
          throw err
        }
      }
    }
    if(res.status>=300&&res.status<400) {
      const loc=res.headers.get('location')
      if(!loc||redirectMode==='manual') return res
      if(redirectMode==='error') throw TypeError('Unexpected redirect')
      const next=new URL(loc,curUrl)
      const prev=new URL(curUrl)
      if(prev.protocol==='https:'&&next.protocol!=='https:') {
        throw Error('拒绝不安全的 HTTPS → HTTP 降级重定向')
      }
      try { await res.body?.cancel?.() } catch {}
      let nextInit=curInit
      if(prev.host!==next.host&&curInit.headers) {
        nextInit={...nextInit,headers:stripSensitiveHeaders(curInit.headers)}
      }
      if(res.status===303&&nextInit.method&&nextInit.method!=='GET'&&nextInit.method!=='HEAD') {
        nextInit={...nextInit,method:'GET',body:undefined}
      }
      curInit=nextInit
      curUrl=next.href
      continue
    }
    return res
  }
  throw Error('重定向次数过多')
}

function mergeNoProxy(existing='',extras=[]) {
  const seen=new Set()
  const out=[]
  for(const raw of ['127.0.0.1','localhost','::1',...parseNoProxyList(existing),...(Array.isArray(extras)?extras:parseNoProxyList(extras))]) {
    const s=String(raw||'').trim()
    if(!s||s==='*'||s.toLowerCase()==='<local>') continue
    const key=s.toLowerCase()
    if(seen.has(key)) continue
    seen.add(key)
    out.push(key)
  }
  return out.join(',')
}

function probeTcpReachable(host,port,timeoutMs=250) {
  const cacheKey=`${host}:${port}`
  const now=Date.now()
  const cached=proxyProbeCache.get(cacheKey)
  if(cached&&now-cached.at<8000) return Promise.resolve(cached.ok)
  return new Promise(resolve=>{
    let settled=false
    const done=ok=>{
      if(settled) return
      settled=true
      proxyProbeCache.set(cacheKey,{at:Date.now(),ok})
      if(proxyProbeCache.size>32) proxyProbeCache.delete(proxyProbeCache.keys().next().value)
      try{sock.destroy()}catch{}
      resolve(ok)
    }
    let sock
    try {
      sock=net.createConnection({host,port})
      sock.setTimeout(timeoutMs)
      sock.once('connect',()=>done(true))
      sock.once('timeout',()=>done(false))
      sock.once('error',()=>done(false))
      sock.unref?.()
    } catch {
      done(false)
    }
  })
}

async function resolveCliProxyEnv(baseEnv=process.env,{platform=process.platform,readSys=readSystemProxy,probe=probeTcpReachable}={}) {
  const src=baseEnv||{}
  const hasExplicit=!!(
    normalizeProxyUrl(src.HTTPS_PROXY||src.https_proxy||'')||
    normalizeProxyUrl(src.HTTP_PROXY||src.http_proxy||'')||
    String(src.ALL_PROXY||src.all_proxy||'').trim()
  )
  if(hasExplicit) {
    const noProxy=mergeNoProxy(src.NO_PROXY||src.no_proxy||'')
    return {...src,NO_PROXY:noProxy,no_proxy:noProxy}
  }
  const sys=readSys(platform)
  const httpsUrl=sys?.httpsProxy||sys?.httpProxy||''
  const httpUrl=sys?.httpProxy||sys?.httpsProxy||''
  if(!httpsUrl&&!httpUrl) return src
  let probeUrl
  try { probeUrl=new URL(httpsUrl||httpUrl) } catch { return src }
  const port=Number(probeUrl.port)||(probeUrl.protocol==='https:'?443:80)
  const reachable=await probe(probeUrl.hostname,port,250)
  if(!reachable) return src
  const noProxy=mergeNoProxy(src.NO_PROXY||src.no_proxy||'',sys?.noProxy||[])
  return {
    ...src,
    HTTPS_PROXY:httpsUrl,
    https_proxy:httpsUrl,
    HTTP_PROXY:httpUrl,
    http_proxy:httpUrl,
    NO_PROXY:noProxy,
    no_proxy:noProxy
  }
}

function resetProxyCache() {
  sysProxyCache={at:0,data:null}
  proxyProbeCache.clear()
}

module.exports={
  proxyFetch,
  resolveProxyForUrl,
  resolveCliProxyEnv,
  mergeNoProxy,
  parseWinProxyServer,
  parseWinRegOutput,
  parseMacScutilOutput,
  hostMatchesNoProxy,
  resetProxyCache
}
