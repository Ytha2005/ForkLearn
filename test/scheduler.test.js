'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {PRIORITY,normalizePriority,channelOf,prefixKeyOf}=require('../scheduler')
const {createServer}=require('../server')

const sleep=ms=>new Promise(ok=>setTimeout(ok,ms))

function deferred() {
  let resolve, reject
  const promise=new Promise((ok,no)=>{resolve=ok;reject=no})
  return {promise,resolve,reject}
}

async function waitUntil(fn,timeoutMs=4000,stepMs=15) {
  const deadline=Date.now()+timeoutMs
  while(Date.now()<deadline) {
    const v=await fn()
    if(v) return v
    await sleep(stepMs)
  }
  throw Error('waitUntil timed out after '+timeoutMs+'ms')
}

async function startTestServer(runFn,opts={}) {
  const s=createServer(runFn,undefined,undefined,{
    batchCooldownMs:40,
    fgGraceMs:15,
    fgWarmHoldMs:220,
    system:()=>({cpus:8,totalMemGB:16,freeMemGB:8,load1:0.5}),
    ...opts
  })
  await new Promise((resolve,reject)=>s.on('error',reject).listen(0,'127.0.0.1',resolve))
  const origin='http://127.0.0.1:'+s.address().port
  return {server:s,origin}
}

function parseNdjson(text) {
  return String(text||'').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l))
}

async function getQueueStatus(origin) {
  return fetch(origin+'/api/queue/status',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api'}
  }).then(r=>r.json())
}

test('scheduler 基础工具函数：优先级归一化、渠道分流与前缀指纹',()=>{
  assert.equal(normalizePriority(0),PRIORITY.FOREGROUND)
  assert.equal(normalizePriority(3),PRIORITY.BACKGROUND)
  assert.equal(normalizePriority(99),PRIORITY.BACKGROUND)
  assert.equal(normalizePriority(-5),PRIORITY.FOREGROUND)
  assert.equal(normalizePriority('foreground'),PRIORITY.FOREGROUND)
  assert.equal(normalizePriority('P0'),PRIORITY.FOREGROUND)
  assert.equal(normalizePriority('user'),PRIORITY.USER)
  assert.equal(normalizePriority('high'),PRIORITY.USER)
  assert.equal(normalizePriority('prefetch'),PRIORITY.PREFETCH)
  assert.equal(normalizePriority('background'),PRIORITY.BACKGROUND)
  assert.equal(normalizePriority('low'),PRIORITY.BACKGROUND)
  assert.equal(normalizePriority('unknown',PRIORITY.PREFETCH),PRIORITY.PREFETCH)

  assert.deepEqual(channelOf({agent:'api'}),{key:'api',isCli:false})
  assert.deepEqual(channelOf({agent:'dsh',auth:'key',mode:'chat',hasDirectLlm:true}),{key:'direct:dsh',isCli:false})
  assert.deepEqual(channelOf({agent:'dsh',auth:'key',mode:'chat',hasDirectLlm:false}),{key:'cli:dsh',isCli:true})
  assert.deepEqual(channelOf({agent:'claude',auth:'account',mode:'chat',hasDirectLlm:true}),{key:'cli:claude',isCli:true})

  assert.equal(prefixKeyOf('short'),'')
  const p1=prefixKeyOf('A'.repeat(2500)+'tail1')
  const p2=prefixKeyOf('A'.repeat(2500)+'tail2')
  const p3=prefixKeyOf('B'.repeat(2500)+'tail1')
  assert.equal(p1.length,12)
  assert.equal(p1,p2)
  assert.notEqual(p1,p3)
})

