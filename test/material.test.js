const test=require('node:test')
const assert=require('node:assert/strict')
const M=require('../material.mjs')
function page(title,{width=1024,height=768,scale=1,bookmark='',banner=''}={}){
  const viewport={width:width*scale,height:height*scale,convertToViewportPoint:(x,y)=>[x,height*scale-y]}
  const item=(str,top,size)=>({str,transform:[size*scale,0,0,size*scale,50*scale,(height-top)*scale],hasEOL:true})
  return M.pdfPage([
    item('Text from a much longer paragraph with its own regular type size.',360,14),
    item('Lower caption',550,9),
    item('a spoken transcript',300,1),
    item(title,200,24),...(banner?[item(banner,30,32)]:[])
  ],viewport,bookmark)
}
test('无书签文档跨页过滤重复页眉，版面比例、字号缩放与正文顺序不影响标题',()=>{
  for(const opts of [{},{width:560,height:830,scale:.2},{width:1280,height:720,scale:5}]){
    const pages=M.organizePages(['Forces','Forces','Motion','Motion'].map(t=>page(t,{...opts,banner:'Science seminar'})))
    assert.deepEqual(pages.map(p=>p.section),['Forces','','Motion',''])
    assert.ok(pages.every(p=>p.text.includes('Lower caption')&&!p.text.includes('spoken transcript')))
    assert.equal(pages[0].slide,(opts.width||1024)>(opts.height||768))
  }
})
test('保留真实目录边界，自动书签与无书签路径都支持中英文编号',()=>{
  const pages=M.organizePages(['导论','','应用','',''].map((bookmark,i)=>page('Chapter '+(i+1)+' Fundamentals',{bookmark})))
  assert.deepEqual(pages.map(p=>p.section),['导论','','应用','',''])
  const deck=M.organizePages(['第一章 结构','导入','第二章 动力学','实验'].map((t,i)=>page(t,{bookmark:i%2?'Slide '+(i+1):''})))
  assert.deepEqual(deck.map(p=>p.section),['第一章 结构','','第二章 动力学',''])
  const en=M.organizePages(['Unit I Basics','Terms','Unit II Design','Cases'].map(t=>page(t)))
  assert.deepEqual(en.map(p=>p.section),['Unit I Basics','','Unit II Design',''])
})
test('纯小字文档不丢字，带页码的页面保留有意义的底注',()=>{
  const items=[{str:'0.25 mg',transform:[1,0,0,1,3,8]}]
  assert.deepEqual(M.visiblePDF(items),items)
  const lines=['5','数据来源：附录','α + β'].map(text=>({text,box:{y:990,height:8}}))
  assert.deepEqual(M.slideOCR(lines,1000,5),lines.slice(1))
})
test('图片在页面上的面积按绘制变换计算，与原始像素数无关',()=>{
  const codes={save:1,restore:2,transform:3,paintImageXObject:4}
  const ops={fnArray:[1,3,4,2,3,4],argsArray:[[],[10,0,0,10,0,0],['logo',4096,4096],[],[0,90,-70,0,0,0],['scan',120,80]]}
  assert.equal(M.imageCoverage(ops,codes,10000),.63)
})
test('长资料按预算均匀取样，含首尾、正文和真实页码，不重复页眉，不含文件路径',()=>{
  const pages=Array.from({length:900},(_,i)=>({title:'Shared course heading',text:'Shared course heading\nLesson '+i+' '+'示例'.repeat(180)}))
  for(const size of [3600,10000]){
    const digest=M.digest(pages,size)
    assert.ok(digest.text.length<=size)
    assert.ok(digest.text.startsWith('[1] Lesson 0'))
    assert.ok(digest.text.includes('[900] Lesson 899'))
    assert.ok(!digest.text.includes('Shared course heading'))
    assert.equal(new Set(digest.pages).size,digest.pages.length)
  }
  assert.equal(M.digest([{text:''}]).text,'')
})
test('解析章节只接受从第一页起且递增的范围，包含末页，拒绝越界和隐式遗漏',()=>{
  const sections=M.parsePlan('1｜Basics｜Read\n- 3 | Practice | Write',12)
  assert.deepEqual(sections.map(x=>[x.start,x.end]),[[0,1],[2,11]])
  assert.equal(sections[1].goal,'Write')
  for(const bad of ['','2｜Missing','1｜A\n1｜B','1｜A\n13｜B','1｜A\n解释文字','1｜A\n3｜B\n2｜C','1｜'])assert.throws(()=>M.parsePlan(bad,12))
})
test('重排仅在覆盖全部页时继承完成状态，保留重点，精确匹配复用章节编号',()=>{
  const old=[{doc:'d',id:'a',start:0,end:1,state:2,focus:'证明'},{doc:'d',id:'b',start:2,end:4,state:0,focus:'实验'},{doc:'other',start:0,end:4,state:3,focus:'其他'}]
  const before=JSON.stringify(old)
  const mapped=raw=>M.remapSections({id:'d'},old,M.parsePlan(raw,5))
  assert.equal(mapped('1｜A\n3｜B')[0].id,'a')
  assert.equal(mapped('1｜A\n2｜B')[0].state,2)
  assert.equal(mapped('1｜C')[0].state,1)
  assert.equal(mapped('1｜C')[0].focus,'证明、实验')
  assert.equal(JSON.stringify(old),before)
})
test('单行无标题正文不会按页拆分，模型摘要仍取到首尾内容',()=>{
  const viewport={width:1000,height:720,convertToViewportPoint:(x,y)=>[x,720-y]}
  const pages=M.organizePages(Array.from({length:6},(_,i)=>M.pdfPage([
    {str:'An ordinary paragraph on page '+(i+1),transform:[18,0,0,18,40,600]}
  ],viewport,'')))
  assert.equal(pages.filter(p=>p.section).length,1)
  assert.ok(M.assess({id:'d',pages},[{doc:'d'}]).reason)
  const digest=M.digest(pages)
  assert.deepEqual(digest.pages,[1,2,3,4,5,6])
  assert.ok(digest.text.includes('page 6'))
})
test('动态页码页脚跨页清理，不误删正文；未编号独立章节拆分而重复副标题不拆分',()=>{
  const pages=[
    {title:'Chapter 1 Intro',text:'Chapter 1 Intro\n1.1 Textbook ©2020 Edition\nFirst body sentence.'},
    {title:'Review',text:'Review\n1.2 Textbook ©2020 Edition\nMore chapter one details.'},
    {title:'Chapter 2 Methods',text:'Chapter 2 Methods\n1.3 Textbook ©2020 Edition\nSecond chapter body.'},
    {title:'Review',text:'Review\n1.4 Textbook ©2020 Edition\nSecond chapter review.'},
    {title:'Appendix',text:'Appendix\n1.5 Textbook ©2020 Edition\nExtra proofs and formulas.'},
    {title:'Appendix',text:'Appendix\n1.6 Textbook ©2020 Edition\nMore appendix content.'},
  ]
  const organized=M.organizePages(pages)
  assert.deepEqual(organized.map(p=>p.section),['Chapter 1 Intro','','Chapter 2 Methods','','Appendix',''])
  const cleaned=M.cleanPageLines(organized)
  assert.ok(cleaned.every(lines=>!lines.some(l=>l.includes('Textbook ©2020'))))
  assert.ok(cleaned[0].some(l=>l.includes('First body sentence')))
})
test('异常乱码文字层识别区分正常中英文与错误 OCR',()=>{
  assert.equal(M.isGarbledText('This chapter introduces reliable data transfer and congestion control in computer networks with clear examples and equations.'),false)
  assert.equal(M.isGarbledText('操作系统通过进程调度、虚拟内存与文件系统管理硬件资源，为应用程序提供抽象接口。'),false)
  assert.equal(M.isGarbledText('2.16 Se SRN @286 KEARNS FIA 842A ABMS M[x]e KRl-x]oN HERA Cope akaeag BALA BAS RAKS AMOR VAF RRR F AMOS BRL BMHARR EH UL ALTAFR HHAMMt MAAS'),true)
  assert.equal(M.isGarbledText('正常字符很少\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD\uFFFD'),true)
})
test('注水摘录把短页余额让给长页，单页长文覆盖首中尾',()=>{
  const mixed=[
    {title:'封面',text:'封面'},
    {title:'正文',text:'正文\n'+'核心推导公式与例题说明。'.repeat(60)},
    {title:'小结',text:'小结'},
  ]
  const dig=M.digest(mixed,600)
  assert.ok(dig.text.length<=600)
  assert.ok(dig.text.includes('[2] 正文')&&dig.text.length>450)
  const single=M.digest([{title:'长文',text:'开头定义。'+'中间推导内容。'.repeat(200)+'结尾结论。'}],400)
  assert.ok(single.text.includes('开头定义')&&single.text.includes('结尾结论'))
})
test('分批精读支持全页与超长结构模式、跨批续接、同页合并、公式竖线保护与截断检测',()=>{
  const pages=Array.from({length:40},(_,i)=>({title:'第'+(Math.floor(i/10)+1)+'章',section:i%10===0?'第'+(Math.floor(i/10)+1)+'章':'',text:'第'+(Math.floor(i/10)+1)+'章\n第'+(i+1)+'页内容：推导 |D_v|/|D| 与条件概率 P(A|B)。'}))
  const plan=M.planBatches(pages,{maxChars:4000,maxPages:15,maxBatches:10})
  assert.equal(plan.mode,'full')
  assert.equal(plan.batches[0].start,1)
  assert.equal(plan.batches.at(-1).end,40)
  // Structured mode on mega-book
  const big=Array.from({length:400},(_,i)=>({section:i%50===0?'Ch '+(i/50+1):'',text:'Ch '+(Math.floor(i/50)+1)+' page '+(i+1)+' '+'content '.repeat(120)}))
  const bigPlan=M.planBatches(big,{maxChars:8000,maxPages:16,maxBatches:8})
  assert.equal(bigPlan.mode,'structured')
  assert.ok(bigPlan.batches.length<=8&&bigPlan.batches.at(-1).end===400)
  // Full-width pipe protects ASCII math |D_v|/|D| and P(A|B); same-page subtopics merge in partial mode
  const b1=M.parsePlan(M.extractPlanLines('以下是大纲：\n1｜第1章基础｜掌握 P(A|B) 与 |D_v|/|D| 计算｜信息熵、|D|权重\n5｜例题A｜完成计算｜例题\n5｜例题B｜完成对比｜对比'),40,{startPage:1,endPage:10,partial:true})
  assert.equal(b1.length,2)
  assert.ok(b1[0].goal.includes('P(A|B)'))
  assert.ok(b1[1].title.includes('例题A')&&b1[1].title.includes('例题B'))
  // Cross-batch continuation merges smoothly
  const b2=M.parsePlan('续｜11｜例题B续｜补充复杂度｜复杂度\n15｜第2章｜学习新章｜核心算法',40,{startPage:11,endPage:20,partial:true})
  const merged=M.mergeBatchPlans([b1,b2],20)
  assert.equal(merged.length,3)
  assert.deepEqual(merged.map(s=>[s.start,s.end]),[[0,3],[4,13],[14,19]])
  assert.ok(merged[1].concepts.includes('复杂度'))
  // A missing goal can signal truncation, but a long section is valid.
  assert.equal(M.checkBatchCoverage('11｜第七章',M.parsePlan('11｜第七章',40,{startPage:11,endPage:25,partial:true}),11,25,pages).ok,false)
  assert.equal(M.checkBatchCoverage('11｜第七章｜完整目标｜术语',M.parsePlan('11｜第七章｜完整目标｜术语',40,{startPage:11,endPage:25,partial:true}),11,25,pages).ok,true)
})
test('页码内容核验与跨资料综合大纲解析',()=>{
  const pages=[
    {text:'信息熵与信息增益的定义公式'},
    {text:'增益率与C4.5启发式策略'},
    {text:'预剪枝与后剪枝对比分析'},
  ]
  const okCheck=M.verifyPlan(pages,M.parsePlan('1｜信息熵与信息增益｜掌握计算｜信息熵\n3｜预剪枝与后剪枝｜掌握剪枝｜预剪枝',3))
  assert.equal(okCheck.ok,true)
  const driftCheck=M.verifyPlan(pages,M.parsePlan('1｜预剪枝与后剪枝｜掌握剪枝｜预剪枝\n2｜增益率｜掌握增益率｜增益率',3))
  assert.equal(driftCheck.ok,false)
  assert.equal(driftCheck.warnings[0].kind,'drift')
  // Cross-lingual Chinese title over pure English page should not false-positive
  const enPages=[{text:'Chapter 1 Computer Networks and the Internet overview.'},{text:'TCP congestion control and AIMD.'}]
  assert.equal(M.verifyPlan(enPages,M.parsePlan('1｜前言与导论｜了解全书结构\n2｜拥塞控制｜掌握算法｜TCP',2)).ok,true)
  assert.equal(M.verifyPlan(enPages,M.parsePlan('1｜传输层｜掌握协议｜UDP\n2｜拥塞控制｜掌握算法｜TCP',2)).ok,false)
  const docs=[
    {id:'slides',name:'课件.pdf',type:'课件',pages},
    {id:'notes',name:'复习笔记.pdf',type:'笔记',pages:[{text:'重点：决策树剪枝'},{text:'重点：信息增益'}]},
  ]
  const topicText='D1｜1｜2｜划分属性选择｜掌握熵与增益率｜信息熵、增益率｜高频计算｜D2:p.2\nD1｜3｜3｜剪枝策略｜对比预剪枝后剪枝｜预剪枝、后剪枝｜简答重点｜D2:p.1, D2:p.99'
  const synth=M.parseTopicSynthesis(topicText,docs)
  assert.equal(synth.length,2)
  assert.deepEqual(synth[0].links,[{doc:'notes',start:1,end:1}])
  assert.deepEqual(synth[1].links,[{doc:'notes',start:0,end:0}])
  assert.throws(()=>M.parseTopicSynthesis('D1｜1｜9｜越界｜目标',docs))
})
test('学术教材排版：过滤目录引导点、LaTeX 顶栏页眉与正文字号编号习题，合并双行章标题',()=>{
  const viewport={width:612,height:792,convertToViewportPoint:(x,y)=>[x,792-y]}
  const item=(str,top,size)=>({str,transform:[size,0,0,size,72,792-top],hasEOL:true})
  const toc=M.pdfPage([
    item('Contents',120,20),
    item('1.1 Probability Spaces . . . . . . . . 3',180,12),
    item('1.2 Distributions . . . . . . . . . . 10',200,12),
    item('Body filler line to set normal font size across the page.',240,12),
  ],viewport,'')
  const ch1=M.pdfPage([
    item('Chapter 1',188,20.7),
    item('Measure Theory',240,24.8),
    item('1.1 Probability Spaces',424,14.3),
    item('A probability space consists of a sample space, sigma-field, and measure.',460,12),
  ],viewport,'')
  const body1=M.pdfPage([
    item('1.1. PROBABILITY SPACES 3',84,10),
    item('Example 1.1.2. Discrete probability spaces on countable sets.',120,12),
    item('Let Omega be countable and F be the power set of Omega.',140,12),
    item('Then any nonnegative sequence summing to one defines a measure.',160,12),
  ],viewport,'')
  const exPage=M.pdfPage([
    item('4 CHAPTER 1. MEASURE THEORY',84,10),
    item('1.1.1. Let Omega = R, F = all subsets of Omega with countable complement.',120,12),
    item('1.1.2. Show that the intersection of sigma-fields is a sigma-field.',150,12),
    item('Additional exercise hints and textbook discussion text here.',180,12),
  ],viewport,'')
  const sec12=M.pdfPage([
    item('1.1. PROBABILITY SPACES 9',84,10),
    item('1.2 Distributions',220,14.3),
    item('A real valued random variable induces a distribution function F(x).',260,12),
    item('Every right-continuous nondecreasing function with limits 0 and 1 arises this way.',290,12),
  ],viewport,'')
  const pages=M.organizePages([toc,ch1,body1,exPage,sec12])
  assert.deepEqual(pages.map(p=>p.section),['Contents','Chapter 1 Measure Theory','','','1.2 Distributions'])
  assert.ok(!pages[2].text.includes('PROBABILITY SPACES 3'))
  assert.ok(!pages[3].text.includes('CHAPTER 1. MEASURE THEORY'))
})
test('稀疏长文档单批精读、分层整合分组与 Token 估算',()=>{
  const sparse=Array.from({length:60},(_,i)=>({text:i%3===0?'第 '+(i+1)+' 页公式总结：边际替代率与均衡条件':''}))
  const plan=M.planBatches(sparse,{maxChars:16000,maxPages:16,maxBatches:14})
  assert.equal(plan.mode,'full')
  assert.equal(plan.batches.length,1)
  assert.equal(plan.batches[0].start,1)
  assert.equal(plan.batches[0].end,60)
  assert.equal(plan.batches[0].sampledPages.length,20)
  const smallDraft=Array.from({length:26},(_,i)=>({start:i*2,end:i*2+1,title:'节'+i,goal:'目标'}))
  assert.equal(M.planMergeGroups(smallDraft,24).length,1)
  const bigDraft=Array.from({length:48},(_,i)=>({start:i*5,end:i*5+4,title:'节'+i,goal:'目标'}))
  const groups=M.planMergeGroups(bigDraft,24)
  assert.equal(groups.length,2)
  assert.equal(groups[0].length+groups[1].length,48)
  const mp=M.mergePrompt('教材',240,groups[1],'',{startPage:121,endPage:240,groupLabel:'第 2/2 段'})
  assert.ok(mp.includes('第 121–240 页（第 2/2 段）')&&mp.includes('第一行起始页必须是 121'))
  assert.equal(M.estimateTokens(''),0)
  assert.ok(M.estimateTokens('信息熵与信息增益的计算推导')>5)
  assert.ok(M.estimateTokens('Doob maximal inequality and Lp convergence theorem')>8)
})

