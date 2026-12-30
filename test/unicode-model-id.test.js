'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {isValidModelId,validate:validateProvider,discoverDirect}=require('../providers')
const {credentials,discover:discoverCredModels,check:checkCred}=require('../credentials')
const {createServer}=require('../server')
const {library}=require('../history')

test('Issue #8: isValidModelId accepts relay brackets, CJK prefixes & circled numerals while rejecting unsafe values',()=>{
  for(const ok of [
    '[芥兰X]Gemini-3.8-flash②',
    '(高速)claude-sonnet-4-5',
    '[VIP/1]deepseek-r1:free',
    'gemini-2.5-pro①',
    'gpt-5.4',
    'org/model@2026+beta'
  ]) {
    assert.equal(isValidModelId(ok),true,'expected valid: '+ok)
  }
  for(const bad of [
    '',
    'bad model',
    'tab\tmodel',
    'line\nbreak',
    '--exec=evil',
    '-leading-dash',
    'semi;colon',
    'back`tick',
    'a'.repeat(201),
    null,
    123
  ]) {
    assert.equal(isValidModelId(bad),false,'expected invalid: '+String(bad))
  }
})

test('Issue #8: credentials & providers discovery/validation preserve Unicode relay model IDs',async()=>{
  const relayModels=['[芥兰X]Gemini-3.8-flash②','(渠道1)claude-opus-4-6','models/gemini-2.5-flash①','bad model','--evil']
  const fakeSend=async()=>new Response(JSON.stringify({data:relayModels.map(id=>({id}))}),{status:200,headers:{'content-type':'application/json'}})

  const credFound=await discoverCredModels('openai',{base:'https://relay.example.com/v1',key:'sk-test'},fakeSend)
  assert.deepEqual(credFound,['(渠道1)claude-opus-4-6','[芥兰X]Gemini-3.8-flash②','gemini-2.5-flash①'])

  const directFound=await discoverDirect({provider:'compatible',base:'https://relay.example.com/v1',key:'sk-test'},fakeSend)
  assert.deepEqual(directFound,['(渠道1)claude-opus-4-6','[芥兰X]Gemini-3.8-flash②','gemini-2.5-flash①'])

  const saved=checkCred('openai',{key:'sk-test-key',base:'https://relay.example.com/v1',wireFormat:'chat',models:'[芥兰X]Gemini-3.8-flash②, (渠道1)claude-opus-4-6'})
  assert.deepEqual(saved.models,['[芥兰X]Gemini-3.8-flash②','(渠道1)claude-opus-4-6'])

  const validDirect=validateProvider({provider:'compatible',base:'https://relay.example.com/v1',key:'sk-test-key',model:'[芥兰X]Gemini-3.8-flash②'})
  assert.equal(validDirect.model,'[芥兰X]Gemini-3.8-flash②')

  assert.throws(()=>checkCred('openai',{key:'sk-test-key',base:'https://relay.example.com/v1',models:['bad model']}),/模型 ID 无效/)
  assert.throws(()=>validateProvider({provider:'compatible',base:'https://relay.example.com/v1',key:'sk-test-key',model:'bad model'}),/有效的模型 ID/)
})

