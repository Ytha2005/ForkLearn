const test=require('node:test')
const assert=require('node:assert/strict')
const {providers}=require('../providers')
const {createServer}=require('../server')
const secret='dummy-test-key'
const signal=new AbortController().signal
for(const [provider,reply,suffix] of [
  ['openai',{output:[{type:'message',content:[{type:'output_text',text:'答复'}]}]},'/responses'],
  ['anthropic',{content:[{type:'thinking',thinking:'private'},{type:'text',text:'答复'}]},'/messages'],
  ['google',{candidates:[{content:{parts:[{thought:true,text:'private'},{text:'答复'}]}}]},':generateContent'],
  ['compatible',{choices:[{message:{content:'答复'}}]},'/chat/completions']
]) test(provider+' 密钥只进入上游请求头，限制会话记忆并支持清除',async()=>{
  const sent=[]
  const client=providers(async(url,options)=>{
    assert.ok(url.endsWith(suffix))
    assert.ok(JSON.stringify(options.headers).includes(secret))
    assert.ok(!options.body.includes(secret)&&!url.includes(secret))
    const data=JSON.parse(options.body)
    sent.push(data.input||data.messages||data.contents)
    return Response.json(reply)
  })
  client.configure({provider,model:'test-model',key:secret,base:'https://example.org/v1/'})
  assert.ok(!JSON.stringify(client.status()).includes(secret))
  let key
  for(let i=0;i<4;i++) {
    const r=await client.ask('新的问题'+i,key,signal)
    assert.equal(r.answer,'答复')
    key=r.thread.key
  }
  assert.deepEqual(sent.map(x=>x.length),[1,3,5,5])
  assert.ok(!JSON.stringify(sent.at(-1)).includes('新的问题0'))
  client.configure(null)
  await assert.rejects(()=>client.ask('测试',key,signal))
})
test('阻止明文远端地址、带凭证的 URL 和密钥泄漏到报错',async()=>{
  const cfg={provider:'compatible',model:'model',key:secret}
  const api=providers(async()=>new Response(secret,{status:401}))
  assert.throws(()=>api.configure({...cfg,base:'http://example.org/v1'}))
  assert.throws(()=>api.configure({...cfg,base:'https://a:b@example.org/v1'}))
  api.configure({...cfg,base:'http://localhost:9999/v1'})
  await assert.rejects(()=>api.ask('test',null,signal),e=>e.message.includes('401')&&!e.message.includes(secret))
})
test('续聊从服务端解析原会话，不能由网页传入任意路径或替换助手',async t=>{
  const native={id:'12345678-1234-5678-9012-123456789012',cwd:'/mock'}
  const sessions={resume:async(engine,key)=>{assert.equal(engine,'codex');assert.equal(key,'f'.repeat(64));return native}}
  const s=createServer(async(engine,q,key,signal,ref)=>{
    assert.equal(ref,native);assert.equal(q,'继续');assert.equal(key,undefined)
    return {answer:'已续聊',native:true}
  },sessions)
  await new Promise((ok,no)=>s.on('error',no).listen(0,'127.0.0.1',ok))
  t.after(()=>s.close())
  const origin='http://127.0.0.1:'+s.address().port
  const ask=src=>fetch(origin+'/api/ask',{method:'POST',headers:{origin,'x-forklearn-agent':'codex','x-forklearn-source':src},body:'继续'})
  assert.equal((await ask('../x')).status,400)
  assert.deepEqual(await (await ask('f'.repeat(64))).json(),{answer:'已续聊',native:true})
})

test('DeepSeek 预设使用官方地址和兼容的 Chat Completions 接口',async()=>{
  let seen
  const client=providers(async(url,options)=>{seen={url,body:JSON.parse(options.body)};return Response.json({choices:[{message:{content:'好'}}]})})
  assert.equal(client.configure({provider:'deepseek',model:'deepseek-chat',key:secret}).base,'https://api.deepseek.com')
  assert.equal((await client.ask('问',undefined,signal)).answer,'好')
  assert.equal(seen.url,'https://api.deepseek.com/chat/completions')
  assert.equal(seen.body.model,'deepseek-chat')
})

test('OpenAI 兼容接口（GPT 格式）支持自动规整后缀、一键拉取模型与 /api/batch 异常自动重试（401 不盲目重试）',async t=>{
  const client=providers(async(url,options)=>{
    if(url.endsWith('/models')){
      assert.equal(options.headers.authorization,'Bearer '+secret)
      return Response.json({data:[{id:'gpt-4.1-mini'},{id:'deepseek-v3'}]})
    }
    return Response.json({choices:[{message:{content:'兼容回答'}}]})
  })
  // Even if user pastes .../v1/chat/completions, validate normalizes to .../v1
  const cfg=client.configure({provider:'compatible',base:'https://relay.example.org/v1/chat/completions',model:'gpt-4.1-mini',key:secret})
  assert.equal(cfg.base,'https://relay.example.org/v1')
  const models=await client.discover({})
  assert.deepEqual(models,['deepseek-v3','gpt-4.1-mini'])

  let emptyTries=0, err500Tries=0, auth401Tries=0
  const s=createServer(async(_eng,prompt)=>{
    if(prompt==='empty-once'){emptyTries++;if(emptyTries<2)throw Error('未返回回答');return {answer:'重试成功A'}}
    if(prompt==='500-twice'){err500Tries++;if(err500Tries<3)throw Error('模型服务返回错误 500：Internal Server Error');return {answer:'重试成功B'}}
    if(prompt==='bad-auth'){auth401Tries++;throw Error('API Key 无效或没有权限（401）')}
    return {answer:'ok'}
  },undefined,client,{batchCooldownMs:20})
  await new Promise((ok,no)=>s.on('error',no).listen(0,'127.0.0.1',ok))
  t.after(()=>s.close())
  const origin='http://127.0.0.1:'+s.address().port
  const res=await fetch(origin+'/api/batch',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({concurrency:3,items:[
      {id:'a',agent:'claude',prompt:'empty-once'},
      {id:'b',agent:'claude',prompt:'500-twice'},
      {id:'c',agent:'claude',prompt:'bad-auth'}
    ]})
  })
  const evs=(await res.text()).trim().split('\n').map(l=>JSON.parse(l))
  assert.equal(evs.find(e=>e.type==='done'&&e.id==='a')?.answer,'重试成功A')
  assert.equal(evs.find(e=>e.type==='done'&&e.id==='b')?.answer,'重试成功B')
  assert.equal(emptyTries,2)
  assert.equal(err500Tries,3)
  assert.equal(auth401Tries,1,'401 鉴权错误不应浪费时间重复重试')
})