test('无目录、重复标题和跨页推导按语义分节，不预设节数',()=>{
  const draft=[{start:0,end:114,title:'连续推导'}]
  for(const grain of ['pass','score','deep']){
    for(const prompt of [M.batchPrompt('课件',{index:0,start:1,end:115,text:'定义与方法'},115,[],1,{grain}),M.mergePrompt('课件',115,draft,'',{grain})]){
      assert.match(prompt,/没有目录、标题重复/)
      assert.match(prompt,/不预设节数/)
      assert.doesNotMatch(prompt,/约 [0-9]+–[0-9]+ 个.*小节/)
    }
  }
})
test('分文件核对首尾缺页、交叉区间与完全漏读',()=>{
  const d={id:'a',pages:Array(9)}
  const s=[{doc:'a',start:1,end:3},{doc:'a',start:3,end:7}]
  assert.deepEqual(M.coverage(d,s),{gaps:[{start:0,end:0},{start:8,end:8}],overlaps:[{start:3,end:3}]})
  assert.deepEqual(M.coverage({...d,id:'b'},s).gaps,[{start:0,end:8}])
  assert.deepEqual(M.coverage(d,[{doc:'a',start:0,end:8}]),{gaps:[],overlaps:[]})
})

test('精读携带上一页末尾，跨批推导能继续同一节',()=>{
  const prompt=M.batchPrompt('无目录课件',{index:1,start:9,end:16,previous:'由等式两端同时平方',text:'得到如下结论'},16,[],2)
  assert.match(prompt,/由等式两端同时平方/)
  assert.match(prompt,/续｜/)
  const part=M.parsePlan('续｜9｜推导下半段｜得到结论',16,{partial:true,startPage:9})
  const result=M.mergeBatchPlans([M.parsePlan('1｜推导｜设未知量',8),part],16)
  assert.deepEqual(result.map(c=>[c.start,c.end]),[[0,15]])
})

test('中等长度紧凑课件默认单批通读，超长文档自动吸收末尾零头批次，大纲指导避免孤立单页小节',()=>{
  // 99-page slide deck with ~20K cleaned chars should fit in a single pass by default
  const compact=Array.from({length:99},(_,i)=>({title:'第2章',section:i%30===0?'2.'+(i/30+1)+' 节':'',text:'第'+(i+1)+'页：核心知识点与推导公式内容。'.repeat(11)}))
  const compactPlan=M.planBatches(compact)
  assert.equal(compactPlan.mode,'full')
  assert.equal(compactPlan.batches.length,1)
  assert.equal(compactPlan.batches[0].start,1)
  assert.equal(compactPlan.batches[0].end,99)
  assert.ok(compactPlan.totalChars>15000&&compactPlan.totalChars<=24000)
  // Longer doc with a tiny trailing tail (<32% budget) absorbs the tail into the previous batch
  const withTail=Array.from({length:52},(_,i)=>({section:i===25||i===49?'Ch '+i:'',text:i>=49?'第'+(i+1)+'页小结要点回顾':'第'+(i+1)+'页：正文推导过程与详细说明内容。'.repeat(15)}))
  const tailPlan=M.planBatches(withTail,{maxChars:8000,maxPages:30,maxBatches:14})
  assert.equal(tailPlan.batches.length,2)
  assert.equal(tailPlan.batches.at(-1).end,52)
  assert.match(M.sectionGuide('score'),/孤立单页小节/)
})

test('500 页长 PPT 默认单批整篇通读，跨资料水填充摘要不浪费短讲义预算且保留章节起始页',()=>{
  const ppt500=Array.from({length:500},(_,i)=>({
    title:'第'+(Math.floor(i/50)+1)+'章',
    section:i%50===0?'第'+(Math.floor(i/50)+1)+'章 核心专题':'',
    text:'第'+(i+1)+'页课件要点：公式推导与算法流程分析，结合典型例题讲解。'.repeat(5)
  }))
  const plan500=M.planBatches(ppt500)
  assert.equal(plan500.mode,'full')
  assert.equal(plan500.batches.length,1,'500 页常规 PPT 应单批通读无需切分')
  assert.equal(plan500.batches[0].start,1)
  assert.equal(plan500.batches[0].end,500)
  assert.ok(plan500.totalChars>75000&&plan500.totalChars<=110000)

  // Digest under tight budget must preserve all 10 section-boundary slides (1, 51, 101, ..., 451) + last slide 500
  const tightDig=M.digest(ppt500,6000)
  for(const secStart of [1,51,101,151,201,251,301,351,401,451,500]){
    assert.ok(tightDig.pages.includes(secStart),'应保留章节起始页与末页 '+secStart)
  }

  // Waterfill topicDigest: 500-page PPT + 1-page short Markdown summary
  const shortNote={id:'md1',name:'核心考点速记.md',type:'讲义',pages:[{title:'速记',text:'重点公式：贝叶斯定理与归结演绎推理。'}]}
  const spineDeck={id:'ppt500',name:'人工智能全册课件.pdf',type:'课件',pages:ppt500}
  const td=M.topicDigest([spineDeck,shortNote],[],80000)
  assert.ok(td.includes('[D1] 《人工智能全册课件.pdf》')&&td.includes('[D2] 《核心考点速记.md》'))
  assert.ok(td.length>55000,'短讲义未用完的预算应水填充分配给 500 页主干课件')
})

test('中文与阿拉伯数字章节自然排序、大章 :: 小节解析以及合并课件的大章自动归组',()=>{
  const unordered=[
    {id:'c3',name:'第三章 搜索算法.pdf'},
    {id:'c10',name:'第十章 前沿专题.pdf'},
    {id:'c2',name:'第二章 知识工程.pdf'},
    {id:'c6',name:'第六章 大模型基础.pdf'},
    {id:'c1',name:'第一章 绪论.pdf'},
    {id:'c4',name:'第四章 机器学习基础.pdf'},
    {id:'c5',name:'第五章 神经网络.pdf'}
  ]
  assert.deepEqual(M.sortDocsNaturally(unordered).map(d=>d.id),['c1','c2','c3','c4','c5','c6','c10'])

  // Explicit "章 :: 节" prefix in parsePlan & remapSections
  const explicitPlan=M.parsePlan('1｜第一章 绪论 :: 1.1 课程背景｜理解基本概念｜定义、历史\n6｜第二章 知识工程 :: 2.1 命题逻辑｜掌握真值表｜命题、联结词',12)
  assert.equal(explicitPlan[0].group,'第一章 绪论')
  assert.equal(explicitPlan[0].title,'1.1 课程背景')
  assert.equal(explicitPlan[1].group,'第二章 知识工程')
  assert.equal(explicitPlan[1].title,'2.1 命题逻辑')

  // Merged multi-chapter deck with a TOC overview slide on page 2 mentioning multiple chapters (must ignore TOC slide and detect real chapter starts!)
  const mergedPages=[
    {title:'课程封面',text:'课程总览'},
    {title:'全书目录',text:'第一章 绪论\n第二章 知识表示\n第三章 搜索求解'},
    {title:'第一章 绪论',text:'第一章 绪论\n1.1 基本定义'},
    {title:'1.2 发展阶段',text:'符号主义与连接主义'},
    {title:'第二章 知识表示',text:'第二章 知识表示\n2.1 一阶谓词逻辑'},
    {title:'2.2 产生式系统',text:'规则库与综合数据库'},
    {title:'第三章 搜索求解',text:'第三章 搜索求解\n3.1 盲目搜索与启发式搜索'}
  ]
  const rawSecs=[
    {title:'课程导学与基本定义',start:0,end:3,focus:''},
    {title:'一阶谓词逻辑与产生式',start:4,end:5,focus:''},
    {title:'启发式搜索算法',start:6,end:6,focus:''}
  ]
  const inferred=M.inferSectionGroups(mergedPages,rawSecs,'课程合集.pdf')
  assert.deepEqual(inferred.map(s=>s.group),['第一章 绪论','第二章 知识表示','第三章 搜索求解'])

  // Single-chapter deck must NOT get redundant group labels
  const singleChapPages=[
    {title:'第二章 知识工程',text:'第二章 知识工程'},
    {title:'2.1 命题逻辑',text:'命题与联结词'},
    {title:'2.2 谓词逻辑',text:'量词与辖域'}
  ]
  const singleSecs=[{title:'知识工程概述',start:0,end:0,focus:''},{title:'命题与谓词逻辑',start:1,end:2,focus:''}]
  const singleInferred=M.inferSectionGroups(singleChapPages,singleSecs,'第二章 知识工程.pdf')
  assert.equal(singleInferred.some(s=>s.group),false)
})