test('跨 Batch 严格 4 级优先级调度：P1 用户批任务优先于 P2 预生成与 P3 后台整理',async t=>{
  const launchOrder=[]
  let blockersRunning=0
  const allBlockersStarted=deferred()
  const gate=deferred()

  const {server,origin}=await startTestServer(async(_eng,prompt)=>{
    launchOrder.push(prompt)
    if(prompt==='blocker') {
      blockersRunning++
      if(blockersRunning===4) allBlockersStarted.resolve()
      await gate.promise
    } else {
      await sleep(20)
    }
    return {answer:'ok:'+prompt}
  },{
    system:()=>({cpus:4,totalMemGB:8,freeMemGB:6,load1:0.4})
  })
  t.after(()=>server.close())

  // Occupy all 4 recommended CLI slots with a P1 blocker batch so subsequent P3/P2/P1 items queue on cli:claude
  const bBlock=fetch(origin+'/api/batch',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({
      auto:false,concurrency:4,priority:'user',
      items:['b0','b1','b2','b3'].map(id=>({id,agent:'claude',prompt:'blocker'}))
    })
  })
  await allBlockersStarted.promise

  const bP3=fetch(origin+'/api/batch',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({auto:false,concurrency:2,priority:'background',items:[
      {id:'bg1',agent:'claude',prompt:'P3-1'},
      {id:'bg2',agent:'claude',prompt:'P3-2'}
    ]})
  })
  const bP2=fetch(origin+'/api/batch',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({auto:false,concurrency:2,priority:'prefetch',items:[
      {id:'pf1',agent:'claude',prompt:'P2-1'},
      {id:'pf2',agent:'claude',prompt:'P2-2'}
    ]})
  })
  const bP1=fetch(origin+'/api/batch',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({auto:false,concurrency:2,priority:'user',items:[
      {id:'u1',agent:'claude',prompt:'P1-1'},
      {id:'u2',agent:'claude',prompt:'P1-2'}
    ]})
  })

  const claudeCh=await waitUntil(async()=>{
    const st=await getQueueStatus(origin)
    const ch=st.channels.find(c=>c.channel==='cli:claude')
    return ch&&ch.queuedByPriority.p1===2&&ch.queuedByPriority.p2===2&&ch.queuedByPriority.p3===2?ch:null
  })
  assert.equal(claudeCh.queuedByPriority.p1,2)
  assert.equal(claudeCh.queuedByPriority.p2,2)
  assert.equal(claudeCh.queuedByPriority.p3,2)

  gate.resolve()
  const [r0,r3,r2,r1]=await Promise.all([bBlock,bP3,bP2,bP1].map(p=>p.then(r=>r.text())))
  assert.equal(parseNdjson(r0).filter(e=>e.type==='done').length,4)
  assert.equal(parseNdjson(r1).filter(e=>e.type==='done').length,2)
  assert.equal(parseNdjson(r2).filter(e=>e.type==='done').length,2)
  assert.equal(parseNdjson(r3).filter(e=>e.type==='done').length,2)

  const afterBlock=launchOrder.slice(4)
  const idxP1Max=Math.max(afterBlock.indexOf('P1-1'),afterBlock.indexOf('P1-2'))
  const idxP2Min=Math.min(afterBlock.indexOf('P2-1'),afterBlock.indexOf('P2-2'))
  const idxP3Min=Math.min(afterBlock.indexOf('P3-1'),afterBlock.indexOf('P3-2'))
  assert.ok(idxP1Max<idxP2Min,`P1 应严格先于 P2 派发，实际顺序：${afterBlock.join(',')}`)
  assert.ok(idxP2Min<idxP3Min,`P2 应严格先于 P3 派发，实际顺序：${afterBlock.join(',')}`)
})