test('直连 API 原生多模态传图覆盖四大协议且不把 base64 留在历史里，并强制探针拦截纯文本模型',async t=>{
  const {probeVision,VISION_PROBE_PNG_B64}=require('../providers')
  const {credentials}=require('../credentials')
  const img={mimeType:'image/jpeg',base64:VISION_PROBE_PNG_B64}
  const cases=[
    ['openai',{output:[{type:'message',content:[{type:'output_text',text:'看图完成'}]}]},b=>b.input[0].content.some(c=>c.type==='input_image'&&c.image_url.startsWith('data:image/jpeg;base64,'))],
    ['anthropic',{content:[{type:'text',text:'看图完成'}]},b=>b.messages[0].content.some(c=>c.type==='image'&&c.source.media_type==='image/jpeg'&&c.source.data===VISION_PROBE_PNG_B64)],
    ['google',{candidates:[{content:{parts:[{text:'看图完成'}]}}]},b=>b.contents[0].parts.some(p=>p.inline_data?.mime_type==='image/jpeg'&&p.inline_data?.data===VISION_PROBE_PNG_B64)],
    ['compatible',{choices:[{message:{content:'看图完成'}}]},b=>b.messages[0].content.some(c=>c.type==='image_url'&&c.image_url.url.startsWith('data:image/jpeg;base64,'))]
  ]
  for(const [provider,reply,hasImageBlock] of cases) {
    const bodies=[]
    const client=providers(async(_url,options)=>{
      bodies.push(JSON.parse(options.body))
      return Response.json(reply)
    })
    client.configure({provider,model:'vision-m',key:secret,base:'https://example.org/v1',visionVerified:true})
    const r1=await client.ask('讲解这张图',undefined,signal,null,[img])
    assert.equal(r1.answer,'看图完成')
    assert.ok(hasImageBlock(bodies[0]),provider+' 应携带原生多模态图片块')
    const r2=await client.ask('继续追问',r1.thread.key,signal)
    assert.equal(r2.answer,'看图完成')
    assert.ok(!JSON.stringify(bodies[1]).includes(VISION_PROBE_PNG_B64),provider+' 历史续聊不应滞留旧图 base64')
  }

  // probeVision rejects text-only models (HTTP 400 unknown variant image_url) and accepts real vision models
  await assert.rejects(
    probeVision({provider:'deepseek',model:'deepseek-chat',key:secret},async()=>new Response(JSON.stringify({error:{message:"Failed to deserialize: unknown variant `image_url`"}}),{status:400})),
    /不支持图片\/多模态输入/
  )
  const okProbe=await probeVision({provider:'compatible',base:'https://relay.example.org/v1',model:'gpt-4o',key:secret},async(_u,opt)=>{
    const body=JSON.parse(opt.body)
    assert.ok(body.messages[0].content.some(c=>c.type==='image_url'))
    return Response.json({choices:[{message:{content:'OK'}}]})
  })
  assert.deepEqual(okProbe,{ok:true,vision:true,model:'gpt-4o'})

  // credentials.verifyVision also blocks text-only models through /api/keys action=verify_vision
  const creds=credentials(null,async()=>new Response(JSON.stringify({error:{message:'Model does not support image inputs'}}),{status:400}))
  const s=createServer(undefined,undefined,undefined,{creds})
  await new Promise((ok,no)=>s.on('error',no).listen(0,'127.0.0.1',ok))
  t.after(()=>s.close())
  const origin='http://127.0.0.1:'+s.address().port
  const badRes=await fetch(origin+'/api/keys',{
    method:'POST',
    headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},
    body:JSON.stringify({action:'verify_vision',platform:'deepseek',config:{key:secret,preset:'deepseek',models:'deepseek-chat'}})
  })
  assert.equal(badRes.status,502)
  assert.match((await badRes.json()).error,/不支持图片\/多模态输入/)
})

test('v7.4: 统一 Codex CLI 三格式桥接（Chat Completions / Anthropic Messages / Responses）与 DeepSeek 免配置直绑',async t=>{
  const {responsesToChatRequest,responsesToAnthropicRequest,handleCodexBridge}=require('../codex-bridge')
  const {credentials}=require('../credentials')
  const {createServer}=require('../server')

  // 1. DeepSeek preset on openai (Codex CLI) defaults cleanly to chat wireFormat + https://api.deepseek.com/v1 + deepseek-chat
  const creds=credentials(null)
  const st=creds.configure('openai',{key:'sk-ds-demo',preset:'deepseek'})
  assert.equal(st.openai.set,true)
  assert.equal(st.openai.wireFormat,'chat')
  assert.equal(st.openai.base,'https://api.deepseek.com/v1')
  assert.deepEqual(st.openai.models,['deepseek-chat'])
  assert.equal(creds.bridgeUpstream().wireFormat,'chat')

  // 2. Request translation preserves instructions, text, and multimodal input_image for both Chat and Anthropic
  const sampleReq={
    model:'deepseek-chat',
    instructions:'Be concise.',
    input:[{role:'user',content:[{type:'input_text',text:'Explain'},{type:'input_image',image_url:'data:image/png;base64,AAAA'}]}]
  }
  const chatReq=responsesToChatRequest(sampleReq)
  assert.equal(chatReq.messages[0].role,'system')
  assert.equal(chatReq.messages[1].content[1].type,'image_url')
  const anthReq=responsesToAnthropicRequest(sampleReq)
  assert.equal(anthReq.system[0].cache_control.type,'ephemeral')
  assert.equal(anthReq.messages[0].content[1].source.media_type,'image/png')

  // 3. Bridge rejects unauthorized calls cleanly (401) and translates SSE chunks to OpenAI Responses events
  const s=createServer(undefined,undefined,undefined,{creds})
  await new Promise((ok,no)=>s.on('error',no).listen(0,'127.0.0.1',ok))
  t.after(()=>s.close())
  const unauth=await fetch('http://127.0.0.1:'+s.address().port+'/internal/codex-bridge/responses',{method:'POST',body:'{}'})
  assert.equal(unauth.status,401)

  let sseOut=''
  const fakeRes={
    destroyed:false,writableEnded:false,
    writeHead(){},flushHeaders(){},
    write(ch){sseOut+=ch},
    end(){this.writableEnded=true},
    on(){}
  }
  const enc=new TextEncoder()
  const mockStream=new ReadableStream({
    start(ctl){
      ctl.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"Hi!"}}]}\n\n'))
      ctl.enqueue(enc.encode('data: {"choices":[{"delta":{}}],"usage":{"prompt_tokens":10,"completion_tokens":2,"prompt_cache_hit_tokens":5}}\n\n'))
      ctl.enqueue(enc.encode('data: [DONE]\n\n'))
      ctl.close()
    }
  })
  await handleCodexBridge({},fakeRes,{
    upstream:{key:'sk-demo',base:'https://api.deepseek.com/v1',wireFormat:'chat',models:['deepseek-chat']},
    rawBody:JSON.stringify({model:'deepseek-chat',input:[{role:'user',content:'hi'}]}),
    sendFetch:async()=>new Response(mockStream,{status:200,headers:{'Content-Type':'text/event-stream'}})
  })
  assert.match(sseOut,/event: response\.created/)
  assert.match(sseOut,/event: response\.output_text\.delta[\s\S]*"delta":"Hi!"/)
  assert.match(sseOut,/event: response\.completed[\s\S]*"cached_tokens":5/)

  // 4. v7.5: default/off omits forced thinking & reasoning_effort for 1s TTFT; explicit effort enables thinking & prefix cache breakpoint
  const longPrefix='课程共享前缀资料。'.repeat(260)
  const anthDefault=responsesToAnthropicRequest({model:'deepseek-v4.1-flash-mb',input:[{role:'user',content:longPrefix+'\n\n---\n\n【本节任务】请精讲本节'}]})
  assert.equal(anthDefault.thinking,undefined,'默认不强制注入 thinking 块')
  assert.equal(anthDefault.messages[0].content.length,2,'长共享前缀自动拆出独立 cache_control 块')
  assert.equal(anthDefault.messages[0].content[0].cache_control?.type,'ephemeral')
  const anthLow=responsesToAnthropicRequest({model:'deepseek-v4.1-flash-mb',reasoning:{effort:'low'},input:[{role:'user',content:'hi'}]})
  assert.deepEqual(anthLow.thinking,{type:'enabled',budget_tokens:2048})
  const chatDefault=responsesToChatRequest({model:'deepseek-chat',input:[{role:'user',content:'hi'}]},{base:'https://api.deepseek.com/v1'})
  assert.equal(chatDefault.reasoning_effort,undefined)
  assert.equal(chatDefault.thinking,undefined,'关闭/默认未设档位时不给 deepseek-chat 注入 thinking')
  const chatDsLow=responsesToChatRequest({model:'deepseek-chat',reasoning:{effort:'low'},input:[{role:'user',content:'hi'}]},{base:'https://api.deepseek.com/v1'})
  assert.deepEqual(chatDsLow.thinking,{type:'enabled'},'DeepSeek 选低/中/高档位时注入 thinking: enabled')
  assert.equal(chatDsLow.reasoning_effort,undefined)
  const chatHigh=responsesToChatRequest({model:'o3',reasoning:{effort:'high'},input:[{role:'user',content:'hi'}]},{base:'https://api.openai.com/v1'})
  assert.equal(chatHigh.reasoning_effort,'high')

  // Reasoning lifecycle events emitted before message output so Codex CLI forwards live thinkTokens
  let rsOut=''
  const rsRes={destroyed:false,writableEnded:false,writeHead(){},flushHeaders(){},write(ch){rsOut+=ch},end(){this.writableEnded=true},on(){}}
  const rsStream=new ReadableStream({
    start(ctl){
      ctl.enqueue(enc.encode('data: {"choices":[{"delta":{"reasoning_content":"先算页表"}}]}\n\n'))
      ctl.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"答案"}}]}\n\n'))
      ctl.enqueue(enc.encode('data: [DONE]\n\n'))
      ctl.close()
    }
  })
  await handleCodexBridge({},rsRes,{
    upstream:{key:'sk-demo',base:'https://api.deepseek.com/v1',wireFormat:'chat',models:['deepseek-chat']},
    rawBody:JSON.stringify({model:'deepseek-chat',reasoning:{effort:'low'},input:[{role:'user',content:'hi'}]}),
    sendFetch:async()=>new Response(rsStream,{status:200,headers:{'Content-Type':'text/event-stream'}})
  })
  assert.match(rsOut,/"type":"reasoning"/)
  assert.match(rsOut,/event: response\.reasoning_summary_text\.delta[\s\S]*"delta":"先算页表"/)
  assert.match(rsOut,/event: response\.output_text\.delta[\s\S]*"delta":"答案"/)
})