test('多部分课件自然排序不被「第一部分」抢跑，并支持按内容重排与合并跨文件大章',()=>{
  const messy=[
    {id:'d72',name:'7.2 数据表示与运算-第三部分.pdf'},
    {id:'c3p1',name:'Chapter3 存储器-第一部分.pdf'},
    {id:'c2',name:'Chapter2 指令系统.pdf'},
    {id:'c3p2',name:'Chapter3 存储器-第二部分.pdf'},
    {id:'c0',name:'Chapter0 引言.pdf'},
    {id:'c5p1',name:'Chapter5 数据表示与运算-第一部分.pdf'},
    {id:'c1',name:'Chapter1 计算机系统概论.pdf'},
    {id:'c5p2',name:'Chapter5 数据表示与运算-第二部分.pdf'}
  ]
  assert.deepEqual(M.sortDocsNaturally(messy).map(d=>d.id),['c0','c1','c2','c3p1','c3p2','c5p1','c5p2','d72'])

  // Content-based curriculum ordering merges chaotic filenames (e.g. "7.2 ..." or "lecture_a.pdf") into unified chapters
  const plans=[
    {doc:{id:'d72',name:'7.2 数据表示与运算-第三部分.pdf',pages:[{text:'第五章 浮点运算'}]},plan:[{id:'s5c',title:'IEEE 754 浮点运算',start:0,end:20}]},
    {doc:{id:'c2',name:'lecture_x.pdf',pages:[{text:'第二章 指令系统'}]},plan:[{id:'s2',title:'MIPS 指令格式与寻址',start:0,end:40}]},
    {doc:{id:'c5p1',name:'Chapter5 数据表示与运算-第一部分.pdf',pages:[{text:'第五章 数据表示'}]},plan:[{id:'s5a',title:'补码与定点数表示',start:0,end:25}]},
    {doc:{id:'c0',name:'intro.pdf',pages:[{text:'课程介绍与教学大纲'}]},plan:[{id:'s0',title:'课程导论与评分标准',start:0,end:10}]}
  ]
  const prompt=M.courseOrderPrompt('计算机组成',plans)
  assert.match(prompt,/正文内容、内部章号/)
  assert.match(prompt,/尊重教师原章序/)
  assert.match(prompt,/D1｜文件名：《7\.2 数据表示与运算-第三部分\.pdf》/)
  assert.equal(M.needsCourseReorder(plans),true,'含未标号与分册文件时需整理章序')
  assert.equal(M.needsCourseReorder([
    {doc:{name:'第1章 绪论.pptx'}},
    {doc:{name:'第2章 应用层.pptx'}},
    {doc:{name:'第3章 运输层.pptx'}},
    {doc:{name:'第5章 链路层.pptx'}}
  ]),false,'所有主干课件已有明确且唯一原章号时跳过重排，100% 尊重教师原章序')
  const ordered=M.applyCourseOrder([
    'D4｜第 0 章 课程导论',
    'D2｜第 2 章 指令系统',
    'D3｜第 5 章 数据表示与运算',
    'D1｜第 5 章 数据表示与运算'
  ].join('\n'),plans)
  assert.deepEqual(ordered.map(p=>p.doc.id),['c0','c2','c5p1','d72'])
  assert.equal(ordered[2].plan[0].group,'第 5 章 数据表示与运算')
  assert.equal(ordered[3].plan[0].group,'第 5 章 数据表示与运算')
})

test('课本目录提取（PDF 书签树优先 + 无书签本地标题兜底）与范围内分学科精选页',()=>{
  // 1. Preserved PDF bookmark tree is normalized with accurate end pages
  const bookWithToc={
    id:'tb1',
    pages:Array.from({length:40},(_,i)=>({text:`第 ${i+1} 页正文`})),
    toc:[
      {title:'第一章 绪论',level:1,start:0},
      {title:'1.1 基本概念',level:2,start:1},
      {title:'1.2 性能指标',level:2,start:6},
      {title:'第二章 存储器',level:1,start:15},
      {title:'2.1 Cache 映射',level:2,start:16}
    ]
  }
  const toc1=M.extractDocToc(bookWithToc)
  assert.equal(toc1.length,5)
  assert.equal(toc1[0].end,14,'第一章应覆盖到第二章前一页')
  assert.equal(toc1[1].end,5)
  assert.equal(toc1[3].end,39)

  // 2. Fallback local heading tree when PDF has no bookmarks
  const bookNoToc={
    id:'tb2',
    pages:[
      {title:'第 1 章 数值表示',text:'第 1 章 数值表示\n介绍机器数'},
      {title:'1.1 补码定义',text:'1.1 补码定义\n定理：补码定义与证明推导 [X]_补 = 2^n + X'},
      {title:'1.1 补码例题',text:'例 1.1 求 -5 的 8 位补码，逐步推导与公式计算'},
      {title:'目录杂项',text:'练习背景阅读材料，没有推导'},
      {title:'第 2 章 Cache 映射',text:'第 2 章 Cache 映射\n直接映射与组相联'},
      {title:'2.1 组相联映射',text:'2.1 组相联映射\n例 2.1 计算 64KB Cache 的 Tag 和 Index'}
    ]
  }
  const toc2=M.extractDocToc(bookNoToc)
  assert.ok(toc2.some(e=>e.level===1&&/第 1 章/.test(e.title)))
  assert.ok(toc2.some(e=>e.level===2&&/1\.1/.test(e.title)))

  // 3. scoreTextbookPagesForSection picks strictly inside aligned range & boosts derivations/examples
  const picks=M.scoreTextbookPagesForSection(bookNoToc,[{start:0,end:3}],'补码 推导 公式',{subject:'stem',maxPages:2,maxChars:4000})
  assert.equal(picks.length,2)
  assert.deepEqual(picks.map(p=>p.i),[1,2],'应优先挑出范围内含定理/推导/例题的页，不越界取到第 2 章')
})

test('PDF 图示检测突破 420 字门槛、识别并排多图与矢量图形，并自动过滤跨页重复母版 Logo',()=>{
  const codes={save:10,restore:11,transform:12,paintImageXObject:85,paintInlineImageXObject:86,paintImageXObjectRepeat:88,constructPath:91,moveTo:13,lineTo:14,curveTo:15,curveTo2:16,curveTo3:17,closePath:18,rectangle:19}
  const viewBox=[0,0,1000,1000]
  // Repeated top-right logo (150x100 = 1.5%..2% area) + repeated full slide background on 6 pages
  const logoOps=()=>({
    fnArray:[codes.save,codes.transform,codes.paintImageXObject,codes.restore],
    argsArray:[[],[200,0,0,200,780,780],['logo'],[]]
  })
  // Page 0: Sparse title slide with ONLY the repeated logo -> must NOT be falsely marked scan or figure!
  const p0={text:'第一章 导论',title:'第一章 导论',layout:{bodyLength:20}}
  // Page 1: High-text textbook page (800 chars > 420!) + 12% content bitmap diagram -> MUST be flagged figure!
  const p1={text:'这是教材正文推导说明。'.repeat(80),title:'1.1',layout:{bodyLength:800}}
  const ops1={
    fnArray:[...logoOps().fnArray,codes.save,codes.transform,codes.paintImageXObject,codes.restore],
    argsArray:[...logoOps().argsArray,[],[400,0,0,300,100,200],['fig1'],[]]
  }
  // Page 2: Two side-by-side 6% diagrams (each < 7.5%, total 12% >= 11%) -> MUST be flagged figure!
  const p2={text:'双图并排对比分析说明。'.repeat(30),title:'1.2',layout:{bodyLength:300}}
  const ops2={
    fnArray:[...logoOps().fnArray,codes.save,codes.transform,codes.paintImageXObject,codes.restore,codes.save,codes.transform,codes.paintImageXObject,codes.restore],
    argsArray:[...logoOps().argsArray,[],[300,0,0,200,50,300],['a'],[],[],[300,0,0,200,550,300],['b'],[]]
  }
  // Page 3: Pure vector diagram (pdfjs v5 constructPath with curves & diagonal arrows, ZERO bitmaps!)
  const p3={text:'TikZ 状态机与控制通路矢量图说明。'.repeat(40),title:'1.3',layout:{bodyLength:520}}
  // DrawOPS: 0=moveTo, 1=lineTo, 2=curveTo
  const vecBuf=new Float32Array([
    0,100,200, 2,150,350,250,350,300,200,
    2,350,450,450,450,500,200,
    2,550,550,650,550,700,200,
    2,700,200,500,600,100,600,
    1,300,400, 1,500,520, 1,680,320, 1,220,560
  ])
  const ops3={
    fnArray:[...logoOps().fnArray,codes.constructPath],
    argsArray:[...logoOps().argsArray,[20,[vecBuf],[100,200,700,600]]]
  }
  // Page 4 & 5: Pure text pages with ONLY the repeated logo + a simple horizontal divider rule -> NOT figure!
  const hrBuf=new Float32Array([0,50,500,1,950,500])
  const p4={text:'纯文字正文内容段落。'.repeat(60),title:'1.4',layout:{bodyLength:600}}
  const ops4={fnArray:[...logoOps().fnArray,codes.constructPath],argsArray:[...logoOps().argsArray,[20,[hrBuf],[50,500,950,500]]]}
  const p5={text:'纯文字正文内容段落。'.repeat(60),title:'1.5',layout:{bodyLength:600}}
  const ops5=logoOps()

  const pages=[p0,p1,p2,p3,p4,p5]
  const visuals=[logoOps(),ops1,ops2,ops3,ops4,ops5].map(o=>M.analyzePageVisuals(o,codes,viewBox))
  M.classifyPdfPageVisuals(pages,visuals)

  assert.equal(Boolean(p0.scan),false,'仅带跨页重复校徽的标题页不应被误标为扫描件')
  assert.equal(Boolean(p0.figure),false,'仅带跨页重复校徽的标题页不应被误标为图示页')
  assert.equal(p1.figure,true,'超过 420 字但含插图的页必须标为图示页')
  assert.equal(p2.figure,true,'并排双小图累计占面达标也必须标为图示页')
  assert.equal(p3.figure,true,'纯矢量曲线/箭头图形（如 Word 形状或 LaTeX TikZ）必须标为图示页')
  assert.equal(p3.vectorFigure,true)
  assert.equal(Boolean(p4.figure),false,'普通横分割线与重复校徽不应误标为图示页')
  assert.equal(Boolean(p5.figure),false)

  // Also detect compact 4% formula/diagram bitmap & 4-box pure rectangular CPU block diagrams (0 curves, 0 diagonals)
  const rectBox=(x,y,w,h)=>new Float32Array([0,x,y, 1,x+w,y, 1,x+w,y+h, 1,x,y+h, 4])
  const p6={text:'CPU 寄存器数据通路：PC→MAR→内存→MDR→IR'.repeat(12),title:'2.1',layout:{bodyLength:260}}
  const ops6={
    fnArray:[codes.constructPath,codes.constructPath,codes.constructPath,codes.constructPath],
    argsArray:[
      [20,[rectBox(100,200,120,80)],[100,200,220,280]],
      [20,[rectBox(300,200,120,80)],[300,200,420,280]],
      [20,[rectBox(500,200,120,80)],[500,200,620,280]],
      [20,[rectBox(700,200,120,80)],[700,200,820,280]]
    ]
  }
  const p7={text:'含较小公式截图的教材页。'.repeat(50),title:'2.2',layout:{bodyLength:600}}
  const ops7={fnArray:[codes.save,codes.transform,codes.paintImageXObject,codes.restore],argsArray:[[],[200,0,0,200,100,400],['smallfig'],[]]}
  const extraPages=[p6,p7]
  M.classifyPdfPageVisuals(extraPages,[ops6,ops7].map(o=>M.analyzePageVisuals(o,codes,viewBox)))
  assert.equal(p6.figure,true,'纯矩形框图（如 4 个寄存器框连线）必须被识别为矢量图示页')
  assert.equal(p7.figure,true,'占面 4% 的紧凑公式/图示页也必须被识别为图示页')
})

