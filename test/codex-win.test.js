'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const http=require('node:http')
const net=require('node:net')
const {mkdtempSync,rmSync,writeFileSync,readFileSync,chmodSync,existsSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')

const vm=require('node:vm')
const {isolatedCodexHome,clearIsolatedCodexModelCache,listModels}=require('../agents')
const {resolveCliProxyEnv,mergeNoProxy,resetProxyCache}=require('../proxy-fetch')
const codex=require('../codex')
const {createServer}=require('../server')

const isWin=process.platform==='win32'

function makeTmp(t) {
  const d=mkdtempSync(join(tmpdir(),'fl-codex-win-'))
  t.after(()=>rmSync(d,{recursive:true,force:true}))
  return d
}

function makeFakeCodex(dir,body) {
  const js=join(dir,'fake-codex.js')
  writeFileSync(js,`'use strict'\n${body}\n`)
  if(isWin) {
    const cmd=join(dir,'fake-codex.cmd')
    writeFileSync(cmd,`@echo off\r\n"${process.execPath}" "${js}" %*\r\n`)
    return cmd
  }
  const sh=join(dir,'fake-codex')
  writeFileSync(sh,`#!/bin/sh\nexec "${process.execPath}" "${js}" "$@"\n`)
  chmodSync(sh,0o755)
  return sh
}

test('isolatedCodexHome: live-syncs updated auth.json (even from stale copy) and syncs/cleans config.toml',t=>{
  const home=makeTmp(t)
  const srcDir=makeTmp(t)
  const srcAuth=join(srcDir,'auth.json')
  const srcCfg=join(srcDir,'config.toml')

  // 1. Seed a stale v1.0.6 copy in codex-isolated/auth.json (simulating Windows non-symlink fallback)
  const isoDir=join(home,'codex-isolated')
  fs.mkdirSync(isoDir,{recursive:true})
  const dstAuth=join(isoDir,'auth.json')
  writeFileSync(dstAuth,JSON.stringify({auth_mode:'chatgpt',last_refresh:'2026-12-01T00:00:00Z',tokens:{access_token:'stale-tok'}}))
  writeFileSync(srcAuth,JSON.stringify({auth_mode:'chatgpt',last_refresh:'2026-12-24T12:00:00Z',tokens:{access_token:'fresh-tok'}}))
  writeFileSync(srcCfg,'model_provider = "custom"\ncli_auth_credentials_store = "file"\n')

  const iso=isolatedCodexHome(home,srcDir)
  assert.equal(iso,isoDir)
  assert.equal(JSON.parse(readFileSync(dstAuth,'utf8')).tokens.access_token,'fresh-tok')
  assert.match(readFileSync(join(isoDir,'config.toml'),'utf8'),/model_provider = "custom"/)

  // 2. Updating config.toml propagates; deleting config.toml removes stale isolated copy
  writeFileSync(srcCfg,'model_provider = "updated"\n')
  isolatedCodexHome(home,srcDir)
  assert.match(readFileSync(join(isoDir,'config.toml'),'utf8'),/model_provider = "updated"/)
  rmSync(srcCfg)
  isolatedCodexHome(home,srcDir)
  assert.equal(existsSync(join(isoDir,'config.toml')),false)

  // 3. When dstAuth is a separate regular file with strictly newer last_refresh and srcAuth has NOT changed, do not clobber dstAuth
  const home2=makeTmp(t)
  const srcDir2=makeTmp(t)
  const iso2=join(home2,'codex-isolated')
  fs.mkdirSync(iso2,{recursive:true})
  const srcAuth2=join(srcDir2,'auth.json')
  const dstAuth2=join(iso2,'auth.json')
  const oldSrc=JSON.stringify({auth_mode:'chatgpt',last_refresh:'2026-12-20T00:00:00Z',tokens:{access_token:'older-src'}})
  const newerDst=JSON.stringify({auth_mode:'chatgpt',last_refresh:'2026-12-24T15:00:00Z',tokens:{access_token:'newer-dst'}})
  writeFileSync(srcAuth2,oldSrc)
  writeFileSync(dstAuth2,newerDst)
  isolatedCodexHome(home2,srcDir2)
  assert.equal(JSON.parse(readFileSync(dstAuth2,'utf8')).tokens.access_token,'newer-dst')

  // 4. Once srcAuth2 rotates again (newer last_refresh), isolatedCodexHome picks up the new token
  const rotatedSrc=JSON.stringify({auth_mode:'chatgpt',last_refresh:'2026-12-25T00:00:00Z',tokens:{access_token:'rotated-src'}})
  writeFileSync(srcAuth2,rotatedSrc)
  isolatedCodexHome(home2,srcDir2)
  assert.equal(JSON.parse(readFileSync(dstAuth2,'utf8')).tokens.access_token,'rotated-src')
})

test('resolveCliProxyEnv: injects reachable OS proxy with loopback NO_PROXY, skips dead proxy, preserves explicit env',async t=>{
  resetProxyCache()
  // Start a real local TCP listener to test reachability probe
  const srv=net.createServer(sock=>sock.destroy())
  await new Promise((ok,no)=>srv.on('error',no).listen(0,'127.0.0.1',ok))
  t.after(()=>srv.close())
  const livePort=srv.address().port
  const liveUrl=`http://127.0.0.1:${livePort}`

  // 1. Reachable OS system proxy is injected with loopback bypass and without <local> / *
  const env1=await resolveCliProxyEnv({PATH:'/usr/bin'},{
    platform:'win32',
    readSys:()=>({httpsProxy:liveUrl,httpProxy:liveUrl,noProxy:['localhost','<local>','*','192.168.0.0/16','corp.internal']})
  })
  assert.equal(env1.HTTPS_PROXY,liveUrl)
  assert.equal(env1.https_proxy,liveUrl)
  assert.equal(env1.HTTP_PROXY,liveUrl)
  assert.equal(env1.http_proxy,liveUrl)
  assert.ok(env1.NO_PROXY.split(',').includes('127.0.0.1'))
  assert.ok(env1.NO_PROXY.split(',').includes('localhost'))
  assert.ok(env1.NO_PROXY.split(',').includes('::1'))
  assert.ok(env1.NO_PROXY.split(',').includes('corp.internal'))
  assert.equal(env1.NO_PROXY.includes('<local>'),false)
  assert.equal(env1.NO_PROXY.split(',').includes('*'),false)
  assert.equal(env1.no_proxy,env1.NO_PROXY)

  // 2. Dead/closed OS system proxy port is NOT injected into CLI env
  resetProxyCache()
  const deadSrv=net.createServer(sock=>sock.destroy())
  await new Promise(ok=>deadSrv.listen(0,'127.0.0.1',ok))
  const deadPort=deadSrv.address().port
  await new Promise(ok=>deadSrv.close(ok))
  const base2={PATH:'/usr/bin'}
  const env2=await resolveCliProxyEnv(base2,{
    platform:'win32',
    readSys:()=>({httpsProxy:`http://127.0.0.1:${deadPort}`,httpProxy:`http://127.0.0.1:${deadPort}`,noProxy:[]})
  })
  assert.equal(env2.HTTPS_PROXY,undefined)
  assert.equal(env2.HTTP_PROXY,undefined)

  // 3. Pre-existing explicit proxy is preserved AND loopback is always merged into NO_PROXY/no_proxy
  const env3=await resolveCliProxyEnv({HTTPS_PROXY:'http://127.0.0.1:9999',NO_PROXY:'example.org'},{
    platform:'win32',
    readSys:()=>{throw Error('should not query OS proxy when explicit env exists')}
  })
  assert.equal(env3.HTTPS_PROXY,'http://127.0.0.1:9999')
  assert.equal(env3.NO_PROXY,'127.0.0.1,localhost,::1,example.org')
  assert.equal(env3.no_proxy,env3.NO_PROXY)

  assert.equal(mergeNoProxy('foo.bar;127.0.0.1',['<local>','*','BAZ.COM']),'127.0.0.1,localhost,::1,foo.bar,baz.com')
})

test('codex.talk: fast-aborts & surfaces CodexErrorInfo variants and redacts sensitive details',async t=>{
  const dir=makeTmp(t)
  const makeServerBin=(name,onTurnStart)=>makeFakeCodex(makeTmp(t),`
const rl=require('node:readline').createInterface({input:process.stdin})
const send=o=>process.stdout.write(JSON.stringify(o)+'\\n')
const tid='12783d55-3a79-4873-aedc-60ac342a17ee'
rl.on('line',line=>{
  const m=JSON.parse(line)
  if(m.id===1) send({id:1,result:{}})
  else if(m.id===9) send({id:9,result:{}})
  else if(m.id===2) send({id:2,result:{thread:{id:tid,status:{type:'idle'}}}})
  else if(m.id===3) {
    send({id:3,result:{turn:{id:'turn-1'}}})
    ${onTurnStart}
  }
})
`)

  // 1. Subscription unauthorized -> fast abort without waiting for retries, clear subscription message
  const unauthBin=makeServerBin('unauth',`
    send({method:'error',params:{threadId:tid,turnId:'turn-1',willRetry:true,error:{message:'refresh_token_reused',codexErrorInfo:'unauthorized'}}})
  `)
  await assert.rejects(
    codex.talk({bin:unauthBin,prompt:'你好',cwd:dir,timeout:15000}),
    /Codex 登录已失效或无权限（401）/
  )

  // 2. API key 401 -> API key specific message
  const key401Bin=makeServerBin('key401',`
    send({method:'error',params:{threadId:tid,turnId:'turn-1',willRetry:true,error:{message:'Invalid key sk-secret1234567890',codexErrorInfo:{responseStreamDisconnected:{httpStatusCode:401}}}}})
  `)
  await assert.rejects(
    codex.talk({bin:key401Bin,prompt:'你好',cwd:dir,apiKey:'sk-bad',timeout:15000}),
    /API Key 无效或没有权限（401）/
  )

  // 3. usageLimitExceeded -> quota exhausted message
  const quotaBin=makeServerBin('quota',`
    send({method:'error',params:{threadId:tid,turnId:'turn-1',willRetry:false,error:{message:'5-hour usage limit reached',codexErrorInfo:'usageLimitExceeded'}}})
  `)
  await assert.rejects(
    codex.talk({bin:quotaBin,prompt:'你好',cwd:dir,timeout:15000}),
    /Codex 订阅额度已用尽/
  )

  // 4. badRequest (unsupported model) -> 400 message with model detail
  const badReqBin=makeServerBin('badreq',`
    send({method:'error',params:{threadId:tid,turnId:'turn-1',willRetry:false,error:{message:'Model GPT-6.2-Sol is not supported for this account',codexErrorInfo:'badRequest'}}})
  `)
  await assert.rejects(
    codex.talk({bin:badReqBin,prompt:'你好',cwd:dir,timeout:15000}),
    /Codex 拒绝了当前模型或参数请求（400）.*GPT-6\.2-Sol/
  )

  // 5. httpConnectionFailed on turn/completed -> clear proxy/network message
  const netBin=makeServerBin('net',`
    send({method:'turn/completed',params:{threadId:tid,turn:{id:'turn-1',status:'failed',error:{message:'error sending request for url',codexErrorInfo:{httpConnectionFailed:{httpStatusCode:null}}}}}})
  `)
  await assert.rejects(
    codex.talk({bin:netBin,prompt:'你好',cwd:dir,timeout:15000}),
    /无法连接 Codex 服务（网络或代理异常）/
  )

  // 6. Crash with stderr containing secret & absolute path -> surfaced cleanly with redaction
  const crashBin=makeServerBin('crash',`
    process.stderr.write('fatal: Bearer eyJsecret.tok.val failed at C:\\\\Users\\\\alice\\\\.codex\\\\auth.json with sk-abcdefgh12345678\\n')
    process.exit(2)
  `)
  await assert.rejects(
    codex.talk({bin:crashBin,prompt:'你好',cwd:dir,timeout:15000}),
    err=>{
      const msg=String(err?.message||'')
      assert.match(msg,/Codex App Server 意外退出（2）/)
      assert.equal(msg.includes('eyJsecret'),false)
      assert.equal(msg.includes('sk-abcdefgh'),false)
      assert.equal(msg.includes('Users\\alice'),false)
      assert.match(msg,/\[REDACTED\]/)
      return true
    }
  )

  // 7. sanitizeCodexDetail directly strips Bearer, sk-, and POSIX/Windows paths
  const red=codex.sanitizeCodexDetail('err Bearer tok123 /Users/bob/secret.txt sk-1234567890abcdef')
  assert.equal(red.includes('tok123'),false)
  assert.equal(red.includes('/Users/bob'),false)
  assert.equal(red.includes('sk-123456'),false)
})

test('server & web client: X-ForkLearn-Ephemeral forwarding, sanitized error trace, non-retryable Codex errors, and outline concurrency cap',async t=>{
  const seenRuns=[]
  const traceEvents=[]
  let batchAttempts=0
  const srv=createServer(
    async(engine,prompt,_key,_sig,_native,opts)=>{
      seenRuns.push({engine,prompt,ephemeral:!!opts?.ephemeral})
      if(prompt==='boom-ask') throw Error('Codex 登录已失效：Bearer abcdef123456 at /Users/test/auth.json')
      if(prompt==='boom-batch') {
        batchAttempts++
        throw Error('Codex 订阅额度已用尽，请等待重置或切换 API Key / 其他助手')
      }
      return {answer:'ok'}
    },
    undefined,
    undefined,
    {trace:(ev,meta)=>traceEvents.push({ev,meta})}
  )
  await new Promise((ok,no)=>srv.on('error',no).listen(0,'127.0.0.1',ok))
  t.after(()=>srv.close())
  const base=`http://127.0.0.1:${srv.address().port}`

  // 1. Streaming /api/ask forwards X-ForkLearn-Ephemeral: 1
  const r1=await fetch(base+'/api/ask',{
    method:'POST',
    headers:{Origin:base,'Content-Type':'text/plain;charset=UTF-8','X-ForkLearn-Agent':'codex','X-ForkLearn-Stream':'1','X-ForkLearn-Ephemeral':'1'},
    body:'ping-stream'
  })
  assert.equal(r1.status,200)
  const txt1=await r1.text()
  assert.match(txt1,/"type":"done"/)
  assert.equal(seenRuns.at(-1).ephemeral,true)

  // 2. Non-streaming /api/ask forwards X-ForkLearn-Ephemeral: 1
  const r2=await fetch(base+'/api/ask',{
    method:'POST',
    headers:{Origin:base,'Content-Type':'text/plain;charset=UTF-8','X-ForkLearn-Agent':'codex','X-ForkLearn-Ephemeral':'1'},
    body:'ping-plain'
  })
  assert.equal(r2.status,200)
  assert.equal(seenRuns.at(-1).ephemeral,true)

  // 3. Streaming /api/ask error logs sanitized ask_err into trace (no token/path leak)
  const r3=await fetch(base+'/api/ask',{
    method:'POST',
    headers:{Origin:base,'Content-Type':'text/plain;charset=UTF-8','X-ForkLearn-Agent':'codex','X-ForkLearn-Stream':'1'},
    body:'boom-ask'
  })
  assert.equal(r3.status,200)
  await r3.text()
  const askErr=traceEvents.find(x=>x.ev==='ask_err')
  assert.ok(askErr)
  assert.equal(askErr.meta.err.includes('abcdef123456'),false)
  assert.equal(askErr.meta.err.includes('/Users/test'),false)

  // 4. /api/batch treats Codex quota exhausted as fatal (no 3x retry loop) and traces batch_err
  const r4=await fetch(base+'/api/batch',{
    method:'POST',
    headers:{Origin:base,'Content-Type':'application/json;charset=UTF-8','X-ForkLearn-Agent':'api'},
    body:JSON.stringify({items:[{id:'i1',agent:'codex',prompt:'boom-batch'}]})
  })
  assert.equal(r4.status,200)
  const txt4=await r4.text()
  assert.match(txt4,/Codex 订阅额度已用尽/)
  assert.equal(batchAttempts,1)
  assert.ok(traceEvents.some(x=>x.ev==='batch_err'&&x.meta.transient===0))

  // 5. Web client source invariants: X-ForkLearn-Ephemeral, directAskConcurrency cap <= 4, docTriage >= 60s, fail-fast on all-error batch
  const appSrc=readFileSync(join(__dirname,'..','web','app.js'),'utf8')
  const studySrc=readFileSync(join(__dirname,'..','web','study.js'),'utf8')
  assert.match(appSrc,/'X-ForkLearn-Ephemeral':'1'/)
  assert.match(appSrc,/登录已失效\|订阅额度已用尽\|拒绝了当前模型/)
  assert.match(studySrc,/function directAskConcurrency[\s\S]{0,260}\?3:4/)
  assert.match(studySrc,/setTimeout\(\(\)=>tCtl\.abort\(\),65000\)/)
  assert.match(studySrc,/if\(parsedOkCount===0&&batchErrCount===fastEntries\.length&&firstBatchErr\)/)
})

test('codex.models: paginates via nextCursor, filters hidden models, deduplicates, and aligns clientInfo.version',async t=>{
  const dir=makeTmp(t)
  const bin=makeFakeCodex(dir,`
const rl=require('node:readline').createInterface({input:process.stdin})
const send=o=>process.stdout.write(JSON.stringify(o)+'\\n')
rl.on('line',line=>{
  const m=JSON.parse(line)
  if(m.method==='initialize') {
    if(m.params?.clientInfo?.version!=='0.6.0') process.stderr.write('bad-ver\\n')
    send({id:m.id,result:{}})
  } else if(m.method==='model/list') {
    const cur=m.params?.cursor||null
    if(!cur) {
      send({id:m.id,result:{nextCursor:'p2',data:[
        {id:'m1',model:'gpt-6.2-sol',displayName:'GPT-6.2-Sol',isDefault:true,defaultReasoningEffort:'medium',supportedReasoningEfforts:[{reasoningEffort:'low'},{reasoningEffort:'medium'}]},
        {id:'h1',model:'hidden-1',displayName:'Hidden',hidden:true,supportedReasoningEfforts:[]}
      ]}})
    } else if(cur==='p2') {
      send({id:m.id,result:{nextCursor:null,data:[
        {id:'m1-dup',model:'gpt-6.2-sol',displayName:'Duplicate',supportedReasoningEfforts:[]},
        {id:'m2',model:'gpt-6.3-astra',displayName:'GPT-6.3-Astra',defaultReasoningEffort:'high',supportedReasoningEfforts:[{reasoningEffort:'high'},{reasoningEffort:'xhigh'}]}
      ]}})
    }
  }
})
`)
  const list=await codex.models({bin})
  assert.deepEqual(list.map(x=>x.id),['gpt-6.2-sol','gpt-6.3-astra'])
  assert.equal(list[0].name,'GPT-6.2-Sol')
  assert.equal(list[1].name,'GPT-6.3-Astra')
  assert.deepEqual(list[1].efforts,['high','xhigh'])
})

test('isolatedCodexHome & listModels: clears only isolated models_cache.json on refresh or auth change and falls back cleanly',async t=>{
  const home=makeTmp(t)
  const srcDir=makeTmp(t)
  const srcAuth=join(srcDir,'auth.json')
  const srcCache=join(srcDir,'models_cache.json')
  const isoDir=join(home,'codex-isolated')
  const isoCache=join(isoDir,'models_cache.json')
  fs.mkdirSync(isoDir,{recursive:true})
  writeFileSync(srcAuth,JSON.stringify({auth_mode:'chatgpt',last_refresh:'2026-12-25T00:00:00Z',tokens:{access_token:'tok-1'}}))
  writeFileSync(srcCache,'{"models":["src-keep"]}')
  writeFileSync(isoCache,'{"models":["stale"]}')

  // 1. Initial sync creates/links auth.json and clears isolated models_cache.json without touching srcCache
  isolatedCodexHome(home,srcDir)
  assert.equal(existsSync(isoCache),false)
  assert.equal(existsSync(srcCache),true)

  // 2. Updating srcAuth in place (works for both symlink/hardlink and copy) clears isoCache again
  writeFileSync(isoCache,'{"models":["stale-2"]}')
  writeFileSync(srcAuth,JSON.stringify({auth_mode:'chatgpt',last_refresh:'2026-12-26T00:00:00Z',tokens:{access_token:'tok-2'}}))
  isolatedCodexHome(home,srcDir)
  assert.equal(existsSync(isoCache),false)
  assert.equal(existsSync(srcCache),true)

  // 3. clearIsolatedCodexModelCache and clearModelCache:true remove isoCache safely
  writeFileSync(isoCache,'{"models":["stale-3"]}')
  assert.equal(clearIsolatedCodexModelCache(home),true)
  assert.equal(existsSync(isoCache),false)
  writeFileSync(isoCache,'{"models":["stale-4"]}')
  isolatedCodexHome(home,srcDir,{clearModelCache:true})
  assert.equal(existsSync(isoCache),false)
  assert.equal(existsSync(srcCache),true)

  // 4. listModels('codex', ..., {refresh:true}) passes isolated CODEX_HOME and clears isoCache
  writeFileSync(isoCache,'{"models":["stale-5"]}')
  const calls=[]
  const refreshed=await listModels('codex',()=>'/bin/codex',undefined,async({env})=>{
    calls.push(env.CODEX_HOME||'')
    return [{id:'gpt-6.3-astra',name:'GPT-6.3-Astra',efforts:['high']}]
  },undefined,undefined,{},{refresh:true,auth:'account',home,sourceCodexHome:srcDir})
  assert.deepEqual(refreshed.map(m=>m.id),['gpt-6.3-astra'])
  assert.equal(calls[0],isoDir)
  assert.equal(existsSync(isoCache),false)

  // 5. Fallback to default env when isolated call returns empty
  const fallbackCalls=[]
  const fallback=await listModels('codex',()=>'/bin/codex',undefined,async({env})=>{
    fallbackCalls.push(env.CODEX_HOME||'<default>')
    return env.CODEX_HOME?[]:[{id:'gpt-base',name:'GPT-Base',efforts:[]}]
  },undefined,undefined,{},{refresh:true,auth:'account',home,sourceCodexHome:srcDir})
  assert.equal(fallbackCalls.length,2)
  assert.equal(fallbackCalls[0],isoDir)
  assert.equal(fallbackCalls[1],'<default>')
  assert.deepEqual(fallback.map(m=>m.id),['gpt-base'])

  // 6. When source auth.json is absent, refresh skips isolated dir directly
  const emptySrc=makeTmp(t), emptyHome=makeTmp(t)
  const noAuthCalls=[]
  await listModels('codex',()=>'/bin/codex',undefined,async({env})=>{
    noAuthCalls.push(env.CODEX_HOME||'<default>')
    return [{id:'ok',name:'OK',efforts:[]}]
  },undefined,undefined,{},{refresh:true,auth:'account',home:emptyHome,sourceCodexHome:emptySrc})
  assert.deepEqual(noAuthCalls,['<default>'])
})

test('server & web client: /api/models refresh passthrough, /api/login cache invalidation, /api/status login state, and UI refresh/relogin invariants',async t=>{
  let modelRound=0
  let modelCalls=[]
  let activeLogin=null
  let finishLoginCb=null
  const srv=createServer(
    async()=>({answer:'ok'}),
    undefined,
    undefined,
    {
      models:async(eng,_extra,opts)=>{
        modelRound++
        modelCalls.push({eng,refresh:!!opts?.refresh,auth:opts?.auth})
        return modelRound===1
          ?[{id:'gpt-basic',name:'GPT-Basic',efforts:['low']}]
          :[{id:'gpt-6.3-astra',name:'GPT-6.3-Astra',efforts:['high','xhigh']}]
      },
      check:async()=>'ready',
      loginStatus:()=>activeLogin?{...activeLogin}:null,
      login:async(eng,opts)=>{
        activeLogin={id:'login-1',active:true,ok:null,startedAt:Date.now(),endedAt:null}
        finishLoginCb=()=>{
          activeLogin={...activeLogin,active:false,ok:true,endedAt:Date.now()}
          opts?.onFinish?.(true)
        }
        return {started:true,url:'https://example.invalid/auth',loginId:'login-1'}
      }
    }
  )
  await new Promise((ok,no)=>srv.on('error',no).listen(0,'127.0.0.1',ok))
  t.after(()=>srv.close())
  const base=`http://127.0.0.1:${srv.address().port}`
  const post=async(path,body='')=>fetch(base+path,{
    method:'POST',
    headers:{Origin:base,'Content-Type':'text/plain;charset=UTF-8','X-ForkLearn-Agent':'codex'},
    body
  })

  // 1. Initial /api/models populates cache; second call hits cache
  const m1=await (await post('/api/models','')).json()
  const m1Cached=await (await post('/api/models','')).json()
  assert.deepEqual(m1.models.map(x=>x.id),['gpt-basic'])
  assert.deepEqual(m1Cached.models.map(x=>x.id),['gpt-basic'])
  assert.equal(modelCalls.length,1)

  // 2. body='refresh' bypasses cache and forwards refresh:true
  const m2=await (await post('/api/models','refresh')).json()
  assert.deepEqual(m2.models.map(x=>x.id),['gpt-6.3-astra'])
  assert.equal(modelCalls.length,2)
  assert.equal(modelCalls[1].refresh,true)

  // 3. /api/login clears cache immediately, /api/status reports active:true while waiting, then active:false/ok:true after completion
  const lr=await (await post('/api/login','')).json()
  assert.equal(lr.loginId,'login-1')
  const st1=await (await post('/api/status','')).json()
  assert.equal(st1.status,'ready')
  assert.equal(st1.login.id,'login-1')
  assert.equal(st1.login.active,true)

  // Cache was cleared on login start
  await (await post('/api/models','')).json()
  assert.equal(modelCalls.length,3)

  // Finish login -> onFinish clears cache again
  finishLoginCb()
  const st2=await (await post('/api/status','')).json()
  assert.equal(st2.login.active,false)
  assert.equal(st2.login.ok,true)
  await (await post('/api/models','')).json()
  assert.equal(modelCalls.length,4)

  // 4. Web client syntax & invariants
  const appSrc=readFileSync(join(__dirname,'..','web','app.js'),'utf8')
  const cssSrc=readFileSync(join(__dirname,'..','web','style.css'),'utf8')
  new vm.Script(appSrc,{filename:'web/app.js'})
  assert.match(appSrc,/dataset\.act='refresh-models'/)
  assert.match(appSrc,/ls\.active===true/)
  assert.match(appSrc,/\{relogin:true\}/)
  assert.match(cssSrc,/\.menuRefreshBtn/)
  assert.match(cssSrc,/:root\[data-theme="dark"\] \.menuRefreshBtn/)
})