test('v7.7: 全 CLI × 全中转站适配矩阵（URL 规整、多厂商思考、400/401/404 自愈、Claude 双向桥接与 <think> 分流）',async t=>{
  const {credentials}=require('../credentials')
  const {
    normalizeChatEndpoint,normalizeResponsesEndpoint,normalizeAnthropicEndpoint,
    responsesToChatRequest,sanitizeAnthropicForRelay,anthropicToChatRequest,anthropicToResponsesRequest,
    handleCodexBridge,handleClaudeBridge
  }=require('../codex-bridge')

  // 1. Real-world Chinese & global relay URL normalization (zero double /v1 or /v1/messages)
  assert.equal(normalizeChatEndpoint('https://api.deepseek.com'),'https://api.deepseek.com/v1/chat/completions')
  assert.equal(normalizeChatEndpoint('https://api.deepseek.com/v1/responses'),'https://api.deepseek.com/v1/chat/completions')
  assert.equal(normalizeChatEndpoint('https://dashscope.aliyuncs.com/compatible-mode/v1'),'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions')
  assert.equal(normalizeChatEndpoint('https://open.bigmodel.cn/api/paas/v4'),'https://open.bigmodel.cn/api/paas/v4/chat/completions')
  assert.equal(normalizeChatEndpoint('https://ark.cn-beijing.volces.com/api/v3'),'https://ark.cn-beijing.volces.com/api/v3/chat/completions')
  assert.equal(normalizeChatEndpoint('https://generativelanguage.googleapis.com/v1beta/openai'),'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions')
  assert.equal(normalizeResponsesEndpoint('https://relay.example.com'),'https://relay.example.com/v1/responses')
  assert.equal(normalizeResponsesEndpoint('https://relay.example.com/v1/chat/completions'),'https://relay.example.com/v1/responses')
  assert.equal(normalizeAnthropicEndpoint('https://llm-center.modelbest.co'),'https://llm-center.modelbest.co/v1/messages')
  assert.equal(normalizeAnthropicEndpoint('https://relay.example.com/v1'),'https://relay.example.com/v1/messages')
  assert.equal(normalizeAnthropicEndpoint('https://relay.example.com/v1/messages'),'https://relay.example.com/v1/messages')
  assert.equal(normalizeAnthropicEndpoint('https://api.deepseek.com/anthropic'),'https://api.deepseek.com/anthropic/v1/messages')

  // 2. Provider-specific thinking params + tool-call reasoning_content + Anthropic relay sanitization
  assert.equal(responsesToChatRequest({model:'qwen3-235b',reasoning:{effort:'low'},input:[{role:'user',content:'hi'}]},{base:'https://dashscope.aliyuncs.com/compatible-mode/v1'}).enable_thinking,true)
  assert.deepEqual(responsesToChatRequest({model:'glm-4.5',reasoning:{effort:'medium'},input:[{role:'user',content:'hi'}]},{base:'https://open.bigmodel.cn/api/paas/v4'}).thinking,{type:'enabled'})
  assert.deepEqual(responsesToChatRequest({model:'claude-3.7',reasoning:{effort:'high'},input:[{role:'user',content:'hi'}]},{base:'https://openrouter.ai/api/v1'}).reasoning,{effort:'high'})
  const o3Req=responsesToChatRequest({model:'o3-mini',max_output_tokens:4096,reasoning:{effort:'medium'},input:[{role:'user',content:'hi'}]},{base:'https://api.openai.com/v1'})
  assert.equal(o3Req.max_completion_tokens,4096)
  assert.equal(o3Req.max_tokens,undefined)
  assert.equal(o3Req.reasoning_effort,'medium')
  const dsToolReq=responsesToChatRequest({model:'deepseek-reasoner',input:[{type:'function_call',call_id:'c1',name:'read',arguments:'{}'}]},{base:'https://api.deepseek.com/v1'})
  assert.equal(dsToolReq.messages[0].reasoning_content,'','DeepSeek assistant tool_calls 附带 reasoning_content 防 400')

  const sanitized=sanitizeAnthropicForRelay({
    model:'deepseek-v4.1-flash-mb',max_tokens:4096,
    thinking:{type:'adaptive'},output_config:{effort:'medium'},context_management:{edits:[]},metadata:{user_id:'u1'},
    messages:[{role:'user',content:[{type:'text',text:'hi'}]}]
  },{base:'https://relay.example.com'})
  assert.equal(sanitized.context_management,undefined)
  assert.equal(sanitized.output_config,undefined)
  assert.deepEqual(sanitized.thinking,{type:'enabled',budget_tokens:6144})
  assert.ok(sanitized.max_tokens>=10240)

  // 3. Self-healing: Codex Responses relay 404 -> auto-fallback to /chat/completions + 400 strip retry + <think> tag split
  const enc=new TextEncoder()
  const hitUrls=[]
  let chatAttempts=0
  let codexOut=''
  const mkFakeRes=sink=>({destroyed:false,writableEnded:false,status:200,writeHead(s){this.status=s},flushHeaders(){},write(ch){sink(ch)},end(ch){if(ch)sink(ch);this.writableEnded=true},on(){}})
  await handleCodexBridge({},mkFakeRes(c=>codexOut+=c),{
    upstream:{key:'sk-r',base:'https://oneapi.example.com',wireFormat:'responses',models:['deepseek-r1']},
    rawBody:JSON.stringify({model:'deepseek-r1',reasoning:{effort:'low'},input:[{role:'user',content:'hi'}]}),
    sendFetch:async(url,opt)=>{
      hitUrls.push(url)
      if(url.endsWith('/responses')) return new Response('Not Found',{status:404})
      chatAttempts++
      const body=JSON.parse(opt.body)
      if(chatAttempts===1&&body.thinking) return new Response('{"error":"unknown field thinking"}',{status:400})
      const st=new ReadableStream({
        start(ctl){
          ctl.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"<think>内联推理"}}]}\n\n'))
          ctl.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"过程</think>最终答复"}}]}\n\n'))
          ctl.enqueue(enc.encode('data: [DONE]\n\n'))
          ctl.close()
        }
      })
      return new Response(st,{status:200,headers:{'Content-Type':'text/event-stream'}})
    }
  })
  assert.equal(hitUrls[0],'https://oneapi.example.com/v1/responses')
  assert.equal(hitUrls[1],'https://oneapi.example.com/v1/chat/completions','404 on /responses 自动降级到 /chat/completions')
  assert.equal(chatAttempts,2,'400 拒绝 thinking 参数后自动剥离重试成功')
  assert.match(codexOut,/event: response\.reasoning_summary_text\.delta[\s\S]*内联推理/)
  assert.match(codexOut,/event: response\.output_text\.delta[\s\S]*最终答复/)

  // 4. Claude Code CLI bidirectional bridge: Anthropic -> Chat Completions + Anthropic 401 x-api-key->Bearer fallback
  const anthToChat=anthropicToChatRequest({
    model:'deepseek-chat',system:[{type:'text',text:'sys'}],max_tokens:2048,
    thinking:{type:'adaptive'},output_config:{effort:'low'},
    messages:[{role:'user',content:[{type:'text',text:'hello'}]}]
  },{base:'https://api.deepseek.com/v1'})
  assert.equal(anthToChat.messages[0].role,'system')
  assert.deepEqual(anthToChat.thinking,{type:'enabled'})

  const anthToResp=anthropicToResponsesRequest({
    model:'gpt-4.1',system:'sys',max_tokens:1024,
    messages:[{role:'user',content:[{type:'text',text:'hi'}]}]
  })
  assert.equal(anthToResp.instructions,'sys')
  assert.equal(anthToResp.max_output_tokens,1024)

  let claudeSse=''
  await handleClaudeBridge({},mkFakeRes(c=>claudeSse+=c),{
    upstream:{key:'sk-ds',base:'https://openrouter.ai/api/v1',wireFormat:'chat',models:['deepseek/deepseek-r1']},
    rawBody:JSON.stringify({model:'deepseek/deepseek-r1',max_tokens:2048,stream:true,messages:[{role:'user',content:'hi'}]}),
    sendFetch:async()=>{
      const st=new ReadableStream({
        start(ctl){
          ctl.enqueue(enc.encode('data: {"choices":[{"delta":{"reasoning":"OR思路"}}]}\n\n'))
          ctl.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"OR正文"}}]}\n\n'))
          ctl.enqueue(enc.encode('data: {"choices":[{"delta":{}}],"usage":{"prompt_tokens":20,"completion_tokens":8,"prompt_tokens_details":{"cached_tokens":12}}}\n\n'))
          ctl.enqueue(enc.encode('data: [DONE]\n\n'))
          ctl.close()
        }
      })
      return new Response(st,{status:200,headers:{'Content-Type':'text/event-stream'}})
    }
  })
  assert.match(claudeSse,/event: message_start/)
  assert.match(claudeSse,/"type":"thinking_delta","thinking":"OR思路"/)
  assert.match(claudeSse,/"type":"text_delta","text":"OR正文"/)
  assert.match(claudeSse,/"cache_read_input_tokens":12/)
  assert.match(claudeSse,/event: message_stop/)

  // 401 x-api-key -> Authorization Bearer auto-retry on Anthropic custom relay
  const authSeen=[]
  let bearerOut=''
  await handleClaudeBridge({},mkFakeRes(c=>bearerOut+=c),{
    upstream:{key:'sk-relay',base:'https://custom-anth.example.com/v1/messages',wireFormat:'anthropic',models:['claude-sonnet']},
    rawBody:JSON.stringify({model:'claude-sonnet',max_tokens:1024,stream:false,messages:[{role:'user',content:'hi'}]}),
    sendFetch:async(_url,opt)=>{
      authSeen.push(opt.headers.Authorization||('x-api-key:'+opt.headers['x-api-key']))
      if(opt.headers['x-api-key']) return new Response('{"error":"use bearer"}',{status:401})
      return new Response(JSON.stringify({id:'m1',content:[{type:'text',text:'BearerOK'}]}),{status:200,headers:{'Content-Type':'application/json'}})
    }
  })
  assert.deepEqual(authSeen,['x-api-key:sk-relay','Bearer sk-relay'])
  assert.match(bearerOut,/BearerOK/)

  // 5. Server /internal/claude-bridge auth + count_tokens + Claude non-Anthropic wireFormat persistence + Vertex @ model discover
  const creds=credentials(null,async url=>{
    if(url==='https://relay.example.com/v1/models') return new Response(JSON.stringify({data:[{id:'claude-3-5-sonnet@20241022'},{id:'deepseek/r1:free'}]}),{status:200})
    return new Response('{}',{status:404})
  })
  const discovered=await creds.discover('anthropic',{key:'k',preset:'custom',base:'https://relay.example.com/v1/chat/completions',wireFormat:'chat'})
  assert.deepEqual(discovered,['claude-3-5-sonnet@20241022','deepseek/r1:free'])
  creds.configure('anthropic',{key:'sk-c',preset:'custom',base:'https://relay.example.com/v1',wireFormat:'chat',models:'claude-3-5-sonnet@20241022'})
  assert.equal(creds.status().anthropic.wireFormat,'chat')
  assert.equal(creds.bridgeUpstream('anthropic').wireFormat,'chat')

  const s=createServer(undefined,undefined,undefined,{creds})
  await new Promise((ok,no)=>s.on('error',no).listen(0,'127.0.0.1',ok))
  t.after(()=>s.close())
  const baseUrl='http://127.0.0.1:'+s.address().port
  assert.equal((await fetch(baseUrl+'/internal/claude-bridge/v1/messages',{method:'POST',body:'{}'})).status,401)
  const ctRes=await fetch(baseUrl+'/internal/claude-bridge/v1/messages/count_tokens',{method:'POST',headers:{'x-api-key':'sk-c'},body:JSON.stringify({messages:[{role:'user',content:'hello world'}]})})
  assert.equal(ctRes.status,200)
  assert.ok((await ctRes.json()).input_tokens>0)
})