test('PDF 精确图块框选（排除裁剪路径、吸收图内短标注且拒绝吸收「解：」）与扫描件 8px 墨迹聚类',()=>{
  const codes={save:10,restore:11,transform:12,paintImageXObject:85,paintInlineImageXObject:86,constructPath:91,endPath:22,clip:28,eoClip:29}
  const viewBox=[0,0,1000,1000]
  const rectBox=(x,y,w,h)=>new Float32Array([0,x,y, 1,x+w,y, 1,x+w,y+h, 1,x,y+h, 4])
  // Page with: 1 invisible clip rect (must ignore!), 1 stem bitmap top-half, 1 answer vector diagram bottom-half
  const ops={
    fnArray:[codes.constructPath,codes.save,codes.transform,codes.paintImageXObject,codes.restore,codes.constructPath,codes.constructPath],
    argsArray:[
      [codes.clip,[rectBox(0,0,1000,1000)],[0,0,1000,1000]],
      [],[320,0,0,220,120,620],['stem_img'],[],
      [20,[rectBox(150,150,140,90)],[150,150,290,240]],
      [20,[rectBox(310,150,140,90)],[310,150,450,240]]
    ]
  }
  const vis=M.analyzePageVisuals(ops,codes,viewBox)
  const textBoxes=[
    {x0:0.12,y0:0.12,x1:0.20,y1:0.15,text:'PC',len:2}, // short diagram label just above stem bitmap (y0=0.16)
    {x0:0.10,y0:0.42,x1:0.35,y1:0.46,text:'解：先算有效地址再访存',len:11} // solution marker -> MUST NOT be absorbed!
  ]
  const pg={text:'5.3 下图所示CPU逻辑框图\n解：先算有效地址再访存',title:'5.3',layout:{bodyLength:80}}
  M.classifyPdfPageVisuals([pg],[vis],[textBoxes])
  assert.equal(pg.figure,true)
  assert.equal(pg.figBoxes.length,2,'应精确框出上下两个独立图块（F1=题干位图, F2=答案矢量图）')
  assert.ok(pg.figBoxes[0].y0<0.15,'F1 应向上吸收短标签 PC')
  assert.ok(pg.figBoxes[0].y1<0.42,'F1 不应把下方「解：…」吸收进题干图块')
  assert.ok(pg.figBoxes[1].y0>0.65,'F2 应准确定位在页面下半区')

  // Scanned 8px ink-grid clustering: prose text lines masked out, diagram ink block cleanly detected!
  const gw=100, gh=120
  const mask=new Uint8Array(gw*gh)
  // Paint prose text band at top (y=10..18, x=10..85)
  for(let y=10;y<=18;y++)for(let x=10;x<=85;x++)mask[y*gw+x]=1
  // Paint a circuit figure block at middle (y=40..75, x=20..65)
  for(let y=40;y<=75;y++)for(let x=20;x<=65;x++)if(y===40||y===75||x===20||x===65||y===57)mask[y*gw+x]=1
  const scanTextBoxes=[{x0:0.09,y0:0.08,x1:0.86,y1:0.16,text:'14. 求如图所示电路中的电流 I。'}]
  const inkBoxes=M.detectInkBoxesFromGrid(mask,gw,gh,scanTextBoxes)
  assert.equal(inkBoxes.length,1,'扫描件应扣掉文字行并精确框出中间的电路图块')
  assert.ok(inkBoxes[0].y0>=0.30&&inkBoxes[0].y1<=0.68,'扫描图块纵坐标应紧贴电路区域')
})

test('v6.3.3：CamScanner 等带水印扫描卷 100% 识别为扫描页，且图块检测排除页眉横幅、文字高亮底框、角落水印与整页框',()=>{
  const codes={save:10,restore:11,transform:12,paintImageXObject:85,paintInlineImageXObject:86,constructPath:91,endPath:22,clip:28,eoClip:29}
  const viewBox=[0,0,1000,1000]
  const fullScanOps={
    fnArray:[codes.save,codes.transform,codes.paintImageXObject,codes.restore],
    argsArray:[[],[980,0,0,980,10,10],['camscan_jpg'],[]]
  }
  // 1. 6-page CamScanner PDF: every page has a full-page JPEG at identical coords + "Scanned with CamScanner" watermark text!
  const camPages=Array.from({length:6},(_,i)=>({
    text:i%2===0?'Scanned with CamScanner':'CS 扫描全能王',
    title:i===2?'Scanned with CamScanner':'',
    scan:false,
    layout:{bodyLength:i===2?0:23}
  }))
  const camVis=camPages.map(()=>M.analyzePageVisuals(fullScanOps,codes,viewBox))
  M.classifyPdfPageVisuals(camPages,camVis)
  for(let i=0;i<6;i++){
    assert.equal(camPages[i].scan,true,`CamScanner 第 ${i+1} 页必须被识别为扫描页（不得因水印字数>=15且跨页同框被当成重复模板丢弃！）`)
    assert.equal(camPages[i].text,'','扫描软件水印文字应被彻底清洗，不污染页面正文')
  }

  // 2. clusterFigureBoxes rejects: (a) top slide header banner, (b) bottom-right corner scanner watermark logo,
  //    (c) plain rectangular text-highlight shading behind multi-line prose, (d) near-full-page outer border frame;
  //    while KEEPING (e) genuine mid-page physics/circuit diagram!
  const proseTBoxes=[
    {x0:0.10,y0:0.25,x1:0.88,y1:0.29,text:'三、简答题（本大题共 4 小题，每小题 6 分，共 24 分）',len:26},
    {x0:0.10,y0:0.32,x1:0.85,y1:0.36,text:'1. 简述中断响应过程中硬件中断隐指令自动完成的三项操作。',len:27},
    {x0:0.10,y0:0.39,x1:0.84,y1:0.43,text:'2. 简述微程序控制器与硬布线控制器在执行速度与灵活性上的差异。',len:29}
  ]
  const boxes=M.clusterFigureBoxes(
    [
      {x0:0.02,y0:0.02,x1:0.98,y1:0.13,kind:'bitmap'}, // (a) slide header banner -> REJECT
      {x0:0.74,y0:0.90,x1:0.96,y1:0.97,kind:'bitmap'}, // (b) bottom-right CamScanner watermark badge -> REJECT
      {x0:0.22,y0:0.54,x1:0.76,y1:0.78,kind:'bitmap'}  // (e) real physics/circuit figure -> KEEP!
    ],
    [
      {x0:0.08,y0:0.23,x1:0.91,y1:0.46,curves:0,diags:0}, // (c) shaded highlight rect behind prose (fill+stroke) -> REJECT
      {x0:0.08,y0:0.23,x1:0.91,y1:0.46,curves:0,diags:0},
      {x0:0.03,y0:0.04,x1:0.97,y1:0.95,curves:0,diags:0}, // (d) near-full-page exam border frame -> REJECT
      {x0:0.03,y0:0.04,x1:0.97,y1:0.95,curves:0,diags:0}
    ],
    [],
    proseTBoxes
  )
  assert.equal(boxes.length,1,'应剔除页眉横幅、右下角水印 logo、简答题文字高亮框与整页外框，仅保留真实的中间示意图！')
  assert.ok(boxes[0].y0>0.50&&boxes[0].y1<0.82,`唯一保留的图块应为中间示意图，实际=${JSON.stringify(boxes[0])}`)

  // 3. Scanned page with outer border frame around the whole page STILL extracts the inner physics diagram!
  const gw=100, gh=120
  const framedMask=new Uint8Array(gw*gh)
  // Outer exam frame at x=6..93, y=6..113
  for(let x=6;x<=93;x++){framedMask[6*gw+x]=1;framedMask[113*gw+x]=1}
  for(let y=6;y<=113;y++){framedMask[y*gw+6]=1;framedMask[y*gw+93]=1}
  // Inner physics pulley diagram at x=30..62, y=45..76
  for(let y=45;y<=76;y++)for(let x=30;x<=62;x++)if(y===45||y===76||x===30||x===62||x===y-10)framedMask[y*gw+x]=1
  // Bottom-right scanner watermark at x=76..90, y=106..111
  for(let y=106;y<=111;y++)for(let x=76;x<=90;x++)framedMask[y*gw+x]=1
  const framedBoxes=M.detectInkBoxesFromGrid(framedMask,gw,gh,[{x0:0.75,y0:0.88,x1:0.92,y1:0.94,text:'Scanned with CamScanner'}])
  assert.equal(framedBoxes.length,1,'带整页外框线和右下角水印的扫描物理卷应剥离外框与水印，精准框出内部物理示意图！')
  assert.ok(framedBoxes[0].x0>0.24&&framedBoxes[0].x1<0.68&&framedBoxes[0].y0>0.34&&framedBoxes[0].y1<0.68)
})

test('v6.3.5：无 OCR 扫描卷行带抑制防整页粘连、OCR 短标签非多米诺吸收、MathType 碎公式标题过滤与多主干重叠小节归并',()=>{
  // 1. Pre-OCR scanned exam (`textBoxes = []`): alternating 2-row high-transition text strips + 2D waveform figure on the right
  const gw=120, gh=160
  const scanMask=new Uint8Array(gw*gh)
  for(const rowBase of [18,30,42,54,66,95,107]){
    for(let dy=0;dy<2;dy++){
      for(let x=10;x<=72;x++){
        if(x%3!==0)scanMask[(rowBase+dy)*gw+x]=1
      }
    }
  }
  // Right-side 2D waveform diagram at x=80..108, y=18..46 (vertical y-axis + triangle/square pulse + t-axis)
  for(let y=18;y<=46;y++)scanMask[y*gw+82]=1
  for(let x=80;x<=108;x++)scanMask[44*gw+x]=1
  for(let y=24;y<=44;y++){scanMask[y*gw+88]=1;scanMask[y*gw+100]=1}
  for(let x=88;x<=100;x++)scanMask[24*gw+x]=1
  const preOcrBoxes=M.detectInkBoxesFromGrid(scanMask,gw,gh,[])
  assert.equal(preOcrBoxes.length,1,'无 OCR 扫描卷也应抑制横向文字行带并单独裁出右侧波形图块，不得粘连成整页')
  assert.ok(preOcrBoxes[0].x0>=0.62&&preOcrBoxes[0].y1<=0.35,`图块应紧贴右上波形区，实际=${JSON.stringify(preOcrBoxes[0])}`)

  // 2. Non-domino OCR label absorption: adjacent MCQ options A.45 / B.80 / C.76 / D.114 must NOT chain-expand figure box leftward!
  const dominoTest=M.clusterFigureBoxes(
    [{x0:0.75,y0:0.20,x1:0.90,y1:0.30,kind:'ink'}],
    [],[],
    [
      {x0:0.77,y0:0.305,x1:0.82,y1:0.325,text:'图1',len:2},
      {x0:0.60,y0:0.21,x1:0.735,y1:0.24,text:'D.114',len:5},
      {x0:0.46,y0:0.21,x1:0.585,y1:0.24,text:'C.76',len:4},
      {x0:0.32,y0:0.21,x1:0.445,y1:0.24,text:'B.80',len:4},
      {x0:0.18,y0:0.21,x1:0.305,y1:0.24,text:'A.45',len:4}
    ]
  )
  assert.equal(dominoTest.length,1)
  assert.ok(dominoTest[0].x0>=0.72,`图块不得沿选择题选项多米诺扩张到左半页，实际 x0=${dominoTest[0].x0}`)
  assert.ok(dominoTest[0].y1>=0.32,'图块应正常吸收正下方的「图1」图注')

  // 3. MathType scattered glyph lines rejected from `pdfPage` title
  const vp={width:800,height:600,convertToViewportPoint:(x,y)=>[x,600-y]}
  const brokenPage=M.pdfPage([
    {str:'( ) ( ) t f 1-',transform:[24,0,0,24,60,520],width:180,hasEOL:true},
    {str:'2.3 连续信号的波形变换',transform:[20,0,0,20,60,460],width:240,hasEOL:true},
    {str:'平移、翻转与尺度变换的组合顺序。',transform:[14,0,0,14,60,400],width:320,hasEOL:true},
    {str:'先平移后展缩与先展缩后平移的比较。',transform:[14,0,0,14,60,360],width:320,hasEOL:true}
  ],vp,'')
  assert.equal(brokenPage.title,'2.3 连续信号的波形变换','碎裂的 MathType 公式字符行不得抢占真实小节标题')

  // 4. Multi-spine overlapping sections merged into primary.links
  const mergedSecs=M.mergeOverlappingSpineSections([
    {id:'s1',doc:'slides',group:'第 5 章 传输层',title:'5.2 UDP 协议首部格式与校验和',concepts:'UDP首部、伪首部、校验和',start:10,end:18,links:[]},
    {id:'s2',doc:'slides',group:'第 5 章 传输层',title:'5.3 TCP 三次握手连接建立',concepts:'SYN、ACK、三次握手',start:19,end:30,links:[]},
    {id:'n1',doc:'notes',group:'第 5 章 传输层',title:'UDP 协议格式与伪首部校验和',concepts:'UDP首部、校验和计算',start:2,end:4,links:[]}
  ])
  assert.equal(mergedSecs.length,2,'不同主干中高度重合的小节应自动归并，避免重复排节')
  assert.deepEqual(mergedSecs[0].links,[{doc:'notes',start:2,end:4}])
})

test('v6.4：扫描卷空白谷值递归切分（左半手写解答 vs 右半印刷系统框图、上半题干图 vs 下半手写答案图完全分离）',()=>{
  const gw=120, gh=160
  const mask=new Uint8Array(gw*gh)
  // Left cursive handwritten math block (unrecognized by OCR) at x=12..50, y=50..82
  for(let y=50;y<=82;y+=3){
    for(let x=12;x<=50;x++)if((x+y)%2===0)mask[y*gw+x]=1
  }
  for(let y=52;y<=80;y++)mask[y*gw+24]=1 // vertical integral/brace stroke giving 2D density
  // Clean 4-column whitespace valley at x=51..56, except one stray 1-cell smudge bridge at y=66 (colCnt <= 1!)
  for(let x=51;x<=56;x++)mask[66*gw+x]=1
  // Right printed LTI feedback system block diagram at x=57..106, y=48..80
  for(let y=48;y<=80;y++){mask[y*gw+58]=1;mask[y*gw+105]=1}
  for(let x=58;x<=105;x++){mask[48*gw+x]=1;mask[80*gw+x]=1;mask[64*gw+x]=1}
  for(let y=55;y<=73;y++){mask[y*gw+74]=1;mask[y*gw+90]=1}

  const boxes=M.detectInkBoxesFromGrid(mask,gw,gh,[])
  assert.equal(boxes.length,1,`左右粘连的手写推导与印刷框图应沿中间空白谷值切开并自动剔除左侧手写字块，实际=${JSON.stringify(boxes)}`)
  assert.ok(boxes[0].x0>=0.46,'右侧印刷系统框图块不得把左侧手写「解：…」裹入同一框')

  // Also verify two side-by-side printed subfigures (图(a) | 图(b)) bridged by a 1-cell scan smudge split into 2 clean boxes!
  const dualMask=new Uint8Array(gw*gh)
  for(let y=48;y<=82;y++){dualMask[y*gw+14]=1;dualMask[y*gw+50]=1;dualMask[y*gw+60]=1;dualMask[y*gw+102]=1}
  for(let x=14;x<=50;x++){dualMask[48*gw+x]=1;dualMask[82*gw+x]=1;dualMask[65*gw+x]=1}
  for(let x=60;x<=102;x++){dualMask[48*gw+x]=1;dualMask[82*gw+x]=1;dualMask[65*gw+x]=1}
  for(let x=51;x<=59;x++)dualMask[65*gw+x]=1 // 1-pixel smudge bridge across valley
  const dualBoxes=M.detectInkBoxesFromGrid(dualMask,gw,gh,[])
  assert.equal(dualBoxes.length,2,`并排双子图被扫描噪点桥接时应沿空白谷值拆为 2 个独立图块，实际=${JSON.stringify(dualBoxes)}`)
})

