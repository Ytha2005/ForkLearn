'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const http=require('node:http')
const zlib=require('node:zlib')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')

const {
  proxyFetch,
  resolveProxyForUrl,
  parseWinProxyServer,
  parseWinRegOutput,
  parseMacScutilOutput,
  hostMatchesNoProxy
}=require('../proxy-fetch')
const {credentials}=require('../credentials')
const {discoverDirect,probeVision}=require('../providers')
const {runDirectLLM}=require('../direct-llm')

test('proxy-fetch: Windows Registry / macOS scutil / NO_PROXY & CIDR / env precedence',()=>{
  const winReg=`
HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings
    ProxyEnable    REG_DWORD    0x1
    ProxyServer    REG_SZ    127.0.0.1:7890
    ProxyOverride    REG_SZ    localhost;127.*;192.168.0.0/16;*.local;<local>
`
  const parsedWin=parseWinRegOutput(winReg)
  assert.equal(parsedWin.enabled,true)
  assert.equal(parsedWin.server,'127.0.0.1:7890')
  assert.equal(parseWinProxyServer(parsedWin.server,'https:'),'http://127.0.0.1:7890')
  assert.equal(parseWinProxyServer('http=127.0.0.1:7890;https=127.0.0.1:7891;socks=127.0.0.1:7892','https:'),'http://127.0.0.1:7891')
  assert.equal(parseWinProxyServer('http=127.0.0.1:7890;https=127.0.0.1:7891','http:'),'http://127.0.0.1:7890')
  assert.equal(parseWinProxyServer('socks=127.0.0.1:1080','https:'),'')
  assert.equal(parseWinRegOutput('ProxyEnable    REG_DWORD    0x0\nProxyServer REG_SZ 127.0.0.1:7890').enabled,false)

  const macOut=`<dictionary> {
  ExceptionsList : <array> {
    0 : 192.168.0.0/16
    1 : 10.0.0.0/8
    2 : 127.0.0.1
    3 : localhost
    4 : *.local
    5 : *.internal.example
  }
  HTTPEnable : 1
  HTTPPort : 7890
  HTTPProxy : 127.0.0.1
  HTTPSEnable : 1
  HTTPSPort : 7890
  HTTPSProxy : 127.0.0.1
}`
  const parsedMac=parseMacScutilOutput(macOut)
  assert.equal(parsedMac.httpsProxy,'http://127.0.0.1:7890')
  assert.equal(parsedMac.httpProxy,'http://127.0.0.1:7890')
  assert.equal(hostMatchesNoProxy('127.0.0.1',[]),true)
  assert.equal(hostMatchesNoProxy('localhost',[]),true)
  assert.equal(hostMatchesNoProxy('192.168.3.4',parsedMac.noProxy),true)
  assert.equal(hostMatchesNoProxy('10.2.3.4',parsedMac.noProxy),true)
  assert.equal(hostMatchesNoProxy('api.internal.example',parsedMac.noProxy),true)
  assert.equal(hostMatchesNoProxy('aihub.top',parsedMac.noProxy),false)
  assert.equal(hostMatchesNoProxy('intranet',['<local>']),true)
  assert.equal(hostMatchesNoProxy('aihub.top',['<local>']),false)

  // Env proxy wins over OS proxy; loopback always bypassed; OS proxy used when env empty
  const fakeSys=()=>({httpsProxy:'http://127.0.0.1:10809',httpProxy:'http://127.0.0.1:10809',noProxy:['direct.example']})
  assert.equal(resolveProxyForUrl('https://aihub.top/v1/models',{env:{HTTPS_PROXY:'http://127.0.0.1:7890'},readSys:fakeSys}),'http://127.0.0.1:7890')
  assert.equal(resolveProxyForUrl('http://127.0.0.1:4818/api/keys',{env:{HTTPS_PROXY:'http://127.0.0.1:7890',HTTP_PROXY:'http://127.0.0.1:7890'},readSys:fakeSys}),'')
  assert.equal(resolveProxyForUrl('https://aihub.top/v1/models',{env:{},readSys:fakeSys}),'http://127.0.0.1:10809')
  assert.equal(resolveProxyForUrl('https://direct.example/v1/models',{env:{},readSys:fakeSys}),'')
  assert.equal(resolveProxyForUrl('https://aihub.top/v1/models',{env:{ALL_PROXY:'http://127.0.0.1:8888'},readSys:()=>({httpsProxy:'',httpProxy:'',noProxy:[]})}),'http://127.0.0.1:8888')
  // socks5:// in ALL_PROXY is ignored cleanly (falls back to OS/direct)
  assert.equal(resolveProxyForUrl('https://aihub.top/v1/models',{env:{ALL_PROXY:'socks5://127.0.0.1:1080'},readSys:()=>({httpsProxy:'',httpProxy:'',noProxy:[]})}),'')
})

