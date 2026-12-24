'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {join}=require('node:path')
const {pathToFileURL}=require('node:url')

let M, L
test.before(async()=>{
  M=await import(pathToFileURL(join(__dirname,'../material.mjs')).href)
  L=await import(pathToFileURL(join(__dirname,'../study.mjs')).href)
})

test('classifyPdfPageVisuals 忽略跨页重复模板装饰矢量与无实质图块的纯文字高密度课件页',()=>{
  const codes={save:10,restore:11,transform:12,paintImageXObject:85,paintInlineImageXObject:86,constructPath:91,endPath:22,clip:28,eoClip:29}
  const viewBox=[0,0,1000,1000]
  // Slide master decorative swoosh curve repeated on all 6 slides (identical coords across pages)
  const masterCurve=new Float32Array([0,40,920, 2,200,960,400,910,600,950, 2,700,970,850,920,960,940])
  const masterOps=()=>({
    fnArray:[codes.constructPath],
    argsArray:[[20,[masterCurve],[40,910,960,970]]]
  })
  // Page 2 has an actual mid-page content bitmap diagram in addition to the repeated master swoosh
  const diagOps={
    fnArray:[...masterOps().fnArray,codes.save,codes.transform,codes.paintImageXObject,codes.restore],
    argsArray:[...masterOps().argsArray,[],[420,0,0,280,220,360],['real_diagram'],[]]
  }
  const pages=Array.from({length:6},(_,i)=>({
    text:('操作系统虚拟内存分页机制与地址变换过程详细说明段落。'.repeat(12))+' 第'+(i+1)+'页',
    title:'第'+(i+1)+'页',
    layout:{bodyLength:280}
  }))
  const visuals=[masterOps(),masterOps(),diagOps,masterOps(),masterOps(),masterOps()].map(o=>M.analyzePageVisuals(o,codes,viewBox))
  const textBoxes=pages.map(()=>[{x0:0.08,y0:0.16,x1:0.9,y1:0.22,text:'操作系统虚拟内存分页机制与地址变换过程详细说明',len:24}])
  M.classifyPdfPageVisuals(pages,visuals,textBoxes)

  for(const i of [0,1,3,4,5]){
    assert.equal(Boolean(pages[i].figure),false,`仅含跨页重复模板装饰曲线的纯文字页 P${i+1} 不应被误标为 figure`)
  }
  assert.equal(pages[2].figure,true,'含实质内容位图插图的页 P3 必须保留 figure=true')
  assert.ok((pages[2].figBoxes?.length||0)>=1,'P3 应检出实质 figBoxes')
})