test('v7.8: 高公式密度电子课件防误判扫描件 + 裸数字文件名不冒充独立章号',()=>{
  // 1. Digital math PPT PDF with a repeated full-slide template background (ratio 0.96) & short MathType slides
  const pptPages=Array.from({length:10},(_,i)=>({
    text:i%2===0?'§2.4 随机变量函数的分布：求 Y=g(X) 的密度函数 f_Y(y)':'定理 2.4.1 设 X 具有密度函数 f_X(x)，y=g(x) 严格单调可导，反函数为 x=h(y)，则 f_Y(y)=f_X(h(y))|h\'(y)|，例题与推导见下页。'
  }))
  const pptVisuals=Array.from({length:10},()=>({
    maxImage:0.96,
    images:[{ratio:0.96,key:'0,0,24,24',nx0:0,ny0:0,nx1:1,ny1:1,x0:0,y0:0,x1:1,y1:1}],
    vectorCurves:0,diagonalSegments:0,vectorBoxes:0,vectorPaths:0,vectorItems:[],wireItems:[]
  }))
  M.classifyPdfPageVisuals(pptPages,pptVisuals)
  assert.equal(pptPages.filter(p=>p.scan).length,0,'电子数学 PPT 带公共模板底图时，所有含数字文本页绝不得被误判为 scan')

  // Real scanned PDF (zero text layer on all pages) MUST still be marked scan
  const scanPages=Array.from({length:8},()=>({text:''}))
  const scanVisuals=Array.from({length:8},(_,i)=>({
    maxImage:0.95,
    images:[{ratio:0.95,key:`0,0,24,24`,nx0:0,ny0:0,nx1:1,ny1:1,x0:0,y0:0,x1:1,y1:1}],
    vectorCurves:0,diagonalSegments:0,vectorBoxes:0,vectorPaths:0,vectorItems:[],wireItems:[]
  }))
  M.classifyPdfPageVisuals(scanPages,scanVisuals)
  assert.equal(scanPages.filter(p=>p.scan).length,8,'纯扫描 PDF 仍须正常标记为 scan')

  // 2. Bare leading digit filenames (e.g. "4 条件概率.pdf", "1（4课时）.pdf") must NOT claim explicitChapter
  const kBare=M.naturalChapterOrderKey('4 条件概率.pdf')
  assert.equal(kBare.hasOrder,true)
  assert.equal(kBare.explicitChapter,false,'裸数字开头文件名不应冒充明确大章号')
  const kParen=M.naturalChapterOrderKey('1（4课时）.pdf')
  assert.equal(kParen.hasOrder,true)
  assert.equal(kParen.num,1)
  assert.equal(kParen.explicitChapter,false)
  const kExp=M.naturalChapterOrderKey('第四章 大数定律与中心极限定理.pdf')
  assert.equal(kExp.explicitChapter,true)
  assert.equal(kExp.num,4)

  const plans=[
    {doc:{name:'4 条件概率.pdf',pages:[{text:'§1.4 条件概率与乘法公式'}]},plan:[{title:'条件概率'}]},
    {doc:{name:'第四章 大数定律与中心极限定理.pdf',pages:[{text:'第四章 大数定律'}]},plan:[{title:'大数定律'}]}
  ]
  assert.equal(M.needsCourseReorder(plans),true,'含裸数字文件名时必须走 courseOrderPrompt 核对归章')
  const ordPrompt=M.courseOrderPrompt('概率论与数理统计',plans)
  assert.doesNotMatch(ordPrompt,/4 条件概率\.pdf》（原序第4章）/)
  assert.match(ordPrompt,/文件名开头数字 4/)
  assert.match(ordPrompt,/绝不能出现两个内容不同的同号大章/)

  // 3. Windows Symbol / MathType PUA glyphs (0xF020..0xF0FF: χ, λ, θ, −, =) inside readable Chinese math slides must NOT trigger isGarbledText!
  const mathSlideText='1. 定义 如果随机变量 X 具有概率密度 \uf063^2(x;n) \uf03d \uf0ec 1/(2^(n/2)\uf047(n/2)) x^(n/2\uf02d1) e^(\uf02dx/2), x\uf03e0 \uf0ed 0, x\uf03c0 \uf0ee；当参数为 \uf06c 与 \uf071 时，样本分布由总体密度决定。'
  assert.equal(M.isGarbledText(mathSlideText),false,'含 Symbol/MathType 数学字符（0xF020-0xF0FF）且具可读中文的课件绝不得判为乱码')
  // Pure replacement-char/broken CMap text with NO readable Chinese/Latin must STILL be flagged as garbled
  assert.equal(M.isGarbledText('\uFFFD'.repeat(12)+'ab1234567890123456'),true)

  // 4. applyCourseOrder unifies wording variants of the same chapter number AND fixes verbatim D1..Dn echo on messy bare-digit filenames
  const messyPlans=[
    {doc:{name:'1（4课时）.pdf'},plan:[{title:'分布函数'}]},
    {doc:{name:'2.1（4课时）.pdf'},plan:[{title:'离散型'}]},
    {doc:{name:'3.1.pdf'},plan:[{title:'期望方差'}]},
    {doc:{name:'1随机事件与概率.pdf'},plan:[{title:'样本空间'}]}
  ]
  const rawEcho='D1｜第二章 随机变量及其分布\nD2｜第二章 随机变量及其概率分布\nD3｜第三章 随机变量的数字特征\nD4｜第一章 随机事件与概率'
  const reordered=M.applyCourseOrder(rawEcho,messyPlans)
  assert.deepEqual(reordered.map(x=>x.plan[0].group),[
    '第一章 随机事件与概率',
    '第二章 随机变量及其概率分布',
    '第二章 随机变量及其概率分布',
    '第三章 随机变量的数字特征'
  ],'同章措辞微差应统一且混乱文件名回显 D1..Dn 时应按明确章号排回 第1章→第2章→第3章')
})

test('v7.9: PPT 阴影重影叠字去重 + 单章多份专题课件自动分大组与跨组重节合并',()=>{
  // 1. PowerPoint drop-shadow text duplicated at ~1.5pt offset must NOT produce "第六章第六章" or "二、二、民法民法商"
  const vp={width:800,height:600,convertToViewportPoint:(x,y)=>[x,600-y]}
  const shadowPage=M.pdfPage([
    {str:'第六章',transform:[32,0,0,32,80,500],width:100,hasEOL:false},
    {str:'第六章',transform:[32,0,0,32,82,498],width:100,hasEOL:true},
    {str:'二、',transform:[26,0,0,26,80,430],width:40,hasEOL:false},
    {str:'二、',transform:[26,0,0,26,81.5,428.5],width:40,hasEOL:false},
    {str:'民法商法',transform:[26,0,0,26,122,430],width:110,hasEOL:false},
    {str:'民法商法',transform:[26,0,0,26,123.5,428.5],width:110,hasEOL:true}
  ],vp,'')
  assert.equal(shadowPage.title,'第六章','PPT 阴影文字不得叠字成「第六章第六章」')
  assert.match(shadowPage.text,/二、民法商法/)
  assert.doesNotMatch(shadowPage.text,/二、二、|民法商法民法商法/)

  // 2. >=3 distinct slide decks collapsed into 1 single group of >=18 sections must split into per-deck topic groups!
  const lawDecks=[
    {doc:{name:'思修我国刑事法律制度.ppt'},plan:Array.from({length:7},(_,i)=>({title:'刑法'+i}))},
    {doc:{name:'思修我国民事法律制度-新1.ppt'},plan:Array.from({length:7},(_,i)=>({title:'民法'+i}))},
    {doc:{name:'思修《劳动法》.ppt'},plan:Array.from({length:6},(_,i)=>({title:'劳动法'+i}))}
  ]
  const rawCollapsed='D1｜第六章 法律\nD2｜第六章 法律\nD3｜第六章 法律'
  const splitOrder=M.applyCourseOrder(rawCollapsed,lawDecks)
  const uniqGroups=new Set(splitOrder.map(x=>x.plan[0].group))
  assert.equal(uniqGroups.size,3,'多份独立专题课件总节数 ≥18 却折叠为单组时，应按专题拆分大组避免 49 节平铺')

  // Even when a co-spine outline creates a 2nd group, a mega-group with >=4 distinct slide decks & >=24 sections still sub-splits!
  const mixedDecks=[
    {doc:{name:'思想道德与法治复习提纲.pdf'},plan:Array.from({length:6},(_,i)=>({title:'绪论'+i}))},
    {doc:{name:'思修我国刑事法律制度.ppt'},plan:Array.from({length:7},(_,i)=>({title:'刑法'+i}))},
    {doc:{name:'思修我国民事法律制度-新1.ppt'},plan:Array.from({length:7},(_,i)=>({title:'民法'+i}))},
    {doc:{name:'思修《劳动法》.ppt'},plan:Array.from({length:6},(_,i)=>({title:'劳动法'+i}))},
    {doc:{name:'思修婚姻家庭最新.ppt'},plan:Array.from({length:6},(_,i)=>({title:'婚姻'+i}))}
  ]
  const rawMixed='D1｜绪论 担当复兴大任\nD2｜第六章 法律\nD3｜第六章 法律\nD4｜第六章 法律\nD5｜第六章 法律'
  const mixedOrder=M.applyCourseOrder(rawMixed,mixedDecks)
  assert.equal(new Set(mixedOrder.map(x=>x.plan[0].group)).size,5,'单一大组含 ≥4 份独立专题课件且 ≥24 节时也应按专题拆开')

  // 3. Cross-doc high-overlap criminal-law sections across distinct overlapping PPTs fold into links
  const mergedCross=M.mergeOverlappingSpineSections([
    {id:'a1',doc:'d1',group:'第六章 补充内容',title:'刑法概念、原则与犯罪构成',concepts:'刑法基本原则、犯罪构成四要件',start:5,end:15,links:[]},
    {id:'b1',doc:'d2',group:'我国刑事法律制度',title:'刑法基本原则与犯罪构成四要件',concepts:'刑法基本原则、犯罪构成',start:1,end:10,links:[]}
  ])
  assert.equal(mergedCross.length,1,'多份重叠专题课件中高度重合的核心小节应归并入 links')
  assert.equal(mergedCross[0].links.length,1)
})

test('v8.0: PDF 纯符号伪标题过滤（≡）与旧版简写文件名（c6-2.ppt）按实际内容归章提示',()=>{
  const vp={width:800,height:600,convertToViewportPoint:(x,y)=>[x,600-y]}
  const symPage=M.pdfPage([
    {str:'≡',transform:[36,0,0,36,100,520],width:24,hasEOL:true},
    {str:'])([sin 0',transform:[32,0,0,32,100,495],width:90,hasEOL:true},
    {str:'波动光学基础',transform:[26,0,0,26,100,470],width:180,hasEOL:true},
    {str:'正文内容说明光程差与相位差关系以及干涉条件推导过程',transform:[14,0,0,14,100,400],width:260,hasEOL:true},
    {str:'补充说明平面波和球面波的能量密度与能流密度计算式',transform:[14,0,0,14,100,370],width:260,hasEOL:true}
  ],vp,'')
  assert.equal(symPage.title,'波动光学基础','纯数学/装饰符号（如 ≡）与 MathType 错位括弧片段（如 ])([sin 0）不得被选作幻灯片标题')

  const ordPrompt=M.courseOrderPrompt('离散数学',[
    {doc:{name:'第6章.ppt',pages:[{text:'第六章 代数系统'}]},plan:[{title:'半群与群'}]},
    {doc:{name:'c6-2.ppt',pages:[{text:'平面图与Euler公式'}]},plan:[{title:'平面图与Euler公式'}]},
    {doc:{name:'第8章.ppt',pages:[{text:'第八章 图论'}]},plan:[{title:'图的基本概念'}]}
  ])
  assert.match(ordPrompt,/c6-2\.ppt|首页内容与小节主题/)
})