test('P0 前台 /api/ask 硬让渡：前台运行期间 P3 后台停止派发新任务，前台结束后自动恢复',async t=>{
  let fgActiveNow=false
  let bgLaunchedDuringFg=0
  const bg0Started=deferred(), fgStarted=deferred()
  const firstBgGate=deferred(), fgGate=deferred()

  const {server,origin}=await startTestServer(async(_eng,prompt)=>{
    if(prompt==='fg-ask') {
      fgActiveNow=true
      fgStarted.resolve()
      try {
        await fgGate.promise
        return {answer:'fg-ok'}
      } finally {
        fgActiveNow=false
      }
    }
    if(prompt==='bg-0') {
      bg0Started.resolve()
      await firstBgGate.promise
      return {answer:'bg-0-ok'}
    }
    if(fgActiveNow) bgLaunchedDuringFg++
    await sleep(15)
    return {answer:'ok:'+prompt}
  })
  t.after(()=>server.close())

  const bgReq=fetch(origin+'/api/batch',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({
      auto:false,concurrency:1,priority:'background',
      items:['bg-0','bg-1','bg-2','bg-3'].map((p,i)=>({id:'bg'+i,agent:'claude',prompt:p}))
    })
  })
  await bg0Started.promise

  const fgReq=fetch(origin+'/api/ask',{
    method:'POST',
    headers:{origin,'Content-Type':'text/plain','X-ForkLearn-Agent':'claude'},
    body:'fg-ask'
  })
  await fgStarted.promise

  // Release bg-0 while fg-ask is STILL active: bg-1..bg-3 MUST NOT launch until fg-ask finishes!
  firstBgGate.resolve()
  await sleep(90)

  const st=await getQueueStatus(origin)
  const claudeCh=st.channels.find(c=>c.channel==='cli:claude')
  assert.equal(claudeCh.fgActive,1)
  assert.equal(claudeCh.queuedByPriority.p3,3,'P0 前台运行期间，P3 后台队列不得派发新任务')
  assert.equal(bgLaunchedDuringFg,0)

  fgGate.resolve()
  const fgRes=await fgReq.then(r=>r.json())
  assert.equal(fgRes.answer,'fg-ok')
  const bgEvs=parseNdjson(await bgReq.then(r=>r.text()))
  assert.equal(bgEvs.filter(e=>e.type==='done').length,4)
  assert.equal(bgLaunchedDuringFg,0)
})

test('共享渠道 429 AIMD 退避互通 + 异渠道完全隔离',async t=>{
  let throttleOnce=true
  let codexFinishedAt=0, claudeRetryAt=0, throttleHitAt=0
  const hit429=deferred()

  const {server,origin}=await startTestServer(async(eng,prompt)=>{
    if(eng==='codex') {
      await sleep(20)
      codexFinishedAt=Date.now()
      return {answer:'codex-ok'}
    }
    if(prompt==='trigger-429'&&throttleOnce) {
      throttleOnce=false
      throttleHitAt=Date.now()
      hit429.resolve()
      throw Error('429 rate_limit exceeded')
    }
    if(prompt==='trigger-429') claudeRetryAt=Date.now()
    await sleep(15)
    return {answer:'ok:'+prompt}
  },{batchCooldownMs:180})
  t.after(()=>server.close())

  const bA=fetch(origin+'/api/batch',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({auto:false,concurrency:2,priority:'background',items:[
      {id:'a1',agent:'claude',prompt:'trigger-429'}
    ]})
  })
  await hit429.promise
  await sleep(15)

  const bB=fetch(origin+'/api/batch',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({auto:false,concurrency:2,priority:'user',items:[
      {id:'b1',agent:'claude',prompt:'claude-after-429'}
    ]})
  })
  const bC=fetch(origin+'/api/batch',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({auto:false,concurrency:2,priority:'user',items:[
      {id:'c1',agent:'codex',prompt:'codex-fast'}
    ]})
  })

  const [tA,tB,tC]=await Promise.all([bA,bB,bC].map(p=>p.then(r=>r.text())))
  const evA=parseNdjson(tA), evB=parseNdjson(tB), evC=parseNdjson(tC)
  assert.equal(evA.find(e=>e.type==='done'&&e.id==='a1')?.answer,'ok:trigger-429')
  assert.equal(evB.find(e=>e.type==='done'&&e.id==='b1')?.answer,'ok:claude-after-429')
  assert.equal(evC.find(e=>e.type==='done'&&e.id==='c1')?.answer,'codex-ok')
  assert.ok(evA.some(e=>e.type==='throttle'&&e.direction==='down'))
  assert.ok(claudeRetryAt-throttleHitAt>=120,'claude 渠道触发 429 后应退避冷却再重试')
  assert.ok(codexFinishedAt<claudeRetryAt,'codex 独立渠道不得受 claude 429 冷却阻塞')
})