test('v7.8: 低思考档位尾部约束保 KV 缓存不失效并抬高 max_tokens 防思考截断正文',()=>{
  const {responsesToAnthropicRequest,responsesToChatRequest,sanitizeAnthropicForRelay}=require('../codex-bridge')
  const sharedPrefix='课程共享前缀：概率论与数理统计核心课件。'.repeat(160)
  const taskSuffix='\n\n---\n\n【本节任务】请精讲第5章统计量与三大抽样分布并给出典型例题。'
  const fullPrompt=sharedPrefix+taskSuffix

  // 1. Non-official Anthropic relay (`low`): system & cached prefix block stay byte-identical vs `off`, tail constraint appended to suffix only!
  const offReq=responsesToAnthropicRequest({model:'deepseek-v4.1-flash-mb',instructions:'系统规则',input:[{role:'user',content:fullPrompt}]},{base:'https://llm-center.modelbest.co'})
  const lowReq=responsesToAnthropicRequest({model:'deepseek-v4.1-flash-mb',reasoning:{effort:'low'},instructions:'系统规则',input:[{role:'user',content:fullPrompt}]},{base:'https://llm-center.modelbest.co'})
  assert.deepEqual(lowReq.system,offReq.system,'low 与 off 档位 system 必须逐字节一致以保护 KV 缓存')
  assert.equal(lowReq.messages[0].content[0].text,offReq.messages[0].content[0].text,'共享前缀 cache_control 块必须逐字节一致')
  assert.equal(lowReq.messages[0].content[0].cache_control?.type,'ephemeral')
  assert.match(lowReq.messages[0].content[1].text,/低思考档位/)
  assert.ok(lowReq.max_tokens>=16384,'开启思考后 max_tokens 应留足正文余量避免截断')

  // 2. Official Anthropic does NOT inject relay tail note
  const officialLow=responsesToAnthropicRequest({model:'claude-sonnet-4-6',reasoning:{effort:'low'},instructions:'系统规则',input:[{role:'user',content:fullPrompt}]},{base:'https://api.anthropic.com'})
  assert.doesNotMatch(officialLow.messages[0].content[1].text,/低思考档位/)

  // 3. DeepSeek Chat Completions (`low`) appends tail note on real prompts (>=120 chars), skips tiny probes
  const dsChatLong=responsesToChatRequest({model:'deepseek-chat',reasoning:{effort:'low'},input:[{role:'user',content:fullPrompt}]},{base:'https://api.deepseek.com/v1'})
  assert.match(dsChatLong.messages[0].content,/低思考档位/)
  const dsChatShort=responsesToChatRequest({model:'deepseek-chat',reasoning:{effort:'low'},input:[{role:'user',content:'hi'}]},{base:'https://api.deepseek.com/v1'})
  assert.equal(dsChatShort.messages[0].content,'hi')

  // 4. sanitizeAnthropicForRelay preserves cache_control block & appends tail note
  const san=sanitizeAnthropicForRelay({
    model:'deepseek-v4.1-flash-mb',max_tokens:8192,
    thinking:{type:'adaptive'},output_config:{effort:'low'},
    messages:[{role:'user',content:[{type:'text',text:fullPrompt}]}]
  },{base:'https://llm-center.modelbest.co'})
  assert.equal(san.messages[0].content[0].cache_control?.type,'ephemeral')
  assert.match(san.messages[0].content[1].text,/低思考档位/)
  assert.ok(san.max_tokens>=16384)
})