test('v8.1: 跨资料大纲容错、范围课次/连字符编号排序、倒序章桶纠偏、防叠字章名与重节合并精度',()=>{
  // 1. `parseTopicSynthesis` tolerates omitted `D1`, combined `1-10` range, AND strips multi-`::` group prefixes
  const cetDocs=[{id:'d1',name:'阅读讲义.pdf',pages:Array.from({length:20},(_,i)=>({text:`第${i+1}页`}))}]
  const parsedSyn=M.parseTopicSynthesis([
    '1｜5｜第一章 :: 主旨题 :: 段落主旨定位｜掌握主旨定位｜主旨句｜必考｜',
    'D1｜6-12｜第二章 :: 细节题 :: 同义替换｜识别同义改写｜同义替换｜重点｜'
  ].join('\n'),cetDocs)
  assert.equal(parsedSyn.length,2,'省略 D1 与合并页码区间 6-12 的跨资料大纲行均应正确解析')
  assert.equal(parsedSyn[0].group,'第一章')
  assert.equal(parsedSyn[0].title,'段落主旨定位','多段 :: 标题应提取最后一段为干净小节名')
  assert.equal(parsedSyn[1].start,5)
  assert.equal(parsedSyn[1].end,11)

  // 2. `sortDocsNaturally`: ranged Chinese lessons (`第10-11课`) & hyphenated `X-Y` decks sort in exact order
  const sortedDs=M.sortDocsNaturally([
    {name:'数据结构第12课.pdf',pages:[]},
    {name:'数据结构第10-11课.pdf',pages:[]},
    {name:'数据结构第9课.pdf',pages:[]}
  ])
  assert.deepEqual(sortedDs.map(d=>d.name),['数据结构第9课.pdf','数据结构第10-11课.pdf','数据结构第12课.pdf'])
  const sortedLa=M.sortDocsNaturally([
    {name:'2-1矩阵及其运算-乔琛.ppt',pages:[]},
    {name:'1-3Cramer法则-乔琛.ppt',pages:[]},
    {name:'1-2行列式的计算-张芳.ppt',pages:[]}
  ])
  assert.deepEqual(sortedLa.map(d=>d.name),['1-2行列式的计算-张芳.ppt','1-3Cramer法则-乔琛.ppt','2-1矩阵及其运算-乔琛.ppt'])
  assert.match(M.courseOrderPrompt('线性代数',[{doc:{name:'1-3Cramer法则-乔琛.ppt',pages:[{text:'Cramer法则'}]},plan:[{title:'Cramer法则'}]}]),/第1章第3节/)

  // 3. `applyCourseOrder` fixes inverted consecutive explicit chapter buckets (`第四章` before `第三章`)
  const invOrder=M.applyCourseOrder(
    'D1｜第一章 绪论\nD2｜第四章 串\nD3｜第三章 栈和队列',
    [
      {doc:{name:'第1课.pdf'},plan:[{title:'绪论'}]},
      {doc:{name:'第10-11课.pdf'},plan:[{title:'串'}]},
      {doc:{name:'第7课.pdf'},plan:[{title:'栈'}]}
    ]
  )
  assert.deepEqual(invOrder.map(x=>x.plan[0].group),['第一章 绪论','第三章 栈和队列','第四章 串'],'倒序显式章号桶（第四章排在第三章前）应自动按章号升序归正')

  // 4. `inferSectionGroups` NEVER duplicates chapter titles like `"第一章 第一章"` across newlines
  const mgDoc={id:'mg',name:'毛概总结.ppt',pages:[
    {section:'第一章',title:'第一章',text:'第一章\n毛泽东思想及其历史地位'},
    {section:'第二章',title:'第二章',text:'第二章\n新民主主义革命理论'}
  ]}
  const mgSecs=[
    {id:'m1',doc:'mg',start:0,end:0,title:'毛泽东思想及其历史地位'},
    {id:'m2',doc:'mg',start:1,end:1,title:'新民主主义革命理论'}
  ]
  const mgGrouped=M.inferSectionGroups(mgDoc.pages,mgSecs,mgDoc.name)
  assert.doesNotMatch(mgGrouped[0].group,/第一章\s+第一章/,'跨行重复章号不得拼出「第一章 第一章」')
  assert.equal(mgGrouped[0].group,'第一章')
  assert.equal(M.cleanChapterGroupTitle('第二章 线 性 表'),'第二章 线性表','中文间隔空格应归一化，避免拆成两个重复章节组')

  // 5. `mergeOverlappingSpineSections`: distinct sequential sections stay separate, while cumulative duplicate `Cramer法则` folds cleanly!
  const laSecs=[
    {id:'s1',doc:'d13',group:'第一章 行列式',title:'Cramer法则与齐次线性方程组判解',concepts:'Cramer法则、系数行列式',start:0,end:5,links:[]},
    {id:'s2',doc:'d21',group:'第二章 矩阵',title:'矩阵及其运算',concepts:'矩阵乘法、逆矩阵、伴随矩阵',start:0,end:14,links:[]},
    {id:'s3',doc:'d22',group:'第二章 矩阵',title:'Cramer 法则与线性方程组求解',concepts:'Cramer法则、线性方程组',start:0,end:5,links:[]},
    {id:'s4',doc:'d22',group:'第二章 矩阵',title:'逆矩阵',concepts:'矩阵乘法、逆矩阵、伴随矩阵',start:21,end:27,links:[]}
  ]
  const laMerged=M.mergeOverlappingSpineSections(laSecs)
  assert.equal(laMerged.length,3,'累积课件中的重复 Cramer法则 应折回 1-3，而不同主题「逆矩阵」绝不可因概念词重叠误并进「矩阵及其运算」')
  assert.ok(laMerged.some(s=>s.title==='逆矩阵'))
  assert.equal(laMerged.find(s=>s.id==='s1').links.length,1)

  // 6. `parsePlan` with `{mergeSamePage: true}` cleanly merges subtopics sharing a physical page (e.g. 10 methods in a 6-page paper)
  const densePaper=M.parsePlan('1｜方法一：含参变量积分｜掌握导数法\n1｜方法二：二重积分法｜交换积分次序\n3｜方法三：留数定理｜围道积分',6,{mergeSamePage:true})
  assert.equal(densePaper.length,2,'单批模式开启 mergeSamePage 后，同页多个小专题应自动合并而不抛错中断整课大纲')
  assert.match(densePaper[0].title,/方法一.*方法二/)
  assert.deepEqual(densePaper.map(s=>[s.start,s.end]),[[0,1],[2,5]])
})

test('v9.2: validateAndRepairDocOutline 同页多题标题截断防过长 + mergeOverlappingSpineSections 禁止跨章小页吞大节或误删分讲课件',()=>{
  // 1. Merging 5 subtopics sharing page 3 keeps heading concise (<=2 titles) and rolls extras into concepts
  const cheatDoc={pages:Array.from({length:4},(_,i)=>({text:`Page ${i+1}`}))}
  const fiveOnP3=[
    {start:0,end:0,title:'误差分析',concepts:'舍入误差'},
    {start:1,end:1,title:'迭代法',concepts:'不动点'},
    {start:2,end:2,title:'Hermite 插值与三次样条',concepts:'Hermite'},
    {start:2,end:2,title:'最小二乘逼近与正交多项式',concepts:'正交多项式'},
    {start:2,end:2,title:'插值型数值积分与 Simpson 规则',concepts:'Simpson'},
    {start:2,end:2,title:'切比雪夫多项式与级数降阶',concepts:'切比雪夫'},
    {start:2,end:2,title:'复合求积与 Romberg 外推',concepts:'Romberg'},
    {start:3,end:3,title:'常微分方程数值解',concepts:'RK4'}
  ]
  const res=M.validateAndRepairDocOutline(cheatDoc,fiveOnP3)
  assert.equal(res.ok,true)
  assert.equal(res.plan.length,4)
  assert.ok(res.plan[2].title.split(' / ').length<=2,`同页合并标题最多保留2个主题，实际：${res.plan[2].title}`)
  assert.match(res.plan[2].concepts,/切比雪夫多项式与级数降阶/)

  // 2. Cross-chapter 2-page overview slide in Lecture 2 must NEVER swallow a 6-page section in Lecture 3!
  const bcDocs=[
    {id:'bc2',name:'2022-区块链课程2.pdf',pages:Array.from({length:27},(_,i)=>({text:i===13||i===14?'生态概览：比特币之后出现了以太坊与智能合约生态应用介绍':'数字货币生态 '+i}))},
    {id:'bc3',name:'2022-区块链课程3.pdf',pages:Array.from({length:69},(_,i)=>({text:i>=45&&i<=50?'EVM 字节码、Solidity 编译器 ABI 编码、Gas 计费与状态树底层实现细节':'以太坊技术分析 '+i}))}
  ]
  const bcSecs=[
    {id:'b1',doc:'bc2',group:'第二章 数字货币与区块链生态',title:'以太坊与智能合约',concepts:'以太坊、智能合约',start:13,end:14,links:[]},
    {id:'b2',doc:'bc3',group:'第三章 以太坊技术分析',title:'以太坊智能合约',concepts:'以太坊、智能合约、EVM',start:45,end:50,links:[]}
  ]
  const bcMerged=M.mergeOverlappingSpineSections(bcSecs,bcDocs)
  assert.equal(bcMerged.length,2,'第2讲2页概览绝不可吞掉第3讲6页独立专题，导致课程3缺页')

  // 3. Distinct numbered sequential decks (6 GUI vs 7 GUI II Event) with different slide content must NOT delete Lecture 7 pages!
  const javaDocs=[
    {id:'j6',name:'6 GUI -- The Model of Design.pdf',pages:Array.from({length:65},(_,i)=>({text:'Swing JFrame BorderLayout MVC JPanel 设计原则与组件层级 '+i}))},
    {id:'j7',name:'7 GUI II Event.pdf',pages:Array.from({length:25},(_,i)=>({text:'ActionListener MouseAdapter KeyEvent 事件分发线程 EDT 监听器注册机制 '+i}))}
  ]
  const javaSecs=[
    {id:'s6',doc:'j6',group:'第六章 图形用户界面',title:'Swing 菜单与事件处理',concepts:'Swing、事件处理、菜单',start:45,end:61,links:[]},
    {id:'s7',doc:'j7',group:'第六章 图形用户界面',title:'Swing 事件处理机制',concepts:'Swing、事件处理、监听器',start:0,end:19,links:[]}
  ]
  const javaMerged=M.mergeOverlappingSpineSections(javaSecs,javaDocs)
  assert.equal(javaMerged.length,2,'同章两份不同编号分讲（6 GUI 与 7 GUI II）正文内容不同，不应误删 7 GUI II 的 20 页')
})