test('proxy-fetch: real HTTP proxy forwarding, gzip decode, stale-proxy fallback, and redirect security',async t=>{
  const proxySeen=[]
  const proxySrv=http.createServer((req,res)=>{
    proxySeen.push({method:req.method,url:req.url,ua:req.headers['user-agent'],auth:req.headers.authorization||''})
    if(req.url.includes('/gzip')) {
      const payload=zlib.gzipSync(Buffer.from(JSON.stringify({ok:true,via:'proxy-gzip'})))
      res.writeHead(200,{'Content-Type':'application/json','Content-Encoding':'gzip'})
      res.end(payload)
      return
    }
    if(req.url.includes('/redir-xhost')) {
      res.writeHead(302,{Location:'http://other.example/final'})
      res.end()
      return
    }
    if(req.url.includes('/final')) {
      res.writeHead(200,{'Content-Type':'application/json'})
      res.end(JSON.stringify({ok:true,authSeen:req.headers.authorization||''}))
      return
    }
    res.writeHead(200,{'Content-Type':'application/json'})
    res.end(JSON.stringify({ok:true,via:'proxy'}))
  })
  await new Promise((ok,no)=>proxySrv.on('error',no).listen(0,'127.0.0.1',ok))
  t.after(()=>proxySrv.close())
  const proxyUrl=`http://127.0.0.1:${proxySrv.address().port}`

  // 1. Proxied JSON + gzip auto-decompression + default User-Agent
  const r1=await proxyFetch('http://relay.example/gzip',{},{resolveProxy:()=>proxyUrl})
  assert.equal(r1.status,200)
  assert.deepEqual(await r1.json(),{ok:true,via:'proxy-gzip'})
  assert.equal(proxySeen[0].ua,'ForkLearn/1.0')

  // 2. Cross-host redirect strips Authorization header
  const r2=await proxyFetch('http://relay.example/redir-xhost',{headers:{Authorization:'Bearer sk-secret'}},{resolveProxy:()=>proxyUrl})
  assert.equal(r2.status,200)
  assert.deepEqual(await r2.json(),{ok:true,authSeen:''})

  // 3. HTTPS -> HTTP downgrade redirect is rejected even on direct fetch
  await assert.rejects(
    proxyFetch('https://relay.example/v1/models',{},{
      resolveProxy:()=>'',
      directFetch:async()=>new Response('',{status:302,headers:{Location:'http://relay.example/v1/models'}})
    }),
    /HTTPS → HTTP/
  )

  // 4. Stale proxy pointing to closed local port automatically falls back to directFetch
  const deadSrv=http.createServer(()=>{})
  await new Promise(ok=>deadSrv.listen(0,'127.0.0.1',ok))
  const deadPort=deadSrv.address().port
  await new Promise(ok=>deadSrv.close(ok))
  let directCalled=0
  const r4=await proxyFetch('https://relay.example/v1/models',{},{
    resolveProxy:()=>`http://127.0.0.1:${deadPort}`,
    directFetch:async()=>{directCalled++;return Response.json({ok:true,fallback:true})}
  })
  assert.equal(directCalled,1)
  assert.deepEqual(await r4.json(),{ok:true,fallback:true})

  // 5. HTTPS CONNECT tunnel must write HTTP/TLS strictly over the CONNECT socket (never bypass via direct DNS/TCP)
  let connectAuthority=''
  let sawTlsClientHello=false
  const connectSrv=http.createServer((_req,res)=>{res.writeHead(405);res.end()})
  connectSrv.on('connect',(req,clientSocket)=>{
    connectAuthority=req.url
    clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
    clientSocket.once('data',chunk=>{
      // TLS ClientHello record starts with 0x16 0x03 and carries SNI hostname in plaintext
      sawTlsClientHello=chunk.length>5&&chunk[0]===0x16&&chunk[1]===0x03&&chunk.includes(Buffer.from('never-resolve.invalid'))
      clientSocket.destroy()
    })
  })
  await new Promise((ok,no)=>connectSrv.on('error',no).listen(0,'127.0.0.1',ok))
  t.after(()=>connectSrv.close())
  const connectProxyUrl=`http://127.0.0.1:${connectSrv.address().port}`
  await assert.rejects(
    proxyFetch('https://never-resolve.invalid/ping',{},{
      resolveProxy:()=>connectProxyUrl,
      directFetch:async()=>{throw Error('MUST_NOT_FALLBACK_DIRECT')}
    }),
    err=>!String(err?.code||'').includes('ENOTFOUND')&&!String(err?.message||'').includes('MUST_NOT_FALLBACK_DIRECT')
  )
  assert.equal(connectAuthority,'never-resolve.invalid:443')
  assert.equal(sawTlsClientHello,true)
})