test('跨 Batch 共享 KV 前缀亲和预热：不同 Batch 的同前缀任务共享一次预热，异前缀立即并行',async t=>{
  let a1FirstTokenEmitted=false
  let b1StartedBeforeWarm=false
  let a3StartedBeforeWarm=false
  const a1Started=deferred()
  const releaseA1Token=deferred()

  const {server,origin}=await startTestServer(async(_eng,prompt,_id,_sig,_nat,opts={})=>{
    const tag=prompt.slice(-4)
    if(tag==='A001') {
      a1Started.resolve()
      await releaseA1Token.promise
      a1FirstTokenEmitted=true
      opts.onProgress?.({phase:'thinking',thinkTokens:10})
      await sleep(30)
    } else if(tag==='B001') {
      b1StartedBeforeWarm=!a1FirstTokenEmitted
      await sleep(20)
    } else if(tag==='A003') {
      a3StartedBeforeWarm=!a1FirstTokenEmitted
      await sleep(20)
    } else {
      await sleep(20)
    }
    return {answer:'done:'+tag}
  },{batchCooldownMs:400})
  t.after(()=>server.close())

  const pfxA='X'.repeat(2500), pfxB='Y'.repeat(2500)
  const b1=fetch(origin+'/api/batch',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({auto:false,concurrency:4,priority:'user',items:[
      {id:'a1',agent:'claude',prompt:pfxA+'A001'},
      {id:'a2',agent:'claude',prompt:pfxA+'A002'}
    ]})
  })
  await a1Started.promise

  const b2=fetch(origin+'/api/batch',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({auto:false,concurrency:4,priority:'user',items:[
      {id:'a3',agent:'claude',prompt:pfxA+'A003'},
      {id:'b1',agent:'claude',prompt:pfxB+'B001'}
    ]})
  })
  await waitUntil(()=>b1StartedBeforeWarm)
  // Give a brief window to prove A003 is held back while A001 is still cold-warming
  await sleep(50)
  assert.equal(b1StartedBeforeWarm,true,'跨 Batch 异前缀 B001 应在 A001 预热期间立即并行')
  assert.equal(a3StartedBeforeWarm,false,'跨 Batch 同前缀 A003 不得在 A001 首包预热完成前启动')

  releaseA1Token.resolve()
  const [t1,t2]=await Promise.all([b1.then(r=>r.text()),b2.then(r=>r.text())])
  assert.equal(parseNdjson(t1).filter(e=>e.type==='done').length,2)
  assert.equal(parseNdjson(t2).filter(e=>e.type==='done').length,2)
  assert.equal(a3StartedBeforeWarm,false)
})

test('单条取消 cancel（零浪费取消排队项 + 隔离中止运行中项不误杀同批兄弟）',async t=>{
  const executed=[]
  const abortedPrompts=[]
  const p1Started=deferred()
  const item1Gate=deferred()

  const {server,origin}=await startTestServer(async(_eng,prompt,_id,signal)=>{
    executed.push(prompt)
    if(prompt==='p1') {
      p1Started.resolve()
      await new Promise((resolve,reject)=>{
        const onAbort=()=>{abortedPrompts.push(prompt);reject(Error('已停止'))}
        if(signal?.aborted) return onAbort()
        signal?.addEventListener('abort',onAbort,{once:true})
        item1Gate.promise.then(()=>{signal?.removeEventListener('abort',onAbort);resolve()})
      })
      return {answer:'ok:p1'}
    }
    await sleep(15)
    return {answer:'ok:'+prompt}
  })
  t.after(()=>server.close())

  const batchReq=fetch(origin+'/api/batch',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({
      batchId:'b-cancel-test',auto:false,concurrency:1,priority:'prefetch',
      items:[
        {id:'i1',taskKey:'k1',agent:'claude',prompt:'p1'},
        {id:'i2',taskKey:'k2',agent:'claude',prompt:'p2'},
        {id:'i3',taskKey:'k3',agent:'claude',prompt:'p3'},
        {id:'i4',taskKey:'k4',agent:'claude',prompt:'p4'}
      ]
    })
  })
  await p1Started.promise

  const cQueued=await fetch(origin+'/api/queue/control',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({action:'cancel',taskKey:'k3'})
  }).then(r=>r.json())
  assert.equal(cQueued.ok,true)
  assert.equal(cQueued.cancelled,1)
  assert.equal(cQueued.items[0].previousState,'queued')

  const cRunSoft=await fetch(origin+'/api/queue/control',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({action:'cancel',taskKey:'k1',abortRunning:false})
  }).then(r=>r.json())
  assert.equal(cRunSoft.cancelled,0)
  assert.equal(cRunSoft.items[0].previousState,'running')

  const cRunHard=await fetch(origin+'/api/queue/control',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({action:'cancel',taskKey:'k1',abortRunning:true})
  }).then(r=>r.json())
  assert.equal(cRunHard.cancelled,1)

  const evs=parseNdjson(await batchReq.then(r=>r.text()))
  assert.ok(!executed.includes('p3'),'已取消的排队项 k3 绝不应触发上游 LLM 调用（0 Token 消耗）')
  assert.deepEqual(abortedPrompts,['p1'])
  assert.ok(evs.some(e=>e.type==='cancelled'&&e.id==='i3'&&e.reason==='cancelled'))
  assert.ok(evs.some(e=>e.type==='cancelled'&&e.id==='i1'&&e.reason==='aborted'))
  assert.equal(evs.find(e=>e.type==='done'&&e.id==='i2')?.answer,'ok:p2')
  assert.equal(evs.find(e=>e.type==='done'&&e.id==='i4')?.answer,'ok:p4')
  item1Gate.resolve()
})