test('v9.3: 小数编号分讲(2.4/2.6/2.11)防撞号误删、PPT单讲逐页书签防拆碎大章与parsePlan同页合并标题防过长',()=>{
  // 1. Decimal-numbered decks `2.3` vs `2.4` vs `2.11` have distinct deckSeqNum ('2.3' !== '2.4' !== '2.11')
  const sensorDocs=[
    {id:'s23',name:'2.3 电阻式检测元件.pdf',pages:Array.from({length:40},(_,i)=>({text:'电阻应变片 惠斯通电桥 温度补偿 '+i}))},
    {id:'s24',name:'2.4 电容式检测元件.pdf',pages:Array.from({length:46},(_,i)=>({text:'电容极距 寄生电容 差动电容 运算放大器测量电路 '+i}))}
  ]
  const sensorSecs=[
    {id:'a1',doc:'s23',group:'2.3 电阻式检测元件',title:'测量电路与工程应用',concepts:'测量电路、工程应用',start:30,end:39,links:[]},
    {id:'a2',doc:'s24',group:'2.4 电容式检测元件',title:'测量电路与工程应用',concepts:'测量电路、工程应用',start:34,end:45,links:[]}
  ]
  const sensorMerged=M.mergeOverlappingSpineSections(sensorSecs,sensorDocs)
  assert.equal(sensorMerged.length,2,'2.4 电容式检测元件与 2.3 电阻式检测元件编号不同且正文不同，绝不可把 2.4 末节误折进 2.3')

  // 2. Single-lecture PPTX bookmarks (e.g. DigForensics_Lec11_W2022.pptx, 1.4 电力系统中性点运行方式.pptx) must NOT fracture into fake top-level chapters!
  const lec11Pages=Array.from({length:60},(_,i)=>({text:'Slide '+i}))
  const lec11Secs=[
    {id:'f1',start:0,end:15,title:'隐蔽活动检测与数据隐藏基础'},
    {id:'f2',start:16,end:35,title:'隐写术与隐写分析'},
    {id:'f3',start:36,end:59,title:'数据渗出与DNS隐蔽信道'}
  ]
  const lec11Toc=[
    {title:'Dose of Reality:',level:1,start:0},
    {title:'Data Categories (cont’d)',level:1,start:16},
    {title:'Detecting data structure in memory is very chall',level:1,start:36}
  ]
  const lec11Grouped=M.inferSectionGroups(lec11Pages,lec11Secs,'DigForensics_Lec11_W2022.pptx',lec11Toc)
  assert.equal(new Set(lec11Grouped.map(s=>s.group).filter(Boolean)).size,0,'单讲英文 PPTX 的逐页书签不得拆成多个虚假顶层大章')

  const gridToc=[
    {title:'2、消弧线圈的补偿方式',level:1,start:0},
    {title:'3、消弧线圈的构造和接线',level:1,start:15}
  ]
  const gridGrouped=M.inferSectionGroups(Array.from({length:31},(_,i)=>({text:'p'+i})),[{id:'g1',start:0,end:14,title:'补偿方式'},{id:'g2',start:15,end:30,title:'构造接线'}],'1.4 电力系统中性点运行方式.pptx',gridToc)
  assert.equal(new Set(gridGrouped.map(s=>s.group).filter(Boolean)).size,0,'1.4 分节 PPTX 的「2、」「3、」内部小节书签不得冒充顶层大章')

  // 3. parsePlan with mergeSamePage / lenient caps merged title length (<=2 parts) and preserves extra topics in concepts
  const scannedMany=M.parsePlan([
    '1｜唯物论与辩证法基础｜目标1｜物质',
    '1｜对立统一规律与三大规律｜目标2｜矛盾',
    '1｜必然性与偶然性的辩证关系｜目标3｜必然性',
    '1｜可能性与现实性的转化｜目标4｜可能性',
    '1｜辩证唯物论综合辨析｜目标5｜辨析'
  ].join('\n'),8,{mergeSamePage:true,lenient:true})
  assert.equal(scannedMany.length,1)
  assert.ok(scannedMany[0].title.split(' / ').length<=2,`parsePlan 同页合并标题最多保留2段，实际：${scannedMany[0].title}`)
  assert.match(scannedMany[0].concepts,/必然性与偶然性的辩证关系/)

  // 4. Underscore-delimited lecture filenames (`DigForensics_Lec1_W2022.pptx`..`Lec11`) match `explicitChapter` cleanly!
  const k1=M.naturalChapterOrderKey('DigForensics_Lec1_W2022.pptx')
  const k11=M.naturalChapterOrderKey('DigForensics_Lec11_W2022.pptx')
  assert.equal(k1.explicitChapter,true)
  assert.equal(k1.num,1)
  assert.equal(k11.explicitChapter,true)
  assert.equal(k11.num,11)
  const sortedLecs=M.sortDocsNaturally([
    {name:'DigForensics_Lec10_W2022.pptx',pages:[]},
    {name:'DigForensics_Lec2_W2022.pptx',pages:[]},
    {name:'DigForensics_Lec1_W2022.pptx',pages:[]}
  ])
  assert.deepEqual(sortedLecs.map(d=>d.name),['DigForensics_Lec1_W2022.pptx','DigForensics_Lec2_W2022.pptx','DigForensics_Lec10_W2022.pptx'])
  assert.equal(M.needsCourseReorder(sortedLecs.map(doc=>({doc,plan:[{title:'t'}]}))),false,'下划线分隔的 Lec1/Lec2/Lec10 课件已具明确连续章号，无需二次重排')

  // 5. Word-exported PDF bookmarks like `Fig.1.5`, `A. 2VOD + 2Vth`, equations, or prose inside short Exercise PDFs must NEVER become top-level chapters!
  const exToc=[
    {title:'Fig.1.5',level:1,start:0},
    {title:'For the circuit in Fig 6.1, we get',level:1,start:2},
    {title:'A. 2VOD + 2Vth',level:1,start:4}
  ]
  const exGrouped=M.inferSectionGroups(Array.from({length:6},(_,i)=>({text:'p'+i})),[{id:'e1',start:0,end:2,title:'电流镜'},{id:'e2',start:3,end:5,title:'摆幅'}],'23-Exercise6 - Answer.pdf',exToc)
  assert.equal(new Set(exGrouped.map(s=>s.group).filter(Boolean)).size,0,'Word 导出的习题 PDF 内部图注/公式/选项书签不得拆成虚假大章')
})

test('v9.4: 含 &/+ 合讲编号课件（3&4.pdf、7&8.pdf）自然按章序排列不滑落文末',()=>{
  const sorted=M.sortDocsNaturally([
    {name:'1.pdf',pages:[]},{name:'10.pdf',pages:[]},{name:'2.pdf',pages:[]},
    {name:'3&4.pdf',pages:[]},{name:'5.pdf',pages:[]},{name:'7&8.pdf',pages:[]},{name:'9.pdf',pages:[]}
  ])
  assert.deepEqual(sorted.map(d=>d.name),['1.pdf','2.pdf','3&4.pdf','5.pdf','7&8.pdf','9.pdf','10.pdf'])
})

test('v9.5: 短编码单讲课件（TC4.pdf）内展示的论文目录模板不得拆成虚假顶层大章',()=>{
  const tc4Pages=Array.from({length:34},(_,i)=>({
    text:i===12?'论文写作规范示例\n第1章 项目背景（约2000字）':i===20?'论文模板\n第1章 绪论（介绍研究意义）\n第3章-第x章 你的主要工作（至少两章）':'正文 '+i
  }))
  const tc4Secs=[
    {id:'t1',start:0,end:11,title:'开题报告'},
    {id:'t2',start:12,end:19,title:'毕业设计报告'},
    {id:'t3',start:20,end:33,title:'科研论文写作'}
  ]
  const res=M.inferSectionGroups(tc4Pages,tc4Secs,'TC4.pdf',[])
  assert.equal(new Set(res.map(s=>s.group).filter(Boolean)).size,0,'单讲课件 TC4.pdf 内的论文目录示例不得拆出「第1章 项目背景（约」等虚假大章')
})

test('v9.6: 矢量中文 LaTeX 缺 ToUnicode CMap 乱码（无位图 rawMax=0）自动标 scan/garbled 清空乱码标题，不误伤英/法/数学文本',()=>{
  const brokenLatex='Í n ‹ 6 n ÷ ≠ Ë 2015 c 6 18 F 8 ¹ 1 · K ü Ž ú ª , ½ n , 5 Ÿ Ü 8 1 2 ˜ Ü 6 £ ˜ ¢ c Ü 6 ¤ / ¢ c ü Ž 3 3 ˜ n Ø / / ª Ž â † 4 8¼ ê + Ø 5 ½ n 7 4 g • KJ « 10 5 , P 13 Å Æ c ‚ ¬ — 5 ß k Ü { g 1 M ÷ ? ∧ ∧ (L1) p → (q → p)'
  assert.equal(M.isBrokenFontCMapText(brokenLatex),true,'旧版 CJK LaTeX 缺 ToUnicode 乱码应准确识别')
  assert.equal(M.isBrokenFontCMapText("L'économie européenne évolue rapidement grâce à l'éducation et aux réformes structurelles de l'État."),false,'正常法语文本绝不可误判为乱码')
  assert.equal(M.isBrokenFontCMapText('Theorem 1: For all x in S, let p -> (q -> p) and alpha + beta <= gamma where the proof follows by induction.'),false,'正常英文数学公式页绝不可误判为乱码')
  const pages=[{text:brokenLatex,title:'ĺn<6 n',scan:false}]
  M.classifyPdfPageVisuals(pages,[{maxImage:0,images:[],vectorItems:[],wireItems:[],vectorPaths:0,vectorCurves:0,diagonalSegments:0,vectorBoxes:0,vectorArea:0}])
  assert.equal(pages[0].scan,true,'rawMax=0 的矢量乱码 PDF 也必须标记 scan=true 以走视觉看图与 OCR')
  assert.equal(pages[0].garbled,true)
  assert.equal(pages[0].title,'','乱码标题 ĺn<6 n 必须清空')
  assert.equal(pages[0].text,'','乱码文字层必须清空防喂给大纲与讲解')
})

test('v9.7: JBIG2 1-bit paintImageMaskXObject 扫描识别、纯书签扫描页不误判数字页、整本乱码传播与 applyCourseOrder 防重编串名',()=>{
  // 1. 1-bit monochrome JBIG2/CCITT scanned PDF (`paintImageMaskXObject`) must register full-page image coverage!
  const OPS={save:10,restore:11,transform:12,paintImageMaskXObject:83,paintImageXObject:85,paintInlineImageXObject:86}
  const maskOps={fnArray:[10,12,83,11],argsArray:[null,[384,0,0,578,0,0],['mask_1'],null]}
  const cov=M.imageCoverage(maskOps,OPS,384*578)
  assert.ok(cov>=0.98,`paintImageMaskXObject 应计入图像覆盖率，实际=${cov}`)
  const vis=M.analyzePageVisuals(maskOps,OPS,[0,0,384,578])
  assert.ok(vis.maxImage>=0.98&&vis.images.length===1,'analyzePageVisuals 必须识别 1-bit JBIG2 掩码扫描页')

  // 2. Scanned page with ZERO text items + a PDF bookmark (`258`) must stay `scan: true` with empty `text` (bookmark preserved in `title`)!
  const vp={width:384,height:578,convertToViewportPoint:(x,y)=>[x,578-y]}
  const bmScanPage=M.pdfPage([],vp,'6.3 习题解答')
  assert.equal(bmScanPage.scan,true,'无正文仅带书签的扫描页绝不可被判为数字文字页')
  assert.equal(bmScanPage.text,'','纯书签扫描页不得把书签伪造成页面正文')
  assert.equal(bmScanPage.title,'6.3 习题解答','书签标题仍应保留在 title 字段')

  // 3. Document-level broken CMap propagation clears mixed formula+mojibake Page 1 when >=40% pages are confirmed broken CMap
  const brokenBody='Í n ‹ 6 n ÷ ≠ Ë 2015 c 6 18 F 8 ¹ 1 · K ü Ž ú ª , ½ n , 5 Ÿ Ü 8 1 2 ˜ Ü 6 £ ˜ ¢ c Ü 6 ¤ / ¢ c ü Ž 3 3 ˜ n Ø / / ª Ž â † 4 8¼ ê + Ø 5 ½ n 7 4 g • KJ « 10 5'
  const page1Mixed='ĺ n < 6 n (L1) p -> (q -> p) (L2) (p -> (q -> r)) -> ((p -> q) -> (p -> r)) (L3) (~p -> ~q) -> (q -> p) ª Ž'
  const docPages=[{text:page1Mixed,title:'ĺn<6 n',scan:false},{text:brokenBody,title:'bad1',scan:false},{text:brokenBody,title:'bad2',scan:false}]
  const emptyVis={maxImage:0,images:[],vectorItems:[],wireItems:[],vectorPaths:0,vectorCurves:0,diagonalSegments:0,vectorBoxes:0,vectorArea:0}
  M.classifyPdfPageVisuals(docPages,[emptyVis,emptyVis,emptyVis])
  assert.equal(docPages[0].scan,true,'同文档超40%页为乱码CMap时，混排公式与乱码标题的第1页也应一并标 scan 清空乱码')
  assert.equal(docPages[0].title,'')
  assert.equal(docPages[0].text,'')

  // 4. applyCourseOrder: 3-column filename-authoritative resolution fixes wrong D-numbers AND 2-column cross-permutation recovery fixes progproj scrambling!
  const progDecks=[
    {doc:{id:'d1',name:'1-linkedlist.pptx',pages:[{text:'链表 单链表 动态内存'}]},plan:[{start:0,end:9,title:'链表的概念与存储表示',group:'1-linkedlist'}]},
    {doc:{id:'d2',name:'1-struct.pptx',pages:[{text:'结构类型 结构数组 结构指针'}]},plan:[{start:0,end:9,title:'结构类型与成员访问',group:'1-struct'}]},
    {doc:{id:'d3',name:'3-Modualize.pptx',pages:[{text:'结构化程序设计 模块接口'}]},plan:[{start:0,end:9,title:'结构化程序设计与模块接口',group:'3-Modualize'}]},
    {doc:{id:'d4',name:'3-Recursion.pptx',pages:[{text:'递归函数 汉诺塔'}]},plan:[{start:0,end:9,title:'递归函数与汉诺塔',group:'3-Recursion'}]},
    {doc:{id:'d5',name:'4-algorithm-1.pptx',pages:[{text:'查找算法 选择排序 归并排序'}]},plan:[{start:0,end:9,title:'查找与归并排序',group:'4-algorithm-1'}]},
    {doc:{id:'d6',name:'pointerMore.pptx',pages:[{text:'指针回顾 字符串 函数指针'}]},plan:[{start:0,end:9,title:'指针回顾与函数指针',group:'pointerMore'}]},
    {doc:{id:'d7',name:'pointerMoreMore.pptx',pages:[{text:'指针基础 二维数组行指针 多级指针'}]},plan:[{start:0,end:9,title:'指针基础与行指针模型',group:'pointerMoreMore'}]},
    {doc:{id:'d8',name:'quick-heap-sort.pptx',pages:[{text:'快速排序 二叉堆 堆排序'}]},plan:[{start:0,end:9,title:'快速排序与堆排序',group:'quick-heap-sort'}]}
  ]
  // Case 4a: 3-column output where LLM mistakenly renumbered D1..D8 sequentially but echoed exact filenames
  const bad3Col=[
    'D1｜1-struct.pptx｜结构',
    'D2｜pointerMoreMore.pptx｜指针与数组进阶',
    'D3｜3-Modualize.pptx｜结构化程序设计',
    'D4｜3-Recursion.pptx｜递归',
    'D5｜4-algorithm-1.pptx｜查找与排序（一）',
    'D6｜quick-heap-sort.pptx｜查找与排序（二）',
    'D7｜1-linkedlist.pptx｜链表',
    'D8｜pointerMore.pptx｜指针进阶'
  ].join('\n')
  const fixed3=M.applyCourseOrder(bad3Col,progDecks)
  assert.equal(fixed3[0].doc.name,'1-struct.pptx','3列输出应以原文件名优先定位，即使模型误把D编号重编为D1..D8')
  assert.equal(fixed3[0].plan[0].group,'结构')
  assert.equal(fixed3.find(x=>x.doc.name==='1-linkedlist.pptx').plan[0].group,'链表','1-linkedlist.pptx 必须归属「链表」而非「结构」')
  assert.equal(fixed3.find(x=>x.doc.name==='quick-heap-sort.pptx').plan[0].group,'查找与排序（二）')

  // Case 4b: Legacy 2-column output where LLM renumbered D1..D8 sequentially (exact Round 28 progproj bug!)
  const bad2Col=[
    'D1｜结构',
    'D2｜指针与数组进阶',
    'D3｜结构化程序设计',
    'D4｜递归',
    'D5｜查找与排序（一）',
    'D6｜查找与排序（二）',
    'D7｜链表',
    'D8｜指针进阶'
  ].join('\n')
  const fixed2=M.applyCourseOrder(bad2Col,progDecks)
  assert.notEqual(fixed2.find(x=>x.doc.name==='1-linkedlist.pptx').plan[0].group,'结构','2列重编串名必须被词频相关性守卫拦截，绝不可把「结构」贴到 1-linkedlist.pptx')
  assert.equal(fixed2.find(x=>x.doc.name==='1-linkedlist.pptx').plan[0].group,'链表')
  assert.equal(fixed2.find(x=>x.doc.name==='1-struct.pptx').plan[0].group,'结构')

  // 5. inferSectionGroups must NOT dump 40 trailing ungrouped sections of a multi-batch textbook into `综合练习与附录`
  const mgmtPages=Array.from({length:120},(_,i)=>({
    text:i===0?'第一章 管理导论\n正文':i===20?'第二章 管理理论演变\n正文':i===40?'第三章 决策与计划\n正文':i===60?'第四章 组织设计\n正文':i===80?'第五章 领导与激励\n正文':i===100?'第六章 控制与创新\n正文':'正文内容 '+i
  }))
  const mgmtSecs=[
    {id:'s1',start:0,end:19,title:'管理内涵',group:'第一章 管理导论'},
    {id:'s2',start:20,end:39,title:'管理流派',group:'第二章 管理理论演变'},
    {id:'s3',start:40,end:59,title:'决策方法'},
    {id:'s4',start:60,end:79,title:'组织结构'},
    {id:'s5',start:80,end:99,title:'激励理论'},
    {id:'s6',start:100,end:119,title:'预算控制'}
  ]
  const mgmtGrouped=M.inferSectionGroups(mgmtPages,mgmtSecs,'管理学.pdf',[])
  assert.equal(mgmtGrouped.some(s=>s.group==='综合练习与附录'),false,'后半部多批未填 :: 的教材小节应按正文「第X章」分章，绝不可全塞进「综合练习与附录」')
  assert.match(mgmtGrouped[2].group,/第三章/)
  assert.match(mgmtGrouped[4].group,/第五章/)
  assert.match(mgmtGrouped[5].group,/第六章/)
})

