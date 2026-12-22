const test=require('node:test')
const assert=require('node:assert/strict')
const {createServer}=require('../server')
const {makeRunner,decode}=require('../agents')
const {library}=require('../history')
const {mkdtempSync,writeFileSync,mkdirSync,rmSync,appendFileSync,symlinkSync}=require('node:fs')
const {rm}=require('node:fs/promises')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const tmp=t=>{
  const dir=mkdtempSync(join(tmpdir(),'forklearn-test-'))
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:15,retryDelay:80}))
  return dir
}
test('仅同源页面可以用纯文本问答，拒绝无效来源和 JSON 提示',async t=>{
  const s=createServer(async(engine,prompt)=>({answer:engine+' '+prompt}))
  await new Promise((resolve,reject)=>s.on('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(()=>s.close())
  const url='http://127.0.0.1:'+s.address().port
  function ask(engine,origin=url,type='text/plain') {
    return fetch(url+'/api/ask',{method:'POST',headers:{origin,'content-type':type,'X-ForkLearn-Agent':engine},body:'举个例子'})
  }
  assert.equal((await fetch(url+'/server.js')).status,404)
  assert.equal((await ask('codex','https://example.org')).status,403)
  assert.equal((await ask('other')).status,403)
  assert.equal((await ask('agy',url,'application/json')).status,400)
  assert.deepEqual(await (await ask('claude')).json(),{answer:'claude 举个例子'})
})

for(const engine of ['codex','agy','claude']) test(engine+' 首问和恢复会话使用同一目录，续聊不重复原文',async t=>{
  const dir=tmp(t)
  const calls=[]
  const id='5c75d54b-d9fc-4fd3-ac06-fbc250ca78a9'
  const exec=async (bin,args,stdin,cwd)=>{
    calls.push({bin,args,cwd,input:engine==='agy'?JSON.parse(stdin).message.content:stdin})
    if(engine==='agy') return JSON.stringify({event:'result',result:{status:'SUCCESS',conversation_id:id,response:'回答'}})
    return JSON.stringify({session_id:id,result:'回答'})
  }
  const start=()=>makeRunner(dir,exec,e=>e,async opts=>{
    calls.push({bin:opts.bin,args:opts.id?[opts.id]:[],cwd:opts.cwd,input:opts.prompt})
    return {answer:'回答',id}
  })
  const one=await start()(engine,'「订阅者」\n什么意思')
  assert.equal(one.answer,'回答')
  assert.notEqual(one.thread.key,id)
  const two=await start()(engine,'举个例子',one.thread.key)
  assert.deepEqual(one.thread,two.thread)
  assert.equal(calls[0].input,'「订阅者」\n什么意思')
  assert.equal(calls[1].input,'举个例子')
  assert.equal(calls[0].cwd,calls[1].cwd)
  assert.ok(calls[1].args.includes(id))
  assert.ok(!calls[0].args.includes(id))
  await assert.rejects(()=>start()(engine,'其他','../escape'))
  await assert.rejects(()=>start()(engine==='codex'?'agy':'codex','跨助手',one.thread.key))
})
test('不使用助手返回的思考、工具、错误字段作为回答',()=>{
  assert.throws(()=>decode('agy','{"event":"result","result":{"status":"FAILED","response":"oops"}}'))
  assert.throws(()=>decode('claude','{"result":"oops","is_error":true}'))
})
test('Antigravity 本地记录仅抽取问答，过滤工具和思考，跳过软链接，增量检查版本',async t=>{
  const dir=tmp(t)
  const logs=join(dir,'test','.system_generated/logs')
  mkdirSync(logs,{recursive:true})
  const file=join(logs,'transcript.jsonl')
  writeFileSync(file,'{"type":"USER_INPUT","content":"学习"}\n{"type":"PLANNER_RESPONSE","thinking":"private","tool_calls":["test"]}\n')
  symlinkSync(join(dir,'test'),join(dir,'link'))
  const lib=library({agy:[[dir,1]]})
  const page=await lib.list('agy')
  assert.equal(page.total,1)
  assert.equal(page.items[0].title,'学习')
  const key=page.items[0].key
  const original=await lib.get('agy',key)
  assert.deepEqual(original.messages,[{role:'user',text:'学习'}])
  assert.ok((await lib.get('agy',key,original.version)).unchanged)
  appendFileSync(file,'{"type":"PLANNER_RESPONSE","content":"举例","thinking":"private"}\n')
  assert.equal((await lib.get('agy',key,original.version)).messages[1].text,'举例')
  await assert.rejects(()=>lib.get('agy','../../not-a-key'))
})
test('Antigravity App、IDE 记录不能接续，不会启动任何助手；CLI 记录按原编号续聊',async t=>{
  const dir=tmp(t), roots=[]
  const ids={antigravity:'0f8c2a4e-1b6d-4c3a-9e57-2d4b8a1c6f30','antigravity-ide':'6a1d9e2b-73c4-4f85-b0a9-1e2c3d4f5a6b','antigravity-cli':'9b3e7c1d-2a4f-4e68-8c0b-5d6e7f8a9b0c'}
  for(const [name,id] of Object.entries(ids)) {
    const brain=join(dir,name,'brain'), logs=join(brain,id,'.system_generated/logs')
    mkdirSync(logs,{recursive:true})
    writeFileSync(join(logs,'transcript.jsonl'),'{"type":"USER_INPUT","content":"'+name+'"}\n{"type":"PLANNER_RESPONSE","content":"回答"}\n')
    roots.push([brain,1])
  }
  const lib=library({agy:roots})
  const keys={}
  for(const item of (await lib.list('agy')).items) keys[item.title]=item.key
  assert.deepEqual(Object.keys(keys).sort(),Object.keys(ids).sort())
  for(const name of Object.keys(ids)) assert.equal((await lib.get('agy',keys[name])).native,name==='antigravity-cli')
  const calls=[]
  const s=createServer(async(engine,prompt,key,signal,native)=>{calls.push({engine,prompt,key,native});return {answer:'好',native:true}},lib)
  await new Promise((resolve,reject)=>s.on('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(()=>s.close())
  const url='http://127.0.0.1:'+s.address().port
  const ask=(source,engine='agy')=>fetch(url+'/api/ask',{method:'POST',body:'读一下 src 目录',
    headers:{origin:url,'content-type':'text/plain','X-ForkLearn-Agent':engine,'X-ForkLearn-Source':source}})
  for(const name of ['antigravity','antigravity-ide']) {
    const res=await ask(keys[name])
    assert.equal(res.status,502)
    assert.match((await res.json()).error,/没有可恢复的会话编号/)
  }
  assert.equal((await ask(keys['antigravity-cli'],'codex')).status,502)
  assert.equal(calls.length,0)
  assert.deepEqual(await (await ask(keys['antigravity-cli'])).json(),{answer:'好',native:true})
  assert.deepEqual(calls,[{engine:'agy',prompt:'读一下 src 目录',key:undefined,native:{id:ids['antigravity-cli'],cwd:undefined}}])
})
test('Codex 使用 app-server 启动和恢复同一个原生线程，仅取最终回答',async t=>{
  const {talk}=require('../codex')
  const cwd=tmp(t)
  const id='12783d55-3a79-4873-aedc-60ac342a17ee'
  const body=`
const assert=require('node:assert/strict')
assert.deepEqual(process.argv.slice(2),['app-server','--stdio'])
const id='${id}'
const send=o=>console.log(JSON.stringify(o))
require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
 const msg=JSON.parse(line)
 const reply=result=>send({id:msg.id,result})
 if(msg.method==='initialize')reply({})
 if(msg.id===2) {
  assert.equal(msg.method,process.env.EXPECT)
  assert.equal(msg.params.sandbox,'read-only')
  if(msg.method==='thread/resume')assert.equal(msg.params.threadId,id)
  reply({thread:{id,status:{type:'idle'}}})
 }
 if(msg.method==='turn/start'){
  assert.equal(msg.params.input[0].text,'四字问题')
  assert.equal(msg.params.threadId,id)
  reply({turn:{id:'turn'}})
  for(const phase of ['commentary','final_answer'])
    send({method:'item/completed',params:{threadId:id,turnId:'turn',item:{type:'agentMessage',id:phase,phase,text:phase}}})
  send({method:'turn/completed',params:{threadId:id,turn:{id:'turn',status:'completed'}}})
 }
})`
  let bin
  if(process.platform==='win32') {
    const js=join(cwd,'codex.js')
    bin=join(cwd,'codex.cmd')
    writeFileSync(js,body)
    writeFileSync(bin,`@echo off\r\n"${process.execPath}" "${js}" %*\r\n`)
  } else {
    bin=join(cwd,'codex')
    writeFileSync(bin,`#!${process.execPath}\n${body}`,{mode:0o700})
  }
  for(const ref of [undefined,id]) {
    const ans=await talk({bin,cwd,id:ref,prompt:'四字问题',env:{...process.env,EXPECT:ref?'thread/resume':'thread/start'}})
    assert.deepEqual(ans,{id,answer:'final_answer'})
  }
})

test('Claude max_tokens 自动续写拼接完整正文、DeepSeek Harness 自动探测、PDF WASM 路由与 /api/harness 接口',async t=>{
  const {detectDeepSeekHarness}=require('../agents')
  // 1. Claude decode stitches consecutive post-tool assistant text blocks across max_tokens continuations
  const streamJson=[
    JSON.stringify({type:'assistant',message:{id:'m0',content:[{type:'text',text:'先查资料'},{type:'tool_use',id:'tu1',name:'Read',input:{}}]}}),
    JSON.stringify({type:'assistant',message:{id:'m1',content:[{type:'text',text:'## 第一部分：核心原理\n'},{type:'text',text:'详细推导过程。'}]}}),
    JSON.stringify({type:'assistant',message:{id:'m2',content:[{type:'text',text:'\n## 第二部分：续写收尾\n结论成立。'}]}}),
    JSON.stringify({type:'result',session_id:'5c75d54b-d9fc-4fd3-ac06-fbc250ca78a9',result:'\n## 第二部分：续写收尾\n结论成立。'})
  ].join('\n')
  const stitched=decode('claude',streamJson)
  assert.match(stitched.answer,/第一部分：核心原理/)
  assert.match(stitched.answer,/第二部分：续写收尾/)
  assert.doesNotMatch(stitched.answer,/先查资料/)

  // 2. DeepSeek harness priority: local claude -> bundled/local dsh -> codex
  assert.equal(detectDeepSeekHarness(e=>e==='claude'?'/usr/local/bin/claude':e==='dsh'?'/app/bin/dsh':e==='codex'?'/usr/local/bin/codex':null).harness,'claude')
  assert.equal(detectDeepSeekHarness(e=>e==='dsh'?'/app/bin/dsh':e==='codex'?'/usr/local/bin/codex':null).harness,'dsh')
  assert.equal(detectDeepSeekHarness(e=>e==='codex'?'/usr/local/bin/codex':null).harness,'codex')
  assert.equal(detectDeepSeekHarness(()=>null).harness,'dsh')

  // 2b. DSH isolated key home & model formatting (DeepSeek official vs custom OpenAI-compatible relay)
  const {prepareDshKeyHome,formatDshModel}=require('../agents')
  const tmpDsh=mkdtempSync(join(tmpdir(),'fl-dsh-key-'))
  t.after(()=>rmSync(tmpDsh,{recursive:true,force:true}))
  const hOfficial=prepareDshKeyHome(tmpDsh,{preset:'deepseek'})
  assert.equal(formatDshModel('deepseek-chat',{preset:'deepseek'}),'["deepseek-official","deepseek-chat"]')
  assert.equal(formatDshModel('["deepseek-official","deepseek-flash"]',{preset:'deepseek'}),'["deepseek-official","deepseek-flash"]')
  const hRelay=prepareDshKeyHome(tmpDsh,{base:'https://api.siliconflow.cn/v1',models:['Qwen/Qwen3-32B']})
  const patchYml=require('node:fs').readFileSync(join(hRelay,'profiles','acp','cordis.patch.yml'),'utf8')
  assert.match(patchYml,/openai-completions/)
  assert.match(patchYml,/siliconflow\.cn\/v1/)
  assert.equal(formatDshModel('Qwen/Qwen3-32B',{base:'https://api.siliconflow.cn/v1'}),'["forklearn-relay","Qwen/Qwen3-32B"]')
  assert.ok(hOfficial)

  // 3. Server serves /pdf/wasm/jbig2.wasm with application/wasm + CSP wasm-unsafe-eval + POST /api/harness
  const s=createServer(async()=>({answer:'ok'}))
  await new Promise((resolve,reject)=>s.on('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(()=>s.close())
  const url='http://127.0.0.1:'+s.address().port
  const wasm=await fetch(url+'/pdf/wasm/jbig2.wasm')
  assert.equal(wasm.status,200)
  assert.equal(wasm.headers.get('content-type'),'application/wasm')
  assert.match(wasm.headers.get('content-security-policy'),/'wasm-unsafe-eval'/)
  const katexCss=await fetch(url+'/katex/katex.min.css')
  assert.equal(katexCss.status,200)
  assert.match(katexCss.headers.get('content-type'),/text\/css/)
  const katexFont=await fetch(url+'/katex/fonts/KaTeX_Main-Regular.woff2')
  assert.equal(katexFont.status,200)
  assert.equal(katexFont.headers.get('content-type'),'font/woff2')
  const harness=await fetch(url+'/api/harness',{method:'POST',headers:{origin:url,'X-ForkLearn-Agent':'api'}}).then(r=>r.json())
  assert.ok(['claude','codex','dsh'].includes(harness.deepseek?.harness))

  // 4. POST /api/batch multiplexes up to 70 concurrent workers over ONE HTTP connection, passes 360s timeout,
  // auto-throttles concurrency down (AIMD) on 429/timeout, emits throttle events, and retries cleanly!
  let active=0, peak=0, retried429=false, retriedTimeout=false, seenTimeout=0
  const batchSrv=createServer(async(_engine,prompt,_key,_sig,_nat,opts)=>{
    active++; peak=Math.max(peak,active)
    if(opts?.timeout) seenTimeout=opts.timeout
    try{
      await new Promise(r=>setTimeout(r,260))
      if(prompt==='retry-429'&&!retried429){retried429=true;throw Error('模型服务返回错误 429：rate limit')}
      if(prompt==='retry-timeout'&&!retriedTimeout){retriedTimeout=true;throw Error('已停止或等待超时，请检查会话状态')}
      return {answer:'ok:'+prompt}
    }finally{active--}
  },undefined,undefined,{batchCooldownMs:40,system:()=>({cpus:8,totalMemGB:16,freeMemGB:10,load1:1.2})})
  await new Promise((resolve,reject)=>batchSrv.on('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(()=>batchSrv.close())
  const bUrl='http://127.0.0.1:'+batchSrv.address().port
  const items=Array.from({length:12},(_,i)=>({id:'j'+i,agent:'claude',prompt:i===3?'retry-429':i===4?'retry-timeout':'p'+i}))
  const res=await fetch(bUrl+'/api/batch',{
    method:'POST',
    headers:{origin:bUrl,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({concurrency:12,items})
  })
  assert.equal(res.status,200)
  const events=(await res.text()).trim().split('\n').map(l=>JSON.parse(l))
  const doneEvents=events.filter(e=>e.type==='done')
  const throttleDown=events.filter(e=>e.type==='throttle'&&e.direction==='down')
  assert.equal(doneEvents.length,12)
  assert.ok(peak>=6,'单连接 /api/batch 应真正并发执行（当前峰值 '+peak+'）')
  assert.ok(throttleDown.length>=2,'遇到 429/等待超时应自动降并发并发出 throttle 事件')
  assert.ok(throttleDown[0].effectiveLimit<12,'降载后的并发上限应低于初始值')
  assert.equal(seenTimeout,360000)
  assert.equal(doneEvents.find(e=>e.id==='j3')?.answer,'ok:retry-429')
  assert.equal(doneEvents.find(e=>e.id==='j4')?.answer,'ok:retry-timeout')
})

test('模型请求按步骤留痕：收到、读完、结束，不记录提问内容',async t=>{
  const lines=[]
  const s=createServer(async(engine,prompt)=>({answer:'好'}),undefined,undefined,{trace:(event,fields)=>lines.push({event,...fields})})
  await new Promise((resolve,reject)=>s.on('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(()=>s.close())
  const url='http://127.0.0.1:'+s.address().port
  const r=await fetch(url+'/api/ask',{method:'POST',headers:{origin:url,'content-type':'text/plain','X-ForkLearn-Agent':'claude'},body:'机密的提问内容'})
  assert.equal((await r.json()).answer,'好')
  for(let k=0;k<50&&!lines.some(l=>l.event==='end');k++) await new Promise(ok=>setTimeout(ok,10))
  assert.deepEqual(lines.map(l=>l.event),['recv','body','end'])
  assert.equal(new Set(lines.map(l=>l.rid)).size,1)
  assert.equal(lines[1].chars,'机密的提问内容'.length)
  assert.ok(!JSON.stringify(lines).includes('机密'))
})

test('请求日志写入文件并在超过 1 MB 时轮换',t=>{
  const {tracer}=require('../trace')
  const {readFileSync,existsSync,statSync}=require('node:fs')
  const dir=tmp(t)
  const trace=tracer(join(dir,'logs'))
  trace('spawn',{bin:'claude',pid:42,empty:''})
  const text=readFileSync(join(dir,'logs','requests.log'),'utf8')
  assert.match(text,/^\d{4}-\d\d-\d\dT[\d:.]+Z spawn bin=claude pid=42\n$/)
  writeFileSync(join(dir,'logs','requests.log'),'x'.repeat(1048577))
  trace('exit',{code:0})
  assert.ok(existsSync(join(dir,'logs','requests.log.1')))
  assert.ok(statSync(join(dir,'logs','requests.log')).size<200)
})

test('硬件与负载自适应并发调度：/api/system 返回安全上下限，高负载或超高并发请求自动降载防卡顿',async t=>{
  let highLoad=false, active=0, peak=0
  const s=createServer(async(_eng,prompt)=>{
    active++; peak=Math.max(peak,active)
    try{
      await new Promise(ok=>setTimeout(ok,120))
      return {answer:'ok:'+prompt}
    }finally{active--}
  },undefined,undefined,{
    batchCooldownMs:30,
    system:()=>({cpus:8,totalMemGB:16,freeMemGB:highLoad?0.9:6,load1:highLoad?14:1.2})
  })
  await new Promise((resolve,reject)=>s.on('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(()=>s.close())
  const url='http://127.0.0.1:'+s.address().port
  const sysRes=await fetch(url+'/api/system',{method:'POST',headers:{origin:url,'X-ForkLearn-Agent':'api'}}).then(r=>r.json())
  assert.equal(sysRes.cpus,8)
  assert.ok(sysRes.cliRecommended>=8&&sysRes.cliRecommended<=16)
  assert.ok(sysRes.cliHardCap>=12&&sysRes.cliHardCap<=24,'CLI 进程数应兼顾吞吐速度与硬件上限保护，绝不放任 70 进程拖卡电脑')

  // Even when a caller requests 70 CLI workers under high host pressure, server enforces safe cap & throttles smoothly!
  highLoad=true
  const items=Array.from({length:8},(_,i)=>({id:'m'+i,agent:'claude',prompt:'q'+i}))
  const res=await fetch(url+'/api/batch',{
    method:'POST',
    headers:{origin:url,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({auto:true,concurrency:70,items})
  })
  assert.equal(res.status,200)
  const evs=(await res.text()).trim().split('\n').map(l=>JSON.parse(l))
  assert.equal(evs.filter(e=>e.type==='done').length,8)
  assert.ok(peak<=3,'高负载状态下应自动限制 CLI 并行峰值以防界面卡死，当前峰值='+peak)
})

test('原生多模态传图贯穿 /api/ask 与 /api/batch、禁用学习提权并校验路径边界、Claude 并发无 session-id 冲突且支持清理工作区',async t=>{
  const fs=require('node:fs')
  const {mkdtempSync,rmSync,existsSync}=fs
  const {tmpdir}=require('node:os')
  const {join}=require('node:path')
  const {makeRunner}=require('../agents')
  const dir=mkdtempSync(join(tmpdir(),'forklearn-mm-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))

  // 1. Server loads staged JPEG/PNG figures safely, forwards images to /api/ask & /api/batch, downgrades studyTools+all->read, blocks out-of-cwd reads, and cleans workspace!
  const seenCalls=[]
  const s=createServer(async(eng,prompt,_key,_sig,_nat,opts={})=>{
    let outsideDecision=null, insideDecision=null
    if(typeof opts.approve==='function'){
      outsideDecision=await opts.approve({kind:'read',detail:'/etc/passwd',title:'Read /etc/passwd'})
      insideDecision=await opts.approve({kind:'read',detail:'figure.png',title:'Read figure.png'})
    }
    seenCalls.push({eng,prompt,mode:opts.mode,images:opts.images?.map(x=>({name:x.name,mimeType:x.mimeType,hasB64:!!x.base64})),outsideDecision,insideDecision})
    return {answer:'ok'}
  },undefined,undefined,{workspaces:dir,batchCooldownMs:10})
  await new Promise((resolve,reject)=>s.on('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(()=>s.close())
  const url='http://127.0.0.1:'+s.address().port

  // Stage a valid JPEG image (magic FF D8 FF)
  const fakeJpg=Buffer.from([0xFF,0xD8,0xFF,0xE0,0x00,0x10,0x4A,0x46,0x49,0x46,0x00,0x01,0xFF,0xD9])
  const badJpgRes=await fetch(url+'/api/figure',{method:'POST',headers:{origin:url,'Content-Type':'image/jpeg','X-ForkLearn-Agent':'api','X-ForkLearn-Tree':'course1'},body:'not-a-jpg'})
  assert.equal(badJpgRes.status,400,'内容与 Content-Type 不符的图片应被拒绝')
  const figRes=await fetch(url+'/api/figure',{method:'POST',headers:{origin:url,'Content-Type':'image/jpeg','X-ForkLearn-Agent':'api','X-ForkLearn-Tree':'course1'},body:fakeJpg})
  assert.equal(figRes.status,200)
  const {name:jpgName,mimeType}=await figRes.json()
  assert.match(jpgName,/^figure-[a-f0-9-]+\.jpg$/)
  assert.equal(mimeType,'image/jpeg')

  // /api/ask with X-ForkLearn-Images passes image natively in chat mode; traversal image names are rejected
  const travRes=await fetch(url+'/api/ask',{method:'POST',headers:{origin:url,'Content-Type':'text/plain','X-ForkLearn-Agent':'claude','X-ForkLearn-Tree':'course1','X-ForkLearn-Images':'["../etc/passwd"]'},body:'讲这页'})
  assert.equal(travRes.status,400)
  const askRes=await fetch(url+'/api/ask',{method:'POST',headers:{origin:url,'Content-Type':'text/plain','X-ForkLearn-Agent':'claude','X-ForkLearn-Tree':'course1','X-ForkLearn-Images':JSON.stringify([jpgName])},body:'讲这页图'})
  assert.equal(askRes.status,200)
  assert.equal(seenCalls[0].mode,undefined,'原生传图讲解应留在 chat 模式，不触发工具模式')
  assert.deepEqual(seenCalls[0].images,[{name:jpgName,mimeType:'image/jpeg',hasB64:true}])

  // /api/batch forwards item.images and downgrades studyTools + mode:'all' safely to 'read' + enforces cwd containment
  const batchRes=await fetch(url+'/api/batch',{
    method:'POST',
    headers:{origin:url,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({concurrency:2,items:[
      {id:'img1',agent:'codex',tree:'course1',mode:'chat',images:[jpgName],prompt:'看图讲解'},
      {id:'sec1',agent:'claude',tree:'course1',mode:'all',studyTools:true,prompt:'越权检查'}
    ]})
  })
  assert.equal(batchRes.status,200)
  await batchRes.text()
  const imgCall=seenCalls.find(c=>c.prompt==='看图讲解')
  const secCall=seenCalls.find(c=>c.prompt==='越权检查')
  assert.deepEqual(imgCall.images,[{name:jpgName,mimeType:'image/jpeg',hasB64:true}])
  assert.equal(secCall.mode,'read','studyTools 绝不允许提权到 all/danger-full-access')
  assert.equal(secCall.outsideDecision,'deny','studyTools 必须拒绝读取工作目录之外的宿主路径')
  assert.equal(secCall.insideDecision,'allow','studyTools 允许读取工作目录内的文件')

  // /api/workspace-clean removes workspace folder on topic deletion
  assert.ok(existsSync(join(dir,'course1',jpgName)))
  const cleanRes=await fetch(url+'/api/workspace-clean',{method:'POST',headers:{origin:url,'X-ForkLearn-Agent':'api','X-ForkLearn-Tree':'course1'}})
  assert.equal(cleanRes.status,200)
  assert.equal(existsSync(join(dir,'course1')),false,'删除主题后应清理对应磁盘工作目录')

  // 2. makeRunner routes native images properly across claude (stream-json + --tools ""), codex (images->localImage), agy (ACP read-only), dsh (input:[text,image]), and prevents ephemeral Claude session-id collision!
  const runnerHome=mkdtempSync(join(tmpdir(),'forklearn-run-'))
  t.after(()=>rmSync(runnerHome,{recursive:true,force:true}))
  const captured=[]
  const runner=makeRunner(
    runnerHome,
    async(bin,args,stdin)=>{captured.push({kind:'exec',bin,args,stdin});return JSON.stringify({session_id:'5c75d54b-d9fc-4fd3-ac06-fbc250ca78a9',result:'好'})},
    e=>e,
    async opts=>{captured.push({kind:'codex',opts});return {answer:'好',id:'12783d55-3a79-4873-aedc-60ac342a17ee'}},
    async opts=>{captured.push({kind:'acp',opts});return {answer:'好',id:'acp-1'}}
  )
  const sampleImg={name:'figure-1.jpg',path:join(dir,'figure-1.jpg'),mimeType:'image/jpeg',base64:'AAAA'}
  await runner('claude','看图',undefined,undefined,undefined,{tree:'course1',ephemeral:true,images:[sampleImg]})
  const claudeRun=captured[0]
  assert.ok(claudeRun.args.includes('--input-format')&&claudeRun.args.includes('stream-json'),'Claude 原生带图应走 --input-format stream-json')
  assert.ok(claudeRun.args.includes('--no-session-persistence')&&!claudeRun.args.includes('--session-id'),'批量并发 ephemeral 请求不得共用确定性 --session-id')
  assert.equal(claudeRun.args[claudeRun.args.indexOf('--tools')+1],'','Claude 原生带图讲解应保持 --tools "" 无工具模式')
  const parsedStdin=JSON.parse(claudeRun.stdin)
  assert.equal(parsedStdin.message.content[1].type,'image')
  assert.equal(parsedStdin.message.content[1].source.media_type,'image/jpeg')

  await runner('codex','看图',undefined,undefined,undefined,{tree:'course1',ephemeral:true,images:[sampleImg]})
  assert.equal(captured[1].kind,'codex')
  assert.equal(captured[1].opts.images[0].path,sampleImg.path)
  assert.equal(captured[1].opts.sandbox,undefined,'Codex 原生带图保持默认 read-only 沙箱，绝不提权')

  await runner('agy','看图',undefined,undefined,undefined,{tree:'course1',images:[sampleImg]})
  assert.equal(captured[2].kind,'acp')
  assert.equal(captured[2].opts.mode,'read')
  assert.equal(await captured[2].opts.approve({kind:'execute'}),'deny')
  assert.equal(captured[2].opts.images[0].base64,'AAAA')

  await runner('dsh','看图',undefined,undefined,undefined,{key:{base:'https://relay.example/v1',models:['gpt-4o'],env:{FORKLEARN_DSH_API_KEY:'k'}},model:'gpt-4o',images:[sampleImg]})
  assert.equal(captured[3].kind,'acp')
  const patchYml=fs.readFileSync(join(runnerHome,'dsh-key','profiles','acp','cordis.patch.yml'),'utf8')
  assert.match(patchYml,/input:\s*\[text,\s*image\]/,'DSH 中转模型配置应声明支持图像输入')
})

test('v7.2 /api/batch 前缀亲和预热调度（同前缀首条先预热 KV 缓存，异前缀立刻并行）与 Office 引擎探测端点',async t=>{
  const starts={}
  const s=createServer(async(_eng,prompt,_id,_sig,_nat,opts={})=>{
    const tag=prompt.slice(-4)
    starts[tag]=Date.now()
    if(tag==='A001'){
      await new Promise(ok=>setTimeout(ok,90))
      opts.onProgress?.({phase:'thinking',thinkTokens:12})
      await new Promise(ok=>setTimeout(ok,50))
    }else{
      await new Promise(ok=>setTimeout(ok,40))
    }
    return {answer:'done:'+tag}
  },undefined,undefined,{batchCooldownMs:400})
  await new Promise((resolve,reject)=>s.on('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(()=>s.close())
  const url='http://127.0.0.1:'+s.address().port

  const pfxA='A'.repeat(2500), pfxB='B'.repeat(2500)
  const res=await fetch(url+'/api/batch',{
    method:'POST',
    headers:{origin:url,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({
      auto:false,concurrency:4,
      items:[
        {id:'a1',agent:'claude',prompt:pfxA+'A001'},
        {id:'a2',agent:'claude',prompt:pfxA+'A002'},
        {id:'b1',agent:'claude',prompt:pfxB+'B001'}
      ]
    })
  })
  assert.equal(res.status,200)
  const evs=(await res.text()).trim().split('\n').map(l=>JSON.parse(l))
  assert.equal(evs.filter(e=>e.type==='done').length,3)
  assert.ok(starts['B001']-starts['A001']<60,'不同前缀任务 B001 必须立即并行，不受 A001 预热阻塞')
  assert.ok(starts['A002']-starts['A001']>=75,'相同前缀任务 A002 应等 A001 首包完成 KV 预热后再发出，避免冷缓存踩踏')

  // /api/office-engine returns structured engine availability info & rejects unsupported extensions on /api/convert-office
  const engInfo=await fetch(url+'/api/office-engine',{method:'POST',headers:{origin:url,'X-ForkLearn-Agent':'api'}}).then(r=>r.json())
  assert.equal(typeof engInfo.available,'boolean')
  assert.equal(typeof engInfo.engine,'string')
  const badExt=await fetch(url+'/api/convert-office',{method:'POST',headers:{origin:url,'X-ForkLearn-Agent':'api','X-ForkLearn-Ext':'exe'},body:'nope'})
  assert.equal(badExt.status,400)
})