test('v7.9: 低思考档位视觉尾部约束置末且中转站思考失控时实时熔断无思考无缝续完',async()=>{
  const {responsesToAnthropicRequest,handleCodexBridge}=require('../codex-bridge')
  const imgPrompt='请讲解这张工程制图机械三视图，补全俯视图并说明虚线位置。'.repeat(6)
  const visReq=responsesToAnthropicRequest({
    model:'deepseek-v4.1-flash-mb',reasoning:{effort:'low'},
    input:[{role:'user',content:[{type:'input_text',text:imgPrompt},{type:'input_image',image_url:'data:image/png;base64,iVBORw0KGgo='}]}]
  },{base:'https://llm-center.modelbest.co'})
  assert.equal(visReq.messages[0].content.at(-1).type,'text','带图低思考约束应置于图片块之后作为末尾指令')
  assert.match(visReq.messages[0].content.at(-1).text,/严禁逐像素/)
  assert.ok(visReq.max_tokens>=24576,'开启思考时 max_tokens 留足余量防句中截断')

  // Circuit breaker: upstream relay ignores budget_tokens on `low` and pours runaway thinking with 0 text -> abort & retry seamlessly without thinking!
  const enc=new TextEncoder()
  let calls=0, secondHadThinking=null, outSse=''
  const traces=[]
  const mkRes={destroyed:false,writableEnded:false,writeHead(){},flushHeaders(){},write(c){outSse+=c},end(){this.writableEnded=true},on(){}}
  await handleCodexBridge({},mkRes,{
    upstream:{key:'sk-r',base:'https://llm-center.modelbest.co',wireFormat:'anthropic',models:['deepseek-v4.1-flash-mb']},
    rawBody:JSON.stringify({model:'deepseek-v4.1-flash-mb',reasoning:{effort:'low'},input:[{role:'user',content:imgPrompt}]}),
    lowThinkCharCap:40,
    trace:(ev,d)=>traces.push({ev,d}),
    sendFetch:async(_url,opt)=>{
      calls++
      const b=JSON.parse(opt.body)
      if(calls===1){
        assert.ok(b.thinking,'首次请求携带 thinking')
        const st=new ReadableStream({
          start(ctl){
            ctl.enqueue(enc.encode('data: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"失控思考第一段很长很长很长很长"}}\n\n'))
            ctl.enqueue(enc.encode('data: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"失控思考第二段超过熔断上限继续循环推演"}}\n\n'))
            ctl.enqueue(enc.encode('data: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"失控思考第三段不应继续输出"}}\n\n'))
            ctl.close()
          }
        })
        return new Response(st,{status:200,headers:{'Content-Type':'text/event-stream'}})
      }
      secondHadThinking=Boolean(b.thinking)
      const st2=new ReadableStream({
        start(ctl){
          ctl.enqueue(enc.encode('data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"熔断后无缝完成的完整讲解正文。"}}\n\n'))
          ctl.enqueue(enc.encode('data: {"type":"message_delta","usage":{"output_tokens":32}}\n\n'))
          ctl.close()
        }
      })
      return new Response(st2,{status:200,headers:{'Content-Type':'text/event-stream'}})
    }
  })
  assert.equal(calls,2,'低思考失控后应自动熔断并无思考重试一次')
  assert.equal(secondHadThinking,false,'熔断回退请求不得再携带 thinking')
  assert.match(outSse,/熔断后无缝完成的完整讲解正文/)
  assert.equal(traces.some(t=>t.d?.thinkBreaker===true),true)
})