test('Issue #8: server /api/ask & /api/batch decode URI-encoded Unicode X-ForkLearn-Model headers cleanly without Fetch ISO-8859-1 crash',async t=>{
  const relayModel='[芥兰X]Gemini-3.8-flash②'
  // Confirm raw Unicode model ID really throws in standard Fetch Headers (reproducing original Chromium bug)
  assert.throws(()=>new Headers({'X-ForkLearn-Model':relayModel}),TypeError)

  const seenModels=[]
  const srv=createServer(
    async(engine,prompt,_key,_signal,_native,opts)=>{
      seenModels.push({engine,model:opts?.model,prompt})
      return {answer:'ok:'+opts?.model,thread:{engine,key:'t1',model:opts?.model}}
    },
    library({codex:[],claude:[],agy:[],workbuddy:[]}),
    undefined,
    {autoUpdateCheck:false}
  )
  await new Promise((ok,no)=>srv.on('error',no).listen(0,'127.0.0.1',ok))
  t.after(()=>srv.close())
  const base='http://127.0.0.1:'+srv.address().port

  // 1. /api/ask with URI-encoded non-ASCII model + X-ForkLearn-Model-Enc: uri
  const askRes=await fetch(base+'/api/ask',{
    method:'POST',
    headers:{
      origin:base,
      'content-type':'text/plain;charset=UTF-8',
      'X-ForkLearn-Agent':'codex',
      'X-ForkLearn-Model':encodeURIComponent(relayModel),
      'X-ForkLearn-Model-Enc':'uri',
      'X-ForkLearn-Effort':'medium'
    },
    body:'生成大纲'
  })
  assert.equal(askRes.status,200)
  const askJson=await askRes.json()
  assert.equal(askJson.answer,'ok:'+relayModel)
  assert.equal(seenModels[0].model,relayModel)

  // 2. /api/ask with percent-encoded UTF-8 even without explicit enc flag
  const askRes2=await fetch(base+'/api/ask',{
    method:'POST',
    headers:{
      origin:base,
      'content-type':'text/plain;charset=UTF-8',
      'X-ForkLearn-Agent':'codex',
      'X-ForkLearn-Model':encodeURIComponent(relayModel)
    },
    body:'再试一次'
  })
  assert.equal(askRes2.status,200)
  assert.equal(seenModels[1].model,relayModel)

  // 3. Invalid percent encoding & whitespace model still rejected with HTTP 400
  const badUri=await fetch(base+'/api/ask',{
    method:'POST',
    headers:{origin:base,'content-type':'text/plain','X-ForkLearn-Agent':'codex','X-ForkLearn-Model':'%E0%A4%A','X-ForkLearn-Model-Enc':'uri'},
    body:'问'
  })
  assert.equal(badUri.status,400)
  const badSpace=await fetch(base+'/api/ask',{
    method:'POST',
    headers:{origin:base,'content-type':'text/plain','X-ForkLearn-Agent':'codex','X-ForkLearn-Model':'bad model'},
    body:'问'
  })
  assert.equal(badSpace.status,400)

  // 4. /api/batch JSON body with Unicode relay model ID
  const batchRes=await fetch(base+'/api/batch',{
    method:'POST',
    headers:{origin:base,'content-type':'application/json','X-ForkLearn-Agent':'api'},
    body:JSON.stringify({items:[{id:'b1',agent:'codex',model:relayModel,effort:'medium',prompt:'批量讲一节'}]})
  })
  assert.equal(batchRes.status,200)
  const batchText=await batchRes.text()
  assert.match(batchText,/\[芥兰X\]Gemini-3\.8-flash②/)
  assert.equal(seenModels[2].model,relayModel)
})

test('Issue #8: web/app.js encodeModelHeader and call() distinguish network failure from header TypeError',()=>{
  const appSrc=fs.readFileSync(path.join(__dirname,'../web/app.js'),'utf8')
  assert.match(appSrc,/function encodeModelHeader\(model\)/)
  assert.match(appSrc,/'X-ForkLearn-Model-Enc':'uri'/)
  assert.match(appSrc,/本机请求参数异常：/)
})

test('Large relay model catalog (500+ models): credentials preserves beyond 300, deduplicates, and UI has searchable non-12-capped picker',async()=>{
  const many=Array.from({length:520},(_,i)=>`provider-${String(i).padStart(3,'0')}/model-${i}`)
  many.push('sn-deepseek-v4-1-flash-1214','sn-deepseek-v4-1-flash-1214')
  const fakeSend=async()=>new Response(JSON.stringify({data:many.map(id=>({id}))}),{status:200,headers:{'content-type':'application/json'}})

  const found=await discoverCredModels('openai',{base:'https://relay.example.com/v1',key:'sk-test'},fakeSend)
  assert.equal(found.length,521)
  assert.ok(found.includes('sn-deepseek-v4-1-flash-1214'))

  const saved=checkCred('openai',{key:'sk-test-key',base:'https://relay.example.com/v1',wireFormat:'chat',models:many})
  assert.equal(saved.models.length,521,'should not truncate at 300 and should deduplicate')
  assert.ok(saved.models.includes('sn-deepseek-v4-1-flash-1214'))

  const appSrc=fs.readFileSync(path.join(__dirname,'../web/app.js'),'utf8')
  assert.doesNotMatch(appSrc,/for\s*\(\s*const\s+mid\s+of\s+list\.slice\(0,\s*12\)\s*\)/,'should not hard-truncate pulled model chips to 12')
  assert.match(appSrc,/data-act=['"]api-model-search['"]|dataset\.act='api-model-search'/,'API Key form should provide model search box')
  assert.match(appSrc,/dataset\.act='menu-model-search'/,'composer model menu should provide search box for large model lists')
  assert.match(appSrc,/function filterModelItems\(/)
})