test('单条原位提权 promote（排队项直跳 P0 立刻执行且零重复调用 + 整批提权）',async t=>{
  const counts=new Map()
  const starts={}
  const slow1Started=deferred(), q4Started=deferred(), firstGate=deferred()

  const {server,origin}=await startTestServer(async(_eng,prompt)=>{
    counts.set(prompt,(counts.get(prompt)||0)+1)
    starts[prompt]=Date.now()
    if(prompt==='slow-1') {
      slow1Started.resolve()
      await firstGate.promise
    } else if(prompt==='q4') {
      q4Started.resolve()
      await sleep(15)
    } else {
      await sleep(15)
    }
    return {answer:'ok:'+prompt}
  })
  t.after(()=>server.close())

  const batchReq=fetch(origin+'/api/batch',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({
      batchId:'b-promo-test',auto:false,concurrency:1,priority:'background',
      items:[
        {id:'m1',taskKey:'sec:1',agent:'claude',prompt:'slow-1'},
        {id:'m2',taskKey:'sec:2',agent:'claude',prompt:'q2'},
        {id:'m3',taskKey:'sec:3',agent:'claude',prompt:'q3'},
        {id:'m4',taskKey:'sec:4',agent:'claude',prompt:'q4'}
      ]
    })
  })
  await slow1Started.promise

  const pRes=await fetch(origin+'/api/queue/control',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({action:'promote',taskKey:'sec:4',priority:0})
  }).then(r=>r.json())
  assert.equal(pRes.ok,true)
  assert.equal(pRes.matched,1)
  assert.equal(pRes.items[0].priority,0)

  await q4Started.promise
  assert.ok(starts['q4']>0,'提权至 P0 的 sec:4 应立即启动，无需等待慢任务 slow-1 结束')
  assert.equal(starts['q2'],undefined,'未提权的 q2 应继续排队')

  const bPromo=await fetch(origin+'/api/queue/control',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({action:'promote',batchId:'b-promo-test',priority:'user'})
  }).then(r=>r.json())
  assert.equal(bPromo.ok,true)
  assert.ok(bPromo.matched>=2)

  firstGate.resolve()
  const evs=parseNdjson(await batchReq.then(r=>r.text()))
  assert.equal(evs.filter(e=>e.type==='done').length,4)
  assert.ok(evs.some(e=>e.type==='promoted'&&e.id==='m4'&&e.priority===0))
  assert.equal(counts.get('q4'),1,'原位提权后 sec:4 只能执行 1 次，绝不重复扣费')
})