test('v8.4: 桥接瞬时 429/503 自动退避重试、熔断遇限流重试保底与原生 SSE 透传零中断',async()=>{
  const {handleCodexBridge,handleClaudeBridge}=require('../codex-bridge')
  const enc=new TextEncoder()

  // 1. Initial 429 -> 503 -> 200 (with runaway thinking) -> fallback 429 -> 200 text: must succeed seamlessly!
  let nCalls=0, outSse=''
  const mkRes=()=>{
    let ended=false
    return {
      statusCode:200,headers:{},destroyed:false,
      get writableEnded(){return ended},
      writeHead(code,h){this.statusCode=code;Object.assign(this.headers,h||{})},
      flushHeaders(){},
      write(chunk){outSse+=Buffer.isBuffer(chunk)?chunk.toString('utf8'):String(chunk)},
      end(chunk){if(chunk) this.write(chunk); ended=true},
      on(){}
    }
  }
  await handleCodexBridge({},mkRes(),{
    upstream:{wireFormat:'anthropic',base:'https://relay.example.com',key:'sk-test',models:['deepseek-v4.1-flash-mb']},
    rawBody:JSON.stringify({model:'deepseek-v4.1-flash-mb',reasoning:{effort:'low'},input:[{role:'user',content:[{type:'input_text',text:'讲解自控稳定性'}]}]}),
    lowThinkCharCap:20,
    retryBaseMs:5,
    sendFetch:async()=>{
      nCalls++
      if(nCalls===1) return new Response('{"error":"rate limit"}',{status:429,headers:{'Content-Type':'application/json'}})
      if(nCalls===2) return new Response('{"error":"busy"}',{status:503,headers:{'Content-Type':'application/json'}})
      if(nCalls===3) {
        const st=new ReadableStream({
          start(ctl){
            ctl.enqueue(enc.encode('data: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"超长失控思考触发熔断逻辑测试字符超过二十字"}}\n\n'))
            ctl.close()
          }
        })
        return new Response(st,{status:200,headers:{'Content-Type':'text/event-stream'}})
      }
      if(nCalls===4) return new Response('{"error":"rate limit on fallback"}',{status:429,headers:{'Content-Type':'application/json'}})
      const stOk=new ReadableStream({
        start(ctl){
          ctl.enqueue(enc.encode('data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"限流退避与熔断重连后完整正文。"}}\n\n'))
          ctl.close()
        }
      })
      return new Response(stOk,{status:200,headers:{'Content-Type':'text/event-stream'}})
    }
  })
  assert.equal(nCalls,5,'初始 429/503 与熔断回退 429 均应自动退避重试直至成功')
  assert.match(outSse,/限流退避与熔断重连后完整正文/)

  // 2. Native Anthropic SSE passthrough must stream all chunks cleanly (regression: no ReferenceError on emitter)
  let passthroughOut=''
  const claudeRes={
    statusCode:200,headers:{},destroyed:false,ended:false,
    get writableEnded(){return this.ended},
    writeHead(c,h){this.statusCode=c;Object.assign(this.headers,h||{})},
    flushHeaders(){},
    write(ch){passthroughOut+=ch instanceof Uint8Array?Buffer.from(ch).toString('utf8'):String(ch)},
    end(ch){if(ch) this.write(ch); this.ended=true},
    on(){}
  }
  await handleClaudeBridge({},claudeRes,{
    upstream:{wireFormat:'anthropic',base:'https://relay.example.com',key:'sk-test',models:['claude-sonnet-4-5']},
    rawBody:JSON.stringify({model:'claude-sonnet-4-5',stream:true,messages:[{role:'user',content:'hi'}]}),
    sendFetch:async()=>{
      const st=new ReadableStream({
        start(ctl){
          ctl.enqueue(enc.encode('event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"chunk1-"}}\n\n'))
          ctl.enqueue(enc.encode('event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"chunk2"}}\n\n'))
          ctl.close()
        }
      })
      return new Response(st,{status:200,headers:{'Content-Type':'text/event-stream'}})
    }
  })
  assert.match(passthroughOut,/chunk1-/)
  assert.match(passthroughOut,/chunk2/,'原生 Anthropic SSE 透传不得在首块异常中断')
})

test('v9.0: 桥接记住自定义中转 Bearer 认证方式避免每次试探 401，且已验证密钥遇瞬时 3 连 401 自动自愈',async()=>{
  const {handleCodexBridge}=require('../codex-bridge')
  const enc=new TextEncoder()
  const authHeaders=[]
  const mkRes=()=>{
    let out=''
    return {
      statusCode:200,headers:{},destroyed:false,ended:false,
      get writableEnded(){return this.ended},
      writeHead(c,h){this.statusCode=c;Object.assign(this.headers,h||{})},
      flushHeaders(){},
      write(ch){out+=ch instanceof Uint8Array?Buffer.from(ch).toString('utf8'):String(ch)},
      end(ch){if(ch) this.write(ch); this.ended=true},
      on(){},
      text(){return out}
    }
  }
  const okSse=msg=>new Response(new ReadableStream({
    start(ctl){
      ctl.enqueue(enc.encode(`data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"${msg}"}}\n\n`))
      ctl.close()
    }
  }),{status:200,headers:{'Content-Type':'text/event-stream'}})
  const up={wireFormat:'anthropic',base:'https://bearer-only-relay.example.com',key:'sk-v90-mem',models:['claude-sonnet-4-5']}

  // Turn 1: relay rejects x-api-key with 401 and accepts Bearer -> remembered!
  const r1=mkRes()
  await handleCodexBridge({},r1,{
    upstream:up,retryBaseMs:5,
    rawBody:JSON.stringify({model:'claude-sonnet-4-5',input:[{role:'user',content:[{type:'input_text',text:'t1'}]}]}),
    sendFetch:async(_url,init)=>{
      authHeaders.push(init.headers.Authorization?'bearer':'x-api-key')
      if(!init.headers.Authorization) return new Response('{"error":"need bearer"}',{status:401})
      return okSse('ok1')
    }
  })
  assert.match(r1.text(),/ok1/)
  assert.deepEqual(authHeaders,['x-api-key','bearer'])

  // Turn 2: goes directly with Bearer (zero x-api-key probe!), and heals a 3-attempt transient 401 burst
  let burst=0
  const r2=mkRes()
  await handleCodexBridge({},r2,{
    upstream:up,retryBaseMs:5,
    rawBody:JSON.stringify({model:'claude-sonnet-4-5',input:[{role:'user',content:[{type:'input_text',text:'t2'}]}]}),
    sendFetch:async(_url,init)=>{
      authHeaders.push(init.headers.Authorization?'bearer':'x-api-key')
      if(burst++<3) return new Response('{"error":"transient auth blip"}',{status:401,headers:{'retry-after':'0'}})
      return okSse('healed3')
    }
  })
  assert.match(r2.text(),/healed3/,'已验证密钥遇 3 连瞬时 401 应自动自愈')
  assert.ok(authHeaders.slice(2).every(h=>h==='bearer'),'后续请求应直接沿用 Bearer 不再发 x-api-key 试探')
})

