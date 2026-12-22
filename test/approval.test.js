const test=require('node:test')
const assert=require('node:assert/strict')
const {spawn}=require('node:child_process')
const {mkdtempSync,writeFileSync,rmSync,chmodSync,mkdirSync}=require('node:fs')
const {rm}=require('node:fs/promises')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const F=require('../web/core.js')
const acp=require('../acp')
const codex=require('../codex')
const {createServer}=require('../server')
const {makeRunner,approvals,describe,claudeTools}=require('../agents')

const tmp=t=>{
  const dir=mkdtempSync(join(tmpdir(),'forklearn-test-'))
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:15,retryDelay:80}))
  return dir
}
function script(dir,name,body) {
  if(process.platform==='win32') {
    const js=join(dir,name+'.js')
    const cmd=join(dir,name+'.cmd')
    writeFileSync(js,body)
    writeFileSync(cmd,`@echo off\r\n"${process.execPath}" "${js}" %*\r\n`)
    return cmd
  }
  const file=join(dir,name)
  writeFileSync(file,'#!'+process.execPath+'\n'+body)
  chmodSync(file,0o755)
  return file
}

test('两档审批：本页会话和原会话都可用工具，API、手动不用；旧的纯对话线程不沿用',()=>{
  const n=F.root('主','Antigravity',[F.message('assistant','回答')])
  const p=F.route(n,'agy','看看资料')
  assert.deepEqual([p.kind,p.tools,p.mode,p.toolsText],['study',true,'ask','每次询问'])
  assert.deepEqual([F.route(n,'agy','问',{workspace:{mode:'all'}}).mode,F.route(n,'agy','问',{workspace:{mode:'read'}}).mode],['all','ask'])
  for(const engine of ['api','manual']) assert.equal(F.route(n,engine,'问').tools,false)
  assert.deepEqual(Object.keys(F.modes),['ask','all'])
  n.link={engine:'agy',key:'k'.repeat(64),version:'1',native:true}
  assert.deepEqual([F.route(n,'agy','问').kind,F.route(n,'agy','问').tools,F.route(n,'agy','问',{workspace:{mode:'all'}}).mode],['origin',true,'all'])
  delete n.link
  n.thread={engine:'agy',key:'study',cwd:'/data/workspaces/t1'}
  assert.equal(F.route(n,'agy','继续').thread,'study')
  n.thread={engine:'agy',key:'old-chat'}
  assert.equal(F.route(n,'agy','继续').thread,undefined)
  // Study topics can explicitly opt into toolless chat mode for prefix cache hits, or read-only mode for figures
  const pureChat=F.route(n,'claude','讲这一节',{tools:false})
  assert.deepEqual([pureChat.tools,pureChat.mode,pureChat.toolsText],[false,'chat','不运行工具'])
  n.thread={engine:'claude',key:'pure-thread'}
  assert.equal(F.route(n,'claude','继续追问',{tools:false}).thread,'pure-thread')
  const figRead=F.route(n,'claude','看图提问',{tools:true,readOnly:true})
  assert.deepEqual([figRead.tools,figRead.mode,figRead.toolsText],[true,'read','只读看图/读资料'])
})

const fakeACP=`
const rl=require('readline').createInterface({input:process.stdin})
const send=o=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...o})+'\\n')
const log=[]
let prompt
rl.on('line',line=>{
  const m=JSON.parse(line)
  log.push(m.method||'reply')
  if(m.method==='initialize') send({id:m.id,result:{protocolVersion:1}})
  else if(m.method==='session/new') send({id:m.id,result:{sessionId:'s-1',modes:{currentModeId:'default',availableModes:[{id:'default'},{id:'auto'}]}}})
  else if(m.method==='session/resume') send({id:m.id,result:{modes:{currentModeId:'default',availableModes:[{id:'default'},{id:'auto'}]}}})
  else if(m.method==='session/set_mode') {log.push('mode:'+m.params.modeId);send({id:m.id,result:{}})}
  else if(m.method==='session/cancel') {send({id:prompt,result:{stopReason:'cancelled'}})}
  else if(m.method==='session/prompt') {
    prompt=m.id
    const sid=m.params.sessionId
    send({method:'session/update',params:{sessionId:sid,update:{sessionUpdate:'tool_call',toolCallId:'t1',title:'ls -la',kind:'execute',status:'pending'}}})
    send({id:'p1',method:'fs/read_text_file',params:{path:'/etc/hosts'}})
    send({id:'p2',method:'session/request_permission',params:{sessionId:sid,toolCall:{toolCallId:'t1',title:'ls -la',kind:'execute',rawInput:{CommandLine:'ls -la'}},
      options:[{optionId:'yes',kind:'allow_once'},{optionId:'always',kind:'allow_always'},{optionId:'no',kind:'reject_once'}]}})
  } else if(m.id==='p2') {
    const chosen=m.result.outcome.optionId
    if(process.env.HANG) return
    send({method:'session/update',params:{sessionId:'s-1',update:{sessionUpdate:'tool_call_update',toolCallId:'t1',status:chosen==='no'?'failed':'completed'}}})
    send({method:'session/update',params:{sessionId:'s-1',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'选择 '+chosen+' '}}}})
    send({method:'session/update',params:{sessionId:'s-1',update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:log.join(',')}}}})
    send({id:prompt,result:{stopReason:'end_turn'}})
  } else if(m.id==='p1') log.push('fs:'+(m.error?'refused':'served'))
})
`
test('ACP 客户端转交审批、拒绝提供文件系统，并按模式切换助手',async t=>{
  const dir=tmp(t), bin=script(dir,'agent',fakeACP)
  const asked=[],events=[]
  const run=(decision,opts={})=>acp.talk({bin,cwd:dir,prompt:'列目录',approve:async r=>{asked.push(r);return decision},onEvent:e=>events.push(e),...opts})
  const denied=await run('deny')
  assert.match(denied.answer,/^选择 no /)
  assert.match(denied.answer,/fs:refused/)
  assert.equal(denied.id,'s-1')
  assert.deepEqual(asked[0],{kind:'execute',title:'ls -la',detail:'',tool:undefined})
  assert.deepEqual(events.map(e=>e.status),['pending','failed'])
  assert.match((await run('allow')).answer,/^选择 yes /)
  assert.match((await run('allow_session')).answer,/^选择 always /)
  const quiet=script(dir,'quiet',fakeACP.replace("text:'选择 '+chosen+' '","text:''").replace("text:log.join(',')","text:''"))
  assert.match((await acp.talk({bin:quiet,cwd:dir,prompt:'建文件',approve:async()=>'deny'})).answer,/工具记录/)
  const auto=await run('allow',{mode:'auto',id:'s-1'})
  assert.match(auto.answer,/session\/resume,session\/set_mode,mode:auto/)
  // 停止时通知助手并结束等待
  const controller=new AbortController()
  const pending=acp.talk({bin,cwd:dir,prompt:'列目录',env:{...process.env,HANG:'1'},signal:controller.signal,
    approve:()=>new Promise(()=>{})})
  setTimeout(()=>controller.abort(),200)
  await assert.rejects(pending,/已停止/)
})

