const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {pathToFileURL}=require('node:url')

const tmp=t=>{
  const dir=fs.mkdtempSync(join(tmpdir(),'forklearn-maturity-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  return dir
}

test('P0.1: 视觉探针升级为合法 32x32 RGB PNG，且 verifyVision 按 wireFormat 路由到 /chat/completions',async()=>{
  const {VISION_PROBE_PNG_B64}=require('../providers')
  const {credentials}=require('../credentials')
  const buf=Buffer.from(VISION_PROBE_PNG_B64,'base64')
  assert.deepEqual([...buf.subarray(0,8)],[137,80,78,71,13,10,26,10],'合法 PNG 文件头')
  assert.equal(buf.readUInt32BE(16),32,'宽度应为 32px（避免 1x1 被 DeepSeek 拒收）')
  assert.equal(buf.readUInt32BE(20),32,'高度应为 32px')

  let seenUrl=''
  const creds=credentials(null,async(url)=>{
    seenUrl=url
    return Response.json({choices:[{message:{content:'OK'}}]})
  })
  const out=await creds.verifyVision('openai',{
    key:'sk-test-ds',
    preset:'deepseek',
    base:'https://api.deepseek.com/v1',
    wireFormat:'chat',
    model:'deepseek-flash'
  })
  assert.equal(out.ok,true)
  assert.equal(seenUrl,'https://api.deepseek.com/v1/chat/completions')
})

test('P2.7: 进程内直连三协议引擎（Chat / Anthropic / Responses 自动降级、看图、熔断、多轮历史、脱敏与 Token 用量）',async t=>{
  const {runDirectLLM}=require('../direct-llm')
  const {createServer,runCLI}=require('../server')
  const {credentials}=require('../credentials')
  const enc=new TextEncoder()
  const mkSse=chunks=>new ReadableStream({
    start(ctl){
      for(const c of chunks) ctl.enqueue(enc.encode(c))
      ctl.close()
    }
  })

  // 1. Chat Completions streaming + inline <think> + multimodal image + exact usage + multi-turn history without lingering base64
  const seenBodies=[]
  const progEvents=[]
  const hist=new Map()
  const r1=await runDirectLLM({
    upstream:{key:'sk-secret-123456',base:'https://api.deepseek.com/v1',wireFormat:'chat',models:['deepseek-flash']},
    prompt:'请看图讲解',
    historyMap:hist,
    engine:'codex',
    model:'deepseek-flash',
    effort:'low',
    images:[{mimeType:'image/png',base64:'AAAA_IMG_DATA'}],
    onProgress:p=>progEvents.push(p),
    sendFetch:async(url,opt)=>{
      assert.equal(url,'https://api.deepseek.com/v1/chat/completions')
      seenBodies.push(JSON.parse(opt.body))
      return new Response(mkSse([
        'data: {"choices":[{"delta":{"reasoning_content":"先看坐标轴"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":"<think>再核对</think>这是完整讲解。"}}]}\n\n',
        'data: {"choices":[{"delta":{}}],"usage":{"prompt_tokens":1200,"completion_tokens":340,"prompt_cache_hit_tokens":800}}\n\n',
        'data: [DONE]\n\n'
      ]),{status:200,headers:{'Content-Type':'text/event-stream'}})
    }
  })
  assert.equal(r1.answer,'这是完整讲解。')
  assert.equal(r1.usage.input_tokens,1200)
  assert.equal(r1.usage.output_tokens,340)
  assert.equal(r1.usage.cached_tokens,800)
  assert.ok(progEvents.some(p=>p.phase==='thinking'))
  assert.ok(progEvents.some(p=>p.phase==='writing'&&p.delta))
  assert.ok(seenBodies[0].messages.some(m=>Array.isArray(m.content)&&m.content.some(c=>c.type==='image_url')))

  // Turn 2 on same thread keeps prior text turns but never retains base64 image payload
  const r2=await runDirectLLM({
    upstream:{key:'sk-secret-123456',base:'https://api.deepseek.com/v1',wireFormat:'chat',models:['deepseek-flash']},
    prompt:'再举个例子',
    threadKey:r1.thread.key,
    historyMap:hist,
    engine:'codex',
    model:'deepseek-flash',
    sendFetch:async(_url,opt)=>{
      seenBodies.push(JSON.parse(opt.body))
      return new Response(mkSse([
        'data: {"choices":[{"delta":{"content":"例子如下"}}]}\n\n',
        'data: {"choices":[{"delta":{}}],"usage":{"prompt_tokens":1400,"completion_tokens":100,"prompt_cache_hit_tokens":1000}}\n\n',
        'data: [DONE]\n\n'
      ]),{status:200,headers:{'Content-Type':'text/event-stream'}})
    }
  })
  assert.equal(r2.answer,'例子如下')
  assert.ok(JSON.stringify(seenBodies[1]).includes('这是完整讲解'))
  assert.ok(!JSON.stringify(seenBodies[1]).includes('AAAA_IMG_DATA'),'历史记忆不得滞留旧图 base64')

  // 2. Anthropic Messages + shared prefix cache_control + runaway-thinking circuit breaker fallback
  let anthCalls=0
  const longCourse='课程核心讲义内容。'.repeat(250)+'\n\n---\n\n【本节任务】精讲第 1 节'
  const rAnth=await runDirectLLM({
    upstream:{key:'sk-anth-999999',base:'https://relay.example.com',wireFormat:'anthropic',models:['claude-sonnet-4-5']},
    prompt:longCourse,
    effort:'low',
    lowThinkCharCap:40,
    retryBaseMs:10,
    sendFetch:async(url,opt)=>{
      assert.equal(url,'https://relay.example.com/v1/messages')
      anthCalls++
      const b=JSON.parse(opt.body)
      if(anthCalls===1) {
        assert.ok(b.messages[0].content[0].cache_control?.type==='ephemeral','长课程前缀自动打上 Anthropic 缓存断点')
        return new Response(mkSse([
          'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"'+'超长跑偏思考草稿'.repeat(12)+'"}}\n\n'
        ]),{status:200,headers:{'Content-Type':'text/event-stream'}})
      }
      assert.equal(b.thinking,undefined,'熔断兜底应关闭思考直出正文')
      return new Response(mkSse([
        'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":500,"cache_read_input_tokens":400,"output_tokens":0}}}\n\n',
        'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"熔断兜底正文"}}\n\n',
        'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":88}}\n\n'
      ]),{status:200,headers:{'Content-Type':'text/event-stream'}})
    }
  })
  assert.equal(rAnth.answer,'熔断兜底正文')
  assert.equal(anthCalls,2)
  assert.equal(rAnth.usage.cached_tokens,400)

  // 3. Responses 404 automatic fallback to /chat/completions + secret redaction on error
  const seenUrls=[]
  const rRespFb=await runDirectLLM({
    upstream:{key:'sk-secret-do-not-leak',base:'https://relay.example.org',wireFormat:'responses',models:['gpt-4o']},
    prompt:'你好',
    retryBaseMs:10,
    sendFetch:async(url)=>{
      seenUrls.push(url)
      if(url.endsWith('/responses')) return new Response('Not Found',{status:404})
      return new Response(mkSse([
        'data: {"choices":[{"delta":{"content":"降级成功"}}]}\n\n',
        'data: [DONE]\n\n'
      ]),{status:200,headers:{'Content-Type':'text/event-stream'}})
    }
  })
  assert.equal(rRespFb.answer,'降级成功')
  assert.deepEqual(seenUrls,['https://relay.example.org/v1/responses','https://relay.example.org/v1/chat/completions'])

  await assert.rejects(
    runDirectLLM({
      upstream:{key:'sk-secret-do-not-leak',base:'https://relay.example.org',wireFormat:'chat',models:['m1']},
      prompt:'hi',
      sendFetch:async()=>new Response('bad key sk-secret-do-not-leak',{status:401})
    }),
    err=>err.message.includes('401')&&!err.message.includes('sk-secret-do-not-leak')
  )

  // 4. End-to-end server.js routes auth='key' directly to runDirectLLM (both /api/ask stream and /api/batch) with ZERO CLI subprocess!
  const creds=credentials(null)
  creds.configure('openai',{key:'sk-srv-direct',preset:'deepseek',base:'https://api.deepseek.com/v1',wireFormat:'chat',models:['deepseek-flash']})
  const s=createServer(runCLI,undefined,undefined,{
    creds,
    batchCooldownMs:10,
    directFetch:async()=>new Response(mkSse([
      'data: {"choices":[{"delta":{"content":"直连服务端响应"}}]}\n\n',
      'data: {"choices":[{"delta":{}}],"usage":{"prompt_tokens":300,"completion_tokens":50,"prompt_cache_hit_tokens":200}}\n\n',
      'data: [DONE]\n\n'
    ]),{status:200,headers:{'Content-Type':'text/event-stream'}})
  })
  await new Promise((ok,no)=>s.on('error',no).listen(0,'127.0.0.1',ok))
  t.after(()=>s.close())
  const origin='http://127.0.0.1:'+s.address().port

  const askRes=await fetch(origin+'/api/ask',{
    method:'POST',
    headers:{origin,'Content-Type':'text/plain','X-ForkLearn-Agent':'codex','X-ForkLearn-Auth':'key','X-ForkLearn-Stream':'1'},
    body:'解释分页'
  })
  assert.equal(askRes.status,200)
  const askEvs=(await askRes.text()).trim().split('\n').map(l=>JSON.parse(l))
  const doneEv=askEvs.find(e=>e.type==='done')
  assert.equal(doneEv?.answer,'直连服务端响应')
  assert.equal(doneEv?.usage?.input_tokens,300)
  assert.equal(doneEv?.usage?.cached_tokens,200)

  const batchRes=await fetch(origin+'/api/batch',{
    method:'POST',
    headers:{origin,'Content-Type':'application/json','X-ForkLearn-Agent':'api'},
    body:JSON.stringify({items:[{id:'sec1',agent:'codex',auth:'key',model:'deepseek-flash',prompt:'精讲第 1 节'}]})
  })
  assert.equal(batchRes.status,200)
  const batchEvs=(await batchRes.text()).trim().split('\n').map(l=>JSON.parse(l))
  const bDone=batchEvs.find(e=>e.type==='done'&&e.id==='sec1')
  assert.equal(bDone?.answer,'直连服务端响应')
  assert.equal(bDone?.usage?.output_tokens,50)
})

test('P0.3: 内置 Office 转 PDF 引擎检测、强制内置转换缓存与严格 CSP 页面',async t=>{
  const {detectOfficeEngine,convertOfficeBufferToPdf}=require('../office-convert')
  const {canRenderBuiltin,buildOfficeRenderPageHtml}=require('../office-pdf')
  const dir=tmp(t)

  assert.equal(canRenderBuiltin('docx','win32'),true)
  assert.equal(canRenderBuiltin('pptx','darwin'),true)
  assert.equal(canRenderBuiltin('ppt','darwin'),false)

  const html=buildOfficeRenderPageHtml('tok-123','pptx')
  assert.ok(html.includes('/internal/office-render-script.js'))
  assert.ok(!/<script(?![^>]*src=)/i.test(html),'不得包含内联脚本以维持严格 CSP')

  const det=detectOfficeEngine(dir,{hasBuiltin:true})
  assert.equal(det.available,true)
  assert.equal(det.builtin,true)

  let renderCalls=0
  const fakePdf=Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')
  const first=await convertOfficeBufferToPdf(Buffer.from('PK\x03\x04dummy-docx-content'),'docx',{
    dataDir:dir,
    forceBuiltin:true,
    builtinRenderer:async(inPath,ext)=>{
      renderCalls++
      assert.equal(ext,'docx')
      assert.ok(fs.existsSync(inPath))
      return fakePdf
    }
  })
  assert.equal(first.engine,'builtin-electron')
  assert.equal(first.cached,false)
  assert.equal(renderCalls,1)

  const second=await convertOfficeBufferToPdf(Buffer.from('PK\x03\x04dummy-docx-content'),'docx',{
    dataDir:dir,
    forceBuiltin:true,
    builtinRenderer:async()=>{ renderCalls++; return fakePdf }
  })
  assert.equal(second.cached,true)
  assert.equal(renderCalls,1,'命中 SHA-256 磁盘缓存不再重复渲染')
})

test('P1.4: .forklearn 单文件课程包打包/解包/ID 防冲突重映射，以及服务端自动快照备份与脱敏诊断',async t=>{
  const archiveMod=await import(pathToFileURL(join(__dirname,'../archive.mjs')).href)
  const {saveBackupSnapshot,listBackupSnapshots,readBackupSnapshot,buildSanitizedDiagnostics}=require('../diagnostics')
  const {createServer}=require('../server')
  const dir=tmp(t)

  // 1. .forklearn archive round-trip with binary PDF payload + collision-safe ID remapping
  const root={
    id:'root-1',parent:null,title:'操作系统期末复习',source:'API Key',
    messages:[{id:'m-1',role:'assistant',text:'课程总览'}],
    study:{
      docs:[{id:'doc-1',name:'ch1.pdf',ext:'pdf',pages:[{text:'进程与线程'}]}],
      sections:[{id:'s-1',doc:'doc-1',start:0,end:0,title:'第一章'}],
      notes:[{id:'n-1',text:'重点',ref:{node:'child-1',mid:'m-2'}}],
      quizzes:[{id:'q-1',items:[{q:'题目',options:['A','B'],answer:'A',ref:{node:'child-1',mid:'m-2'}}]}]
    }
  }
  const child={
    id:'child-1',parent:'root-1',title:'第一章',source:'API Key',chapter:'s-1',
    anchor:{mid:'m-1',start:0,end:2,quote:'课程'},
    messages:[{id:'m-2',role:'assistant',text:'详细讲解'}]
  }
  const rawPdf=new Uint8Array([0x25,0x50,0x44,0x46,0x2d,0x31,0x2e,0x37,0x0a,0x41,0x42,0x43])
  const packed=archiveMod.packCourseArchive({
    root,
    groupNodes:[root,child],
    docFiles:[{docId:'doc-1',ext:'pdf',bytes:rawPdf}]
  })
  const unpacked=archiveMod.unpackCourseArchive(packed)
  assert.equal(unpacked.manifest.title,'操作系统期末复习')
  assert.equal(unpacked.nodes.length,2)
  assert.deepEqual([...unpacked.files.get('doc-1').bytes],[...rawPdf])

  let seq=0
  const remapped=archiveMod.remapArchiveNodes(unpacked.nodes,()=>'new-id-'+(++seq))
  const newRoot=remapped.find(n=>!n.parent)
  const newChild=remapped.find(n=>n.parent)
  assert.notEqual(newRoot.id,root.id)
  assert.equal(newChild.parent,newRoot.id)
  assert.equal(newChild.anchor.mid,newRoot.messages[0].id)
  assert.equal(newRoot.study.notes[0].ref.node,newChild.id)
  assert.equal(newRoot.study.notes[0].ref.mid,newChild.messages[0].id)
  assert.equal(newRoot.study.quizzes[0].items[0].ref.node,newChild.id)

  // 2. Auto-snapshot backup & sanitized diagnostics (never leaks keys, paths, or emails)
  fs.mkdirSync(join(dir,'logs'),{recursive:true})
  fs.writeFileSync(join(dir,'logs','requests.log'),
    '2026-12-21T00:00:00Z recv key=sk-secret9999999999 path=/Users/alice/docs email=alice@example.com auth=Bearer secretToken12345\n')
  const saved=saveBackupSnapshot(dir,{format:'forklearn/backup-v1',updated:Date.now(),nodes:[root,child]})
  assert.equal(saved.ok,true)
  const list=listBackupSnapshots(dir)
  assert.ok(list.length>=1)
  const restored=readBackupSnapshot(dir,saved.id)
  assert.equal(restored.nodes.length,2)

  const diag=buildSanitizedDiagnostics({dataDir:dir,appVersion:'0.4.0'})
  assert.ok(!diag.text.includes('sk-secret9999999999'))
  assert.ok(!diag.text.includes('/Users/alice'))
  assert.ok(!diag.text.includes('alice@example.com'))
  assert.ok(!diag.text.includes('secretToken12345'))

  // 3. HTTP endpoints /api/backup/* and /api/diagnostics
  const s=createServer(async()=>({answer:'ok'}),undefined,undefined,{backupDir:dir})
  await new Promise((ok,no)=>s.on('error',no).listen(0,'127.0.0.1',ok))
  t.after(()=>s.close())
  const origin='http://127.0.0.1:'+s.address().port
  const post=(p,b)=>fetch(origin+p,{method:'POST',headers:{origin,'X-ForkLearn-Agent':'api','Content-Type':'application/json'},body:b})
  assert.equal((await post('/api/backup/save',JSON.stringify({updated:Date.now(),nodes:[root]}))).status,200)
  const listRes=await (await post('/api/backup/list','')).json()
  assert.ok(listRes.backups.length>=1)
  const diagRes=await (await post('/api/diagnostics',JSON.stringify({theme:'dark',topicCount:1}))).json()
  assert.equal(diagRes.report.client.theme,'dark')
  assert.ok(!diagRes.text.includes('sk-secret'))
})

test('P2.8: vault.js AES-256-GCM + safeStorage 加密存储与旧明文密钥自动迁移销毁',async t=>{
  const {initDesktopVaultKey,createVaultStore}=require('../vault')
  const dir=tmp(t)

  // Mock Electron safeStorage
  const fakeSafeStorage={
    isEncryptionAvailable:()=>true,
    encryptString:s=>Buffer.from('ENC:'+s,'utf8'),
    decryptString:b=>{
      const str=b.toString('utf8')
      assert.ok(str.startsWith('ENC:'))
      return str.slice(4)
    }
  }
  const key1=await initDesktopVaultKey(fakeSafeStorage,dir)
  assert.match(key1,/^[a-f0-9]{64}$/)
  const key2=await initDesktopVaultKey(fakeSafeStorage,dir)
  assert.equal(key1,key2,'重读应稳定返回同一主密钥')

  // Seed a legacy plaintext keys-platform-keys.json file and verify automatic migration + plaintext deletion!
  const legacyFile=join(dir,'keys-platform-keys.json')
  fs.writeFileSync(legacyFile,JSON.stringify({openai:{key:'sk-migrate-me',preset:'deepseek'}}))
  const store=createVaultStore('platform-keys',dir,{masterKeyHex:key1})
  const loaded=store.load()
  assert.equal(loaded.openai.key,'sk-migrate-me')
  assert.equal(fs.existsSync(legacyFile),false,'迁移后旧明文密钥文件应被立即销毁')
  const encRaw=fs.readFileSync(join(dir,'vault-platform-keys.enc'),'utf8')
  assert.ok(encRaw.startsWith('fl-vault-v1:'))
  assert.ok(!encRaw.includes('sk-migrate-me'),'磁盘密文文件不得含明文密钥')

  // Clear deletes vault file cleanly
  store.save(null)
  assert.equal(store.load(),null)

  // Mock Electron 45+ async safeStorage returning { result, shouldReEncrypt }
  const dirAsync=tmp(t)
  let reEncCalls=0
  const asyncSafeStorage={
    isAsyncEncryptionAvailable:async()=>true,
    encryptStringAsync:async s=>{reEncCalls++;return Buffer.from('AENC:'+s,'utf8')},
    decryptStringAsync:async b=>{
      const str=b.toString('utf8')
      assert.ok(str.startsWith('AENC:'))
      return {result:str.slice(5),shouldReEncrypt:true}
    }
  }
  const a1=await initDesktopVaultKey(asyncSafeStorage,dirAsync)
  const a2=await initDesktopVaultKey(asyncSafeStorage,dirAsync)
  assert.equal(a1,a2,'Electron 45+ decryptStringAsync({result}) 重读应稳定返回同一主密钥')
  assert.equal(reEncCalls,2,'shouldReEncrypt=true 时自动触发密钥重加密')
})

test('Windows/macOS 桌面端版本化 Claude Code 与 Codex Desktop 自动探测',t=>{
  const {findVersionedClaude}=require('../agents')
  const {findWinCodexDesktop}=require('../codex')
  const dir=tmp(t)

  // Versioned Claude Desktop claude-code/<semver>/claude(.exe) picks highest semver
  const exe=process.platform==='win32'?'claude.exe':'claude'
  for(const ver of ['2.1.99','2.1.266','2.1.120']) {
    const d=join(dir,'claude-code',ver)
    fs.mkdirSync(d,{recursive:true})
    const f=join(d,exe)
    fs.writeFileSync(f,'stub',{mode:0o755})
    if(process.platform!=='win32') fs.chmodSync(f,0o755)
  }
  const picked=findVersionedClaude([join(dir,'claude-code')])
  assert.ok(picked&&picked.includes('2.1.266'),'应选出最新版本 2.1.266，实际：'+picked)

  // Windows Codex Desktop plugin-appserver binary discovery
  const fakeCodexHome=join(dir,'.codex')
  const pluginExe=join(fakeCodexHome,'plugins','.plugin-appserver','codex.exe')
  fs.mkdirSync(join(fakeCodexHome,'plugins','.plugin-appserver'),{recursive:true})
  fs.writeFileSync(pluginExe,'MZ')
  assert.equal(findWinCodexDesktop(fakeCodexHome,join(dir,'empty1'),join(dir,'empty2')),pluginExe)
})