test('v9.1: 上游域名不可解析(ENOTFOUND)或拒绝连接时最多重试1次即快速返回清晰报错',async()=>{
  const {handleCodexBridge}=require('../codex-bridge')
  let calls=0, out='', status=0
  const res={
    statusCode:200,headers:{},destroyed:false,ended:false,
    get writableEnded(){return this.ended},
    writeHead(c){status=c;this.statusCode=c},
    flushHeaders(){},
    write(ch){out+=String(ch)},
    end(ch){if(ch)out+=String(ch);this.ended=true},
    on(){}
  }
  await handleCodexBridge({},res,{
    upstream:{wireFormat:'anthropic',base:'https://dead-dns.invalid',key:'sk-dns-test',models:['claude-sonnet-4-5']},
    retryBaseMs:5,
    rawBody:JSON.stringify({model:'claude-sonnet-4-5',input:[{role:'user',content:[{type:'input_text',text:'hi'}]}]}),
    sendFetch:async()=>{
      calls++
      const e=new TypeError('fetch failed')
      e.cause=Object.assign(new Error('getaddrinfo ENOTFOUND dead-dns.invalid'),{code:'ENOTFOUND'})
      throw e
    }
  })
  assert.equal(status,502)
  assert.equal(calls,2,'ENOTFOUND 硬网络错误最多重试 1 次（总计 2 次）而非盲目重试 5 次拖死界面')
  assert.match(out,/ENOTFOUND/)
})

test('v9.3: 上游中转黑洞连接无响应头超时(headerTimeoutMs)后自动断连重试并无缝恢复',async()=>{
  const {handleCodexBridge}=require('../codex-bridge')
  const enc=new TextEncoder()
  let calls=0, out='', status=200
  const res={
    statusCode:200,headers:{},destroyed:false,ended:false,
    get writableEnded(){return this.ended},
    writeHead(c){status=c;this.statusCode=c},
    flushHeaders(){},
    write(ch){out+=ch instanceof Uint8Array?Buffer.from(ch).toString('utf8'):String(ch)},
    end(ch){if(ch)out+=ch instanceof Uint8Array?Buffer.from(ch).toString('utf8'):String(ch);this.ended=true},
    on(){}
  }
  await handleCodexBridge({},res,{
    upstream:{wireFormat:'anthropic',base:'https://stalled-relay.example.com',key:'sk-hdr-timeout',models:['claude-sonnet-4-5']},
    retryBaseMs:5,
    headerTimeoutMs:40,
    rawBody:JSON.stringify({model:'claude-sonnet-4-5',input:[{role:'user',content:[{type:'input_text',text:'hello'}]}]}),
    sendFetch:async(_url,init)=>{
      calls++
      if(calls===1){
        // Simulate black-holed upstream socket that never resolves until aborted by headerTimeoutMs
        return new Promise((_resolve,reject)=>{
          init.signal.addEventListener('abort',()=>reject(init.signal.reason||Error('aborted')),{once:true})
        })
      }
      return new Response(new ReadableStream({
        start(ctl){
          ctl.enqueue(enc.encode('data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"recovered-after-hang"}}\n\n'))
          ctl.close()
        }
      }),{status:200,headers:{'Content-Type':'text/event-stream'}})
    }
  })
  assert.equal(status,200)
  assert.equal(calls,2,'首次黑洞挂起超 headerTimeoutMs 后应自动断连并在新连接上重试成功')
  assert.match(out,/recovered-after-hang/)

  // Also test HTTP 200 SSE stream that returns headers immediately then stalls with 0 tokens past streamIdleTimeoutMs!
  let sseCalls=0, sseOut='', sseStatus=200
  const res2={
    statusCode:200,headers:{},destroyed:false,ended:false,
    get writableEnded(){return this.ended},
    writeHead(c){sseStatus=c;this.statusCode=c},
    flushHeaders(){},
    write(ch){sseOut+=ch instanceof Uint8Array?Buffer.from(ch).toString('utf8'):String(ch)},
    end(ch){if(ch)sseOut+=ch instanceof Uint8Array?Buffer.from(ch).toString('utf8'):String(ch);this.ended=true},
    on(){}
  }
  await handleCodexBridge({},res2,{
    upstream:{wireFormat:'anthropic',base:'https://stalled-sse.example.com',key:'sk-sse-stall',models:['claude-sonnet-4-5']},
    retryBaseMs:5,
    headerTimeoutMs:400,
    streamIdleTimeoutMs:40,
    rawBody:JSON.stringify({model:'claude-sonnet-4-5',input:[{role:'user',content:[{type:'input_text',text:'hello'}]}]}),
    sendFetch:async()=>{
      sseCalls++
      if(sseCalls===1){
        // Returns HTTP 200 SSE immediately, then never emits a single byte
        return new Response(new ReadableStream({start(){}}),{status:200,headers:{'Content-Type':'text/event-stream'}})
      }
      return new Response(new ReadableStream({
        start(ctl){
          ctl.enqueue(enc.encode('data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"recovered-after-sse-stall"}}\n\n'))
          ctl.close()
        }
      }),{status:200,headers:{'Content-Type':'text/event-stream'}})
    }
  })
  assert.equal(sseStatus,200)
  assert.equal(sseCalls,2,'上游返回 HTTP 200 SSE 头后 0 字节卡死时，超 streamIdleTimeoutMs 后应自动断流并无缝重连成功')
  assert.match(sseOut,/recovered-after-sse-stall/)
})

