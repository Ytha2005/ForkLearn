'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {mkdtempSync,rmSync}=require('node:fs')
const {rm}=require('node:fs/promises')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {pathToFileURL}=require('node:url')
const crypto=require('node:crypto')

const tmp=t=>{
  const dir=mkdtempSync(join(tmpdir(),'fl-demo-edge-'))
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:12,retryDelay:80}))
  return dir
}

test('内置示范课 v3 完整性：真实计组 PDF、5 节大纲零缺页、#ref 链接、嵌套分支锚点、真题库 CPU 框图与考前速记',async()=>{
  const F=require('../web/core.js')
  const demoMod=require('../web/demo/study-demo.js')
  const studyMod=await import(pathToFileURL(join(__dirname,'../study.mjs')).href)

  // 1. Real bundled demo PDFs exist & valid %PDF- headers
  const slidesPath=join(__dirname,'../web/demo/comporg-slides.pdf')
  const examsPath=join(__dirname,'../web/demo/comporg-exam.pdf')
  for(const p of [slidesPath,examsPath]) {
    assert.ok(fs.existsSync(p),'示范 PDF 必须存在：'+p)
    const buf=fs.readFileSync(p)
    assert.equal(buf.subarray(0,5).toString('ascii'),'%PDF-','必须为合法 PDF 头')
    assert.ok(buf.length>20000,'PDF 内容不应为空')
  }

  // 2. Build full showcase tree
  let seq=0
  const nodes=demoMod.build({F,uid:()=>'demo-id-'+(++seq)})
  assert.ok(nodes.length>=11,'应包含根节点、已讲章节、多级分支与练习节点')
  const r=nodes[0]
  assert.equal(r.demo,true)
  assert.equal(r.demoVersion,3)
  assert.equal(r.title,'计算机组成原理')
  assert.ok(r.demoStartNodeId&&nodes.some(n=>n.id===r.demoStartNodeId),'默认落点应指向有效已讲核心章节')

  // 3. Docs & full slide coverage (0..9 with zero gaps or overlaps)
  const s=r.study
  assert.equal(s.docs.length,3)
  assert.equal(s.docs[0].pages.length,10)
  assert.equal(s.docs[2].pages.length,5)
  assert.equal(s.docs[0].demoUrl,'/demo/comporg-slides.pdf')
  assert.equal(s.docs[2].demoUrl,'/demo/comporg-exam.pdf')

  const covered=new Set()
  for(const sec of s.sections) {
    assert.equal(sec.doc,s.docs[0].id)
    for(let i=sec.start;i<=sec.end;i++) {
      assert.ok(!covered.has(i),'章节页码不应重叠：page '+i)
      covered.add(i)
    }
  }
  assert.equal(covered.size,10,'大纲必须完整覆盖全部 10 页课件')

  // 4. Taught chapters, #ref-N links, rich diagrams, zero old [1] citations
  const byId=new Map(nodes.map(n=>[n.id,n]))
  const chapNodes=nodes.filter(n=>n.chapter&&!n.quiz)
  assert.equal(chapNodes.length,5,'示范课应有 5 节章节节点（4 节已讲 + 1 节未讲供试讲）')
  const taughtChaps=chapNodes.filter(n=>n.messages.some(m=>m.role==='assistant'&&m.task==='teach'))
  assert.equal(taughtChaps.length,4,'应有 4 节已精讲章节')
  let diagCount=0
  for(const ch of taughtChaps) {
    const aMsg=ch.messages.find(m=>m.role==='assistant'&&m.task==='teach')
    assert.ok(aMsg&&aMsg.text.length>200,'已讲章节讲解内容应充实')
    assert.ok(!/\[\d+\](?!\()/.test(aMsg.text),'不应残留旧式 [1] 角标：'+ch.title)
    if(/\{\{(?:gantt|bitfield|visual):|```mermaid/.test(aMsg.text)) diagCount++
    for(const hit of aMsg.text.matchAll(/\[[^\]]+\]\(#ref-(\d+)\)/g)) {
      const idx=Number(hit[1])-1
      const ref=aMsg.refs?.[idx]
      assert.ok(ref,'#ref-'+hit[1]+' 必须有对应 refs 条目')
      const d=s.docs.find(x=>x.id===ref.doc)
      assert.ok(d&&d.pages[ref.i],'#ref 指向的文档与页码必须存在')
    }
  }
  assert.ok(diagCount>=4,'已讲章节应充分展示 Mermaid/甘特图/位域/视觉对比卡等内置引擎')

  // 5. Branching follow-up anchors + 2-level nesting + box-select pageAsk
  const anchored=nodes.filter(n=>n.anchor)
  assert.ok(anchored.length>=5,'应有丰富的划词追问分支')
  let nestedFound=false
  for(const b of anchored) {
    const p=byId.get(b.parent)
    assert.ok(p,'分支父节点必须存在')
    if(p.anchor) nestedFound=true
    const pMsg=p.messages.find(m=>m.id===b.anchor.mid)
    assert.ok(pMsg,'分支锚定消息必须存在')
    const vis=F.visible(pMsg)
    assert.equal(vis.slice(b.anchor.start,b.anchor.end),b.anchor.quote,'划词锚点坐标必须与父消息可见文本逐字对齐')
  }
  assert.ok(nestedFound,'示范课应包含两级嵌套追问分支以展示脉络树')
  assert.ok(nodes.some(n=>n.pageAsk&&n.pageAsk.doc===s.docs[2].id),'示范课应包含框选真题原图提问分支')

  // 6. Curated Past Exam Bank survives dedupe intact & Question 6 has real CPU datapath crop
  const bank=s.questionBank
  assert.equal(bank.items.length,6)
  const afterDedupe=studyMod.dedupeCuratedBankItems(bank.items,{dropUnmatchedStubs:true})
  assert.equal(afterDedupe.length,6,'6 道真题必须 100% 通过去重与残缺质检')
  const qCpu=bank.items.find(it=>it.stemFigs?.length)
  assert.ok(qCpu,'真题库应包含带原卷 CPU 框图的综合大题')
  const figInfo=studyMod.classifyBankFigure(qCpu,s.docs[2],s.docs[2].pages[4])
  assert.equal(figInfo.mode,'stem','CPU 设计题应正确识别并裁切展示原题配图')
  assert.ok(figInfo.stemFigs.length===1)

  // 7. Embedded ✦ 考前速记 + Notebook highlights + Quizzes + practiceNode link
  assert.ok(r.messages.some(m=>m.role==='assistant'&&m.task==='review'&&m.text.includes('必背')),'根节点应预置考前速记')
  assert.ok(s.notes.length>=5,'笔记本应预置重点卡片')
  assert.ok(s.quizzes.length>=2,'应预置单节自测与跨章综合模拟卷')
  const practiceNode=nodes.find(n=>n.quiz&&n.practice)
  assert.ok(practiceNode,'示范课应包含可打开的单节习题节点（使用 practice 而非 chapter）')
  assert.equal(practiceNode.practice,s.sections[1].id,'practiceNode.practice 应指向对应小节 ID')
  assert.equal(s.quizzes[0].node,practiceNode.id,'首套单节习题的 node 应绑定到 practiceNode.id')
  assert.equal(s.quizzes[0].sec,practiceNode.practice,'首套单节习题的 sec 应与 practiceNode.practice 一致')
})

test('服务端 /demo/* 静态路由安全放行示范 PDF/JS 并阻止路径穿越',async t=>{
  const {createServer}=require('../server')
  const s=createServer(async()=>({answer:'ok'}))
  await new Promise((ok,no)=>s.on('error',no).listen(0,'127.0.0.1',ok))
  t.after(()=>s.close())
  const base='http://127.0.0.1:'+s.address().port

  const pdfRes=await fetch(base+'/demo/comporg-slides.pdf')
  assert.equal(pdfRes.status,200)
  assert.match(pdfRes.headers.get('content-type')||'',/application\/pdf/)
  const pdfBuf=Buffer.from(await pdfRes.arrayBuffer())
  assert.equal(pdfBuf.subarray(0,5).toString('ascii'),'%PDF-')

  const examRes=await fetch(base+'/demo/comporg-exam.pdf')
  assert.equal(examRes.status,200)

  const jsRes=await fetch(base+'/demo/study-demo.js')
  assert.equal(jsRes.status,200)

  // Path traversal & non-allowlisted extensions must be 404
  for(const bad of ['/demo/../server.js','/demo/%2e%2e/server.js','/demo/secret.json']) {
    const r=await fetch(base+bad)
    assert.equal(r.status,404,'应拒绝非法路径：'+bad)
  }
})

test('direct-llm.js 边界韧性：流中 Abort、畸形 SSE 容错、503 自动重试与跨协议多模态不滞留',async()=>{
  const {runDirectLLM}=require('../direct-llm')
  const enc=new TextEncoder()

  // 1. Mid-stream abort settles cleanly
  const ac=new AbortController()
  let abortTriggered=false
  await assert.rejects(
    runDirectLLM({
      upstream:{key:'sk-test-abort',base:'https://api.example.com/v1',wireFormat:'chat'},
      prompt:'长问题',
      signal:ac.signal,
      sendFetch:async(_url,opt)=>{
        const stream=new ReadableStream({
          start(ctl){
            ctl.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"前半句"}}]}\n\n'))
            setTimeout(()=>{abortTriggered=true;ac.abort()},20)
            opt.signal?.addEventListener('abort',()=>{try{ctl.error(new Error('aborted'))}catch{}})
          }
        })
        return new Response(stream,{status:200,headers:{'Content-Type':'text/event-stream'}})
      }
    }),
    /停止|中止|abort/i
  )
  assert.equal(abortTriggered,true)

  // 2. Transient 503 auto-retry + malformed SSE frame resilience
  let tries=0
  const rRetry=await runDirectLLM({
    upstream:{key:'sk-test-retry',base:'https://api.example.com/v1',wireFormat:'chat'},
    prompt:'重试测试',
    retryBaseMs:5,
    sendFetch:async()=>{
      tries++
      if(tries===1) return new Response('service busy',{status:503})
      const stream=new ReadableStream({
        start(ctl){
          ctl.enqueue(enc.encode('data: {broken_json\n\n'))
          ctl.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"恢复成功"}}]}\n\n'))
          ctl.enqueue(enc.encode('data: [DONE]\n\n'))
          ctl.close()
        }
      })
      return new Response(stream,{status:200,headers:{'Content-Type':'text/event-stream'}})
    }
  })
  assert.equal(tries,2)
  assert.equal(rRetry.answer,'恢复成功')

  // 3. Responses wireFormat multimodal turn 1 -> turn 2 never retains base64
  const seen=[]
  const hist=new Map()
  const mkResp=txt=>new Response(new ReadableStream({
    start(ctl){
      ctl.enqueue(enc.encode(`data: {"type":"response.output_text.delta","delta":${JSON.stringify(txt)}}\n\n`))
      ctl.enqueue(enc.encode('data: {"type":"response.completed","response":{"usage":{"input_tokens":100,"output_tokens":20}}}\n\n'))
      ctl.close()
    }
  }),{status:200,headers:{'Content-Type':'text/event-stream'}})

  const t1=await runDirectLLM({
    upstream:{key:'sk-test-resp',base:'https://api.openai.com/v1',wireFormat:'responses'},
    prompt:'看这张图',
    images:[{mimeType:'image/png',base64:'B64_SECRET_IMG_PAYLOAD'}],
    historyMap:hist,
    sendFetch:async(_u,o)=>{seen.push(JSON.parse(o.body));return mkResp('图里是TLB')}
  })
  assert.equal(t1.answer,'图里是TLB')
  assert.ok(JSON.stringify(seen[0]).includes('B64_SECRET_IMG_PAYLOAD'))

  const t2=await runDirectLLM({
    upstream:{key:'sk-test-resp',base:'https://api.openai.com/v1',wireFormat:'responses'},
    prompt:'继续追问',
    threadKey:t1.thread.key,
    historyMap:hist,
    sendFetch:async(_u,o)=>{seen.push(JSON.parse(o.body));return mkResp('续答完成')}
  })
  assert.equal(t2.answer,'续答完成')
  assert.ok(!JSON.stringify(seen[1]).includes('B64_SECRET_IMG_PAYLOAD'),'Responses 第二轮不得滞留旧图 base64')
})

test('archive.mjs 损坏包拦截与二次导入 ID 完全隔离',async()=>{
  const archiveMod=await import(pathToFileURL(join(__dirname,'../archive.mjs')).href)

  assert.throws(()=>archiveMod.unpackCourseArchive(new Uint8Array([1,2,3,4,5])),/不是有效|损坏|格式|无效|zip|解压/i)

  const root={id:'r1',parent:null,title:'测试课',source:'API Key',messages:[{id:'m1',role:'assistant',text:'总览'}],study:{docs:[{id:'d1',name:'a.pdf',ext:'pdf',pages:[{text:'p1'}]}],sections:[{id:'s1',doc:'d1',start:0,end:0,title:'第一章'}],notes:[],quizzes:[]}}
  const child={id:'c1',parent:'r1',title:'第一章',source:'API Key',chapter:'s1',messages:[{id:'m2',role:'assistant',text:'讲解'}]}
  const packed=archiveMod.packCourseArchive({root,groupNodes:[root,child],docFiles:[{docId:'d1',ext:'pdf',bytes:new Uint8Array([0x25,0x50,0x44,0x46,0x2d])}]})

  let n1=0, n2=0
  const imp1=archiveMod.remapArchiveNodes(archiveMod.unpackCourseArchive(packed).nodes,()=>'impA-'+(++n1))
  const imp2=archiveMod.remapArchiveNodes(archiveMod.unpackCourseArchive(packed).nodes,()=>'impB-'+(++n2))
  const ids1=new Set(imp1.map(x=>x.id))
  for(const x of imp2) assert.ok(!ids1.has(x.id),'两次导入同一课程包不得产生任何节点 ID 冲突')
})

test('vault.js 损坏密文/损坏密钥自愈与 diagnostics.js 多平台路径脱敏',async t=>{
  const {initDesktopVaultKey,createVaultStore}=require('../vault')
  const {buildSanitizedDiagnostics,saveBackupSnapshot,listBackupSnapshots}=require('../diagnostics')
  const dir=tmp(t)

  // Corrupt vault.key recovers cleanly by issuing a fresh key
  fs.writeFileSync(join(dir,'vault.key'),'not-valid-cipher')
  const fakeSafe={
    isAsyncEncryptionAvailable:async()=>true,
    encryptStringAsync:async s=>Buffer.from('OK:'+s,'utf8'),
    decryptStringAsync:async b=>{
      const s=b.toString('utf8')
      if(!s.startsWith('OK:')) throw Error('decrypt failed')
      return {result:s.slice(3),shouldReEncrypt:false}
    }
  }
  const freshKey=await initDesktopVaultKey(fakeSafe,dir)
  assert.match(freshKey,/^[a-f0-9]{64}$/)
  assert.equal(await initDesktopVaultKey(fakeSafe,dir),freshKey)

  // Corrupt vault-default.enc returns null instead of crashing
  fs.writeFileSync(join(dir,'vault-default.enc'),'fl-vault-v1:bad:bad:bad')
  const store=createVaultStore('default',dir,{masterKeyHex:freshKey})
  assert.equal(store.load(),null)
  store.save({provider:'openai',key:'sk-good-123'})
  assert.equal(store.load().key,'sk-good-123')

  // Diagnostics strips Windows & macOS user paths, API keys, Bearer tokens, emails
  fs.mkdirSync(join(dir,'logs'),{recursive:true})
  fs.writeFileSync(join(dir,'logs','requests.log'),
    'win=C:\\Users\\SecretUser\\Desktop\\a.pdf mac=/Users/SecretMac/Docs/b.pdf key=sk-1234567890abcdef auth=Bearer tok_99887766 mail=test@uni.edu.cn\n')
  for(let i=0;i<6;i++) saveBackupSnapshot(dir,{format:'forklearn/backup-v1',updated:Date.now()+i*1000,nodes:[]})
  assert.ok(listBackupSnapshots(dir).length>=1)
  const diag=buildSanitizedDiagnostics({dataDir:dir,appVersion:'0.4.0'})
  for(const secret of ['SecretUser','SecretMac','sk-1234567890abcdef','tok_99887766','test@uni.edu.cn']) {
    assert.ok(!diag.text.includes(secret),'脱敏诊断不得泄露：'+secret)
  }
})

test('modal() 严格重置共享 #ok 按钮显隐与提交守卫，防止「导入资料」后全局弹窗确定键消失',()=>{
  const appSrc=fs.readFileSync(join(__dirname,'../web/app.js'),'utf8')
  const helperBlock=appSrc.slice(appSrc.indexOf('function ensureDialogFooter('),appSrc.indexOf('function copy('))
  assert.match(helperBlock,/okBtn\.hidden=!showOk/,'restoreFooterVisible 必须重置 #ok.hidden')
  assert.match(helperBlock,/okBtn\.disabled=false/,'restoreFooterVisible 必须重置 #ok.disabled')
  assert.match(helperBlock,/restoreFooterVisible\(foot,okBtn,cancelBtn,Boolean\(ok\)\)/,'modal() 必须通过 restoreFooterVisible 重置底栏')
  assert.match(helperBlock,/typeof submit!=='function'/,'无 submit 回调的弹窗回车不得抛错')
  assert.match(helperBlock,/restoreFooterVisible\(foot,okBtn,cancelBtn,true\)[\s\S]*addEventListener\('close',onDialogClosed\)/,'dialog 关闭后必须兜底恢复 #ok 可见')

  const studySrc=fs.readFileSync(join(__dirname,'../web/study.js'),'utf8')
  const syncBlock=studySrc.slice(studySrc.indexOf('const syncFooter=()=>{'),studySrc.indexOf('const drawTab=()=>{'))
  assert.match(syncBlock,/foot\.hidden=tab==='file'/,'导入本地文件标签页应整栏隐藏空白 footer 而非只留孤立取消键')
})

test('课件防白屏与渲染韧性：/pdf/iccs 路由、脱敏渲染诊断、共享 PDFWorker、显存回收、防死锁与 GPU 自愈',async t=>{
  const {createServer}=require('../server')
  const {buildSanitizedDiagnostics}=require('../diagnostics')
  const dir=tmp(t)

  // 1. /pdf/* static assets (worker, icc) served with long-lived cache & traversal blocked
  const s=createServer(async()=>({answer:'ok'}),undefined,undefined,{backupDir:dir})
  await new Promise((ok,no)=>s.on('error',no).listen(0,'127.0.0.1',ok))
  t.after(()=>s.close())
  const base='http://127.0.0.1:'+s.address().port
  const workerRes=await fetch(base+'/pdf/build/pdf.worker.min.mjs')
  assert.equal(workerRes.status,200)
  assert.match(workerRes.headers.get('content-type')||'',/text\/javascript/)
  assert.match(workerRes.headers.get('cache-control')||'',/public,\s*max-age=86400/)
  assert.ok((await workerRes.text()).length>50000,'pdf.worker.min.mjs 内容应完整')
  assert.equal((await fetch(base+'/pdf/build/../package.json')).status,404)
  const iccRes=await fetch(base+'/pdf/iccs/CGATS001Compat-v2-micro.icc')
  assert.equal(iccRes.status,200)
  assert.match(iccRes.headers.get('cache-control')||'',/public,\s*max-age=86400/)
  assert.ok((await iccRes.arrayBuffer()).byteLength>1000)
  assert.equal((await fetch(base+'/pdf/iccs/../package.json')).status,404)

  // 2. Sanitized render diagnostics preserves stats & strips sensitive paths/keys
  const diag=buildSanitizedDiagnostics({
    dataDir:dir,
    appVersion:'1.0.2',
    clientInfo:{
      theme:'light',
      topicCount:2,
      nodeCount:42,
      renderStats:{rasterCacheCount:12,rasterCacheMB:34.5,officeCacheCount:3,figureCacheCount:4,pdfPoolCount:2,fileBlobCacheMB:18.2,activeRasters:0,gpuResets:1},
      recentRenderErrors:[
        {ts:'2026-12-22T10:00:00.000Z',kind:'pdf-render-timeout',code:'err C:\\Users\\Alice\\secret.pdf sk-secret12345678',ext:'pdf'}
      ]
    }
  })
  assert.equal(diag.report.client.renderStats.rasterCacheCount,12)
  assert.equal(diag.report.client.renderStats.gpuResets,1)
  assert.equal(diag.report.client.recentRenderErrors.length,1)
  assert.ok(!diag.text.includes('Alice'),'渲染错误诊断不得泄露本机用户名')
  assert.ok(!diag.text.includes('sk-secret12345678'),'渲染错误诊断不得泄露密钥')

  // 3. Source invariants across web/study.js, office-convert.js, and desktop/main.js
  const studySrc=fs.readFileSync(join(__dirname,'../web/study.js'),'utf8')
  assert.match(studySrc,/getSharedPdfWorker/,'应复用单个共享 PDFWorker 避免多份 PDF 派生十余个 Worker 吃爆内存')
  assert.match(studySrc,/ensurePdfWorkerBlobUrl/,'应将 pdf.worker.min.mjs 预加载到内存 Blob URL 避免批量导入重复拉取')
  assert.match(studySrc,/installSafeFakeWorkerLoader/,'应接管 PDF.js _setupFakeWorkerGlobal 防止瞬时失败永久锁死假 Worker')
  assert.match(studySrc,/office-pdf-parse-fallback/,'Office 转 PDF 解析异常时必须自动回退纯 JS Office 解析器')
  assert.ok(!/parsePDF\([\s\S]{0,160}dedicatedWorker:\s*true/.test(studySrc),'parsePDF 不得为每个文件派生独立 Worker')
  assert.ok(!/await\s+pdfModule\b/.test(studySrc),'不得直接 await pdfModule，须统一走可重试的 loadPdfModule()')
  assert.match(studySrc,/willReadFrequently:true/,'rasterCache 离屏缓存应使用 CPU SkBitmap 避免占满 GPU 显存及丢上下文变白屏')
  assert.match(studySrc,/MAX_RASTER_CACHE_BYTES=88\*1024\*1024/,'rasterCache 应严格按字节上限淘汰并释放 canvas')
  assert.match(studySrc,/withRenderTimeout\(/,'PDF/PPTX 渲染必须有超时熔断防止 activeRasters 永久死锁')
  assert.match(studySrc,/inflight\.promote\?\.\(urgent\)/,'前台高优渲染命中低优排队任务时必须即时提权')
  assert.match(studySrc,/recycleOffscreenCanvases/,'连续阅读模式必须回收视口外远端 canvas 防止长教材 OOM')
  assert.match(studySrc,/ensureVisibleSlots/,'必须具备滚动/首帧可见槽位兜底扫描防止 IntersectionObserver 漏触发留白')
  assert.match(studySrc,/contextlost/,'活体 canvas 必须监听 contextlost 自动重建')
  assert.match(studySrc,/forklearn-gpu-reset/,'必须监听 GPU 进程重启事件自动重绘可见课件')
  assert.match(studySrc,/new Blob\(\[bytes\]/,'导入本地文件应固化为独立 Blob 防止 Windows 临时压缩包句柄失效')

  const ocSrc=fs.readFileSync(join(__dirname,'../office-convert.js'),'utf8')
  assert.match(ocSrc,/withWinComLock/,'Windows Office/WPS COM 转换必须按组串行防互相 Quit 杀进程')
  assert.match(ocSrc,/\$hadOpen/,'Windows COM 仅在无原有打开文档时才退出 Office 进程')

  const mainSrc=fs.readFileSync(join(__dirname,'../desktop/main.js'),'utf8')
  assert.match(mainSrc,/render-process-gone/,'Electron 主进程必须监听渲染进程崩溃并自动恢复')
  assert.match(mainSrc,/child-process-gone/,'Electron 主进程必须监听 GPU 进程重启并通知前端重绘课件')
})