test('v9.8: 英文教材 Chapter 句中引用过滤、弯撇号归一化防同章分裂与最长页码重叠精准归章',()=>{
  const pages=Array.from({length:120},(_,i)=>({
    text:i===5?'Chapter 1. Preliminaries to Complex Analysis\nBody':
      i===30?'Chapter 2. Cauchy’s Theorem and Its Applications\nBody':
      i===45?'Chapter 2. Cauchy\'s Theorem and Its Applications\nBody':
      i===60?'Chapter 3. Meromorphic Functions and the Logarithm\nBody':
      i===90?'Chapter 4. The Fourier Transform\nBody':
      i===105?'Chapter 10. We derive for it the main term of the asymptotic formula.\nBody':'Body '+i
  }))
  const secs=[
    {id:'s0',start:0,end:4,title:'导论'},
    {id:'s1',start:5,end:29,title:'复平面与全纯函数'},
    {id:'s2',start:30,end:57,title:'柯西定理'},
    {id:'s3',start:58,end:88,title:'亚纯函数与对数'},
    {id:'s4',start:89,end:119,title:'傅里叶变换'}
  ]
  const res=M.inferSectionGroups(pages,secs,'Complex Analysis Stein.pdf',[])
  assert.equal(res.some(s=>/We derive/.test(s.group||'')),false,'英文正文折行句首「Chapter 10. We derive...」绝不可冒充大章')
  assert.equal(res[2].group, "Chapter 2. Cauchy's Theorem and Its Applications",'弯撇号 Cauchy’s 与直撇号 Cauchy\'s 必须归一为同一 Chapter 2')
  assert.match(res[3].group,/Chapter 3/,'跨第58-88页(仅前2页属Ch2、后29页属Ch3)的小节应按最长重叠归入 Chapter 3 而非错漂移到 Chapter 2')
  assert.match(res[4].group,/Chapter 4/,'跨第89-119页的小节应按最长重叠归入 Chapter 4')
})

test('v9.12: 单章超80页课件防括号跨章引用串名、封面相邻章号笔误归一化、与不同编号大章间禁止吞节造成缺页',()=>{
  // 1. Single-chapter >80p slide deck (`ch8.ppt`, 92p) containing "(see\nChapter 22: Object Based Databases)" on P8 must NOT become Chapter 22!
  const ch8Pages=Array.from({length:92},(_,i)=>({
    text:i===0?'Chapter 8: Relational Database Design\nDatabase System Concepts, 6th Ed.':
      i===7?'Object-relational extensions (see\nChapter 22: Object Based Databases)':'Functional dependencies and BCNF slide '+i
  }))
  const ch8Secs=[
    {id:'c8a',start:0,end:25,title:'关系数据库设计目标、函数依赖与范式'},
    {id:'c8b',start:26,end:91,title:'BCNF分解及3NF分解算法'}
  ]
  const ch8Res=M.inferSectionGroups(ch8Pages,ch8Secs,'ch8.ppt',[])
  assert.equal(ch8Res.some(s=>s.group),false,'单章92页 ch8.ppt 内括号跨章引用绝不可把整章改名为 Chapter 22')

  // 2. Even in an unnumbered PDF, parenthetical "(see\nChapter 22: ...)" and adjacent cover typo (P1 Chapter 11 -> P2 Chapter 12 same topic) are ignored!
  const unnumPages=Array.from({length:60},(_,i)=>({
    text:i===0?'Chapter 11: Indexing and Hashing\nCover':
      i===1?'Chapter 12: Indexing and Hashing\nOutline':
      i===7?'Details omitted (see\nChapter 22: Object Based Databases)':'B+ tree index slide '+i
  }))
  const unnumRes=M.inferSectionGroups(unnumPages,[{id:'u1',start:0,end:29,title:'索引基础'},{id:'u2',start:30,end:59,title:'哈希索引'}],'db-notes.pdf',[])
  assert.equal(unnumRes.some(s=>/Chapter 22|Chapter 12/.test(s.group||'')),false,'跨章括号引用与封面 P1/P2 同主题错号笔误绝不可拆分大章')

  // 3. `mergeOverlappingSpineSections` MUST NEVER delete Ch6 P1-18 into Ch2 even when both decks share Silberschatz footers & relational algebra terms!
  const footer='\nDatabase System Concepts - 6th Edition ©Silberschatz, Korth and Sudarshan'
  const dbDocs=[
    {id:'ch2',name:'ch2.ppt',pages:Array.from({length:30},(_,i)=>({text:`Relational Algebra select project union set difference Cartesian product rename relation tuple instructor ${i}`+footer}))},
    {id:'ch6',name:'ch6.ppt',pages:Array.from({length:88},(_,i)=>({text:`Relational Algebra formal select project union set difference Cartesian product rename relation tuple instructor ${i}`+footer}))}
  ]
  const dbSecs=[
    {id:'s2',doc:'ch2',group:'ch2',title:'关系查询语言与关系代数基本运算',concepts:'关系代数、选择、投影、并、集合差、笛卡尔积',start:10,end:24,links:[]},
    {id:'s6a',doc:'ch6',group:'ch6',title:'关系代数基本运算',concepts:'关系代数、选择、投影、并、集合差、笛卡尔积',start:0,end:17,links:[]},
    {id:'s6b',doc:'ch6',group:'ch6',title:'附加运算、空值与除法',concepts:'集合交、自然连接、除法',start:18,end:32,links:[]}
  ]
  const dbMerged=M.mergeOverlappingSpineSections(dbSecs,dbDocs)
  assert.equal(dbMerged.length,3,'不同编号大章（ch2 与 ch6）之间严禁吞并章节导致 ch6 前18页缺页')
  assert.equal(dbMerged.filter(s=>s.doc==='ch6').length,2)
})

test('v9.15: 教材书签提示/有损合并拦截、长尾未分组不倾倒「综合练习与附录」、与同大章异题扫描件防误吞',()=>{
  // 1. formatTocHintsForRange filters noise & returns overlapping book chapters
  const toc=[
    {title:'目录',level:1,start:7},
    {title:'第一章 概述',level:1,start:10},
    {title:'第二章 数学模型',level:1,start:28},
    {title:'第三章 时域分析',level:1,start:99},
    {title:'第四章 稳定性',level:1,start:148},
    {title:'参考文献',level:1,start:437}
  ]
  const hints=M.formatTocHintsForRange(toc,90,180,438)
  assert.match(hints,/P29 第二章 数学模型/)
  assert.match(hints,/P100 第三章 时域分析/)
  assert.match(hints,/P149 第四章 稳定性/)
  assert.equal(/目录|参考文献|第一章/.test(hints),false)

  // 2. isLossyMerge catches Stage-2 dropping Ch3-Ch6 (174p) into 1 stretched section
  const grp=[
    {start:0,end:27,group:'第一章 概述',title:'概述'},
    {start:28,end:98,group:'第二章 数学模型',title:'数学模型'},
    {start:99,end:147,group:'第三章 时域分析',title:'时域分析'},
    {start:148,end:170,group:'第四章 稳定性',title:'稳定性'},
    {start:171,end:214,group:'第五章 根轨迹',title:'根轨迹'},
    {start:215,end:272,group:'第六章 频率法',title:'频率法'}
  ]
  const lossyMerged=[
    {start:0,end:27,group:'第一章 概述',title:'概述'},
    {start:28,end:272,group:'第二章 数学模型',title:'数学模型'}
  ]
  assert.equal(M.isLossyMerge(lossyMerged,grp,{startPage:1,endPage:273}),true,'合并阶段吞掉第三至六章时必须拦截并保留草稿')
  assert.equal(M.isLossyMerge(grp,grp,{startPage:1,endPage:273}),false,'完整保留全部大章的正常合并不得误拦')

  // 3. inferSectionGroups NEVER dumps 19/23 trailing ungrouped textbook sections into "综合练习与附录"
  const smPages=Array.from({length:230},(_,i)=>({text:`P${25+Math.floor(i/10)}-${(i%10)+1} solution step`}))
  const smSecs=Array.from({length:23},(_,i)=>({
    id:`sm${i}`,start:i*10,end:i*10+9,title:`专题 ${i+1}`,
    ...(i===1?{group:'电场'}:i===2?{group:'高斯定律'}:i===3?{group:'电势'}:{})
  }))
  const smRes=M.inferSectionGroups(smPages,smSecs,'Instructor Solutions Manual for Physics Volume 2.pdf',[])
  assert.equal(smRes.some(s=>s.group==='综合练习与附录'),false,'19/23 节未分组时绝不可整体倾倒进「综合练习与附录」')

  // 4. mergeOverlappingSpineSections MUST NOT swallow generic "实验数据处理" across distinct-topic scanned lab PDFs in same chapter
  const labDocs=[
    {id:'l1',name:'非平衡直流电桥.pdf',pages:Array.from({length:5},()=>({text:'',scan:true}))},
    {id:'l2',name:'霍尔法测两种线圈磁场.pdf',pages:Array.from({length:4},()=>({text:'',scan:true}))},
    {id:'d1',name:'20241209_决策树.pdf',pages:[{text:'决策树 ID3 C4.5 信息增益 CART 剪枝'}]},
    {id:'d2',name:'20241222_决策树.pdf',pages:[{text:'决策树 ID3 C4.5 信息增益 CART 剪枝 修订'}]}
  ]
  const labSecs=[
    {id:'a1',doc:'l1',group:'第三章 电学实验',title:'实验数据处理、误差分析与实验讨论',concepts:'数据处理、误差分析、思考题',start:3,end:4},
    {id:'a2',doc:'l2',group:'第三章 电学实验',title:'实验数据处理、误差分析与实验讨论',concepts:'数据处理、误差分析、思考题',start:2,end:3},
    {id:'b1',doc:'d1',group:'决策树',title:'决策树划分准则与剪枝算法',concepts:'信息增益、基尼指数、剪枝',start:0,end:0},
    {id:'b2',doc:'d2',group:'决策树',title:'决策树划分准则与剪枝算法',concepts:'信息增益、基尼指数、剪枝',start:0,end:0}
  ]
  const mergedLabs=M.mergeOverlappingSpineSections(labSecs,labDocs)
  assert.equal(mergedLabs.filter(s=>s.doc==='l1'||s.doc==='l2').length,2,'同大章下不同实验纯扫文档的通用节名绝不可互相吞并导致缺页')
  assert.equal(mergedLabs.filter(s=>s.doc==='d1'||s.doc==='d2').length,1,'同名同主题双版课件（决策树）仍正常折叠去重')
})