test('队列控制端点安全校验与 /api/diagnostics 脱敏队列状态输出',async t=>{
  const {server,origin}=await startTestServer(async()=>({answer:'ok'}))
  t.after(()=>server.close())

  const badOrigin=await fetch(origin+'/api/queue/status',{
    method:'POST',
    headers:{origin:'https://evil.example','X-ForkLearn-Agent':'api'}
  })
  assert.equal(badOrigin.status,403)

  const badAct=await fetch(origin+'/api/queue/control',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({action:'drop_table',taskKey:'x'})
  })
  assert.equal(badAct.status,400)

  const noSel=await fetch(origin+'/api/queue/control',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({action:'cancel'})
  })
  assert.equal(noSel.status,400)

  const diag=await fetch(origin+'/api/diagnostics',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({theme:'dark'})
  }).then(r=>r.json())
  assert.equal(typeof diag.report?.queue?.totalInFlight,'number')
  assert.equal(typeof diag.report?.queue?.totalQueued,'number')
  assert.ok(Array.isArray(diag.report?.queue?.channels))
})

test('P0 前台首包预热阶段阻塞 P1，首包到达后放行 P1（且受限 <=2 并发），并在 directLlm 渠道共享让渡',async t=>{
  const fgStarted=deferred(), fgTokenGate=deferred(), fgDoneGate=deferred()
  let p1ActiveDuringFg=0, p1PeakDuringFg=0, fgRunning=false

  const {credentials}=require('../credentials')
  const creds=credentials(null)
  creds.configure('deepseek',{key:'sk-test-direct-queue',preset:'deepseek'})

  const fakeDirectLlm=async({prompt,onProgress,signal})=>{
    if(prompt==='fg-stream') {
      fgRunning=true
      fgStarted.resolve()
      try {
        await fgTokenGate.promise
        onProgress?.({phase:'writing',tokens:4,delta:'首'})
        await fgDoneGate.promise
        return {answer:'fg-stream-ok',thread:{key:'t-fg',engine:'dsh',model:'deepseek-chat'}}
      } finally {
        fgRunning=false
      }
    }
    if(fgRunning) {
      p1ActiveDuringFg++
      p1PeakDuringFg=Math.max(p1PeakDuringFg,p1ActiveDuringFg)
    }
    try {
      await new Promise((resolve,reject)=>{
        const timer=setTimeout(resolve,45)
        signal?.addEventListener('abort',()=>{clearTimeout(timer);reject(Error('已停止'))},{once:true})
      })
      return {answer:'ok:'+prompt}
    } finally {
      if(fgRunning) p1ActiveDuringFg=Math.max(0,p1ActiveDuringFg-1)
    }
  }

  const {server,origin}=await startTestServer(async()=>({answer:'unused'}),{
    creds,
    directLlm:fakeDirectLlm,
    fgWarmHoldMs:800,
    fgGraceMs:15
  })
  t.after(()=>server.close())

  const fgReq=fetch(origin+'/api/ask',{
    method:'POST',
    headers:{
      origin,
      'Content-Type':'text/plain',
      'X-ForkLearn-Agent':'dsh',
      'X-ForkLearn-Auth':'key',
      'X-ForkLearn-Stream':'1'
    },
    body:'fg-stream'
  })
  await fgStarted.promise

  const bP1=fetch(origin+'/api/batch',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({
      auto:false,concurrency:5,priority:'user',
      items:[1,2,3,4,5].map(i=>({id:'d'+i,agent:'dsh',auth:'key',mode:'chat',prompt:'p1-'+i}))
    })
  })

  const dshCh=await waitUntil(async()=>{
    const st=await getQueueStatus(origin)
    const ch=st.channels.find(c=>c.channel==='direct:dsh')
    return ch&&ch.queued===5?ch:null
  })
  assert.equal(dshCh.fgActive,1)
  assert.equal(dshCh.fgWarming,1)
  assert.equal(dshCh.inFlight,0,'P0 首包未到达前，P1 批量任务应等待让渡')

  fgTokenGate.resolve()
  await waitUntil(()=>p1PeakDuringFg>=1)
  await sleep(60)
  assert.ok(p1PeakDuringFg>=1&&p1PeakDuringFg<=2,`P0 首包到达后 P1 应恢复且并发受限于 <=2，实际峰值=${p1PeakDuringFg}`)

  fgDoneGate.resolve()
  const fgText=await fgReq.then(r=>r.text())
  assert.ok(parseNdjson(fgText).some(e=>e.type==='done'&&e.answer==='fg-stream-ok'))
  const bEvs=parseNdjson(await bP1.then(r=>r.text()))
  assert.equal(bEvs.filter(e=>e.type==='done').length,5)
})

