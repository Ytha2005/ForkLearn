'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const vm=require('node:vm')

const webSearch=require('../web-search')
const {runDirectLLM,CHAT_SYSTEM_PROMPT}=require('../direct-llm')
const agentsMod=require('../agents')
const acp=require('../acp')
const {createServer}=require('../server')
const {library}=require('../history')
const {credentials}=require('../credentials')
const F=require('../web/core.js')

async function listen(srv) {
  await new Promise(ok=>srv.listen(0,'127.0.0.1',ok))
  return 'http://127.0.0.1:'+srv.address().port
}
async function close(srv) {
  await new Promise(ok=>srv.close(ok))
}

// =========================================================================
// Issue #2: Web Search & Knowledge Expansion
// =========================================================================
test('Issue #2: search config validation, query extraction, HTML parsers and providers',async()=>{
  assert.equal(webSearch.validateSearchConfig({}).provider,'auto')
  assert.equal(webSearch.validateSearchConfig({provider:'native'}).provider,'native')
  assert.throws(()=>webSearch.validateSearchConfig({provider:'tavily',key:''}),/API Key/)
  assert.throws(()=>webSearch.validateSearchConfig({provider:'searxng',base:'http://example.com'}),/HTTPS/)
  assert.equal(webSearch.validateSearchConfig({provider:'searxng',base:'http://127.0.0.1:8080/'}).base,'http://127.0.0.1:8080')

  const q=webSearch.extractSearchQuery({
    prompt:'【课件第1页】很多很长的课程资料...\n\n问题：举例说明哪些系统没有级联终止'
  })
  assert.equal(q,'举例说明哪些系统没有级联终止')

  const qShort=webSearch.extractSearchQuery({rawQuery:'有哪些例子',contextHint:'级联终止'})
  assert.equal(qShort,'级联终止 有哪些例子')

  const bingHtml=`<ol id="b_results"><li class="b_algo"><h2><a href="https://example.org/os-term">Operating System Process Termination</a></h2><p>Unix &amp; Linux do not enforce cascading termination; orphan processes are adopted by init.</p></li></ol>`
  const bingParsed=webSearch.normalizeResults(webSearch.parseBingHtml(bingHtml),5)
  assert.equal(bingParsed.length,1)
  assert.equal(bingParsed[0].url,'https://example.org/os-term')
  assert.match(bingParsed[0].snippet,/Unix & Linux/)

  const ddgHtml=`<div class="result"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fman7.org%2Flinux%2Fwait.2.html">wait(2) Linux manual</a><a class="result__snippet">Orphaned children are reparented to init(1).</a></div>`
  const ddgParsed=webSearch.normalizeResults(webSearch.parseDuckDuckGoHtml(ddgHtml),5)
  assert.equal(ddgParsed.length,1)
  assert.equal(ddgParsed[0].url,'https://man7.org/linux/wait.2.html')

  // Challenge page returns empty cleanly without attempting bypass
  assert.deepEqual(webSearch.parseBingHtml('<html>Please verify you are human captcha</html>'),[])

  // Dedicated providers with mock fetch
  const mockFetch=async(url,opts)=>{
    const u=String(url)
    if(u.includes('api.bochaai.com')) {
      assert.equal(opts.headers.Authorization,'Bearer sk-bocha-test')
      return new Response(JSON.stringify({data:{webPages:{value:[{name:'Linux 孤儿进程机制',url:'https://docs.example.cn/linux-orphan',summary:'Linux 采用 init/systemd 领养孤儿进程，不强制级联终止。'}]}}}),{status:200})
    }
    if(u.includes('api.tavily.com')) {
      return new Response(JSON.stringify({results:[{title:'Cascading Termination in OS',url:'https://os.example.com/ct',content:'VMS uses cascading termination while Unix reparents orphans.'}]}),{status:200})
    }
    if(u.includes('wikipedia.org/w/api.php')) {
      return new Response(JSON.stringify({query:{search:[{title:'孤儿进程',snippet:'在类Unix系统中孤儿进程会被<span>init</span>接管'}]}}),{status:200})
    }
    return new Response('',{status:500})
  }
  const bochaRes=await webSearch.performWebSearch({query:'哪些系统没有级联终止',config:{provider:'bocha',key:'sk-bocha-test'},fetchImpl:mockFetch})
  assert.equal(bochaRes.ok,true)
  assert.equal(bochaRes.results[0].domain,'docs.example.cn')

  const tavilyRes=await webSearch.performWebSearch({query:'cascading termination',config:{provider:'tavily',key:'tvly-test'},fetchImpl:mockFetch})
  assert.equal(tavilyRes.ok,true)
  assert.equal(tavilyRes.results[0].url,'https://os.example.com/ct')

  const autoRes=await webSearch.performWebSearch({query:'孤儿进程',config:{provider:'auto'},fetchImpl:mockFetch})
  assert.equal(autoRes.ok,true)
  assert.equal(autoRes.results.length,1)
  assert.match(autoRes.results[0].url,/zh\.wikipedia\.org\/wiki\//)

  // Native search request transforms
  const rResp=webSearch.applyNativeSearchToRequest({wireFormat:'responses',payload:{model:'gpt-4o'},upstream:{base:''}})
  assert.equal(rResp.applied,true)
  assert.equal(rResp.payload.tools[0].type,'web_search_preview')

  const rAnth=webSearch.applyNativeSearchToRequest({wireFormat:'anthropic',payload:{model:'claude-sonnet-4-5'},upstream:{base:''}})
  assert.equal(rAnth.applied,true)
  assert.equal(rAnth.payload.tools[0].type,'web_search_20250305')

  const rQwen=webSearch.applyNativeSearchToRequest({wireFormat:'chat',payload:{model:'qwen-max'},upstream:{base:'https://dashscope.aliyuncs.com/compatible-mode/v1'}})
  assert.equal(rQwen.applied,true)
  assert.equal(rQwen.payload.enable_search,true)

  // Relaxed knowledge expansion system prompt
  assert.match(CHAT_SYSTEM_PROMPT,/补充拓展/)
  assert.match(CHAT_SYSTEM_PROMPT,/不要因为课件未提及而拒绝回答/)
})

test('Issue #2: runDirectLLM gracefully falls back when upstream rejects native web search tool',async()=>{
  const calls=[]
  const mockFetch=async(_url,opts)=>{
    const body=JSON.parse(opts.body)
    calls.push(body)
    if(calls.length===1) {
      assert.ok(Array.isArray(body.tools)&&body.tools.some(t=>t.type==='web_search_preview'))
      return new Response(JSON.stringify({error:{message:'unsupported tool web_search_preview'}}),{status:400})
    }
    assert.equal(body.tools,undefined)
    const sse='data: '+JSON.stringify({type:'response.output_text.delta',delta:'Linux 和 BSD 没有强制级联终止。'})+'\n\ndata: '+JSON.stringify({type:'response.completed',response:{usage:{input_tokens:20,output_tokens:12}}})+'\n\n'
    return new Response(sse,{status:200,headers:{'Content-Type':'text/event-stream'}})
  }
  const out=await runDirectLLM({
    upstream:{key:'sk-test',base:'https://relay.example.com/v1',wireFormat:'responses',models:['gpt-4o']},
    prompt:'举例说明哪些系统没有级联终止',
    webSearch:'native',
    sendFetch:mockFetch
  })
  assert.equal(calls.length,2)
  assert.match(out.answer,/Linux/)
})

test('Issue #2: server /api/search-config and /api/ask with X-ForkLearn-Web-Search streams search event and attaches sources',async()=>{
  let receivedPrompt=''
  const srv=createServer(
    async(_eng,prompt)=>{receivedPrompt=prompt;return {answer:'Linux 等类 Unix 系统不强制级联终止。',thread:{engine:'codex',key:'k1'}}},
    library({codex:[],claude:[],agy:[],workbuddy:[]}),
    undefined,
    {
      directLlm:null,
      webSearchFn:async({query})=>({
        ok:true,provider:'auto',query,
        results:[{title:'Orphan process - Wikipedia',url:'https://en.wikipedia.org/wiki/Orphan_process',domain:'en.wikipedia.org',snippet:'In Unix-like OS, orphan processes are adopted by init.'}]
      })
    }
  )
  const base=await listen(srv)
  try {
    const hdrs={'Origin':base,'X-ForkLearn-Agent':'api','Content-Type':'application/json'}
    const stRes=await fetch(base+'/api/search-config',{method:'POST',headers:hdrs,body:''})
    assert.equal(stRes.status,200)
    const st=await stRes.json()
    assert.equal(st.config.provider,'auto')

    const testRes=await fetch(base+'/api/search-config',{method:'POST',headers:hdrs,body:JSON.stringify({action:'test',query:'cascading termination'})})
    const testJson=await testRes.json()
    assert.equal(testJson.ok,true)
    assert.equal(testJson.count,1)

    const askRes=await fetch(base+'/api/ask',{
      method:'POST',
      headers:{
        'Origin':base,
        'Content-Type':'text/plain;charset=UTF-8',
        'X-ForkLearn-Agent':'codex',
        'X-ForkLearn-Mode':'chat',
        'X-ForkLearn-Stream':'1',
        'X-ForkLearn-Web-Search':'1',
        'X-ForkLearn-Search-Query':encodeURIComponent('哪些系统没有级联终止')
      },
      body:'课件内容略。\n\n问题：哪些系统没有级联终止'
    })
    assert.equal(askRes.status,200)
    const events=(await askRes.text()).trim().split('\n').map(l=>JSON.parse(l))
    assert.ok(events.some(e=>e.type==='search'&&e.status==='searching'))
    assert.ok(events.some(e=>e.type==='search'&&e.status==='done'&&e.results.length===1))
    const doneEv=events.find(e=>e.type==='done')
    assert.ok(doneEv)
    assert.equal(doneEv.sources.length,1)
    assert.equal(doneEv.sources[0].url,'https://en.wikipedia.org/wiki/Orphan_process')
    assert.match(receivedPrompt,/【联网搜索参考资料/)
    assert.match(receivedPrompt,/en\.wikipedia\.org\/wiki\/Orphan_process/)
  } finally {
    await close(srv)
  }
})

// =========================================================================
// Issue #3: WorkBuddy Local Quota Support
// =========================================================================
test('Issue #3: WorkBuddy CLI discovery, command/decode, model parsing and ACP auth/login/run',async()=>{
  assert.equal(agentsMod.agents.workbuddy,'codebuddy')

  // Desktop bundled CLI discovery
  const tmpRoot=fs.mkdtempSync(path.join(os.tmpdir(),'fl-wb-app-'))
  try {
    const cliDir=path.join(tmpRoot,'WorkBuddy.app','Contents','Resources','app.asar.unpacked','cli','bin')
    fs.mkdirSync(cliDir,{recursive:true})
    const fakeName=process.platform==='win32'?'codebuddy.cmd':'codebuddy'
    const fakeCli=path.join(cliDir,fakeName)
    fs.writeFileSync(fakeCli,'#!/bin/sh\necho ok\n',{mode:0o755})
    assert.equal(agentsMod.findWorkBuddyDesktopCli([cliDir]),fakeCli)
  } finally {
    fs.rmSync(tmpRoot,{recursive:true,force:true})
  }

  // Command flags for pure chat & images
  const cmd1=agentsMod.command('workbuddy','讲一下页表',null,{model:'hy4',effort:'off',ephemeral:true})
  assert.ok(cmd1.args.includes('-p'))
  assert.ok(cmd1.args.includes('--tools'))
  assert.equal(cmd1.args[cmd1.args.indexOf('--tools')+1],'')
  assert.ok(cmd1.args.includes('--no-session-persistence'))
  assert.equal(cmd1.args[cmd1.args.indexOf('--model')+1],'hy4')
  assert.equal(cmd1.args[cmd1.args.indexOf('--effort')+1],'minimal')

  const cmdImg=agentsMod.command('workbuddy','看图','wb-sess-1234',{images:[{mimeType:'image/png',base64:'AAAA'}]})
  assert.ok(cmdImg.args.includes('--input-format'))
  assert.ok(cmdImg.args.includes('--resume'))
  const parsedStdin=JSON.parse(cmdImg.stdin)
  assert.equal(parsedStdin.message.content[1].source.data,'AAAA')

  // Decode stream-json & errors
  const decoded=agentsMod.decode('workbuddy',JSON.stringify({
    type:'result',is_error:false,session_id:'wb-session-123456',result:'WorkBuddy 回答成功',
    usage:{input_tokens:120,cache_read_input_tokens:40,output_tokens:55}
  }))
  assert.equal(decoded.answer,'WorkBuddy 回答成功')
  assert.equal(decoded.id,'wb-session-123456')
  assert.equal(decoded.usage.input_tokens,160)
  assert.equal(decoded.usage.cached_tokens,40)

  assert.throws(()=>agentsMod.decode('workbuddy',JSON.stringify({
    type:'result',is_error:true,api_error_status:401,result:'Authentication required'
  })),/WorkBuddy 登录授权失效/)
  assert.throws(()=>agentsMod.decode('workbuddy',JSON.stringify({
    type:'result',is_error:true,result:'insufficient_quota'
  })),/WorkBuddy 本地额度不足/)

  // WorkBuddy ACP model parsing
  const parsedModels=agentsMod.workbuddyModels({
    configOptions:[
      {category:'model',options:[{value:'hy4',name:'Hunyuan 4'},{value:'deepseek-v4.1-flash',name:'DeepSeek V4.1 Flash'}]},
      {category:'thought_level',options:[{value:'disabled',name:'Off'},{value:'low',name:'Low'},{value:'high',name:'High'}]}
    ]
  })
  assert.equal(parsedModels.length,2)
  assert.equal(parsedModels[0].id,'hy4')
  assert.deepEqual(parsedModels[0].efforts,['off','low','high'])

  // Real mock ACP subprocess testing probeAuth + authenticate + options + talk(tools)
  const mockDir=fs.mkdtempSync(path.join(os.tmpdir(),'fl-wb-acp-'))
  try {
    const mockScript=path.join(mockDir,'mock-codebuddy.js')
    fs.writeFileSync(mockScript,`
const rl=require('node:readline').createInterface({input:process.stdin})
const mode=process.env.MOCK_WB_STATE||'ready'
const send=o=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...o})+'\\n')
rl.on('line',line=>{
  const m=JSON.parse(line)
  if(m.method==='initialize') return send({id:m.id,result:{protocolVersion:1,authMethods:[{id:'internal',name:'WeChat'},{id:'external',name:'Google'}]}})
  if(m.method==='session/new') {
    if(mode==='login') return send({id:m.id,error:{code:-32000,message:'Authentication required',data:{category:'auth'}}})
    return send({id:m.id,result:{
      sessionId:'wb-acp-sess-1',
      modes:{currentModeId:'default',availableModes:[{id:'default'},{id:'plan'},{id:'acceptEdits'},{id:'bypassPermissions'}]},
      configOptions:[
        {id:'model',category:'model',options:[{value:'hy4',name:'Hunyuan 4'}]},
        {id:'thought_level',category:'thought_level',options:[{value:'disabled',name:'Off'},{value:'low',name:'Low'},{value:'high',name:'High'}]}
      ]
    }})
  }
  if(m.method==='authenticate') {
    send({method:'_codebuddy.ai/authUrl',params:{authUrl:'https://workbuddy.example.cn/oauth?m='+m.params.methodId}})
    return setTimeout(()=>send({id:m.id,result:{ok:true}}),40)
  }
  if(m.method==='session/set_mode'||m.method==='session/set_config_option'||m.method==='session/close') return send({id:m.id,result:{}})
  if(m.method==='session/prompt') {
    send({method:'session/update',params:{sessionId:m.params.sessionId,update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'ACP 回答：已使用 WorkBuddy 本地额度'}}}})
    return send({id:m.id,result:{stopReason:'end_turn'}})
  }
})
`)
    const readyStatus=await acp.probeAuth({bin:process.execPath,args:[mockScript],cwd:mockDir,env:{...process.env,MOCK_WB_STATE:'ready'}})
    assert.equal(readyStatus,'ready')

    const loginStatus=await acp.probeAuth({bin:process.execPath,args:[mockScript],cwd:mockDir,env:{...process.env,MOCK_WB_STATE:'login'}})
    assert.equal(loginStatus,'login')

    let gotUrl=''
    const authRes=await acp.authenticate({
      bin:process.execPath,args:[mockScript],cwd:mockDir,env:process.env,methodId:'internal',
      onUrl:u=>{gotUrl=u}
    })
    assert.equal(authRes.ok,true)
    assert.equal(gotUrl,'https://workbuddy.example.cn/oauth?m=internal')

    const talkRes=await acp.talk({
      bin:process.execPath,args:[mockScript],cwd:mockDir,prompt:'你好',mode:'ask',modes:agentsMod.workbuddyModes,
      model:'hy4',effort:'off',approve:async()=>'allow',env:process.env
    })
    assert.equal(talkRes.id,'wb-acp-sess-1')
    assert.match(talkRes.answer,/WorkBuddy 本地额度/)

    // Server /api/login forwards method & /api/list handles workbuddy cleanly
    let loginMethodSeen=''
    const srv=createServer(
      async()=>({answer:'ok'}),
      library({codex:[],claude:[],agy:[],workbuddy:[]}),
      undefined,
      {
        login:async(_eng,opts)=>{loginMethodSeen=opts?.method||'';return {started:true,url:'https://workbuddy.example.cn/auth',loginId:'lid-1'}}
      }
    )
    const base=await listen(srv)
    try {
      const lRes=await fetch(base+'/api/login',{
        method:'POST',
        headers:{'Origin':base,'X-ForkLearn-Agent':'workbuddy','Content-Type':'application/json'},
        body:JSON.stringify({method:'external'})
      })
      assert.equal(lRes.status,200)
      assert.equal(loginMethodSeen,'external')

      const listRes=await fetch(base+'/api/list',{
        method:'POST',
        headers:{'Origin':base,'X-ForkLearn-Agent':'workbuddy'},
        body:'0'
      })
      assert.equal(listRes.status,200)
      assert.deepEqual((await listRes.json()).items,[])
    } finally {
      await close(srv)
    }
  } finally {
    try { fs.rmSync(mockDir,{recursive:true,force:true,maxRetries:5,retryDelay:80}) } catch {}
  }
})

test('Issue #7: WorkBuddy & DSH listModels survive Windows EBUSY temp-dir cleanup, quoteWinArg preserves empty --tools arg, and ready-state picker avoids false 未登录',async()=>{
  const {listModels,quoteWinArg}=require('../agents')
  assert.equal(quoteWinArg(''),'""','empty arg (e.g. --tools "") stays quoted on Windows cmd.exe')
  assert.equal(quoteWinArg('hy4'),'hy4')
  assert.equal(quoteWinArg('a b'),'"a b"')

  // Simulate Windows EBUSY thrown by fs.rmSync right after ACP child teardown in listModels
  const origRmSync=fs.rmSync
  let rmCalls=0
  fs.rmSync=(p,opts)=>{
    if(String(p).includes('fl-wb-models-')||String(p).includes('fl-models-')) {
      rmCalls++
      const err=Object.assign(Error('EBUSY: resource busy or locked, rmdir '+p),{code:'EBUSY'})
      throw err
    }
    return origRmSync.call(fs,p,opts)
  }
  const createdDirs=[]
  const origMkdtemp=fs.mkdtempSync
  fs.mkdtempSync=(...a)=>{const d=origMkdtemp.apply(fs,a);createdDirs.push(d);return d}
  try {
    const wbList=await listModels('workbuddy',()=>'/mock/codebuddy',undefined,undefined,async()=>({
      configOptions:[{category:'model',options:[{value:'hy4',name:'Hunyuan 4'}]}]
    }))
    assert.deepEqual(wbList,[{id:'hy4',name:'Hunyuan 4',efforts:[]}])
    const dshList=await listModels('dsh',()=>'/mock/dsh',undefined,undefined,async()=>({
      configOptions:[{category:'model',options:[{value:'deepseek-chat',name:'DeepSeek Chat'}]}]
    }))
    assert.equal(dshList.length,1)
    assert.equal(dshList[0].id,'deepseek-chat')
    assert.equal(dshList[0].name,'DeepSeek Chat')
    assert.ok(rmCalls>=2,'simulated EBUSY fired during temp-dir cleanup without failing listModels')
  } finally {
    fs.rmSync=origRmSync
    fs.mkdtempSync=origMkdtemp
    for(const d of createdDirs) {try{origRmSync.call(fs,d,{recursive:true,force:true})}catch{}}
  }

  // Verify web/app.js distinguishes ready-state non-auth model error from 未登录
  const appSrc=fs.readFileSync(path.join(__dirname,'../web/app.js'),'utf8')
  assert.match(appSrc,/暂时无法加载模型/)
  assert.match(appSrc,/const isAuthErr=st!=='ready'/)
})

// =========================================================================
// Issue #4: Outline Learning Checklist & Bidirectional Sync
// =========================================================================
test('Issue #4: outline checklist stats, batch toggle, chapter sync, re-outline inheritance and Markdown export',async()=>{
  const S=await import('../study.mjs')
  const M=await import('../material.mjs')

  const rootId='root-os'
  const study={
    docs:[
      {id:'d1',name:'第1章 进程管理.pdf',type:'课件',pages:[{text:'p1'},{text:'p2'},{text:'p3'}]},
      {id:'d2',name:'第2章 内存管理.pdf',type:'课件',pages:[{text:'p1'},{text:'p2'}]}
    ],
    sections:[
      {id:'s1',doc:'d1',start:0,end:1,group:'第1章 进程管理',title:'进程与线程概念'},
      {id:'s2',doc:'d1',start:2,end:2,group:'第1章 进程管理',title:'进程调度算法',important:true},
      {id:'s3',doc:'d2',start:0,end:1,group:'第2章 内存管理',title:'分页与分段'}
    ],
    notes:[],quizzes:[],i:0,doc:'d1',outlineReady:true
  }
  const ch1={id:'ch-1',parent:rootId,chapter:'s1',title:'进程与线程概念',done:false,messages:[
    {id:'m1',role:'user',text:'讲解',task:'teach'},
    {id:'m2',role:'assistant',text:'进程是资源分配的基本单位。',task:'teach',sources:[{title:'Process',url:'https://en.wikipedia.org/wiki/Process'}]}
  ]}
  const nodes=[{id:rootId,parent:null,title:'操作系统',study,messages:[]},ch1]

  // Initially 0 checked
  let st=S.computeChecklistStats(study,nodes,rootId)
  assert.equal(st.total,3)
  assert.equal(st.checked,0)
  assert.equal(st.pct,0)
  assert.equal(st.grouped,true)
  assert.equal(st.groups.length,2)

  // Check untaught section s2 (no chapter node yet!)
  assert.equal(S.setSectionChecked(study,nodes,rootId,'s2',true),true)
  assert.equal(study.sections[1].checked,true)
  assert.equal(study.sections[1].state,2)

  // Check taught section s1 -> syncs ch1.done = true
  assert.equal(S.setSectionChecked(study,nodes,rootId,'s1',true),true)
  assert.equal(ch1.done,true)

  st=S.computeChecklistStats(study,nodes,rootId)
  assert.equal(st.checked,2)
  assert.equal(st.remaining,1)
  assert.equal(st.pct,67)
  assert.equal(st.groups[0].checked,2)
  assert.equal(st.groups[0].pct,100)

  // Batch check entire chapter 2
  assert.equal(S.setChapterGroupChecked(study,nodes,rootId,['s3'],true),1)
  st=S.computeChecklistStats(study,nodes,rootId)
  assert.equal(st.checked,3)
  assert.equal(st.pct,100)

  // Uncheck s1 -> syncs ch1.done = false
  S.setSectionChecked(study,nodes,rootId,'s1',false)
  assert.equal(ch1.done,false)
  assert.equal(study.sections[0].checked,undefined)

  // Markdown checklist output
  const md=S.formatChecklistMarkdown('操作系统',study,nodes,rootId)
  assert.match(md,/# 操作系统 · 学习进度清单/)
  assert.match(md,/已学 2 \/ 3 节（67%）/)
  assert.match(md,/- \[ \] 1\.1 进程与线程概念/)
  assert.match(md,/- \[x\] 1\.2 进程调度算法 ★/)
  assert.match(md,/- \[x\] 2\.1 分页与分段/)

  // remapSections inherits checked across re-outline
  const remapped=M.remapSections(study.docs[0],study.sections.filter(x=>x.doc==='d1'),[
    {start:0,end:1,title:'进程与线程（新版）'},
    {start:2,end:2,title:'调度算法（新版）'}
  ])
  assert.equal(remapped[0].checked,undefined)
  assert.equal(remapped[1].checked,true)

  // Core exportTreeMarkdown includes checklist progress and web sources
  const exported=F.exportTreeMarkdown(nodes,nodes[0],{mode:'all'})
  assert.match(exported,/## 学习进度清单（2\/3）/)
  assert.match(exported,/- \[x\] 第1章 进程管理 · 进程调度算法/)
})

// =========================================================================
// Issue #5: Reading Font Size Controller & Frontend Syntax Guard
// =========================================================================
test('Issue #5: ForkLearnUX reading font size persistence, clamping, CSS variables and frontend syntax check',()=>{
  const store=new Map()
  const cssProps=new Map()
  const sandbox={
    window:{},
    document:{documentElement:{dataset:{},style:{setProperty:(k,v)=>cssProps.set(k,v)}}},
    localStorage:{
      getItem:k=>store.has(k)?store.get(k):null,
      setItem:(k,v)=>store.set(k,String(v)),
      removeItem:k=>store.delete(k)
    },
    crypto:{randomUUID:()=>'test-tab-1'},
    location:{protocol:'http:'}
  }
  const uxSrc=fs.readFileSync(path.join(__dirname,'../web/theme-usage.js'),'utf8')
  vm.runInNewContext(uxSrc,sandbox)
  const ux=sandbox.window.ForkLearnUX
  assert.equal(ux.getReadingFontSize(),15)
  assert.equal(cssProps.get('--reading-font-size'),'15px')

  let heard=0
  const unsub=ux.onFontSizeChange(v=>{heard=v})
  assert.equal(ux.stepReadingFontSize(2),17)
  assert.equal(heard,17)
  assert.equal(cssProps.get('--reading-font-size'),'17px')
  assert.equal(store.get('forklearn-font-size'),'17')

  // Clamping at boundaries
  assert.equal(ux.setReadingFontSize(40),24)
  assert.equal(cssProps.get('--reading-font-size'),'24px')
  assert.equal(ux.setReadingFontSize(5),12)
  assert.equal(cssProps.get('--reading-font-size'),'12px')

  // Reset
  assert.equal(ux.resetReadingFontSize(),15)
  assert.equal(cssProps.get('--reading-font-size'),'15px')
  unsub()

  // Persistence on fresh load
  ux.setReadingFontSize(19)
  const sandbox2={...sandbox,window:{},document:{documentElement:{dataset:{},style:{setProperty:(k,v)=>cssProps.set(k,v)}}}}
  vm.runInNewContext(uxSrc,sandbox2)
  assert.equal(sandbox2.window.ForkLearnUX.getReadingFontSize(),19)
  assert.equal(cssProps.get('--reading-font-size'),'19px')

  // Frontend & desktop JS syntax regression check
  for(const rel of ['web/app.js','web/study.js','web/core.js','web/theme-usage.js','web/study-lib.js','desktop/main.js','web-search.js']) {
    const code=fs.readFileSync(path.join(__dirname,'..',rel),'utf8')
    assert.doesNotThrow(()=>new vm.Script(code,{filename:rel}),'Syntax error in '+rel)
  }
})

// =========================================================================
// Issue #6: Background Pre-generation / Batch Generation Must Not Jump Current Reading Page
// =========================================================================
test('Issue #6: background answer/run/generate/teach/batch guard against disrupting active reading pane and scroll sync',()=>{
  const appSrc=fs.readFileSync(path.join(__dirname,'../web/app.js'),'utf8')
  const studySrc=fs.readFileSync(path.join(__dirname,'../web/study.js'),'utf8')

  // 1. answer(), run(), and generate() route through refreshNodeView instead of unconditionally tearing down active reading pane
  assert.match(appSrc,/function isNodeShownInWorkspace\(n\)/)
  assert.match(appSrc,/function refreshNodeView\(n,\{scrollToBottom=false\}=\{\}\)/)
  const answerBody=appSrc.slice(appSrc.indexOf('function answer(n,'),appSrc.indexOf('let progressTicker=0'))
  assert.match(answerBody,/refreshNodeView\(n,\{scrollToBottom:true\}\)/)
  assert.doesNotMatch(answerBody,/\n\s*render\(\)\s*\n/)

  // 2. render() suppresses scroll sync before restoring programmatic scrollTop and preserves left reader scroll when reusing panel
  assert.match(appSrc,/Study\.suppressScrollSync\?\.\(root,reusedLearning\?450:320\)/)
  assert.match(appSrc,/prevLeftScrollTop=oldLearning\.querySelector\('\.studyBody'\)\?\.scrollTop\?\?null/)

  // 3. teach() & practiceFor() check stillViewing / stillOnPractice after async payload preparation so navigating back isn't hijacked
  assert.match(studySrc,/const stillViewing=open&&center===chTarget&&view==='read'/)
  assert.match(studySrc,/if\(stillViewing&&built\.d\)go\(r,\{doc:built\.d\.id,i:built\.i\}\)/)
  assert.match(studySrc,/const stillOnPractice=view==='read'&&\(center===startCenter\|\|center===built\.pNode\)/)

  // 4. In-place chapter header badge update & outline-only refresh helpers exported for background completion
  assert.match(studySrc,/function syncChapterHeaderInPlace\(r\)/)
  assert.match(studySrc,/function refreshOutlineIfOpen\(r\)/)
  assert.match(studySrc,/syncChapterHeaderInPlace,refreshOutlineIfOpen/)
})