test('Claude 的审批桥经私有套接字取回决定，只读模式只开放读取工具',async t=>{
  let seen
  const box=await approvals(async r=>{seen=r;return r.kind==='execute'?'allow':'deny'})
  t.after(()=>box.close())
  const child=spawn(process.execPath,[join(__dirname,'..','approve-bridge.js')],{env:{...process.env,FORKLEARN_APPROVE_SOCKET:box.path}})
  t.after(()=>child.kill())
  const replies=new Map()
  require('node:readline').createInterface({input:child.stdout}).on('line',l=>{const m=JSON.parse(l);replies.get(m.id)?.(m)})
  const call=(id,method,params)=>new Promise(r=>{replies.set(id,r);child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')})
  await call(1,'initialize',{protocolVersion:'2025-06-18'})
  assert.equal((await call(2,'tools/list',{})).result.tools[0].name,'approve')
  const bash=await call(3,'tools/call',{name:'approve',arguments:{tool_name:'Bash',input:{command:'wc -l notes.txt'}}})
  assert.deepEqual(JSON.parse(bash.result.content[0].text),{behavior:'allow',updatedInput:{command:'wc -l notes.txt'}})
  assert.deepEqual(seen,{kind:'execute',title:'wc -l notes.txt',detail:'wc -l notes.txt',tool:'Bash'})
  const write=await call(4,'tools/call',{name:'approve',arguments:{tool_name:'Write',input:{file_path:'/x/a.txt'}}})
  assert.equal(JSON.parse(write.result.content[0].text).behavior,'deny')
  assert.equal(describe('WebFetch',{url:'https://example.org'}).kind,'fetch')
  const read=claudeTools('问',undefined,'read','/s').args
  assert.deepEqual(read.slice(read.indexOf('--tools'),read.indexOf('--tools')+2),['--tools','Read,Grep,Glob'])
  assert.equal(claudeTools('问','abc-12345','auto','/s').args.at(-1),'abc-12345')
  assert.ok(claudeTools('问',undefined,'auto','/s').args.includes('acceptEdits'))
})

test('工具模式在用户目录运行、不写入学习助手定义，换目录拒绝续聊',async t=>{
  const home=tmp(t), work=tmp(t), other=tmp(t)
  const calls=[]
  const runner=makeRunner(home,async(bin,args,stdin,cwd,signal,timeout)=>{
    calls.push({args,cwd,timeout})
    return JSON.stringify({session_id:'5c75d54b-d9fc-4fd3-ac06-fbc250ca78a9',result:'好'})
  },e=>e,async opts=>{calls.push(opts);return {answer:'好',id:'12783d55-3a79-4873-aedc-60ac342a17ee'}},
  async opts=>{calls.push(opts);return {answer:'好',id:'acp-session-1'}})
  const approve=async()=>'deny'
  const agy=await runner('agy','看看',undefined,undefined,undefined,{mode:'auto',cwd:work,approve})
  assert.equal(calls[0].cwd,work)
  assert.equal(calls[0].mode,'auto')
  assert.deepEqual(agy.thread,{engine:'agy',key:agy.thread.key,cwd:work})
  assert.throws(()=>require('node:fs').statSync(join(work,'.agents')))
  await runner('agy','继续',agy.thread.key,undefined,undefined,{mode:'ask',cwd:work,approve})
  assert.equal(calls[1].id,'acp-session-1')
  await assert.rejects(runner('agy','继续',agy.thread.key,undefined,undefined,{mode:'ask',cwd:other,approve}),/工作目录/)
  await assert.rejects(runner('agy','继续',agy.thread.key),/工作目录/)
  const cl=await runner('claude','看看',undefined,undefined,undefined,{mode:'ask',cwd:work,approve})
  assert.equal(calls[2].cwd,work)
  assert.equal(calls[2].timeout,900000)
  assert.ok(calls[2].args.includes('--permission-prompt-tool'))
  assert.equal(cl.thread.cwd,work)
  await runner('codex','看看',undefined,undefined,undefined,{mode:'ask',cwd:work,approve})
  assert.deepEqual([calls[3].sandbox,calls[3].approvalPolicy,calls[3].cwd],['read-only','on-request',work])
  const nat=await runner('agy','看看',undefined,undefined,{id:'acp-session-1'},{mode:'ask',cwd:work,approve})
  assert.deepEqual([calls.at(-1).id,calls.at(-1).mode,nat.native],['acp-session-1','ask',true])
  await assert.rejects(runner('agy','看看',undefined,undefined,undefined,{mode:'ask',approve}),/参数无效/)
})

test('Codex App Server 的命令审批转给用户，按决定回复',async t=>{
  const dir=tmp(t)
  const bin=script(dir,'codex',`
const id='12783d55-3a79-4873-aedc-60ac342a17ee'
const send=o=>console.log(JSON.stringify(o))
require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
  const m=JSON.parse(line)
  if(m.method==='initialize') send({id:m.id,result:{}})
  if(m.id===2) {
    if(m.params.sandbox!=='workspace-write'||m.params.approvalPolicy!=='on-request') process.exit(3)
    send({id:2,result:{thread:{id,status:{type:'idle'}}}})
  }
  if(m.method==='turn/start') {
    send({id:m.id,result:{turn:{id:'turn'}}})
    send({id:'a1',method:'item/commandExecution/requestApproval',params:{threadId:id,turnId:'turn',itemId:'i1',command:'npm test',reason:'运行测试'}})
  }
  if(m.id==='a1') {
    send({method:'item/completed',params:{threadId:id,turnId:'turn',item:{type:'agentMessage',id:'x',phase:'final_answer',text:'决定 '+m.result.decision}}})
    send({method:'turn/completed',params:{threadId:id,turn:{id:'turn',status:'completed'}}})
  }
})`)
  for(const [decision,expected] of [['allow_session','acceptForSession'],['deny','decline']]) {
    let asked
    const r=await codex.talk({bin,prompt:'跑测试',cwd:dir,sandbox:'workspace-write',approvalPolicy:'on-request',
      approve:async q=>{asked=q;return decision}})
    assert.equal(r.answer,'决定 '+expected)
    assert.deepEqual(asked,{kind:'execute',title:'npm test',detail:'运行测试',tool:'item/commandExecution/requestApproval'})
  }
})

test('服务端流式转交审批：只读自动拒绝、记住本会话允许、断开即拒绝、每棵树自动建目录',async t=>{
  const root=tmp(t), work=join(root,'tree-1')
  const seen=[]
  const s=createServer(async(engine,prompt,key,signal,native,opts)=>{
    const first=await opts.approve({kind:'execute',title:'wc -l a.txt',detail:'',tool:'Bash'})
    const second=await opts.approve({kind:'execute',title:'wc -c a.txt',detail:'',tool:'Bash'})
    seen.push({engine,cwd:opts.cwd,mode:opts.mode,first,second})
    opts.onEvent({type:'tool',id:'t',title:'wc',kind:'execute',status:'completed'})
    return {answer:first+'/'+second,thread:{engine,key:'k1',cwd:opts.cwd}}
  },undefined,undefined,{approvalTimeout:300,workspaces:root})
  await new Promise((resolve,reject)=>s.on('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(()=>s.close())
  const url='http://127.0.0.1:'+s.address().port
  const headers=(mode,tree='tree-1',scope='node-1')=>({origin:url,'content-type':'text/plain','X-ForkLearn-Agent':'claude',
    'X-ForkLearn-Mode':mode,'X-ForkLearn-Tree':tree,'X-ForkLearn-Scope':scope})
  async function ask(mode,decide,scope) {
    const res=await fetch(url+'/api/ask',{method:'POST',headers:headers(mode,'tree-1',scope),body:'数行数'})
    const events=[]
    let buf=''
    for await(const chunk of res.body.pipeThrough(new TextDecoderStream())) {
      buf+=chunk
      let i
      while((i=buf.indexOf('\n'))>=0) {
        const e=JSON.parse(buf.slice(0,i))
        buf=buf.slice(i+1)
        events.push(e)
        if(e.type==='permission'&&decide) await fetch(url+'/api/permission',{method:'POST',body:e.id+'\n'+decide.shift(),
          headers:{origin:url,'content-type':'text/plain','X-ForkLearn-Agent':'claude'}})
      }
    }
    return events
  }
  const read=await ask('read')
  assert.deepEqual(read.filter(e=>e.type==='auto').map(e=>e.decision),['deny','deny'])
  assert.equal(read.at(-1).answer,'deny/deny')
  const session=await ask('ask',['allow_session'])
  assert.equal(session.filter(e=>e.type==='permission').length,1)
  assert.equal(session.find(e=>e.type==='permission').remember,'wc')
  assert.equal(session.at(-1).answer,'allow_session/allow')
  assert.equal(seen[1].cwd,work)
  const fresh=await ask('ask',['allow','deny'],'node-2')
  assert.equal(fresh.at(-1).answer,'allow/deny')
  const timeout=await ask('auto',null,'node-3')
  assert.equal(timeout.at(-1).answer,'deny/deny')
  assert.deepEqual(timeout.filter(e=>e.type==='resolved').map(e=>e.decision),['deny','deny'])
  assert.equal((await fetch(url+'/api/permission',{method:'POST',body:'gone\nallow',headers:{origin:url,'content-type':'text/plain','X-ForkLearn-Agent':'claude'}})).status,404)
  assert.ok(require('node:fs').statSync(work).isDirectory())
  for(const bad of ['../escape','a/b',''])
    assert.equal((await fetch(url+'/api/ask',{method:'POST',headers:headers('ask',bad),body:'问'})).status,400,bad)
  assert.equal((await fetch(url+'/api/ask',{method:'POST',headers:{...headers('ask'),'X-ForkLearn-Agent':'api'},body:'问'})).status,400)
  assert.equal((await fetch(url+'/api/ask',{method:'POST',headers:{...headers('yolo')},body:'问'})).status,400)
})

test('模型与思考强度：Antigravity 列表按强度合并，命令行和 ACP 都传入，非法值被拒绝',async t=>{
  const {agyModels,command,listModels}=require('../agents')
  const list=agyModels('Fetching available models...\ngemini-4-neon-high\tGemini 4 Neon (High)\ngemini-4-neon-low\tGemini 4 Neon (Low)\ngemini-pro-orchestrator\tOrchestrator (Carbon)\n')
  assert.deepEqual(list,[{id:'gemini-4-neon',name:'Gemini 4 Neon',efforts:['low','high']},{id:'gemini-pro-orchestrator',name:'Orchestrator (Carbon)',efforts:[]}])
  const cl=await listModels('claude',e=>e,undefined,undefined,undefined,async()=>'2.1.153')
  assert.deepEqual(cl.map(m=>m.name),['Fable 5.2','Opus 5.5','Sonnet 5.5','Haiku 5.5','Opus 4.7'])
  assert.match(cl[1].blocked,/2\.1\.280.*2\.1\.153/)
  assert.equal(cl[2].blocked,undefined)
  assert.equal((await listModels('claude',e=>e,undefined,undefined,undefined,async()=>'2.1.300')).some(m=>m.blocked),false)
  assert.deepEqual((await listModels('agy',e=>e,async(bin,args)=>{assert.deepEqual(args,['models']);return 'x-low\tX (Low)\n'}))[0],{id:'x',name:'X',efforts:['low']})
  const args=command('claude','问',undefined,{model:'sonnet',effort:'low'}).args
  assert.deepEqual(args.slice(-4),['--model','sonnet','--effort','low'])
  assert.deepEqual(command('agy','问','id-1234567',{model:'m'}).args.slice(-2),['--model','m'])
  assert.ok(!command('claude','问').args.includes('--model'))
  const dir=tmp(t), bin=script(dir,'agent',fakeACP.replace("if(m.method==='session/set_mode')","if(m.method==='session/set_config_option') {log.push(m.params.configId+'='+m.params.value);send({id:m.id,result:{}})}\n  else if(m.method==='session/set_mode')"))
  const r=await acp.talk({bin,cwd:dir,prompt:'问',model:'claude-sonnet-5-5',effort:'low',approve:async()=>'allow'})
  assert.match(r.answer,/model=claude-sonnet-5-5,session\/set_config_option,thought_level=low,session\/prompt/)
})

test('全部放行自动允许并记录；模型参数只传给本页会话；模型列表有缓存',async t=>{
  const work=tmp(t)
  const seen=[]
  let listed=0
  const s=createServer(async(engine,prompt,key,signal,native,opts)=>{
    const d=opts.approve?await opts.approve({kind:'execute',title:'rm -rf build',detail:'',tool:'Bash'}):'none'
    seen.push({model:opts.model,effort:opts.effort,native:!!native,d})
    return {answer:'ok',thread:{engine,key:'k1'}}
  },{resume:async()=>({id:'x'})},undefined,{workspaces:work,models:async e=>{listed++;return [{id:e+'-m',name:'M',efforts:['low']}]}})
  await new Promise((resolve,reject)=>s.on('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(()=>s.close())
  const url='http://127.0.0.1:'+s.address().port
  const post=(path,headers,body='问')=>fetch(url+path,{method:'POST',body,headers:{origin:url,'content-type':'text/plain','X-ForkLearn-Agent':'agy',...headers}})
  const all=await (await post('/api/ask',{'X-ForkLearn-Mode':'all','X-ForkLearn-Tree':'t1','X-ForkLearn-Scope':'n1','X-ForkLearn-Model':'claude-sonnet-5-5','X-ForkLearn-Effort':'low'})).text()
  const events=all.trim().split('\n').map(l=>JSON.parse(l))
  assert.deepEqual(events.map(e=>e.type),['auto','done'])
  assert.equal(events[0].decision,'allow')
  assert.deepEqual(seen[0],{model:'claude-sonnet-5-5',effort:'low',native:false,d:'allow'})
  await post('/api/ask',{'X-ForkLearn-Model':'opus','X-ForkLearn-Effort':'max'})
  assert.deepEqual(seen[1],{model:'opus',effort:'max',native:false,d:'none'})
  await post('/api/ask',{'X-ForkLearn-Source':'a'.repeat(64),'X-ForkLearn-Model':'opus'})
  assert.deepEqual(seen[2],{model:undefined,effort:undefined,native:true,d:'none'})
  assert.equal((await post('/api/ask',{'X-ForkLearn-Effort':'turbo'})).status,400)
  assert.equal((await post('/api/ask',{'X-ForkLearn-Model':'bad model'})).status,400)
  assert.equal((await (await post('/api/models',{},'')).json()).models[0].id,'agy-m')
  await post('/api/models',{},'')
  assert.equal(listed,1)
  await post('/api/models',{},'refresh')
  assert.equal(listed,2)
})

test('Codex 列出模型不发起对话，并在每轮传入模型与思考强度',async t=>{
  const dir=tmp(t)
  const bin=script(dir,'codex',`
const send=o=>console.log(JSON.stringify(o))
require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
  const m=JSON.parse(line)
  if(m.method==='initialize') send({id:m.id,result:{}})
  if(m.method==='model/list') send({id:m.id,result:{data:[{id:'a',model:'gpt-a',displayName:'A',isDefault:true,defaultReasoningEffort:'low',
    supportedReasoningEfforts:[{reasoningEffort:'low'},{reasoningEffort:'ultra'}]},{id:'h',model:'h',hidden:true}]}})
  if(m.id===2&&m.method!=='model/list') send({id:2,result:{thread:{id:'12783d55-3a79-4873-aedc-60ac342a17ee',status:{type:'idle'}}}})
  if(m.method==='turn/start') {
    send({id:m.id,result:{turn:{id:'turn'}}})
    const p={threadId:'12783d55-3a79-4873-aedc-60ac342a17ee',turnId:'turn'}
    send({method:'item/completed',params:{...p,item:{type:'agentMessage',id:'x',phase:'final_answer',text:m.params.model+'/'+m.params.effort}}})
    send({method:'turn/completed',params:{...p,turn:{id:'turn',status:'completed'}}})
  }
})`)
  assert.deepEqual(await codex.models({bin}),[{id:'gpt-a',name:'A',efforts:['low'],effort:'low',default:true}])
  assert.equal((await codex.talk({bin,prompt:'问',cwd:dir,model:'gpt-a',effort:'high'})).answer,'gpt-a/high')
})

test('API Key 可选择记住在钥匙串，重启后恢复；不记住时清除已保存的密钥',()=>{
  const {providers}=require('../providers')
  let saved=null
  const store={load:()=>saved,save:c=>{saved=c}}
  const cfg={provider:'openai',model:'m-1',key:'dummy-key'}
  const a=providers(fetch,store)
  assert.equal(a.configure({...cfg,remember:true}).remembered,true)
  assert.equal(saved.key,'dummy-key')
  assert.deepEqual(providers(fetch,store).status(),{provider:'openai',model:'m-1',base:'https://api.openai.com/v1',remembered:true})
  assert.equal(a.configure(cfg).remembered,false)
  assert.equal(saved,null)
  a.configure({...cfg,remember:true})
  a.configure(null)
  assert.equal(saved,null)
  assert.equal(providers(fetch,{load:()=>({provider:'x'}),save(){}}).status(),null)
})

test('dsh：只带编号的审批请求补全命令，模型分组读取，按模式设置沙箱',async t=>{
  const {describeCall,configIds}=require('../acp')
  assert.deepEqual(describeCall({title:'bash',kind:'other',rawInput:{command:'touch a.txt',justification:'用户要求'}}),{kind:'execute',title:'touch a.txt',detail:'用户要求'})
  assert.deepEqual(configIds([{id:'reasoning_effort',category:'thought_level'},{id:'model',category:'model'}]),{model:'model',effort:'reasoning_effort'})
  const {dshModels,dshModes,makeRunner,listModels}=require('../agents')
  const config=[{id:'model',category:'model',options:[{group:'deepseek-account',name:'DeepSeek Account',options:[{value:'["deepseek-account","deepseek-flash"]',name:'DeepSeek-V4.1-Flash'}]}]},
    {id:'reasoning_effort',category:'thought_level',options:[{value:'off'},{value:'high'},{value:'max'}]}]
  assert.deepEqual(dshModels(config),[{id:'["deepseek-account","deepseek-flash"]',name:'DeepSeek-V4.1-Flash',vendor:'DeepSeek Account',efforts:['off','high','max']}])
  assert.deepEqual(await listModels('dsh',e=>e,undefined,undefined,async o=>{assert.deepEqual(o.args,['--profile','acp']);assert.equal(o.env.DSH_PERMISSION_MODE,'read-only');return {configOptions:config}}),dshModels(config))
  assert.deepEqual(dshModes,{chat:'read-only',read:'read-only',ask:'read-only',auto:'workspace-write',all:'danger-full-access'})
  const home=tmp(t), work=tmp(t), calls=[]
  const runner=makeRunner(home,undefined,e=>e,undefined,async o=>{calls.push(o);return {answer:'好',id:'dsh-session-1'}})
  await runner('dsh','问')
  assert.equal(calls[0].env.DSH_PERMISSION_MODE,'read-only')
  assert.equal(await calls[0].approve({kind:'execute'}),'deny')
  assert.notEqual(calls[0].cwd,work)
  await runner('dsh','问',undefined,undefined,undefined,{mode:'all',cwd:work,approve:async()=>'allow',model:'["deepseek-account","deepseek-flash"]',effort:'max'})
  assert.deepEqual([calls[1].env.DSH_PERMISSION_MODE,calls[1].cwd,calls[1].model,calls[1].effort],['danger-full-access',work,'["deepseek-account","deepseek-flash"]','max'])
})

test('API 设置里的密钥以环境变量交给 pi',()=>{
  const {providers}=require('../providers')
  const p=providers(fetch)
  assert.deepEqual(p.env(),{})
  p.configure({provider:'deepseek',model:'deepseek-chat',key:'dummy-key'})
  assert.deepEqual(p.env(),{DEEPSEEK_API_KEY:'dummy-key'})
  p.configure({provider:'compatible',model:'m',key:'dummy-key',base:'https://example.org/v1'})
  assert.deepEqual(p.env(),{})
})

test('平台 API Key：校验、兼容接口预设、钥匙串只存勾选的、按引擎给出环境变量',()=>{
  const {credentials}=require('../credentials')
  let saved=null
  const store={load:()=>saved,save:v=>{saved=v}}
  const c=credentials(store)
  assert.throws(()=>c.configure('openai',{key:''}),/API Key/)
  assert.throws(()=>c.configure('anthropic',{key:'k',preset:'custom',base:'http://example.org'}),/HTTPS/)
  assert.throws(()=>c.configure('anthropic',{key:'k',preset:'custom',base:'https://example.org/anthropic'}),/模型 ID/)
  c.configure('openai',{key:'sk-test',remember:true})
  assert.throws(()=>c.configure('anthropic',{key:'ds-test',preset:'deepseek'}),/模型 ID/)
  c.configure('anthropic',{key:'ds-test',preset:'deepseek',models:'deepseek-v4-flash, deepseek-v4-pro'})
  const st=c.status()
  assert.deepEqual(st.openai,{set:true,remembered:true})
  assert.deepEqual(st.anthropic,{set:true,remembered:false,base:'https://api.deepseek.com/anthropic',preset:'deepseek',models:['deepseek-v4-flash','deepseek-v4-pro']})
  assert.equal(st.google,undefined)
  assert.ok(!JSON.stringify(st).includes('test'))
  assert.deepEqual(Object.keys(saved),['openai'])
  assert.deepEqual(c.forEngine('codex'),{apiKey:'sk-test',env:{}})
  assert.deepEqual(c.forEngine('claude').env,{ANTHROPIC_API_KEY:'ds-test',ANTHROPIC_BASE_URL:'https://api.deepseek.com/anthropic'})
  assert.throws(()=>credentials().forEngine('codex'),/还没有为 OpenAI 配置/)
  assert.equal(credentials(store).status().openai.set,true)
  c.configure('openai',null)
  assert.equal(saved,null)
})

test('Claude 流式输出：拿到结果即结束，连续认证失败立即停止，工具调用记入记录',()=>{
  const {claudeWatcher,decode}=require('../agents')
  const ev=[]
  const watch=claudeWatcher(e=>ev.push(e.kind+':'+e.title+':'+e.status))
  assert.equal(watch({type:'system',subtype:'init'}),undefined)
  watch({type:'assistant',message:{content:[{type:'tool_use',id:'t1',name:'Bash',input:{command:'ls src'}}]}})
  watch({type:'user',message:{content:[{type:'tool_result',tool_use_id:'t1',is_error:false}]}})
  assert.deepEqual(ev,['execute:ls src:in_progress','execute:ls src:completed'])
  assert.equal(watch({type:'result'}),'done')
  const auth=claudeWatcher()
  assert.equal(auth({type:'system',subtype:'api_retry',error:'authentication_failed'}),undefined)
  assert.match(auth({type:'system',subtype:'api_retry',error:'authentication_failed'}).message,/401/)
  const out=[{type:'system',subtype:'init'},{type:'result',is_error:false,session_id:'5c75d54b-d9fc-4fd3-ac06-fbc250ca78a9',result:'好'}].map(r=>JSON.stringify(r)).join('\n')
  assert.deepEqual(decode('claude',out),{answer:'好',id:'5c75d54b-d9fc-4fd3-ac06-fbc250ca78a9'})
  assert.throws(()=>decode('claude',JSON.stringify({type:'result',is_error:true,api_error_status:401,result:'x'})),/401/)
})

test('API Key 运行：独立配置目录、Codex 用密钥登录',async t=>{
  const {makeRunner}=require('../agents')
  const home=tmp(t), calls=[]
  const runner=makeRunner(home,async(bin,args,stdin,cwd,signal,timeout,extra)=>{calls.push({args,extra});return JSON.stringify({type:'result',session_id:'5c75d54b-d9fc-4fd3-ac06-fbc250ca78a9',result:'好'})},
    e=>e,async o=>{calls.push(o);return {answer:'好',id:'12783d55-3a79-4873-aedc-60ac342a17ee'}},async o=>{calls.push(o);return {answer:'好',id:'gemini-session-1'}})
  const one=await runner('claude','问',undefined,undefined,undefined,{key:{env:{ANTHROPIC_API_KEY:'k'}}})
  assert.equal(calls[0].extra.ANTHROPIC_API_KEY,'k')
  assert.equal(calls[0].extra.CLAUDE_CONFIG_DIR,join(home,'claude-key'))
  await assert.rejects(runner('claude','续',one.thread.key),/无法恢复/)
  await runner('claude','续',one.thread.key,undefined,undefined,{key:{env:{ANTHROPIC_API_KEY:'k'}}})
  await runner('codex','问',undefined,undefined,undefined,{key:{apiKey:'sk',env:{}}})
  assert.equal(calls[2].apiKey,'sk')
  assert.equal(calls[2].env.CODEX_HOME,join(home,'codex-key'))
})

test('服务端：设置平台密钥不回传原文，API Key 运行带上凭据，未配置时说明原因',async t=>{
  const {credentials}=require('../credentials')
  const seen=[]
  const s=createServer(async(engine,prompt,key,signal,native,opts)=>{seen.push(opts.key);return {answer:'好',thread:{engine,key:'k1'}}},undefined,undefined,{creds:credentials()})
  await new Promise((resolve,reject)=>s.on('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(()=>s.close())
  const url='http://127.0.0.1:'+s.address().port
  const post=(path,agent,body,headers={})=>fetch(url+path,{method:'POST',body,headers:{origin:url,'content-type':'text/plain','X-ForkLearn-Agent':agent,...headers}})
  assert.equal((await (await post('/api/keys','api','')).json()).keys.anthropic.set,false)
  const after=await (await post('/api/keys','api',JSON.stringify({platform:'anthropic',config:{key:'secret-test',preset:'deepseek',models:'deepseek-v4-flash, deepseek-v4-pro'}}))).text()
  assert.ok(!after.includes('secret-test'))
  assert.equal((await post('/api/ask','codex','问',{'X-ForkLearn-Auth':'key'})).status,400)
  assert.match((await (await post('/api/ask','codex','问',{'X-ForkLearn-Auth':'key'})).json()).error,/OpenAI/)
  assert.equal((await post('/api/ask','gemini','问')).status,403)
  assert.equal((await post('/api/ask','agy','问',{'X-ForkLearn-Auth':'key'})).status,400)
  await post('/api/ask','claude','问',{'X-ForkLearn-Auth':'key'})
  assert.equal(seen[0].env.ANTHROPIC_API_KEY,'secret-test')
  await post('/api/ask','claude','问')
  assert.equal(seen[1],undefined)
  assert.deepEqual((await (await post('/api/models','claude','',{'X-ForkLearn-Auth':'key'})).json()).models.map(m=>m.id),['deepseek-v4-flash','deepseek-v4-pro'])
})

test('导入的原会话也能带审批运行工具：按编号续聊，Claude 回到原项目目录',async t=>{
  const root=tmp(t), project=tmp(t), seen=[]
  const s=createServer(async(engine,prompt,key,signal,native,opts)=>{
    seen.push({engine,native,cwd:opts.cwd,mode:opts.mode,d:await opts.approve({kind:'execute',title:'ls',detail:'',tool:'Bash'})})
    return {answer:'好',native:true}
  },{resume:async(engine,source)=>({id:'5c75d54b-d9fc-4fd3-ac06-fbc250ca78a9',cwd:engine==='claude'?project:undefined})},undefined,{workspaces:root})
  await new Promise((resolve,reject)=>s.on('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(()=>s.close())
  const url='http://127.0.0.1:'+s.address().port
  const ask=engine=>fetch(url+'/api/ask',{method:'POST',body:'问',headers:{origin:url,'content-type':'text/plain','X-ForkLearn-Agent':engine,
    'X-ForkLearn-Mode':'all','X-ForkLearn-Tree':'tree-1','X-ForkLearn-Scope':'n1','X-ForkLearn-Source':'a'.repeat(64)}}).then(r=>r.text())
  assert.match(await ask('claude'),/"done"/)
  assert.match(await ask('agy'),/"done"/)
  assert.deepEqual(seen.map(x=>[x.engine,x.native.id,x.cwd,x.mode,x.d]),[
    ['claude','5c75d54b-d9fc-4fd3-ac06-fbc250ca78a9',project,'all','allow'],
    ['agy','5c75d54b-d9fc-4fd3-ac06-fbc250ca78a9',join(root,'tree-1'),'all','allow']])
})

test('自定义中转：Codex 写入专属 CODEX_HOME 的自定义服务商',async t=>{
  const {credentials}=require('../credentials')
  const c=credentials()
  assert.throws(()=>c.configure('openai',{key:'k',preset:'custom'}),/接口地址/)
  assert.throws(()=>c.configure('openai',{key:'k',preset:'custom',base:'https://relay.example/v1'}),/模型 ID/)
  c.configure('openai',{key:'relay-k',preset:'custom',base:'https://relay.example/v1/',models:'gpt-x, other-model'})
  assert.deepEqual(c.forEngine('codex'),{base:'https://relay.example/v1',env:{FORKLEARN_OPENAI_API_KEY:'relay-k'},models:['gpt-x','other-model']})
  assert.deepEqual(c.status().openai,{set:true,remembered:false,base:'https://relay.example/v1',preset:'custom',models:['gpt-x','other-model']})
  c.configure('openai',{key:'sk-official'})
  assert.deepEqual(c.forEngine('codex'),{apiKey:'sk-official',env:{}})
  assert.throws(()=>c.configure('google',{key:'g'}),/未知服务商/)
  const {makeRunner}=require('../agents')
  const home=tmp(t), seen=[]
  const runner=makeRunner(home,undefined,e=>e,async o=>{seen.push(o);return {answer:'好',id:'12783d55-3a79-4873-aedc-60ac342a17ee'}})
  const fs=require('node:fs'), config=join(home,'codex-key','config.toml')
  await runner('codex','问',undefined,undefined,undefined,{key:{base:'https://relay.example/v1',env:{FORKLEARN_OPENAI_API_KEY:'relay-k'}}})
  assert.match(fs.readFileSync(config,'utf8'),/model_provider = "forklearn"[\s\S]*base_url = "https:\/\/relay\.example\/v1"[\s\S]*wire_api = "responses"/)
  assert.deepEqual([seen[0].apiKey,seen[0].env.FORKLEARN_OPENAI_API_KEY,seen[0].env.CODEX_HOME],[undefined,'relay-k',join(home,'codex-key')])
  assert.ok(Array.isArray(seen[0].configOverrides)&&seen[0].configOverrides.includes('model_providers.forklearn.base_url="https://relay.example/v1"'),'中转站调用必须通过进程级 -c configOverrides 绑定自身 base_url，防止多实例并发覆盖共享 config.toml 触发 401')
  await runner('codex','问',undefined,undefined,undefined,{key:{apiKey:'sk',env:{}}})
  assert.equal(fs.existsSync(config),false)
  assert.equal(seen[1].apiKey,'sk')
  assert.equal(seen[1].configOverrides,undefined)
})

test('一键拉取模型：按服务商找模型列表接口，可用表单里的新密钥或已保存的密钥',async t=>{
  const {credentials}=require('../credentials')
  const hits=[]
  const send=async(url,opt)=>{
    hits.push([url,opt.headers.authorization||'x-api-key:'+opt.headers['x-api-key']])
    if(url==='https://api.openai.com/v1/models') return Response.json({data:[{id:'gpt-b'},{id:'gpt-a'},{id:'bad id'}]})
    if(url==='https://api.deepseek.com/models') return Response.json({data:[{id:'deepseek-v4-pro'},{id:'deepseek-v4-flash'}]})
    if(url==='https://relay.example/v1/models') return Response.json({data:[{id:'r1'}]})
    if(url==='https://deny.example/v1/models') return new Response('{}',{status:401})
    return new Response('{}',{status:404})
  }
  const c=credentials(null,send)
  assert.deepEqual(await c.discover('openai',{key:'sk-1'}),['gpt-a','gpt-b'])
  assert.deepEqual(hits.at(-1),['https://api.openai.com/v1/models','Bearer sk-1'])
  assert.deepEqual(await c.discover('anthropic',{key:'ds',preset:'deepseek'}),['deepseek-v4-flash','deepseek-v4-pro'])
  assert.deepEqual(await c.discover('anthropic',{key:'r',preset:'custom',base:'https://relay.example/anthropic'}),['r1'])
  assert.deepEqual(hits.slice(-2).map(h=>h[0]),['https://relay.example/anthropic/v1/models','https://relay.example/v1/models'])
  await assert.rejects(c.discover('openai',{key:'k',preset:'custom',base:'https://deny.example/v1'}),/401/)
  await assert.rejects(c.discover('openai',{}),/先填写/)
  await assert.rejects(c.discover('openai',{key:'k',preset:'custom',base:'http://example.org'}),/HTTPS/)
  c.configure('openai',{key:'sk-saved'})
  assert.deepEqual(await c.discover('openai'),['gpt-a','gpt-b'])
  assert.equal(hits.at(-1)[1],'Bearer sk-saved')
  assert.deepEqual(c.setModels('openai',['gpt-a']).openai.models,['gpt-a'])
  assert.deepEqual(c.forEngine('codex'),{apiKey:'sk-saved',env:{}})
  assert.deepEqual(c.models('codex'),['gpt-a'])
  // Through the server: discover never saves, refresh stores the list for the saved key.
  const s=createServer(async()=>({answer:'好'}),undefined,undefined,{creds:c})
  await new Promise((resolve,reject)=>s.on('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(()=>s.close())
  const url='http://127.0.0.1:'+s.address().port
  const keysApi=body=>fetch(url+'/api/keys',{method:'POST',body:JSON.stringify(body),headers:{origin:url,'content-type':'text/plain','X-ForkLearn-Agent':'api'}})
  assert.deepEqual((await (await keysApi({action:'discover',platform:'anthropic',config:{key:'ds',preset:'deepseek'}})).json()).models,['deepseek-v4-flash','deepseek-v4-pro'])
  assert.equal(c.status().anthropic.set,false)
  const r=await (await keysApi({action:'refresh',platform:'openai'})).json()
  assert.deepEqual([r.models,r.keys.openai.models],[['gpt-a','gpt-b'],['gpt-a','gpt-b']])
  assert.match((await (await keysApi({action:'refresh',platform:'anthropic'})).json()).error,/还没有保存|先填写/)
})

test('X-ForkLearn-Stream 流式进度：claudeWatcher 与直连 SSE 解析 token 数、增量 delta 与工具后重置',async t=>{
  const {claudeWatcher}=require('../agents')
  const {providers}=require('../providers')
  const progs=[]
  const watch=claudeWatcher(undefined,p=>progs.push(p))
  watch({type:'stream_event',event:{type:'content_block_start',content_block:{type:'thinking'}}})
  watch({type:'stream_event',event:{type:'content_block_delta',delta:{type:'thinking_delta',thinking:'先理清产生式规则结构并推导边界条件'}}})
  watch({type:'stream_event',event:{type:'message_delta',usage:{output_tokens:128}}})
  watch({type:'stream_event',event:{type:'content_block_start',content_block:{type:'text'}}})
  watch({type:'stream_event',event:{type:'content_block_delta',delta:{type:'text_delta',text:'单选｜第一题｜A｜解析｜1｜A¦B\n单选｜第二题｜B｜解析｜1｜A¦B'}}})
  assert.equal(progs[0].phase,'thinking')
  assert.ok(progs.some(p=>p.thinkTokens>=128||p.tokens>=128))
  assert.equal(progs.at(-1).phase,'writing')
  assert.ok(progs.at(-1).chars>=20)
  assert.equal(progs.at(-1).quizLines,2)
  assert.ok(progs.some(p=>typeof p.delta==='string'&&p.delta.includes('第一题')))
  // Tool call mid-turn followed by a new assistant message resets streamed text cleanly.
  watch({type:'stream_event',event:{type:'content_block_start',content_block:{type:'tool_use'}}})
  watch({type:'stream_event',event:{type:'message_start',message:{usage:{output_tokens:160}}}})
  watch({type:'stream_event',event:{type:'content_block_start',content_block:{type:'text'}}})
  watch({type:'stream_event',event:{type:'content_block_delta',delta:{type:'text_delta',text:'最终正文'}}})
  assert.ok(progs.some(p=>p.reset===true))
  assert.equal(progs.at(-1).delta,'最终正文')

  // Direct API provider SSE streaming emits reasoning tokens and incremental text deltas.
  const sseBody=[
    'data: '+JSON.stringify({choices:[{delta:{reasoning_content:'先分析题目条件'}}]}),
    'data: '+JSON.stringify({choices:[{delta:{content:'第一段流式输出'}}]}),
    'data: '+JSON.stringify({choices:[{delta:{content:'，继续补全。'}}],usage:{completion_tokens:42}}),
    'data: [DONE]'
  ].join('\n\n')+'\n\n'
  const apiClient=providers(async(url,opt)=>{
    assert.equal(JSON.parse(opt.body).stream,true)
    return new Response(sseBody,{headers:{'content-type':'text/event-stream'}})
  })
  apiClient.configure({provider:'deepseek',model:'custom-ds',key:'dummy-key'})
  const sseProgs=[]
  const sseRes=await apiClient.ask('测流式',undefined,new AbortController().signal,p=>sseProgs.push(p))
  assert.equal(sseRes.answer,'第一段流式输出，继续补全。')
  assert.ok(sseProgs.some(p=>p.phase==='thinking'&&p.thinkTokens>0))
  assert.equal(sseProgs.map(p=>p.delta||'').join(''),'第一段流式输出，继续补全。')
  assert.equal(sseProgs.at(-1).tokens,42)

  const s=createServer(async(engine,prompt,key,signal,native,opts)=>{
    opts.onProgress?.({phase:'thinking',tokens:320,thinkTokens:320,chars:0,thinkChars:420})
    opts.onProgress?.({phase:'writing',tokens:410,thinkTokens:320,chars:12,delta:'正在输出精讲第一段…'})
    return {answer:'完整回答',thread:{engine,key:'k-stream'}}
  })
  await new Promise((resolve,reject)=>s.on('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(()=>s.close())
  const url='http://127.0.0.1:'+s.address().port
  const res=await fetch(url+'/api/ask',{method:'POST',body:'讲这一节',headers:{
    origin:url,'content-type':'text/plain','X-ForkLearn-Agent':'claude','X-ForkLearn-Mode':'chat','X-ForkLearn-Stream':'1','X-ForkLearn-Tree':'tree-s1'
  }})
  assert.match(res.headers.get('content-type')||'',/ndjson/)
  const lines=(await res.text()).trim().split('\n').map(l=>JSON.parse(l))
  assert.deepEqual(lines.map(e=>e.type),['progress','progress','done'])
  assert.equal(lines[0].thinkTokens,320)
  assert.equal(lines[1].delta,'正在输出精讲第一段…')
  assert.equal(lines[2].answer,'完整回答')
})