test('assessPageVisionNeed 精准区分必要发图 vs 纯文字真题/装饰课件/已缓存图示复用',()=>{
  const visualDoc={id:'d1',name:'OS_2022真题.pdf',type:'往年题',ext:'pdf',visual:true}

  // 1) Pure clean-text digital exam page -> skip 1440px vision!
  const cleanExamPage={
    text:'一、单项选择题（每小题2分，共20分）\n1. 下列关于进程与线程的说法中，正确的是（ ）\nA. 线程是资源分配的基本单位 B. 进程是调度的基本单位 C. 同一进程内的线程共享地址空间 D. 线程切换必须切换页表\n2. 在采用二级页表的32位系统中，页大小为4KB，页表项占4B，则一级页目录占用多少空间？\n二、简答题\n3. 简述死锁产生的四个必要条件及银行家算法的核心思想。'
  }
  const r1=M.assessPageVisionNeed(visualDoc,cleanExamPage,{task:'exam',isExam:true})
  assert.equal(r1.need,false,'纯电子文字真题页不应强制发图')
  assert.equal(r1.reason,'clean_text_exam')

  // 2) Exam page with substantive figBoxes -> MUST send vision
  const figExamPage={
    text:'三、综合题（15分）\n计算下列电路的戴维南等效电路，求负载电阻 RL 获得的最大功率。'.repeat(3),
    figure:true,
    figBoxes:[{x0:0.18,y0:0.30,x1:0.78,y1:0.62,kind:'vector'}]
  }
  const r2=M.assessPageVisionNeed(visualDoc,figExamPage,{task:'exam',isExam:true})
  assert.equal(r2.need,true,'含 figBoxes 的真题页必须发图')
  assert.equal(r2.reason,'exam_figbox')

  // 3) Exam page with explicit figure cue ("如图所示") even without figBoxes -> MUST send vision
  const cueExamPage={
    text:'四、分析题（12分）\n某二级页表地址变换硬件结构如图所示，已知逻辑地址为 32 位，页大小为 4KB，请说明 TLB 命中与缺失时的访存次数，并写出对应有效访问时间公式。'
  }
  const r3=M.assessPageVisionNeed(visualDoc,cueExamPage,{task:'exam',isExam:true})
  assert.equal(r3.need,true,'含「如图所示」提示的真题页必须发图')
  assert.equal(r3.reason,'exam_fig_cue')

  // 4) Exam page with broken math / Symbol PUA glyphs -> MUST send vision
  const brokenMathPage={
    text:'五、计算题（10分）\n设随机变量 X 的概率密度为 f(x) = \uF0F2 x^2 dx，已知 \uF061 = 0.05，求期望 E(X) 与方差 D(X) 并给出详细推导过程。'.repeat(2)
  }
  assert.equal(M.hasBrokenMathOrFormulaRisk(brokenMathPage.text),true)
  const r4=M.assessPageVisionNeed(visualDoc,brokenMathPage,{task:'exam',isExam:true})
  assert.equal(r4.need,true,'含乱码/公式损耗风险的真题页必须发图')
  assert.equal(r4.formulaRisk,true)

  // 5) Scanned exam page -> MUST send vision
  const scanExamPage={text:'',scan:true}
  assert.equal(M.assessPageVisionNeed(visualDoc,scanExamPage,{task:'exam',isExam:true}).need,true)

  // 6) Slide lecture: dense text slide with legacy minor figure=true but no figBoxes -> skip!
  const slideDoc={id:'d2',name:'第4章.pdf',type:'课件',ext:'pdf',visual:true}
  const decoratedTextSlide={
    text:'虚拟内存的核心思想是按需调页：程序运行前不必全部装入主存，仅在访问到未驻留页时由缺页中断调入。局部性原理包括时间局部性与空间局部性，前者指刚访问的指令或数据近期还会再访问，后者指相邻地址单元大概率相继被访问。',
    figure:true,
    figArea:0.02
  }
  assert.equal(M.assessPageVisionNeed(slideDoc,decoratedTextSlide,{task:'teach',subject:'stem'}).need,false,'文字完整且无实质图块的装饰页不应发图')

  // 7) Sparse diagram slide (< 100 chars) -> MUST send vision
  const sparseDiagSlide={text:'图 4-1 TLB 硬件路径',figure:true}
  assert.equal(M.assessPageVisionNeed(slideDoc,sparseDiagSlide,{task:'teach',subject:'stem'}).need,true)

  // 8) Cached visualText reuse: once a diagram slide has been analyzed by vision, quiz/context/grade/teach reuse text instead of re-sending image!
  const cachedDiagSlide={
    text:'4.1 二级页表结构',
    figure:true,
    figBoxes:[{x0:0.15,y0:0.25,x1:0.85,y1:0.75,kind:'bitmap'}],
    visualText:'32位逻辑地址拆分为 p1(10位页目录) + p2(10位二级页表) + d(12位页内偏移)，外页表常驻4KB，未用二级页表按需分配。',
    visualTextSrc:'vision'
  }
  for(const task of ['quiz','context','teach','grade','variant','redo','cram']){
    const rc=M.assessPageVisionNeed(slideDoc,cachedDiagSlide,{task,subject:'stem'})
    assert.equal(rc.need,false,`${task} 命中已缓存 visualText 时不应重复发整页图`)
    assert.equal(rc.canUseVisualCache,true,`${task} 应标记 canUseVisualCache=true`)
  }
  // Explicit forceFresh ("看原图") still overrides cache
  assert.equal(M.assessPageVisionNeed(slideDoc,cachedDiagSlide,{task:'context',subject:'stem',forceFresh:true}).need,true)
})