test('v9.10: 无工具学习模式剥离 Codex CLI 内置工具 schema + 熔断流即时终止与回退流空闲超时自愈',async()=>{
  const {handleCodexBridge}=require('../codex-bridge')
  const enc=new TextEncoder()
  const mkRes=()=>{
    let out='', status=200
    return {
      statusCode:200,headers:{},destroyed:false,ended:false,
      get writableEnded(){return this.ended},
      writeHead(c){status=c;this.statusCode=c},
      flushHeaders(){},
      write(ch){out+=ch instanceof Uint8Array?Buffer.from(ch).toString('utf8'):String(ch)},
      end(ch){if(ch)out+=ch instanceof Uint8Array?Buffer.from(ch).toString('utf8'):String(ch);this.ended=true},
      on(){},
      text:()=>out,
      status:()=>status
    }
  }

  // 1. noTools: true strips Codex CLI's built-in exec_command/view_image/web_search schemas completely
  let seenToolsAnthropic='unset', seenToolsChat='unset'
  const toolHeavyBody=JSON.stringify({
    model:'deepseek-chat',
    reasoning:{effort:'low'},
    tools:[
      {type:'function',name:'exec_command',description:'run shell',parameters:{type:'object'}},
      {type:'function',name:'view_image',description:'view',parameters:{type:'object'}}
    ],
    tool_choice:'auto',
    input:[{role:'user',content:[{type:'input_text',text:'请讲解 TSP 近似算法'}]}]
  })
  const rA=mkRes()
  await handleCodexBridge({},rA,{
    upstream:{wireFormat:'anthropic',base:'https://relay.example.com',key:'sk-nt',models:['deepseek-chat']},
    rawBody:toolHeavyBody,noTools:true,retryBaseMs:5,
    sendFetch:async(_u,init)=>{
      const p=JSON.parse(init.body)
      seenToolsAnthropic=p.tools
      return new Response(JSON.stringify({content:[{type:'text',text:'纯对话直出讲解'}]}),{status:200,headers:{'Content-Type':'application/json'}})
    }
  })
  assert.equal(seenToolsAnthropic,undefined,'Anthropic 无工具模式必须彻底剥离 tools，防止模型陷入工具调用死循环')
  assert.match(rA.text(),/纯对话直出讲解/)

  const rC=mkRes()
  await handleCodexBridge({},rC,{
    upstream:{wireFormat:'chat',base:'https://relay.example.com/v1',key:'sk-nt',models:['deepseek-chat']},
    rawBody:toolHeavyBody,noTools:true,retryBaseMs:5,
    sendFetch:async(_u,init)=>{
      const p=JSON.parse(init.body)
      seenToolsChat=p.tools
      return new Response(JSON.stringify({choices:[{message:{content:'Chat 无工具直出'}}]}),{status:200,headers:{'Content-Type':'application/json'}})
    }
  })
  assert.equal(seenToolsChat,undefined,'Chat Completions 无工具模式必须彻底剥离 tools')
  assert.match(rC.text(),/Chat 无工具直出/)

  // 2. Circuit breaker stops immediately inside the same SSE chunk & fallback stream recovers after idle stall
  let fbCalls=0
  const rB=mkRes()
  await handleCodexBridge({},rB,{
    upstream:{wireFormat:'anthropic',base:'https://relay.example.com',key:'sk-fb-idle',models:['deepseek-chat']},
    rawBody:JSON.stringify({model:'deepseek-chat',reasoning:{effort:'low'},input:[{role:'user',content:[{type:'input_text',text:'proof'}]}]}),
    lowThinkCharCap:12,retryBaseMs:5,headerTimeoutMs:400,streamIdleTimeoutMs:40,
    sendFetch:async()=>{
      fbCalls++
      if(fbCalls===1){
        // Single TCP chunk containing 3 thinking deltas: must halt immediately on delta 1 without emitting delta 3
        return new Response(new ReadableStream({
          start(ctl){
            ctl.enqueue(enc.encode(
              'data: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"超长思考触发熔断上限十三字"}}\n\n'+
              'data: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"SECOND_MUST_NOT_PASS"}}\n\n'
            ))
            ctl.close()
          }
        }),{status:200,headers:{'Content-Type':'text/event-stream'}})
      }
      if(fbCalls===2){
        // Fallback attempt 1 stalls with HTTP 200 SSE headers and 0 bytes -> must abort via fbCtl idle timeout!
        return new Response(new ReadableStream({start(){}}),{status:200,headers:{'Content-Type':'text/event-stream'}})
      }
      return new Response(new ReadableStream({
        start(ctl){
          ctl.enqueue(enc.encode('data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"fallback-recovered-cleanly"}}\n\n'))
          ctl.close()
        }
      }),{status:200,headers:{'Content-Type':'text/event-stream'}})
    }
  })
  assert.equal(fbCalls,3,'首次熔断 + 回退1空闲卡死后，回退2应无缝续完')
  assert.equal(rB.text().includes('SECOND_MUST_NOT_PASS'),false,'触发熔断的同一数据块后续 thinking_delta 应立即截断')
  assert.match(rB.text(),/fallback-recovered-cleanly/)
})

test('v9.16: 上游 SSE 仅发 ping 心跳零内容死锁时按真实 token 超时断流自愈，且回退带直出约束不无限重试',async()=>{
  const {handleCodexBridge}=require('../codex-bridge')
  const enc=new TextEncoder()
  const mkRes=()=>{
    let out='', status=200
    return {
      statusCode:200,headers:{},destroyed:false,ended:false,
      get writableEnded(){return this.ended},
      writeHead(c){status=c;this.statusCode=c},
      flushHeaders(){},
      write(ch){out+=ch instanceof Uint8Array?Buffer.from(ch).toString('utf8'):String(ch)},
      end(ch){if(ch)out+=ch instanceof Uint8Array?Buffer.from(ch).toString('utf8'):String(ch);this.ended=true},
      on(){},
      text:()=>out,
      status:()=>status
    }
  }
  let calls=0, fbHasDirectTail=false
  const r=mkRes()
  const t0=Date.now()
  await handleCodexBridge({},r,{
    upstream:{wireFormat:'anthropic',base:'https://ping-deadlock.example.com',key:'sk-ping-lock',models:['deepseek-chat']},
    rawBody:JSON.stringify({model:'deepseek-chat',reasoning:{effort:'low'},input:[{role:'user',content:[{type:'input_text',text:'推导薛定谔方程波包扩散'}]}]}),
    retryBaseMs:5,headerTimeoutMs:400,streamIdleTimeoutMs:60,
    sendFetch:async(_u,init)=>{
      calls++
      if(calls===1){
        // Emits initial thinking delta, then sends keep-alive pings every 15ms forever with ZERO real deltas!
        let timer
        return new Response(new ReadableStream({
          start(ctl){
            ctl.enqueue(enc.encode('data: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"先看题目"}}\n\n'))
            timer=setInterval(()=>{
              try{ctl.enqueue(enc.encode('event: ping\ndata: {"type":"ping"}\n\n'))}catch{clearInterval(timer)}
            },15)
          },
          cancel(){clearInterval(timer)}
        }),{status:200,headers:{'Content-Type':'text/event-stream'}})
      }
      const p=JSON.parse(init.body)
      const txt=JSON.stringify(p.messages||[])
      fbHasDirectTail=txt.includes('直接输出完整正式正文')
      return new Response(new ReadableStream({
        start(ctl){
          ctl.enqueue(enc.encode('data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"ping死锁已自动断流并直出完整讲解"}}\n\n'))
          ctl.close()
        }
      }),{status:200,headers:{'Content-Type':'text/event-stream'}})
    }
  })
  const elapsed=Date.now()-t0
  assert.equal(calls,2,'ping 心跳死锁超 streamIdleTimeoutMs 后应触发断流并回退成功')
  assert.equal(fbHasDirectTail,true,'回退调用应附带直出正文提示避免中转站再次陷入长思考')
  assert.match(r.text(),/ping死锁已自动断流并直出完整讲解/)
  assert.ok(elapsed<1500,'ping 心跳死锁应在毫秒级测试阈值内快速恢复，不得无限续命')
})