test('credentials & providers: /v1/models priority, Cloudflare 403 diagnosis, and saved-key Base URL override',async()=>{
  // 1. Unversioned relay (e.g. https://aihub.top) tries /v1/models BEFORE /models
  const seen=[]
  const creds=credentials(null,async(url,opt)=>{
    seen.push({url,accept:opt.headers.accept,ua:opt.headers['user-agent']})
    if(url==='https://aihub.top/v1/models') return Response.json({data:[{id:'gpt-5.4'},{id:'claude-sonnet-4-6'}]})
    return new Response('not found',{status:404})
  })
  const list=await creds.discover('openai',{key:'sk-test',preset:'custom',base:'https://aihub.top',wireFormat:'responses'})
  assert.deepEqual(list,['claude-sonnet-4-6','gpt-5.4'])
  assert.equal(seen.length,1)
  assert.equal(seen[0].url,'https://aihub.top/v1/models')
  assert.equal(seen[0].accept,'application/json')
  assert.equal(seen[0].ua,'ForkLearn/1.0')

  // 2. Saved key + modified Base URL (empty key input) reuses saved key against NEW Base URL
  creds.configure('openai',{key:'sk-saved-123',preset:'custom',base:'https://aihub.top',models:['gpt-5.4']})
  const seen2=[]
  const creds2=credentials(null,async(url,opt)=>{
    seen2.push({url,auth:opt.headers.authorization})
    if(url==='https://aihub.dog/v1/models') return Response.json({data:[{id:'gpt-5.4-fast'}]})
    return new Response('{}',{status:404})
  })
  creds2.configure('openai',{key:'sk-saved-123',preset:'custom',base:'https://aihub.top',models:['gpt-5.4']})
  const dogModels=await creds2.discover('openai',{key:'',preset:'custom',base:'https://aihub.dog',wireFormat:'responses'})
  assert.deepEqual(dogModels,['gpt-5.4-fast'])
  assert.equal(seen2[0].url,'https://aihub.dog/v1/models')
  assert.equal(seen2[0].auth,'Bearer sk-saved-123')

  // 3. Cloudflare Managed Challenge 403 gives clear Cloudflare message instead of misleading API Key error
  const cfHtml='<!DOCTYPE html><html><head><title>Just a moment...</title></head><body>cf-chl-opt</body></html>'
  const cfResp=()=>new Response(cfHtml,{status:403,headers:{'content-type':'text/html; charset=UTF-8','cf-mitigated':'challenge'}})
  const cfCreds=credentials(null,async()=>cfResp())
  await assert.rejects(
    cfCreds.discover('openai',{key:'sk-ok',preset:'custom',base:'https://aihub.top',wireFormat:'responses'}),
    /Cloudflare 安全验证.*系统代理/
  )
  await assert.rejects(
    discoverDirect({provider:'compatible',base:'https://aihub.top',key:'sk-ok'},async()=>cfResp()),
    /Cloudflare 安全验证.*系统代理/
  )
  await assert.rejects(
    probeVision({provider:'compatible',base:'https://aihub.top/v1',model:'gpt-5.4',key:'sk-ok'},async()=>cfResp()),
    /Cloudflare 安全验证.*系统代理/
  )
  await assert.rejects(
    runDirectLLM({
      upstream:{key:'sk-ok',base:'https://aihub.top/v1',wireFormat:'chat',models:['gpt-5.4']},
      prompt:'hi',
      sendFetch:async()=>cfResp(),
      retryBaseMs:5
    }),
    /Cloudflare 安全验证.*系统代理/
  )
})

test('web/study.js: withRenderTimeout pauses while document.hidden and resetSharedPdfWorker debounces rapid resets',()=>{
  const src=readFileSync(join(__dirname,'..','web','study.js'),'utf8')
  assert.match(src,/function withRenderTimeout[\s\S]{0,900}document\.hidden===true/)
  assert.match(src,/document\.addEventListener\('visibilitychange',tick\)/)
  assert.match(src,/let lastPdfWorkerResetAt=0[\s\S]{0,200}now-lastPdfWorkerResetAt<3000/)
})