test('Windows 低内存场景（loadavg 恒为 0、freeMemGB < 1.3）与服务端关闭清理安全',async t=>{
  // On Windows, os.loadavg() always returns [0, 0, 0]; underPressure relies on freeMemGB < 1.3.
  let active=0, peak=0
  const {server:winSrv,origin:winOrigin}=await startTestServer(async(_eng,prompt)=>{
    active++; peak=Math.max(peak,active)
    try {
      await sleep(70)
      return {answer:'win-ok:'+prompt}
    } finally {active--}
  },{
    system:()=>({cpus:8,totalMemGB:16,freeMemGB:0.9,load1:0})
  })
  t.after(()=>winSrv.close())

  const winRes=await fetch(winOrigin+'/api/batch',{
    method:'POST',
    headers:{origin:winOrigin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({
      auto:true,concurrency:16,priority:'user',
      items:[1,2,3,4,5,6].map(i=>({id:'w'+i,agent:'claude',prompt:'w-'+i}))
    })
  })
  const winEvs=parseNdjson(await winRes.text())
  assert.equal(winEvs.filter(e=>e.type==='done').length,6)
  assert.ok(peak<=3,`Windows 低内存场景（load1=0, freeMemGB=0.9）下 CLI 峰值应 <=3，实际=${peak}`)

  // Clean shutdown aborts running entry and never launches queued entries
  let abortedCount=0
  const hangStarted=deferred()
  const {server:closeSrv,origin:closeOrigin}=await startTestServer(async(_eng,_prompt,_id,signal)=>{
    hangStarted.resolve()
    await new Promise((_,reject)=>{
      signal?.addEventListener('abort',()=>{abortedCount++;reject(Error('已停止'))},{once:true})
    })
    return {answer:'never'}
  })
  const ctl=new AbortController()
  const batchPromise=fetch(closeOrigin+'/api/batch',{
    method:'POST',
    headers:{origin:closeOrigin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({
      auto:false,concurrency:1,priority:'background',
      items:[
        {id:'s1',agent:'claude',prompt:'hang-1'},
        {id:'s2',agent:'claude',prompt:'hang-2'}
      ]
    }),
    signal:ctl.signal
  }).catch(()=>{})

  await hangStarted.promise
  ctl.abort()
  await new Promise(ok=>closeSrv.close(ok))
  await batchPromise
  await sleep(30)
  assert.equal(abortedCount,1,'关闭时应中止正在执行的子任务且不派发剩余排队项')
})

test('同线程连续排队追问零 409 竞态（releaseSlot 在流结束前释放）且热更补丁完整包含 scheduler.js',async t=>{
  const {collectPatchFiles}=require('../hot-updater')
  const {join}=require('node:path')
  const patchFiles=collectPatchFiles(join(__dirname,'..'))
  assert.ok(patchFiles.some(f=>f.path==='scheduler.js'),'热更新补丁必须自动纳入 scheduler.js')

  const seen=[]
  const {server,origin}=await startTestServer(async(_eng,prompt,key,_sig,_nat,opts={})=>{
    seen.push({prompt,key})
    opts.onProgress?.({phase:'writing',tokens:3,delta:'回:'+prompt})
    await sleep(10)
    return {answer:'答:'+prompt,thread:{key:key||'th-seq-1',engine:'claude'}}
  })
  t.after(()=>server.close())

  // Simulate rapid back-to-back auto-drained follow-up messages reusing the exact same X-ForkLearn-Thread key
  for(let k=1;k<=5;k++) {
    const res=await fetch(origin+'/api/ask',{
      method:'POST',
      headers:{
        origin,
        'Content-Type':'text/plain',
        'X-ForkLearn-Agent':'claude',
        'X-ForkLearn-Stream':'1',
        'X-ForkLearn-Thread':'th-seq-1'
      },
      body:'follow-'+k
    })
    assert.equal(res.status,200,`第 ${k} 条紧邻排队追问不应触发 409 竞态`)
    const evs=parseNdjson(await res.text())
    assert.equal(evs.find(e=>e.type==='done')?.answer,'答:follow-'+k)
  }
  assert.equal(seen.length,5)
})