test('图示转文字缓存：解析剥离 <<<FIGCACHE>>>、流式隐藏、回退提取与 KV 共享前缀字节恒定',()=>{
  const targets=[{doc:'d1',i:5},{doc:'d1',i:6}]
  const rawAnswer=[
    '### 1. 二级页表架构',
    '对照 [二级页表框图](#ref-6)，32位地址分为 10+10+12 三段，避免连续分配 4MB 页表。',
    '',
    '### 2. TLB 快表',
    '结合 [TLB 路径图](#ref-7)，命中直接拼接物理块号 f 与偏移 d，访存降至 1 次。',
    '<<<FIGCACHE',
    '图1: 32位二级页表地址划分图：p1(10位页目录)→p2(10位二级页表)→d(12位偏移)，页4KB，外页表常驻4KB。',
    '图2: TLB硬件查询框图：CPU输出逻辑页号p并行查相联存储器，命中直接得块号f；未命中查页表并回填。',
    'FIGCACHE>>>'
  ].join('\n')

  // Streaming preview hides both partial opening and full cache block
  assert.equal(L.stripVisualCacheForStream('正文内容\n<<<FIG').includes('<<<'),false,'流式尾部半截 <<<FIG 不应闪现给用户')
  assert.equal(L.stripVisualCacheForStream('正文内容\n<<<FIGCACHE\n图1: 测试中').includes('FIGCACHE'),false,'流式未闭合 FIGCACHE 不应显示给用户')

  // Parse & strip extracts both entries and leaves clean lecture prose
  const parsed=L.parseAndStripVisualCache(rawAnswer,targets)
  assert.equal(parsed.entries.length,2)
  assert.deepEqual(parsed.entries[0],{
    doc:'d1',i:5,source:'vision',
    text:'32位二级页表地址划分图：p1(10位页目录)→p2(10位二级页表)→d(12位偏移)，页4KB，外页表常驻4KB。'
  })
  assert.equal(parsed.entries[1].i,6)
  assert.equal(/FIGCACHE/.test(parsed.cleanedText),false,'剥离后的正文不得残留 FIGCACHE 标记')
  assert.match(parsed.cleanedText,/二级页表架构/)

  // validateLectureOutput also cleanly strips FIGCACHE blocks
  const val=L.validateLectureOutput(rawAnswer,{title:'二级页表与 TLB'},{depth:'score',pageSpan:2})
  assert.equal(val.ok,true)
  assert.equal(/FIGCACHE/.test(val.cleaned),false)

  // Fallback extraction when model omits <<<FIGCACHE>>>
  const fbMulti=L.extractFallbackVisualSummary(parsed.cleanedText,6,{isSinglePage:false})
  assert.ok(fbMulti.includes('二级页表框图')&&fbMulti.length>=24,'多页精讲缺 FIGCACHE 时应按 #ref-N 提取回退速记')
  const fbSingle=L.extractFallbackVisualSummary('这张图展示了二级页表的三级索引结构，高10位定位页目录项，中10位定位二级页表项，低12位为页内偏移。',0,{isSinglePage:true})
  assert.ok(fbSingle.length>=24,'单页提问缺 FIGCACHE 时应提取回退速记')

  // Format cached notes for trailing prompt block
  const formatted=L.formatCachedVisualNotes([{key:'d1:5',label:'[6] 《ch8.pdf》第6页',text:parsed.entries[0].text}])
  assert.match(formatted,/已缓存的页面原图内容速记/)
  assert.match(formatted,/p1\(10位页目录\)/)

  // KV prefix stability: setting `pg.visualText` MUST NOT alter `buildCanonicalStudyPrefix` output by a single byte!
  const study={
    docs:[{
      id:'d1',name:'ch8.pdf',type:'课件',ext:'pdf',visual:true,
      pages:[
        {text:'第1页 虚拟内存概述'},
        {text:'第2页 二级页表结构与 TLB',figure:true}
      ]
    }],
    sections:[{id:'s1',doc:'d1',start:0,end:1,title:'虚拟内存'}]
  }
  const pfxBefore=L.buildCanonicalStudyPrefix(study,{section:study.sections[0]}).text
  study.docs[0].pages[1].visualText=parsed.entries[0].text
  study.docs[0].pages[1].visualTextSrc='vision'
  const pfxAfter=L.buildCanonicalStudyPrefix(study,{section:study.sections[0]}).text
  assert.equal(pfxAfter,pfxBefore,'写入 pg.visualText 后共享资料前缀必须逐字节恒定，确保 KV 缓存零失效')
})

test('确定按钮防丢失加固：dialog 粘底弹性布局 + 异步 close 竞态守卫 + 弹窗 seq 隔离',()=>{
  const htmlSrc=fs.readFileSync(join(__dirname,'../web/index.html'),'utf8')
  assert.match(htmlSrc,/<button[^>]*type="submit"[^>]*id="ok"/,'#ok 按钮必须显式声明 type="submit"')

  const cssSrc=fs.readFileSync(join(__dirname,'../web/style.css'),'utf8')
  assert.match(cssSrc,/dialog\[open\]\{display:flex;flex-direction:column\}/,'打开态 dialog 必须采用弹性列布局固定底栏')
  assert.match(cssSrc,/\.dialogTitle,dialog footer\{flex:none\}/,'dialog 标题栏与底栏确定按钮不得被长表单挤出视口')
  assert.match(cssSrc,/#body\{[^}]*overflow-y:auto[^}]*min-height:0/,'dialog 正文区必须可独立滚动以保底栏常显')

  const appSrc=fs.readFileSync(join(__dirname,'../web/app.js'),'utf8')
  const closeFn=appSrc.slice(appSrc.indexOf('function onDialogClosed('),appSrc.indexOf("dialog?.addEventListener('close'"))
  assert.match(closeFn,/if\(dialog\.open\)\s*return/,'onDialogClosed 必须拦截前一个弹窗延迟派发的 close 事件，避免覆盖刚打开的新弹窗按钮')
  const updFn=appSrc.slice(appSrc.indexOf('function openUpdateModal('),appSrc.indexOf('async function runAutoUpdateCheck('))
  assert.match(updFn,/dialog\.dataset\.seq!==updateSeq/,'更新弹窗异步回调必须校验 modal seq 防止误隐藏其他弹窗的 #ok')

  const studySrc=fs.readFileSync(join(__dirname,'../web/study.js'),'utf8')
  assert.doesNotMatch(studySrc,/if\(isExamDoc&&docObj\.visual\)return true/,'真题整理不得再对纯文字电子 PDF 一刀切强发全页图')
  assert.match(studySrc,/dialog\.dataset\.seq!==importModalSeq/,'导入资料弹窗切换标签时必须校验 seq 防止误隐藏其他弹窗底栏')
})
