const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const {join}=require('node:path')
const {tmpdir}=require('node:os')
const {createServer}=require('../server')
const L=require('../study.mjs')

test('章节按标题和分页划分，检索保留跨资料的来源页码',()=>{
  const pages=L.pagesFromText('# 导论\r\n矩阵由行列组成。\f行列式用于计算。\n第二章 向量\n向量空间')
  const a={pages,id:'a'},b={pages:L.pagesFromText('另一份讲义中的向量'),id:'b'}
  assert.deepEqual(L.sections(a).map(t=>[t.title,t.start,t.end]),[['导论',0,1],['第二章 向量',2,2]])
  assert.deepEqual(L.search([b,a],'向量空间').map(t=>[t.doc,t.i]),[['a',2],['b',0]])
  assert.equal(L.pagesFromText('文'.repeat(6000)).map(p=>p.text).join('').length,6000)
})
test('答案比较忽略全半角、大小写和空白，但区分正负号',()=>{
  assert.ok(L.equal('Ａ ＢＣ','abc'))
  assert.ok(!L.equal('5','-5'))
})
test('助手出题采用逐行文本，拒绝缺失解析或无正确选项的题目',()=>{
  const ref={doc:'a',i:0}
  const qs=L.parseQuiz(['单选｜题干｜甲｜解析｜1｜乙¦丙','多选｜多选题｜甲¦乙｜解释｜1｜甲¦乙¦丙','判断｜判断题｜错｜解析｜1','填空｜残缺题','证明｜问题｜答案｜理由｜1'].join('\n'),[ref])
  assert.deepEqual(qs.map(q=>q.kind),['多选','判断','证明'])
  assert.ok(qs.every(q=>q.ref===ref))
})
test('阅读器资源与图片接口受本机来源保护，图片只写入对应工作目录',async t=>{
  const dir=await fs.mkdtemp(join(tmpdir(),'forklearn-figure-'))
  const server=createServer(undefined,undefined,undefined,{workspaces:dir})
  t.after(async()=>{server.close();await fs.rm(dir,{recursive:true,force:true})})
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const base='http://127.0.0.1:'+server.address().port
  const send=(path,body,tree='topic',origin=base)=>fetch(base+path,{method:'POST',body,headers:{Origin:origin,'Content-Type':'image/png','X-ForkLearn-Agent':'api','X-ForkLearn-Tree':tree}})
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
  assert.equal((await send('/api/ocr',png,'topic','https://example.org')).status,403)
  assert.equal((await send('/api/figure',png,'../topic')).status,400)
  assert.equal((await send('/api/ocr','not png')).ok,false)
  const out=await (await send('/api/figure',png)).json()
  assert.match(out.name,/^figure-[a-f0-9-]+[.]png$/)
  assert.deepEqual(await fs.readFile(join(dir,'topic',out.name)),png)
  for(const path of ['/study-lib.js','/study.js','/study.css','/pdf/build/pdf.mjs','/pdf/build/pdf.worker.min.mjs']){
    const res=await fetch(base+path)
    assert.equal(res.status,200)
    await res.body.cancel()
  }
  assert.equal((await fetch(base+'/pdf/build/package.json')).status,404)
})

test('演示文稿书签按编号分组，保留子标题并合并重复编号',()=>{
  const pages=['课程简介','1.1 示例\n1.1.1 概念','定义','1.1.2示范','1.1.2 示范（续）','案例'].map(text=>({title:text.split('\n')[0],text}))
  assert.deepEqual(L.sections({id:'doc',pages:L.organizePages(pages)}).map(c=>[c.title,c.start,c.end]),[
    ['课程简介',0,0],['1.1.1 概念',1,2],['1.1.2 示范',3,5]
  ])
})
test('课件文字层移除微小辅助读音，保留可见公式、正文和置后的标题',()=>{
  const item=(str,y,h)=>({str,transform:[h,0,0,h,0,y],hasEOL:true})
  const items=[item('2',8,16),item('开 始 公 式',360,1),item('𝑥 + 𝑦',340,18),item('练习',480,40)]
  const viewport={width:960,height:540,convertToViewportPoint:(x,y)=>[x,540-y]}
  const page=L.pdfPage(items,viewport,'幻灯片 2',1)
  assert.equal(page.text,'练习\n𝑥 + 𝑦')
  assert.ok(page.layout.bodyLength>0)
  assert.equal(L.pdfPage([items[0],items[3]],viewport,'幻灯片 2',1).layout.bodyLength,0)
  assert.equal(L.visiblePDF(items,false).length,4)
})
test('识别到课件底部页码才清理同一页脚的徽标噪声',()=>{
  const lines=['正文','7','O'].map((text,i)=>({text,box:{y:[200,965,944][i],height:20}}))
  assert.deepEqual(L.slideOCR(lines,1000,7),[lines[0]])
  assert.deepEqual(L.slideOCR(lines,1000,8),lines)
})
test('课件文字接续长句的排版断行，不将相邻项目或小节标题合并',()=>{
  const text='1.2.3 示例\n• 这是一个用来验证长句排版换行的示例，上一行最后一个词被拆\n成了两行。\n• 下一项单独保留。'
  assert.equal(L.exerciseText(text),text.replace('拆\n成','拆成'))
})
test('Markdown 子标题不再逐条碎裂分页，BM25 跨资料检索定位高相关窗口并保持多样性',()=>{
  const md='# 第一章\n## 1.1 概述\n### 要点一\n简短说明。\n### 要点二\n另一条说明。\n## 1.2 核心算法\n正文内容。'
  const pages=L.pagesFromText(md)
  assert.ok(pages.length<=3,'三级标题应合并在父节内，而非碎成 5 页')
  const denseOther={id:'notes',pages:[{title:'总复习',text:'数据属性与数据拆分、算法概述、系统特征。'.repeat(25)+'\nC4.5 增益率启发式定义在此页末尾。'}]}
  const exactSlide={id:'slide',pages:[{title:'C4.5 增益率',text:'C4.5 算法先找信息增益高于平均水平的属性，再选择增益率最高的划分属性。'}]}
  const hits=L.search([denseOther,exactSlide],'C4.5 算法的增益率怎么算？与信息增益有什么区别',4,{diverse:true})
  assert.equal(hits[0].doc,'slide')
  assert.equal(hits[1].doc,'notes')
  assert.ok(L.excerpt(denseOther.pages[0].text,hits[1].at,120).includes('C4.5'))
})
test('助手出题采样覆盖全范围，且解析器兼容常见真实模型格式与公式竖线',()=>{
  const refs=Array.from({length:20},(_,i)=>({doc:'d',i}))
  const src=refs.map((ref,i)=>({text:'第 '+(i+1)+' 页内容：'+(i===19?'后剪枝对比':'概念说明'),ref}))
  const picked=L.pickQuizSources(src,{focus:'后剪枝',limit:6,maxChars:4000})
  assert.equal(picked.length,6)
  assert.ok(picked.some(x=>x.ref.i===0)&&picked.some(x=>x.ref.i===19))
  const raw=[
    '以下是为您生成的练习题：',
    '单选题｜关于信息熵 Ent(D)，以下正确的是？｜A｜熵越小纯度越高｜[1]｜A. 熵越小纯度越高¦B. 熵越大纯度越高',
    '多选题｜关于信息增益公式 |Dᵥ|/|D| 的说法正确的有？｜A、B｜权重与样本数成正比｜[2][3]｜A. |Dᵥ|/|D| 是分支权重¦B. 增益越大纯度提升越大¦C. 偏好取值少的属性',
    '判断题｜单类别样本集的信息熵为 0。｜正确｜Ent(D)=0｜[1]｜无',
    '计算题 | 已知正反例各半，求信息熵 | 1 比特 | -2*(0.5)log2(0.5)=1 | 2 | 无',
  ].join('\n')
  const {items,skipped}=L.parseQuizDetailed(raw,refs)
  assert.equal(items.length,4)
  assert.equal(skipped.length,0)
  assert.deepEqual(items.map(q=>q.kind),['单选','多选','判断','计算'])
  assert.equal(items[0].answer,'A. 熵越小纯度越高')
  assert.equal(items[0].ref,refs[0])
  assert.equal(items[1].answer,'A. |Dᵥ|/|D| 是分支权重¦B. 增益越大纯度提升越大')
  assert.deepEqual(items[1].refs,[refs[1],refs[2]])
  assert.equal(items[2].answer,'对')
  assert.equal(items[3].ref,refs[1])
})
test('服务端问答接口支持大章节纯文本上下文并保持上限保护',async t=>{
  const s=createServer(async(engine,prompt)=>({answer:'len='+prompt.length}))
  await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve))
  t.after(()=>s.close())
  const url='http://127.0.0.1:'+s.address().port
  const send=body=>fetch(url+'/api/ask',{method:'POST',headers:{origin:url,'content-type':'text/plain','X-ForkLearn-Agent':'claude'},body})
  const okRes=await send('测'.repeat(120000))
  assert.equal(okRes.status,200)
  assert.deepEqual(await okRes.json(),{answer:'len=120000'})
  const tooBig=await send('a'.repeat(800000))
  assert.equal(tooBig.status,413)

  // /api/material stages original files safely inside the topic workspace and rejects invalid traversal headers
  const badMat=await fetch(url+'/api/material',{method:'POST',headers:{origin:url,'X-ForkLearn-Agent':'api','X-ForkLearn-Tree':'../bad','X-ForkLearn-Doc':'d1','X-ForkLearn-Ext':'pdf'},body:'pdf-bytes'})
  assert.equal(badMat.status,400)
})
test('视频字幕解析支持 B 站 BCC、SRT、WebVTT、ASS 与粘贴时间戳，并生成安全跳转链接',()=>{
  const bcc=JSON.stringify({body:[
    {from:0,to:5,content:'今天讲动态规划状态转移'},
    {from:60,to:68,content:'先定义最优子结构'},
    {from:260,to:268,content:'下面看背包问题的复杂度分析'},
  ]})
  const bccPages=L.parseSubtitle(bcc,'bcc')
  assert.equal(bccPages.length,2)
  assert.equal(bccPages[0].startSec,0)
  assert.equal(bccPages[1].startSec,260)
  assert.ok(bccPages[0].text.includes('[00:00]')&&bccPages[0].text.includes('[01:00]'))

  const vtt='WEBVTT\n\n00:00:01.000 --> 00:00:03.000\n<c>Hello</c>\n\n00:00:03.000 --> 00:00:05.000\nHello world\n\n00:05:10.000 --> 00:05:15.000\nSecond topic'
  const vttPages=L.parseSubtitle(vtt,'vtt')
  assert.equal(vttPages.length,2)
  assert.ok(vttPages[0].text.includes('Hello world')&&!vttPages[0].text.includes('<c>'))

  const srt='1\n00:00:05,000 --> 00:00:09,000\n第一段重点公式\n\n2\n00:06:00,000 --> 00:06:05,000\n第二段例题推导'
  assert.equal(L.parseSubtitle(srt,'srt').length,2)

  const ass='[Events]\nDialogue: 0,0:01:10.00,0:01:15.00,Default,,0,0,0,,{\\an8}拉格朗日乘数法\\N几何意义'
  const assPages=L.parseSubtitle(ass,'ass')
  assert.equal(assPages.length,1)
  assert.equal(assPages[0].startSec,70)
  assert.ok(assPages[0].text.includes('拉格朗日乘数法 几何意义')&&!assPages[0].text.includes('\\an8'))

  const pasted='[00:12] 开场引入梯度下降\n[05:30] 讨论学习率震荡原因'
  const pastedPages=L.parseSubtitle(pasted)
  assert.equal(pastedPages.length,2)
  assert.equal(pastedPages[1].startSec,330)

  assert.equal(L.videoTimestampUrl('https://www.bilibili.com/video/BV1xx411c7mD?p=2',754),'https://www.bilibili.com/video/BV1xx411c7mD?p=2&t=754')
  assert.equal(L.videoTimestampUrl('https://youtu.be/abc12345',95),'https://youtu.be/abc12345?t=95s')
  assert.equal(L.videoTimestampUrl('javascript:alert(1)',10),'')
  assert.equal(L.videoTimestampUrl('http://insecure.example/v',10),'')
  assert.equal(L.formatTime(3725),'1:02:05')
})
test('出题参考提取自动识别课件例题、课后习题与真题作业，并按自然语言考试重点提示词排序',()=>{
  assert.equal(L.classifyPracticePage('例 3.2 已知某系统页大小为 4KB，求二级页表项数。\n解：按地址位数划分。','虚拟内存'),'example')
  assert.equal(L.classifyPracticePage('课后习题\n1. 比较快表 TLB 与多级页表的访问延迟。','本章习题'),'exercise')
  assert.equal(L.classifyPracticePage('Example 4.2. Prove Doob inequality.\nSolution: Apply optional stopping.'),'example')
  assert.equal(L.classifyPracticePage('Exercises\n1. Show that X_n is a martingale.'),'exercise')
  assert.equal(L.classifyPracticePage('框架的例子\n框架名：<学生>\n姓名：单位（汉字）\n学号：范围（8位数字）\n班级：缺省（计科2301）','框架的例子'),'example')
  assert.equal(L.classifyPracticePage('德摩根律证明\n用真值表验证 ¬(P∨Q) ⟺ ¬P∧¬Q，列出 P、Q 所有真值组合即可得证。','德摩根律证明'),'example')
  assert.equal(L.classifyPracticePage('Case Study: Deadlock Recovery\nProcess A holds R1 and waits for R2 while B holds R2 and waits for R1.','Case Study'),'example')
  assert.equal(L.classifyPracticePage('目录与举例说明\n第一章 绪论 第二章 线性回归','目录与举例说明'),'')
  assert.equal(L.classifyPracticePage('本章介绍操作系统的基本概念与发展历史。','绪论'),'')

  const slides={id:'d1',name:'操作系统课件.pdf',type:'课件',pages:[
    {title:'进程概述',text:'进程是资源分配的基本单位。'},
    {title:'虚拟内存例题',text:'例 4.1 某机采用二级页表与 TLB 快表，求有效访问时间。\n解：EAT = α(t+m)+(1-α)(t+3m)。'},
    {title:'第4章课后习题',text:'课后习题：1. 计算页表占用空间与缺页率；2. 对比 LRU 与 Clock 算法。'},
    {title:'文件系统',text:'索引节点 inode 用于存放文件元数据。'},
  ]}
  const pastExam={id:'d2',name:'2023真题.pdf',type:'往年题',pages:[
    {title:'选择题',text:'第1题：关于进程状态转换，下列说法错误的是？'},
    {title:'综合计算题',text:'第45题（15分）：某计算机支持二级页表和 TLB，给出虚拟地址 0x1A2B3C，求物理地址与缺页处理流程。'},
  ]}
  const hw={id:'d3',name:'内存管理作业.pdf',type:'作业',pages:[
    {title:'作业三',text:'画出 Clock 页面置换算法在引用串下的替换过程并求缺页次数。'},
  ]}

  // Natural-language continuous Chinese prompt without spaces still ranks matching pages first
  const picked=L.pickQuizSources(slides.pages.map((p,i)=>({text:p.text,ref:{doc:'d1',i}})),{focus:'重点考虚拟内存二级页表和TLB快表计算',limit:2,maxChars:4000})
  assert.ok(picked.some(x=>x.ref.i===1))

  const refs=L.extractPracticeRefs([slides,pastExam,hw],{
    scopeDocs:[slides],refDocs:[pastExam,hw],query:'重点考虚拟内存二级页表与TLB命中率计算和Clock置换',includeExamples:true
  })
  assert.equal(refs.examples.length,2)
  assert.ok(refs.examples.some(x=>x.kind==='example'&&x.ref.i===1))
  assert.ok(refs.examples.some(x=>x.kind==='exercise'&&x.ref.i===2))
  assert.equal(refs.pastPapers.length,3)
  assert.equal(refs.pastPapers[0].ref.doc,'d2')
  assert.equal(refs.pastPapers[0].ref.i,1)
})
test('按章节知识图归类追问分支，未知深度回到「标准」',()=>{
  const study={
    docs:[{id:'d1',name:'操作系统.pdf',pages:[{text:'p1'},{text:'p2'},{text:'p3'},{text:'p4'}]}],
    sections:[
      {id:'s1',doc:'d1',start:0,end:1,title:'第一章 进程管理',state:2},
      {id:'s2',doc:'d1',start:2,end:3,title:'第二章 虚拟内存',state:3},
      {id:'s3',doc:'d1',start:3,end:3,title:'第三章 文件系统',state:0},
    ],
    notes:[{id:'n1',title:'TLB 命中率',text:'EAT 公式',pinned:true,ref:{doc:'d1',i:2}}],
    cards:[{id:'c1',front:'缺页异常步骤',back:'...',ref:{doc:'d1',i:2}}],
    quizzes:[{id:'q1',items:[{correct:false,ref:{doc:'d1',i:2}}]}]
  }
  const root={id:'r1',parent:null,messages:[{id:'m1',role:'assistant',text:'虚拟内存讲解',refs:[{doc:'d1',i:2}]}]}
  const bMem={id:'b1',parent:'r1',anchor:{mid:'m1'},title:'为什么二级页表省空间？',messages:[{id:'m2',role:'user',text:'...'}]}
  const bGen={id:'b2',parent:'r1',anchor:{mid:'other'},title:'整体复习时间怎么安排？',messages:[{id:'m3',role:'user',text:'...'}]}
  const all=[root,bMem,bGen]

  assert.equal(L.resolveNodeSection(study,bMem,all)?.id,'s2')
  assert.equal(L.resolveNodeSection(study,bGen,all),null)

  const lanes=L.mapTreeBySection(study,root,all)
  assert.equal(lanes.length,4)
  assert.equal(lanes[1].branches.length,1)
  assert.equal(lanes[1].branches[0].id,'b1')
  assert.equal(lanes[1].notesCount,1)
  assert.equal(lanes[1].cardsCount,1)
  assert.equal(lanes[1].accuracy,0)
  assert.equal(lanes[3].key,'general')
  assert.equal(lanes[3].branches[0].id,'b2')

  assert.equal(L.goalProfile('unknown').id,'score')
})

test('章节节点及其下的追问都归到对应的大纲章节；学习深度三档改名但编号不变',()=>{
  const study={sections:[{id:'s1',title:'进程',doc:'d1',start:0,end:3},{id:'s2',title:'虚拟内存',doc:'d1',start:4,end:9}],docs:[]}
  const root={id:'r',parent:null,messages:[]}
  const chapter={id:'c2',parent:'r',chapter:'s2',messages:[{id:'m1',role:'assistant',text:'讲解'}]}
  const branch={id:'b',parent:'c2',anchor:{mid:'m1',start:0,end:2,quote:'讲解'},messages:[]}
  const all=[root,chapter,branch]
  assert.equal(L.resolveNodeSection(study,chapter,all)?.id,'s2')
  assert.equal(L.resolveNodeSection(study,branch,all)?.id,'s2')
  assert.deepEqual(L.GOAL_TIERS.map(g=>[g.id,g.label]),[['pass','速览'],['score','标准'],['deep','深入']])
  assert.match(L.goalProfile('deep').teachInstruction,/学习深度：深入/)
})

test('AI 批改的判定只看开头几行，支持加粗等 Markdown 写法',()=>{
  assert.equal(L.gradeVerdict('判定：正确\n得分点……'),'right')
  assert.equal(L.gradeVerdict('**判定：部分正确**\n少了单位'),'partial')
  assert.equal(L.gradeVerdict('判定: 错误'),'wrong')
  assert.equal(L.gradeVerdict('先看题目。\n\n\n\n\n判定：正确'),null)
  assert.equal(L.gradeVerdict(''),null)
})

test('出题结果按行解析成题卡数据，选择题选项与答案对得上',()=>{
  const {items,skipped}=L.parseQuizDetailed(['单选｜TLB 的作用是？｜加速地址转换｜TLB 缓存页表项｜1｜加速地址转换¦扩大内存¦减少缺页',
    '计算｜命中率 90%，求 EAT｜120ns｜代入公式｜1,2｜','坏行没有竖线'].join('\n'),[{doc:'d',i:0},{doc:'d',i:1}])
  assert.deepEqual(items.map(q=>q.kind),['单选','计算'])
  assert.equal(items[0].answer,'加速地址转换')
  assert.deepEqual(items[1].refs,[{doc:'d',i:0},{doc:'d',i:1}])
  assert.equal(skipped.length,0)
})

test('没有写进 $…$ 的 LaTeX 会被补上分隔符，代码、链接和已有公式保持原样',()=>{
  assert.equal(L.wrapBareLatex('其中 \\alpha 是命中率'),'其中 \\(\\alpha\\) 是命中率')
  assert.equal(L.wrapBareLatex('\\frac{a}{b} + \\sqrt{x}'),'$$\\frac{a}{b} + \\sqrt{x}$$')
  assert.equal(L.wrapBareLatex('已有 $\\frac{1}{2}$'),'已有 $\\frac{1}{2}$')
  assert.equal(L.wrapBareLatex('`\\alpha` 是代码'),'`\\alpha` 是代码')
  assert.equal(L.wrapBareLatex('```\n\\frac{1}{2}\n```'),'```\n\\frac{1}{2}\n```')
  assert.equal(L.wrapBareLatex('路径 C:\\Users\\new'),'路径 C:\\Users\\new')
  assert.equal(L.wrapBareLatex('看 https://x.org/\\alpha'),'看 https://x.org/\\alpha')
  assert.match(L.mathRule,/\$…\$/)
})

test('导入时按文件名、格式和内容预判资料类型，并给出理由',()=>{
  const g=(n,e,p=[])=>L.guessDocType(n,e,p).type
  assert.equal(g('2023期末真题.pdf','pdf'),'往年题')
  assert.equal(g('期末复习重点.docx','docx'),'老师重点')
  assert.equal(g('第3章作业.docx','docx'),'作业')
  assert.equal(g('hw3.pdf','pdf'),'作业')
  assert.equal(g('操作系统.pptx','pptx'),'课件')
  assert.equal(g('线代 notebook.pdf','pdf'),'笔记')
  assert.equal(g('B站.bcc','bcc'),'视频字幕')
  assert.equal(g('scan001.pdf','pdf',[{text:'一、选择题（每题 2 分）\n1.（2分）下列…\n姓名____学号____'}]),'往年题')
  assert.equal(g('无标题.pdf','pdf',Array.from({length:120},()=>({text:'正文'}))),'课本')
  assert.equal(g('拍照.jpg','jpg',[{text:'',scan:true}]),'笔记')
  const r=L.guessDocType('资料.pdf','pdf',[{text:'第一章 引言'}])
  assert.equal(r.type,'讲义')
  assert.ok(r.reason)
  assert.ok(L.DOC_TYPES.includes('其他'))
})

test('大纲回答末尾的「类型更正」只认已有编号和合法类型，同一资料只取第一条',()=>{
  const docs=[{id:'a',type:'讲义'},{id:'b',type:'讲义'},{id:'c',type:'往年题'}]
  const raw='D1｜1｜3｜进程｜…\n类型更正｜D2｜往年题\n**类型更正｜D2｜作业**\n类型更正｜D3｜往年题\n类型更正｜D9｜课本\n类型更正｜D1｜随便'
  assert.deepEqual(L.typeCorrections(raw,docs),[{doc:'b',type:'往年题'}])
})

test('笔记本分重点和错题两栏，按大纲章节顺序归组，错题按题干去重并可移出',()=>{
  const study={sections:[{id:'s1',title:'进程',doc:'d',start:0,end:2},{id:'s2',title:'内存',doc:'d',start:3,end:5}],
    notes:[{id:'n1',text:'TLB 是快表',ref:{doc:'d',i:4}},{id:'n2',text:'讲解里的一句',ref:{node:'c1',mid:'m'}},{id:'n3',text:'无出处'},
      {id:'n4',kind:'公式',pinned:true,mastered:true,title:'旧笔记',text:'旧字段照常显示',ref:{doc:'d',i:0}}],
    quizzes:[{chapter:'s1',items:[{kind:'单选',prompt:'A?',answer:'甲',why:'因',options:['甲','乙'],correct:false,response:'乙'},{prompt:'B?',correct:true}]},
      {node:'c1',items:[{kind:'简答',prompt:'A ?',answer:'x',why:'y',correct:false},{kind:'计算',prompt:'C?',answer:'1',why:'z',correct:false,cleared:true}]},
      {items:[{kind:'判断',prompt:'旧练习的错题',answer:'对',why:'w',correct:false,ref:{doc:'d',i:4}}]}]}
  const g=L.notebookGroups(study,{nodeSection:id=>id==='c1'?study.sections[1]:null})
  assert.deepEqual(g.highlights.map(x=>[x.title,x.items.length]),[['进程',1],['内存',2],['未归入章节',1]])
  assert.deepEqual(g.wrong.map(x=>[x.title,x.items.map(i=>i.q.prompt)]),[['进程',['A?']],['内存',['旧练习的错题']]])
  assert.deepEqual(g.counts,{highlights:4,wrong:2})
  const md=L.exportNotebookMarkdown('操作系统',g,{outline:'## 第一章\n- 要点',caption:ref=>'p.'+(ref.i+1)})
  assert.match(md,/^# 操作系统 · 复习笔记/)
  assert.match(md,/## 复习提纲[\s\S]*## 重点[\s\S]*### 进程[\s\S]*\*\*旧笔记\*\* 旧字段照常显示（p\.1）[\s\S]*## 错题/)
  assert.match(md,/- 我的答案：乙\n- 参考答案：甲\n- 解析：因/)
  assert.ok(!('grade' in L)&&!('parseCards' in L)&&!('NOTE_KINDS' in L)&&!('nextStudyActions' in L))
})

test('单选答案与选项略有出入时取明显最接近的选项，分不清就跳过',()=>{
  const near=L.parseQuizDetailed('单选｜第一步是什么？｜准备数据集（划分训练集与验证集）并初始化参数｜解析｜1｜准备数据集并初始化参数¦前向传播计算预测输出¦反向传播求各层梯度',[])
  assert.deepEqual(near.items.map(q=>q.answer),['准备数据集并初始化参数'])
  const vague=L.parseQuizDetailed('单选｜哪个对？｜前向传播｜解析｜1｜前向传播计算¦前向传播输出¦反向传播',[])
  assert.equal(vague.items.length,0)
  assert.equal(vague.skipped.length,1)
})

test('未提交的自评只影响待复习列表，不计为答错',()=>{
  const {notebookGroups}=require('../study.mjs')
  const q={prompt:'如何计算？',answer:'参考答案'}
  const s={quizzes:[{items:[q]}]}
  for(const review of ['已懂','仍有疑问','稍后重做']){
    q.review=review
    assert.equal(notebookGroups(s).counts.wrong,review==='已懂'?0:1)
    assert.equal(q.correct,undefined)
  }
  q.cleared=true
  assert.equal(notebookGroups(s).counts.wrong,0)
})

test('多行 $$ 公式块不被按行二次包裹，含行内代码的行仍能包裹裸 LaTeX；专属练习节点与 B 站分 P 视频资料归组正确',()=>{
  const multi='一般形式：\n\n$$\n\\mathcal{F}=\\langle N;\\,S_1,\\dots,S_n\\rangle,\\\\\nS_i=\\{(f_{ij},v_{ij})\\mid j=1\\}\n$$\n\n元符号 `::=` 用于定义 \\langle\\text{槽}\\rangle。'
  const wrapped=L.wrapBareLatex(multi)
  assert.ok(!/\$\$\s*\$\$/.test(wrapped),'多行 $$ 内部不应再次插入 $$')
  assert.ok(wrapped.includes('$$\n\\mathcal{F}=\\langle N;\\,S_1,\\dots,S_n\\rangle,\\\\\nS_i=\\{(f_{ij},v_{ij})\\mid j=1\\}\n$$'))
  assert.ok(wrapped.includes('`::=` 用于定义 \\(\\langle\\text{槽}\\rangle\\)'))

  // Dedicated practice node + per-question doubt branch map to the outline section
  const study={sections:[{id:'s1',title:'进程',doc:'d1',start:0,end:2},{id:'s2',title:'内存',doc:'d1',start:3,end:6}],docs:[],notes:[],quizzes:[]}
  const root={id:'r',parent:null,messages:[]}
  const ch={id:'c2',parent:'r',chapter:'s2',messages:[]}
  const prac={id:'p2',parent:'c2',practice:'s2',messages:[{id:'qm',role:'assistant',text:'单选｜问题｜甲｜解析｜1｜甲¦乙'}]}
  const doubt={id:'d2',parent:'p2',anchor:{mid:'qm',start:3,end:5,quote:'问题'},messages:[]}
  const all=[root,ch,prac,doubt]
  assert.equal(L.resolveNodeSection(study,prac,all)?.id,'s2')
  assert.equal(L.resolveNodeSection(study,doubt,all)?.id,'s2')

  // Multi-part Bilibili course video metadata turns into structured pages with ?p= jump URLs
  const vPages=L.videoPagesFromMeta({
    title:'操作系统全套精讲',
    desc:'配套期末复习',
    parts:[{page:1,title:'进程与线程',duration:900},{page:2,title:'虚拟内存与分页',duration:1260}]
  })
  assert.equal(vPages.length,2)
  assert.equal(vPages[1].partPage,2)
  assert.equal(L.videoTimestampUrl('https://www.bilibili.com/video/BV1xx411c7mD',0,2),'https://www.bilibili.com/video/BV1xx411c7mD?p=2')
  assert.equal(L.extractBilibiliBvid('https://www.bilibili.com/video/BV1xx411c7mD?p=2'),'BV1xx411c7mD')
})

test('多份复习资料共享同一套大纲：选定唯一主干资料类型，课本/PPT/整理笔记通过 links 共享章节并归组笔记与分支',()=>{
  const textbook={id:'tb',name:'操作系统教材.pdf',type:'课本',pages:[{text:'教材第1章'},{text:'教材第2章'}]}
  const ppt={id:'ppt',name:'操作系统课件.pdf',type:'课件',pages:[{text:'课件第1页'},{text:'课件第2页'}]}
  const summary={id:'sum',name:'期末核心考点整理.md',type:'讲义',pages:[{text:'考点汇总'}]}
  const past={id:'past',name:'2024真题.pdf',type:'往年题',pages:[{text:'真题'}]}

  // Textbook + PPT + Summary Notes + Past Paper -> PPT is the single spine, others are linked companions
  const picked1=L.pickSharedOutlineDocs([textbook,ppt,summary,past])
  assert.deepEqual(picked1.spine.map(d=>d.id),['ppt'])
  assert.deepEqual(picked1.companions.map(d=>d.id),['tb','sum','past'])

  // Textbook + Summary Notes (guessed as 讲义) -> full Textbook stays spine, Summary Notes is companion
  const picked2=L.pickSharedOutlineDocs([textbook,summary])
  assert.deepEqual(picked2.spine.map(d=>d.id),['tb'])
  assert.deepEqual(picked2.companions.map(d=>d.id),['sum'])

  // Multi-part PPTs of the same course stay together in the spine
  const ppt2={id:'ppt2',name:'操作系统课件_下半学期.pdf',type:'课件',pages:[{text:'课件下半'}]}
  const picked3=L.pickSharedOutlineDocs([ppt,ppt2,textbook])
  assert.deepEqual(picked3.spine.map(d=>d.id),['ppt','ppt2'])
  assert.deepEqual(picked3.companions.map(d=>d.id),['tb'])

  // Notes and Q&A branches referencing a linked companion material page belong to the shared chapter
  const sec={id:'s-vm',title:'虚拟内存',doc:'ppt',start:0,end:1,links:[{doc:'tb',start:1,end:1},{doc:'sum',start:0,end:0}]}
  const study={sections:[sec],docs:[ppt,textbook,summary],notes:[{id:'n1',text:'教材页表补充',ref:{doc:'tb',i:1}}],quizzes:[]}
  assert.equal(L.resolveNoteSection(study,study.notes[0])?.id,'s-vm')
  assert.deepEqual(L.notebookGroups(study).highlights.map(g=>[g.title,g.items.length]),[['虚拟内存',1]])
  const root={id:'r',parent:null,messages:[]}
  const figBranch={id:'fb',parent:'r',messages:[{id:'m1',role:'user',text:'问教材图',refs:[{doc:'tb',i:1}]}]}
  assert.equal(L.resolveNodeSection(study,figBranch,[root,figBranch])?.id,'s-vm')

  // Natural conceptual teaching tiers, non-duplicate figure rule, and inline slide anchors
  const scoreTier=L.goalProfile('score')
  assert.ok(!/1200[–-]1800/.test(scoreTier.teachInstruction),'默认标准讲解不应再限制压缩字数')
  assert.match(scoreTier.teachInstruction,/例题|推导/)
  assert.match(L.slideLinkRule,/#ref-序号/)
  assert.match(L.slideLinkRule,/不要写 \[1\]/)
  assert.match(L.figureRule,/严禁.*图片语法|不要.*重复贴/)
  assert.match(L.figureRule,/#ref-序号/)
  assert.match(L.styleRule,/这一节记住/)
  assert.match(L.styleRule,/流水账|机械报页码/)

  // Importance-calibrated smart question count (not hardcoded to 5-7!) & notebook question bookmarking
  const lightG=L.estimateSectionQuizGuide({title:'1.1 课程概述与引言',start:0,end:5,concepts:'背景、历史'},0)
  const stdG=L.estimateSectionQuizGuide({title:'2.2 解释与真值表',start:8,end:15,concepts:'解释、真值、可满足'},0)
  const heavyG=L.estimateSectionQuizGuide({title:'2.3 框架表示法',start:65,end:85,concepts:'框架、槽、侧面、继承、BNF'},4)
  assert.equal(lightG.tier,'light')
  assert.equal(lightG.range,'1–2 道')
  assert.equal(stdG.tier,'standard')
  assert.equal(stdG.range,'2–4 道')
  assert.equal(heavyG.tier,'core')
  assert.equal(heavyG.range,'6–10 道')

  const qWrong={id:'q1',kind:'单选',prompt:'错题示例',answer:'A',why:'解析A',correct:false,response:'B'}
  const qStarSubj={id:'q2',kind:'简答',prompt:'收藏简答题',answer:'答点',why:'解析',bookmarked:true}
  const qRightStar={id:'q3',kind:'判断',prompt:'答对但收藏',answer:'对',why:'解析',correct:true,bookmarked:true}
  const nbStudy={sections:[sec],docs:[ppt],notes:[],quizzes:[{chapter:'s-vm',items:[qWrong,qStarSubj,qRightStar]}]}
  assert.equal(L.notebookGroups(nbStudy).counts.wrong,3)
  // Marking understood ("已懂") clears both wrong and bookmarked questions from the notebook
  qWrong.cleared=true
  qStarSubj.cleared=true;delete qStarSubj.bookmarked
  assert.equal(L.notebookGroups(nbStudy).counts.wrong,1)
})

test('讲解去套话与礼貌页过滤、Markdown 表格/公式块不腰斩、以及二进制 .ppt / .doc 解析',()=>{
  // 1. Courtesy / ending slides are skipped, while real content slides stay
  assert.equal(L.isCourtesySlide('谢谢观看！'),true)
  assert.equal(L.isCourtesySlide('99 | Thank you for your attention!'),true)
  assert.equal(L.isCourtesySlide('Q & A'),true)
  assert.equal(L.isCourtesySlide('MYCIN 专家系统的推理机与知识库分离'),false)
  for(const tier of L.GOAL_TIERS){
    assert.match(tier.teachInstruction,/开门见山/)
    assert.match(tier.teachInstruction,/谢谢观看/)
  }

  // 2. Markdown pagination preserves fenced code blocks, tables, and embedded image markers
  const longIntro='导言段落。'.repeat(450)
  const mdTable=['| 算法 | 时间复杂度 | 空间复杂度 |','| --- | --- | --- |',...Array.from({length:25},(_,k)=>`| 方法${k+1} | O(n log n) | O(n) |`)].join('\n')
  const mdPages=L.pagesFromText(`# 核心对比\n${longIntro}\n${mdTable}\n[[IMAGE:word/media/image1.png]]`)
  const tablePage=mdPages.find(p=>p.text.includes('| 算法 |'))
  assert.ok(tablePage&&tablePage.text.includes('| 方法25 |'),'Markdown 表格不应在中间被分页截断')
  assert.deepEqual(mdPages.at(-1).images,['word/media/image1.png'])

  // Helper to build a minimal valid MS-CFB (OLE2) container in memory for .ppt and .doc tests
  function buildMinimalCFB(streams){
    const secSize=512
    const padSec=u8=>{const n=Math.max(1,Math.ceil(u8.length/secSize));const out=new Uint8Array(n*secSize);out.set(u8);return {buf:out,secs:n}}
    // Force streams >= 4096 bytes so they use regular FAT sectors directly
    const prepared=streams.map(s=>{
      const raw=s.data.length>=4096?s.data:(()=>{const b=new Uint8Array(4096);b.set(s.data);return b})()
      const p=padSec(raw)
      return {name:s.name,size:raw.length,buf:p.buf,secs:p.secs}
    })
    // Sector 0 = FAT, Sector 1 = Directory, Sectors 2.. = stream data
    let nextSec=2
    for(const p of prepared){p.startSec=nextSec;nextSec+=p.secs}
    const totalSecs=nextSec
    const file=new Uint8Array((1+totalSecs)*secSize)
    const dv=new DataView(file.buffer)
    // Header
    dv.setUint32(0,0xE011CFD0,true);dv.setUint32(4,0xE11AB1A1,true)
    dv.setUint16(24,0x003E,true);dv.setUint16(26,0x0003,true);dv.setUint16(28,0xFFFE,true)
    dv.setUint16(30,9,true);dv.setUint16(32,6,true)
    dv.setUint32(44,1,true) // 1 FAT sector
    dv.setUint32(48,1,true) // Directory at sector 1
    dv.setUint32(56,4096,true) // miniCutoff
    dv.setUint32(60,0xFFFFFFFE,true);dv.setUint32(68,0xFFFFFFFE,true)
    for(let i=0;i<109;i++)dv.setUint32(76+i*4,i===0?0:0xFFFFFFFF,true)
    // FAT at sector 0 (offset 512)
    for(let i=0;i<128;i++)dv.setUint32(512+i*4,0xFFFFFFFF,true)
    dv.setUint32(512+0*4,0xFFFFFFFD,true) // FAT
    dv.setUint32(512+1*4,0xFFFFFFFE,true) // Dir
    for(const p of prepared){
      for(let k=0;k<p.secs;k++)dv.setUint32(512+(p.startSec+k)*4,k===p.secs-1?0xFFFFFFFE:p.startSec+k+1,true)
      file.set(p.buf,(1+p.startSec)*secSize)
    }
    // Directory at sector 1 (offset 1024)
    const writeDir=(idx,name,type,startSec,size)=>{
      const base=1024+idx*128
      for(let k=0;k<name.length;k++)dv.setUint16(base+k*2,name.charCodeAt(k),true)
      dv.setUint16(base+name.length*2,0,true)
      dv.setUint16(base+64,(name.length+1)*2,true)
      file[base+66]=type;file[base+67]=1
      dv.setInt32(base+68,-1,true);dv.setInt32(base+72,-1,true);dv.setInt32(base+76,type===5?1:-1,true)
      dv.setUint32(base+116,startSec,true);dv.setUint32(base+120,size,true)
    }
    writeDir(0,'Root Entry',5,0xFFFFFFFE,0)
    prepared.forEach((p,i)=>writeDir(i+1,p.name,2,p.startSec,p.size))
    return file
  }

  // 3. Legacy binary .ppt parsing
  const rec=(verInst,type,payload)=>{
    const out=new Uint8Array(8+payload.length),dv=new DataView(out.buffer)
    dv.setUint16(0,verInst,true);dv.setUint16(2,type,true);dv.setUint32(4,payload.length,true)
    out.set(payload,8);return out
  }
  const u32=v=>{const b=new Uint8Array(4);new DataView(b.buffer).setUint32(0,v,true);return b}
  const u16str=s=>{const b=new Uint8Array(s.length*2),dv=new DataView(b.buffer);for(let i=0;i<s.length;i++)dv.setUint16(i*2,s.charCodeAt(i),true);return b}
  const cat=(...arrs)=>{const out=new Uint8Array(arrs.reduce((n,a)=>n+a.length,0));let o=0;for(const a of arrs){out.set(a,o);o+=a.length}return out}
  const slideList=rec(0x000F,0x0FF0,cat(
    rec(0x0000,0x03F3,cat(u32(1),u32(0),u32(2),u32(101),u32(0))),
    rec(0x0000,0x0F9F,u32(0)),
    rec(0x0000,0x0FA0,u16str('进程同步与互斥')),
    rec(0x0000,0x0F9F,u32(1)),
    rec(0x0000,0x0FA0,u16str('临界区四原则\n信号量 P/V 原语'))
  ))
  const docContainer=rec(0x000F,0x03E8,slideList)
  const pptBytes=buildMinimalCFB([{name:'PowerPoint Document',data:docContainer}])
  const pptPages=L.office(pptBytes,'ppt')
  assert.equal(pptPages.length,1)
  assert.equal(pptPages[0].title,'进程同步与互斥')
  assert.match(pptPages[0].text,/## 进程同步与互斥/)
  assert.match(pptPages[0].text,/临界区四原则/)

  // 4. Legacy binary .doc parsing (UTF-16LE piece table + \x07 table rows)
  const docText='实验一 搜索算法\r状态空间启发式搜索。\r算法\x07完备性\x07\x07A* 算法\x07完备\x07\x07'
  const textBytes=u16str(docText)
  const wordStream=new Uint8Array(4096)
  const wDv=new DataView(wordStream.buffer)
  wDv.setUint16(0,0xA5EC,true)
  wDv.setUint16(0x000A,0x0200,true) // use 1Table
  const textOffset=1024
  wordStream.set(textBytes,textOffset)
  // Build Clx in 1Table: 0x02 (Pcdt), lcb=16 (2 CPs = 8 bytes + 1 PCD = 8 bytes)
  const tableStream=new Uint8Array(4096)
  const tDv=new DataView(tableStream.buffer)
  tableStream[0]=0x02
  tDv.setUint32(1,16,true)
  tDv.setUint32(5,0,true)
  tDv.setUint32(9,docText.length,true)
  tDv.setUint16(13,0,true)
  tDv.setUint32(15,textOffset,true) // Unicode fc (bit 30 = 0)
  tDv.setUint16(19,0,true)
  wDv.setUint32(0x01A2,0,true) // fcClx
  wDv.setUint32(0x01A6,21,true) // lcbClx
  const docBytes=buildMinimalCFB([{name:'WordDocument',data:wordStream},{name:'1Table',data:tableStream}])
  const docPages=L.office(docBytes,'doc')
  assert.equal(docPages.length,1)
  assert.match(docPages[0].text,/实验一 搜索算法/)
  assert.match(docPages[0].text,/\| 算法 \| 完备性 \|/)
  assert.match(docPages[0].text,/\| A\* 算法 \| 完备 \|/)

  // 5. Three-level重點 (section.important, page.starred, highlighted notes) boost quiz guide & enter notebook/bookmarks
  const lightMarked={title:'1.1 课程概述',start:0,end:3,concepts:'历史',important:true}
  assert.equal(L.estimateSectionQuizGuide(lightMarked,0).tier,'core')
  const stdWithStars={title:'2.2 解释与真值表',start:0,end:5,concepts:'解释、真值'}
  assert.equal(L.estimateSectionQuizGuide(stdWithStars,0,{starredPages:2}).tier,'core')

  const starDoc={id:'d-star',name:'人工智能.pdf',pages:[{text:'第1页'},{text:'第2页核心定理',starred:true}]}
  const starSec={id:'s-star',title:'谓词逻辑',doc:'d-star',start:0,end:1,important:true}
  const starGroups=L.notebookGroups({sections:[starSec],docs:[starDoc],notes:[{id:'n-line',text:'合一置换定理',ref:{doc:'d-star',i:1}}],quizzes:[]})
  assert.equal(starGroups.counts.highlights,3)
  assert.deepEqual(starGroups.highlights[0].items.map(x=>x.note.kind||x.note.id),['章节重点','重点页','n-line'])
})

test('多章节整门课（多份独立章节 PPT 与合并大 PDF）自动按章分组，单章课件保持扁平，单页子提问精确归属所属章节',()=>{
  const docs=[
    {id:'d3',name:'第三章 搜索算法.pdf',type:'课件',pages:Array.from({length:20},()=>({text:'A*'}))},
    {id:'d1',name:'第一章 绪论.pdf',type:'课件',pages:Array.from({length:12},()=>({text:'导论'}))},
    {id:'d2',name:'第二章 知识工程.pdf',type:'课件',pages:Array.from({length:30},()=>({text:'逻辑'}))},
    {id:'note',name:'考前串讲笔记.md',type:'讲义',pages:[{text:'重点汇总'}]}
  ]
  const picked=L.pickSharedOutlineDocs(docs)
  assert.deepEqual(picked.spine.map(d=>d.id),['d1','d2','d3'],'多份章节课件主干应按第一章→第二章→第三章自然排序')
  assert.deepEqual(picked.companions.map(d=>d.id),['note'])

  const multiSecs=[
    {id:'s1',title:'绪论与历史',doc:'d1',start:0,end:11},
    {id:'s2',title:'命题与谓词逻辑',doc:'d2',start:0,end:14},
    {id:'s3',title:'产生式与框架网络',doc:'d2',start:15,end:29},
    {id:'s4',title:'启发式搜索与 A*',doc:'d3',start:0,end:19}
  ]
  const grouped=L.groupSectionsByChapter(multiSecs,docs)
  assert.equal(grouped.grouped,true)
  assert.deepEqual(grouped.groups.map(g=>g.title),['第一章 绪论','第二章 知识工程','第三章 搜索算法'])
  assert.deepEqual(grouped.groups[1].items.map(x=>x.idx),[1,2])
  // Per-chapter non-continuous section codes (resets at each chapter: 1.1 -> 2.1, 2.2 -> 3.1)
  assert.deepEqual(multiSecs.map(s=>L.formatSectionCode(multiSecs,docs,s)),['1.1','2.1','2.2','3.1'])
  assert.equal(L.cleanSectionDisplayTitle('2.1 命题与谓词逻辑','2.1'),'命题与谓词逻辑')

  // Single-chapter course stays ungrouped and uses chapter-prefixed (2.1, 2.2) or §1, §2 numbering
  const singleGrouped=L.groupSectionsByChapter(multiSecs.slice(1,3),[docs[2],docs[3]])
  assert.equal(singleGrouped.grouped,false)
  assert.deepEqual(singleGrouped.groups[0].items.map(x=>x.code),['2.1','2.2'])
  const plainSingle=L.groupSectionsByChapter([{id:'a',title:'概述',doc:'note',start:0,end:0},{id:'b',title:'进阶',doc:'note',start:0,end:0}],[docs[3]])
  assert.deepEqual(plainSingle.groups[0].items.map(x=>x.code),['§1','§2'])

  // Cross-section, whole-chapter, and full-book mock exam quiz guide & notebook filing
  const examGuide=L.estimateScopeQuizGuide(multiSecs,{mode:'all'})
  assert.equal(examGuide.tier,'exam')
  assert.match(examGuide.rule,/整门课综合模拟卷/)
  const chapGuide=L.estimateScopeQuizGuide(multiSecs.slice(1,3),{mode:'chapter'})
  assert.equal(chapGuide.tier,'chapter')
  const nb=L.notebookGroups({
    docs,sections:multiSecs,notes:[],
    quizzes:[{id:'qz-all',chapter:'__course__',items:[{id:'qi1',prompt:'A* 可采纳性条件是什么？',options:['h<=h*','h>=h*'],answer:'h<=h*',correct:false,ref:{doc:'d3',i:3}}]}]
  })
  assert.equal(nb.wrong.length,1)
  assert.equal(nb.wrong[0].section?.id,'s4','全书模拟卷中的错题应按题目来源页自动归入对应小节笔记本')

  // Single-slide sub-question node (pageAsk) resolves to its owning chapter section
  const root={id:'r1'}
  const chNode={id:'ch2',parent:'r1',chapter:'s3'}
  const pageAskNode={id:'q1',parent:'ch2',pageAsk:{doc:'d2',i:22},messages:[]}
  const orphanPageAsk={id:'q2',parent:'r1',pageAsk:{doc:'d3',i:5},messages:[]}
  const study={docs,sections:multiSecs}
  assert.equal(L.resolveNodeSection(study,pageAskNode,[root,chNode,pageAskNode])?.id,'s3')
  assert.equal(L.resolveNodeSection(study,orphanPageAsk,[root,chNode,orphanPageAsk])?.id,'s4')
})

test('三级固定资料前缀（整主题 / 单章文档 / 单节）保持逐字节一致以命中 KV 缓存，且重点标记改动不破坏前缀',()=>{
  const d1={id:'d1',name:'第二章 知识工程.pdf',type:'课件',ext:'pdf',pages:Array.from({length:20},(_,i)=>({title:'小节 '+(i+1),text:'第 '+(i+1)+' 页：一阶谓词逻辑与归结演绎推理核心公式。'}))}
  const d2={id:'d2',name:'考前重点速记.md',type:'讲义',ext:'md',pages:[{title:'重点',text:'Skolem 标准形消存在量词必须检查外层全称量词。'}]}
  const s1={id:'s1',doc:'d1',start:0,end:9,title:'谓词逻辑',links:[{doc:'d2',start:0,end:0}]}
  const s2={id:'s2',doc:'d1',start:10,end:19,title:'归结原理',links:[{doc:'d2',start:0,end:0}]}
  const topicStudy={docs:[d1,d2],sections:[s1,s2]}

  // Tier 1 (topic-wide): outline, section 1 lecture/quiz, section 2 lecture/quiz, and slide ask produce byte-identical prefix
  const pOutline=L.buildCanonicalStudyPrefix(topicStudy)
  const pSec1=L.buildCanonicalStudyPrefix(topicStudy,{section:s1})
  const pSec2=L.buildCanonicalStudyPrefix(topicStudy,{section:s2})
  const pSlide=L.buildCanonicalStudyPrefix(topicStudy,{section:s2,targetDoc:d1})
  assert.equal(pOutline.scope,'topic')
  assert.equal(pOutline.text,pSec1.text)
  assert.equal(pSec1.text,pSec2.text)
  assert.equal(pSec2.text,pSlide.text)
  assert.equal(pSec1.refOf('d1',0),1)
  assert.equal(pSec1.refOf('d1',19),20)
  assert.equal(pSec1.refOf('d2',0),21)

  // Starring pages or marking a section important must NOT mutate the shared material prefix!
  d1.pages[4].starred=true
  s1.important=true
  assert.equal(L.buildCanonicalStudyPrefix(topicStudy,{section:s1}).text,pOutline.text)

  // Tier 2 (doc-wide): multi-chapter course exceeding topic budget shares 100% of each chapter PDF's prefix across its sections
  const bigDocs=Array.from({length:4},(_,k)=>({
    id:'ch'+(k+1),name:'第'+(k+1)+'章.pdf',type:'课件',ext:'pdf',
    pages:Array.from({length:35},(_,p)=>({text:'第'+(k+1)+'章第'+(p+1)+'页：'+'课程正文与推导内容说明。'.repeat(30)}))
  }))
  const ch2SecA={id:'c2a',doc:'ch2',start:0,end:16,title:'2.1 节'}
  const ch2SecB={id:'c2b',doc:'ch2',start:17,end:34,title:'2.2 节'}
  const multiCourse={docs:bigDocs,sections:[ch2SecA,ch2SecB]}
  const pCh2A=L.buildCanonicalStudyPrefix(multiCourse,{section:ch2SecA})
  const pCh2B=L.buildCanonicalStudyPrefix(multiCourse,{section:ch2SecB})
  assert.equal(pCh2A.scope,'doc')
  assert.equal(pCh2A.text,pCh2B.text)

  // Tier 3 (section-wide): 400-page merged textbook shares deterministic section prefix across lecture, quiz & follow-up
  const megaBook={id:'mega',name:'全册合集.pdf',type:'课本',ext:'pdf',pages:Array.from({length:400},(_,p)=>({text:'第'+(p+1)+'页：'+'教材正文与定理证明步骤。'.repeat(24)}))}
  const megaSec={id:'ms1',doc:'mega',start:50,end:62,title:'第三章核心定理'}
  const pMega1=L.buildCanonicalStudyPrefix({docs:[megaBook],sections:[megaSec]},{section:megaSec})
  const pMega2=L.buildCanonicalStudyPrefix({docs:[megaBook],sections:[megaSec]},{section:megaSec,targetDoc:megaBook})
  assert.equal(pMega1.scope,'section')
  assert.equal(pMega1.text,pMega2.text)
  assert.equal(pMega1.refOf('mega',50),1)
})

test('第 0 章编号不冲突、资料类型路径/年份识别、真题来源徽章与跨章错题按语义归组',()=>{
  // 1. guessDocType: Chapter1/2 portrait PDFs stay 课件, pure year PDFs become 往年题, homework subdirs become 作业
  assert.equal(L.guessDocType('Chapter1 计算机系统概论.pdf','pdf',Array(92).fill({text:'x',landscape:false})).type,'课件')
  assert.equal(L.guessDocType('2009.pdf','pdf',Array(6).fill({text:'2009年期末考试试题'})).type,'往年题')
  assert.equal(L.guessDocType('1. 指令设计.md','md',[{text:'MIPS 汇编'}],'题解/大题集/1. 指令设计.md').type,'作业')

  // 2. Chapter 0 keeps 0.x numbering without colliding with Chapter 1 (1.x)
  const d0={id:'d0',name:'Chapter0 引言.pdf',type:'课件',pages:Array(10).fill({text:'课程简介'})}
  const d1={id:'d1',name:'Chapter1 概论.pdf',type:'课件',pages:Array(30).fill({text:'冯诺依曼'})}
  const d5={id:'d5',name:'Chapter5 数据表示.pdf',type:'课件',pages:Array(30).fill({text:'IEEE754 浮点数'})}
  const exam={id:'ex',name:'2015.pdf',type:'往年题',pages:[{text:'浮点数尾数阶码真题'}]}
  const secs=[
    {id:'s0',doc:'d0',start:0,end:9,group:'第 0 章 引言',title:'课程安排'},
    {id:'s1',doc:'d1',start:0,end:29,group:'第 1 章 计算机系统概论',title:'冯诺依曼体系与性能指标',links:[{doc:'ex',start:0,end:0}]},
    {id:'s5',doc:'d5',start:0,end:29,group:'第 5 章 数据表示与运算',title:'IEEE 754 浮点数表示与规格化',links:[{doc:'ex',start:0,end:0}]}
  ]
  const grouped=L.groupSectionsByChapter(secs,[d0,d1,d5,exam])
  assert.deepEqual(grouped.groups.map(g=>g.items.map(x=>x.code)),[['0.1'],['1.1'],['5.1']])

  // 3. Cross-chapter exam question referencing a shared past exam routes to semantically matching chapter (s5, NOT s1!)
  const nb=L.notebookGroups({
    docs:[d0,d1,d5,exam],sections:secs,notes:[],
    quizzes:[{id:'qz',chapter:'__course__',items:[{
      id:'q1',prompt:'IEEE 754 单精度浮点数规格化尾数隐藏位与阶码偏移量是多少？',
      options:['127','128'],answer:'127',why:'IEEE 754 阶码移码偏置为 127。',
      correct:false,ref:{doc:'ex',i:0},refs:[{doc:'ex',i:0}]
    }]}]
  })
  assert.equal(nb.wrong[0].section?.id,'s5','共享真题上的跨章错题应按关键词归入 IEEE 754 所在章节而非首个章节')

  // 4. parseQuizDetailed extracts optional [往年真题] / [作业原题] origin badges and keeps {{bitfield: ...}} intact
  const parsed=L.parseQuizDetailed([
    '单选｜[往年真题] 某 32 位定长指令格式如下 {{bitfield: Op(6); Rs(5); Rt(5); Imm(16)}}，其立即数字段宽度是？｜B｜Imm 字段占 16 位。｜1｜A. 6 位¦B. 16 位¦C. 26 位¦D. 32 位',
    '判断｜[课件例题] Cache 全相联映射无需索引位。｜对｜全相联映射到任意块，只有标记和块内偏移。｜2｜'
  ].join('\n'),[{doc:'d5',i:0},{doc:'d5',i:1}])
  assert.equal(parsed.items.length,2)
  assert.equal(parsed.items[0].origin,'往年真题')
  assert.match(parsed.items[0].prompt,/\{\{bitfield: Op\(6\); Rs\(5\); Rt\(5\); Imm\(16\)\}\}/)
  assert.equal(parsed.items[1].origin,'课件例题')
})

test('自选大纲主干与默认推荐、以及大纲/并发讲解/出题的耗时与 Token 预估',()=>{
  const s1={id:'s1',name:'Chapter1 概论.pdf',type:'课件',pages:Array(30).fill({text:'计算机组成原理与冯诺依曼结构'.repeat(12)})}
  const s2={id:'s2',name:'Chapter2 指令.pdf',type:'课件',pages:Array(40).fill({text:'寻址方式与指令格式例题计算'.repeat(12)})}
  const bk={id:'bk',name:'计算机组成原理教材.pdf',type:'课本',pages:Array(120).fill({text:'教材详细正文与习题'.repeat(15)})}
  const ex={id:'ex',name:'2020真题.pdf',type:'往年题',pages:Array(6).fill({text:'真题大题计算与解析'.repeat(10)})}
  const all=[s2,bk,s1,ex]

  // Default recommendation selects slides naturally sorted; custom preferredIds overrides cleanly
  const rec=L.pickSharedOutlineDocs(all)
  assert.deepEqual(rec.spine.map(d=>d.id),['s1','s2'])
  assert.equal(rec.isCustom,false)
  assert.deepEqual(rec.companions.map(d=>d.id).sort(),['bk','ex'])

  const custom=L.pickSharedOutlineDocs(all,['bk'])
  assert.deepEqual(custom.spine.map(d=>d.id),['bk'])
  assert.equal(custom.isCustom,true)
  assert.equal(custom.companions.length,3)

  const fallback=L.pickSharedOutlineDocs(all,['deleted-id'])
  assert.deepEqual(fallback.spine.map(d=>d.id),['s1','s2'])
  assert.equal(fallback.isCustom,false)

  // Time & token estimators scale monotonically with concurrency and depth
  const out6=L.estimateOutlineCost([s1,s2],[bk,ex],6)
  assert.ok(out6.inputTokens>1000&&out6.outputTokens>500&&out6.minSec>0&&out6.maxSec>=out6.minSec)
  assert.match(out6.timeText,/^约 /)

  const secs=Array.from({length:12},(_,i)=>({id:'c'+i,doc:i<6?'s1':'s2',start:i*2,end:i*2+3,title:'核心机制 '+i}))
  const teachPass=L.estimateBatchTeachCost(secs,all,'pass',6)
  const teachDeep=L.estimateBatchTeachCost(secs,all,'deep',6)
  const teachFast=L.estimateBatchTeachCost(secs,all,'score',12)
  const teachSlow=L.estimateBatchTeachCost(secs,all,'score',2)
  assert.ok(teachDeep.outputTokens>teachPass.outputTokens)
  assert.ok(teachSlow.minSec>teachFast.minSec)
  assert.ok(teachFast.cachedTokens>0)

  const qExcl=L.estimateQuizCost(secs.slice(0,1),all,{count:6,mode:'section',examMode:'exclude'})
  const qExam=L.estimateQuizCost(secs,all,{count:10,mode:'all',examMode:'exam_only'})
  assert.ok(qExam.outputTokens>qExcl.outputTokens&&qExcl.inputTokens>500)
})

test('三类题库（真题整理、作业/讲义题整理、AI生成题）提取解析、去重按章归组与错题进笔记本',()=>{
  const s1={id:'s1',name:'Ch1.pdf',type:'课件',pages:[{text:'概述'}]}
  const hw={id:'hw',name:'习题解答(第三章).pdf',type:'作业',pages:[{text:'3.26 已知主存地址求Cache地址'},{text:'3.27 组相联映射'}]}
  const ex={id:'ex',name:'2020.pdf',type:'往年题',pages:[{text:'第一题 寻址方式计算'},{text:'第二题 IEEE 754'}]}
  const classified=L.classifyCuratedSourceDocs([s1,hw,ex])
  assert.deepEqual(classified.examDocs.map(d=>d.id),['ex'])
  assert.deepEqual(classified.homeworkDocs.map(d=>d.id),['hw'])

  const secs=[
    {id:'sec-addr',title:'寻址方式',group:'第 2 章 指令系统',concepts:'相对寻址、间接寻址'},
    {id:'sec-cache',title:'高速缓冲存储器Cache',group:'第 3 章 存储器',concepts:'直接映射、组相联'}
  ]
  const exPrompt=L.curatedBankExtractPrompt('计算机组成',ex,secs,null,'exam')
  assert.match(exPrompt,/历年真题原题/)
  assert.match(exPrompt,/S1｜.*寻址方式/)

  // Large exam PDFs automatically chunk by page windows for parallel extraction!
  const bigExam={id:'ex-big',name:'2015-2024真题合集.pdf',type:'往年题',pages:Array.from({length:11},(_,i)=>({text:`2020 第${i+1}题 详细计算题 `.repeat(40)}))}
  const chunks=L.curatedBankExtractChunks(bigExam,'exam',{maxPages:4,maxChars:4800})
  assert.equal(chunks.length,3,'11 页真题合集按每段最多 4 页应拆成 3 个并行段')
  assert.deepEqual(chunks[0].pageIndices,[0,1,2,3])
  assert.deepEqual(chunks[2].pageIndices,[8,9,10])
  const pChunk2=L.curatedBankExtractPrompt('计算机组成',bigExam,secs,null,'exam',chunks[2].pageIndices)
  assert.match(pChunk2,/\[P9\]/)
  assert.doesNotMatch(pChunk2,/\[P1\]/)

  // Sub-page question-level splitting on a dense exam page (>1400 chars) keeps options attached to stems!
  const denseLines=Array.from({length:12},(_,i)=>`${i+1}. 关于相联存储器与高速缓存的第 ${i+1} 题综合叙述，以下哪项正确？\nA. 选项甲说明内容很详细${i}\nB. 选项乙说明内容很详细${i}\nC. 选项丙说明内容很详细${i}\nD. 选项丁说明内容很详细${i}`).join('\n')
  const denseDoc={id:'ex-dense',name:'2015.pdf',type:'往年题',pages:[{text:denseLines}]}
  const subChunks=L.curatedBankExtractChunks(denseDoc,'exam')
  assert.ok(subChunks.length>=2,'高密单页应自动按题块拆成多个并行子片，实际='+subChunks.length)
  const subPrompt=L.curatedBankExtractPrompt('计算机组成',denseDoc,secs,null,'exam',subChunks[0])
  assert.match(subPrompt,/\[P1\]/)

  const parsedExam=L.parseCuratedBankExtract([
    'S1｜2020·第1题｜1｜单选｜相对寻址中 PC 的值指向哪条指令？｜下一条指令｜取指后 PC 自动加指令字长。｜当前指令¦下一条指令¦转移目标',
    'S1｜2020·第1题｜1｜单选｜相对寻址中 PC 的值指向哪条指令？｜下一条指令｜重复项应自动去重。｜当前指令¦下一条指令',
    'S2｜2015·第5题｜2｜单选｜下列有关相联存储器的描述中，错误的是（ ）。｜相联存储器的读写操作均按内容访问｜按内容访问仅用于查找匹配，写仍按地址或写入逻辑。｜相联存储器的读写操作均按内容访问¦按内容访问就是用关键字与存储单元内容进行匹配¦相比主存储器来说，相联存储器内部逻辑通常比较复杂¦相联存储器主要用于快速查表',
    'S2｜2015·第5题｜2｜单选｜下列有关相联存储器的描述中，错误的是____。｜相联存储器的读写操作均按内容访问｜略。｜相联存储器的读写操作均按内容访问¦按内容访问就是用关键字与存储单元内容进行匹配¦相比主存储器来说，相联存储器内部逻辑通常比较复杂¦相联存储器主要用于快速查表',
    'S2｜2018·第3题｜2｜单选｜下列有关相联存储器的描述中，错误的是（ ）。｜全相联映射硬件开销最小｜全相联映射需要并行比较所有 Tag，硬件开销最大。｜全相联映射硬件开销最小¦直接映射冲突率较高¦组相联是两者的折中¦替换算法常见 LRU',
    'S2｜2020·第2题｜2｜计算｜直接映射下 64KB Cache 块 16B 的地址划分？｜Tag 16位，Index 12位，Offset 4位｜$64\\text{KB}/16\\text{B}=2^{12}$。｜'
  ].join('\n'),ex,secs,'exam')
  assert.equal(parsedExam.items.length,4,'括号与下划线变体真题应自动去重，而不同选项的同前导题干绝不误合并')
  assert.equal(parsedExam.items[0].category,'exam')
  assert.equal(parsedExam.items[0].sectionId,'sec-addr')
  assert.deepEqual(parsedExam.items[0].options,['当前指令','下一条指令','转移目标'])
  assert.equal(parsedExam.items[1].sectionId,'sec-cache')
  assert.match(parsedExam.items[1].why,/查找匹配/,'去重时应保留解析更详尽的一版')
  assert.equal(parsedExam.items[3].sectionId,'sec-cache')
  assert.deepEqual(parsedExam.items[3].ref,{doc:'ex',i:1})

  // Unmastered curated bank question enters Notebook under its exact section!
  parsedExam.items[3].correct=false
  parsedExam.items[3].bookmarked=true
  const nb=L.notebookGroups({docs:[s1,hw,ex],sections:secs,notes:[],quizzes:[],questionBank:{items:parsedExam.items,extractedDocIds:['exam:ex']}})
  assert.equal(nb.counts.wrong,1)
  assert.equal(nb.wrong[0].section?.id,'sec-cache')
})

test('大纲起始页误填 1,2,3,4,5 顺序节号时自动识别并对齐回真实课件物理页码',()=>{
  const pages=Array.from({length:72},(_,i)=>{
    const p=i+1
    if(p===1)return {title:'计算机组成原理',text:'封面'}
    if(p===2)return {title:'目录',text:'目录'}
    if(p<=13)return {title:p<=6?'计算机中常用的信息类型':'非数值数据的表示',text:'二进制编码与ASCII字符'}
    if(p<=23)return {title:p<=18?'汉字的表示':'十进制数据的编码表示',text:'汉字机内码与BCD码'}
    if(p<=43)return {title:p===24?'5.2 定点数的表示':'原码补码表示法',text:'真值与机器数 定点数表示'}
    if(p===44)return {title:'目录',text:'目录'}
    if(p<=54)return {title:p<=46?'运算部件的基本结构':'定点补码加减运算',text:'定点加减运算与溢出判别'}
    return {title:p===55?'移位运算':'算术移位与移位器',text:'逻辑移位 算术移位 桶形移位器'}
  })
  const d={id:'ch5-1',name:'Chapter5 数据表示与运算-第一部分.pdf',type:'课件',pages}
  const brokenRaw=[
    '1｜信息表示基础与非数值数据｜掌握非数值编码｜ASCII、字符串',
    '2｜汉字编码与十进制数据表示｜掌握汉字与十进制编码｜汉字内码、BCD码',
    '3｜定点数的表示｜掌握原码反码补码｜真值、机器数、补码',
    '4｜定点加减运算与运算器｜掌握补码加减与溢出判别｜补码加减、双符号位',
    '5｜移位运算与移位器的硬件实现｜掌握各类移位规则｜逻辑移位、算术移位、桶形移位器'
  ].join('\n')
  const plan=L.parsePlan(brokenRaw,72)
  assert.equal(L.isOrdinalPageHallucination(plan,72),true)
  const cov=L.checkBatchCoverage(brokenRaw,plan,1,72,pages)
  assert.equal(cov.ok,true,'检测到顺序节号误填后应自动对齐到真实物理页码')
  assert.equal(plan[0].start,0)
  assert.equal(plan[1].start,13,'汉字编码应落到第 14 页')
  assert.equal(plan[2].start,23,'定点数的表示应落到第 24 页')
  assert.ok(plan[2].end>=42&&plan[2].end<=45,'定点数的表示应覆盖至约第 43 页而非 1 页')
  assert.equal(plan[4].start,54,'移位运算应落到第 55 页')
  assert.equal(plan[4].end,71)

  // validateAndRepairDocOutline: absorbs orphan 1-page cover/TOC sections, guarantees zero gaps/overlaps,
  // and rejects wildly ungrounded hallucinated outlines!
  const withOrphan=L.validateAndRepairDocOutline(d,[
    {start:0,end:0,title:'封面',goal:''},
    {start:1,end:1,title:'目录',goal:''},
    {start:2,end:22,title:'信息表示与汉字编码',goal:'掌握编码',concepts:'ASCII、汉字'},
    {start:23,end:43,title:'定点数的表示',goal:'掌握原码补码',concepts:'真值、机器数'},
    {start:44,end:71,title:'定点加减与移位运算',goal:'掌握补码加减与移位',concepts:'补码加减、移位'}
  ])
  assert.equal(withOrphan.ok,true)
  assert.equal(withOrphan.plan.length,3,'封面与目录单页应自动并入相邻大节')
  assert.equal(withOrphan.plan[0].start,0)
  assert.equal(withOrphan.plan.at(-1).end,71)

  const bogusOutline=L.validateAndRepairDocOutline(d,[
    {start:0,end:23,title:'量子力学薛定谔方程',goal:'无关内容',concepts:'波函数、算符'},
    {start:24,end:47,title:'有机化学芳香烃合成',goal:'无关内容',concepts:'苯环、亲电取代'},
    {start:48,end:71,title:'宏观经济学货币政策',goal:'无关内容',concepts:'IS-LM、菲利普斯曲线'}
  ])
  assert.equal(bogusOutline.ok,false,'与课件正文完全不匹配的幻觉大纲应被拦截重试')
})

test('讲解生成质量校验：拦截空/过短/报错/提示词回显、识别截断公式与代码块、自动清理重复整页贴图',()=>{
  const sec={title:'定点数的表示',start:23,end:42}
  assert.equal(L.validateLectureOutput('',sec,{pageSpan:20}).ok,false)
  assert.equal(L.validateLectureOutput('429 Too Many Requests: rate limit exceeded',sec,{pageSpan:20}).ok,false)
  assert.equal(L.validateLectureOutput('【学习深度：标准】核心目标是...',sec,{pageSpan:20}).ok,false)
  assert.equal(L.validateLectureOutput('太短了只有十几个字',sec,{pageSpan:20}).ok,false)

  const unclosedMath=L.validateLectureOutput('定点数包含原码、反码和补码三种机器数表示。'.repeat(12)+'\n$$\n[X]_补 = 2^n + X',sec,{pageSpan:20})
  assert.equal(unclosedMath.ok,false)
  assert.equal(unclosedMath.truncated,true,'未闭合的 $$ 公式块应判定为截断以触发自动续写')

  const unclosedFence=L.validateLectureOutput('下面通过具体数值例子手算补码加减法。'.repeat(12)+'\n```visual\n<div class="box">',sec,{pageSpan:20})
  assert.equal(unclosedFence.ok,false)
  assert.equal(unclosedFence.truncated,true,'未闭合的代码块应判定为截断')

  const withDupImg=L.validateLectureOutput('本节讲透定点数原码、反码、补码的核心动机与手算规则。'.repeat(10)+'\n![图：原码与补码对照表](#ref-5)\n结尾要点记住。',sec,{pageSpan:20})
  assert.equal(withDupImg.ok,true)
  assert.doesNotMatch(withDupImg.cleaned,/!\[/)
  assert.match(withDupImg.cleaned,/\[原码与补码对照表\]\(#ref-5\)/,'误输出的整页贴图应自动转成内联跳转链接')
})

test('大规模题库（300 题）预计算指纹与二元组去重：保持完全准确且单次去重低于 150ms',()=>{
  const batch=[]
  for(let i=0;i<240;i++){
    batch.push({
      id:'q-'+i,
      category:i%2===0?'exam':'homework',
      sectionId:'sec-'+(i%12),
      docId:'doc-'+(i%5),
      ref:{doc:'doc-'+(i%5),i:i%20},
      kind:i%3===0?'单选':'计算',
      prompt:`[往年真题] 设主存容量为 ${i+16}MB，Cache 容量为 ${(i%8+1)*8}KB，块大小 ${16<<(i%3)}B，第 ${i} 组地址映射与替换策略分析（ ）。`,
      options:i%3===0?[`Tag=${10+i%7}位`,`Index=${8+i%5}位`,`Offset=${4+i%3}位`,`全相联无Index-${i}`]:[],
      answer:`Tag=${10+i%7}位`,
      why:`详细解析步骤 ${i}：先算块内地址再算组号。`
    })
  }
  // Append 60 near-duplicates (underline vs parens, richer why, bookmarked flag preservation)
  for(let i=0;i<60;i++){
    const orig=batch[i*3]
    batch.push({
      ...orig,
      id:'dup-'+i,
      prompt:orig.prompt.replace('（ ）。','____。'),
      why:orig.why+' 补充易错点说明与二进制验算。',
      bookmarked:i%2===0
    })
  }
  const t0=performance.now()
  const deduped=L.dedupeCuratedBankItems(batch)
  const elapsedMs=performance.now()-t0
  assert.equal(deduped.length,240,'60 道近似重复题应全部精准合并，240 道独立题无一误删')
  assert.equal(deduped[0].bookmarked,true,'重复题合并时应保留错题/收藏标记')
  assert.match(deduped[0].why,/补充易错点/,'重复题合并时应保留更详尽的解析')
  assert.ok(elapsedMs<150,`300 题去重耗时应 < 150ms，实测 ${elapsedMs.toFixed(2)}ms`)
})

test('v6.0：文理科全题型解析、防误判真题守卫、统一课程自主配置与根节点学习总览提示词',()=>{
  // 1. Expanded STEM + Humanities question types (概念解释/名词解释、辨析、案例分析、画图/设计)
  for(const t of ['名词解释','辨析','案例分析','画图/设计','论述']){
    assert.ok(L.QUIZ_TYPES.includes(t),'QUIZ_TYPES 应包含 '+t)
  }
  const refs=[{doc:'d1',i:0},{doc:'d1',i:2}]
  const rawQuiz=[
    '概念解释｜什么是局部性原理（时间局部性与空间局部性）？｜时间局部性指刚访问过的信息近期可能再次访问，空间局部性指其邻近地址也可能被访问。｜这是 Cache 设计的理论基础。｜1｜',
    '辨析题｜“所有非阻塞 I/O 都不需要中断机制。”判断该说法正误并辨析。｜错误。DMA 与异步 I/O 仍依赖中断通知 CPU 传输完成。｜考场常混淆轮询与中断边界。｜2｜',
    '材料分析｜结合某电商双十一流量峰值材料，分析微服务限流与熔断策略。｜应采用令牌桶限流配合半开熔断保护下游数据库。｜分点结合材料作答即可得满分。｜1｜',
    '综合设计题｜设计 32 位定长指令格式，要求支持 64 种操作码与 16 个通用寄存器，画出字段划分。｜{{bitfield: OP(6位); Rd(4位); Rs(4位); Imm(18位)}}｜$2^6=64$ 种操作码占 6 位，寄存器各占 4 位。｜2｜'
  ].join('\n')
  const parsed=L.parseQuizDetailed(rawQuiz,refs)
  assert.deepEqual(parsed.items.map(x=>x.kind),['名词解释','辨析','案例分析','画图/设计'])
  assert.match(parsed.items[3].answer,/\{\{bitfield:/)

  // 2. Strict past-exam guard: syllabus / review guide mentioning 期末 or (60分) MUST NOT be misclassified as 往年题
  const syllabusGuess=L.guessDocType('2024期末复习提纲与重点.pdf','pdf',[{text:'期末考试占比（60分），平时作业（40分），考试时间待定。'}])
  assert.notEqual(syllabusGuess.type,'往年题','复习提纲不应被误判为往年题')
  const reviewSlideGuess=L.guessDocType('Final_Review_Slides.pdf','pdf',[{text:'期末总结与复习安排'}])
  assert.notEqual(reviewSlideGuess.type,'往年题','期末复习课件不应被误判为往年题')
  const realExamGuess=L.guessDocType('2022期末试卷A.pdf','pdf',[{text:'闭卷考试 考试时间：120分钟 总分：100分\n一、选择题（20分）\n1. Cache 组相联映射（5分）\n2. 补码溢出判断（5分）\n3. 流水线冒险（10分）'}])
  assert.equal(realExamGuess.type,'往年题','真实试卷应准确识别为往年题')
  const classified=L.classifyCuratedSourceDocs([
    {id:'bad',name:'2024期末复习提纲.pdf',type:'往年题',typeSource:'auto',pages:[{text:'提纲'}]},
    {id:'good',name:'2022期末试卷A.pdf',type:'往年题',typeSource:'auto',pages:[{text:'一、选择题'}]}
  ])
  assert.deepEqual(classified.examDocs.map(d=>d.id),['good'],'防误判守卫应过滤误标的复习提纲')
  const antiFabPrompt=L.curatedBankExtractPrompt('计组',{id:'e1',name:'测试.pdf',pages:[{text:'1. 题目'}]},[{id:'s1',title:'第一章'}],null,'exam')
  assert.match(antiFabPrompt,/严禁把知识点牵强改写成假真题|绝不允许把知识点牵强改写成假真题/)

  // 3. Unified courseConfig injection across Outline / Quiz / Teach + Root courseOverviewPrompt
  const study={
    courseConfig:{
      examScope:'只考第 1–5 章；第 3 章虚拟内存不考',
      examTypes:'第 1 章只考单选和名词解释；第 5 章必考计算与画图/设计',
      teachStyle:'多举具体数字手算例子'
    }
  }
  assert.match(L.formatCourseConfigPrompt(study,'outline'),/考试范围[\s\S]*第 3 章虚拟内存不考/)
  assert.match(L.formatCourseConfigPrompt(study,'quiz'),/考试题型与各章考法规则[\s\S]*第 1 章只考单选和名词解释/)
  assert.match(L.formatCourseConfigPrompt(study,'teach'),/用户的讲解风格偏好[\s\S]*多举具体数字手算例子/)
  const ovPrompt=L.courseOverviewPrompt('计算机组成原理',[{id:'s1',group:'第一章 概论',title:'1.1 计算机系统层次',concepts:'冯诺依曼架构'}],[{name:'Ch1.pdf',type:'课件',pages:[{text:'a'}]}],study)
  assert.match(ovPrompt,/课程学习总览/)
  assert.match(ovPrompt,/只考第 1–5 章/)
})

test('review-flow-plan：主干模式、提纲形态、学科自动判断、目录对目录对齐、动态课本预算、合并讲法与无多余角标',()=>{
  // 1. Spine selection: outline-first (no slides, OR ultra-sparse slides + 老师重点) & exam-only
  const sparseSlide={id:'sp',name:'极简课件.pdf',type:'课件',pages:[{text:'第一章 绪论'},{text:'唯物辩证法'},{text:'矛盾分析法'}]}
  const guideDoc={id:'gd',name:'马原期末重点提纲.docx',type:'老师重点',pages:[{text:'1. 简述实践在认识中的决定作用。\n2. 论述唯物辩证法的总特征与实质核心。\n3. 如何理解社会基本矛盾运动的规律？\n4. 分析商品二因素与劳动二重性的关系。'}]}
  const tbHum={id:'tbh',name:'马克思主义基本原理教材.pdf',type:'课本',pages:Array.from({length:20},(_,i)=>({text:`第 ${i+1} 页 观点与论证 实践 认识 唯物辩证法 矛盾 历史意义 社会基本矛盾`}))}
  const pickedOutline=L.pickSharedOutlineDocs([sparseSlide,guideDoc,tbHum])
  assert.deepEqual(pickedOutline.spine.map(d=>d.id),['gd'],'极简课件配合老师重点应以提纲为主干')
  assert.equal(pickedOutline.spineMode,'outline_first')
  assert.match(pickedOutline.spineSummary,/按提纲条目讲.*课本/)

  const onlyExams=[{id:'e1',name:'2022真题.pdf',type:'往年题',pages:[{text:'第一题 Cache 计算'}]}]
  const pickedExamOnly=L.pickSharedOutlineDocs(onlyExams)
  assert.equal(pickedExamOnly.spineMode,'exam_only')
  assert.match(pickedExamOnly.spineSummary,/按往年真题考点聚类讲/)

  // 2. Outline doc form detector (§5.1)
  assert.equal(L.detectOutlineDocKind(guideDoc),'questions')
  assert.equal(L.detectOutlineDocKind({name:'名词解释汇总.txt',pages:[{text:'剩余价值\n社会存在\n生产力\n生产关系\n经济基础\n上层建筑\n意识形态\n辩证否定\n实践标准'}]}),'terms')
  assert.equal(L.detectOutlineDocKind({name:'复习页码.txt',pages:[{text:'P12-18 绪论\nP23-30 认识论\nP45-58 唯物史观\nP70-82 政治经济学'}]}),'pages')
  assert.equal(L.detectOutlineDocKind({name:'期末考纲.txt',pages:[{text:'第一章 重点掌握物质观\n第二章 了解认识过程，重点掌握真理标准\n第三章 重点掌握社会基本矛盾'}]}),'scope')

  // 3. Automatic subject detection (§4): STEM / Humanities / Law / Mixed
  assert.equal(L.detectCourseSubject([{name:'计组.pdf',pages:[{text:'Cache 直接映射公式计算，补码加法溢出，指令流水线 CPI 推导，寄存器与总线时序，设主存容量 $2^{24}$ 字节'}]}]),'stem')
  assert.equal(L.detectCourseSubject([guideDoc,tbHum]),'humanities')
  assert.equal(L.detectCourseSubject([{name:'民法总论.pdf',pages:[{text:'民法典第143条 法律行为效力 构成要件 善意取得 无权代理 法律关系 侵权责任 裁判要旨 原告 被告 争点 判决 司法解释'}]}]),'law')
  const mixedDocs=[{id:'m1',name:'管理与运筹.pdf',pages:[
    {text:'第1节 线性规划 单纯形法公式计算 矩阵推导 最优解 算法复杂度 $z = 3x_1 + 2x_2$ 求极大值'},
    {text:'第2节 组织文化 观点 意义 地位 历史背景 领导理论 影响与评价 简述管理思想演进'}
  ]}]
  assert.equal(L.detectCourseSubject(mixedDocs),'mixed')
  assert.equal(L.detectSectionSubject({doc:'m1',start:0,end:0,title:'线性规划计算'},mixedDocs,'mixed'),'stem')
  assert.equal(L.detectSectionSubject({doc:'m1',start:1,end:1,title:'组织文化与领导理论'},mixedDocs,'mixed'),'humanities')

  // 4. Special spine parsers (outline items + pages mapping + exam-only clustering) & weights (§5.2)
  const parsedItems=L.parseOutlineItemsPlan([
    '1｜[简答] 实践在认识中的决定作用｜背诵四点决定作用｜实践、认识、来源、动力',
    '1｜[论述] 唯物辩证法的实质与核心｜掌握对立统一规律｜矛盾、同一性、斗争性'
  ].join('\n'),guideDoc,[tbHum],'questions')
  assert.equal(parsedItems.length,2,'同一页提纲清单应允许拆出多节')
  assert.equal(parsedItems[0].questionType,'简答')
  assert.equal(parsedItems[1].questionType,'论述')

  const parsedPageItems=L.parseOutlineItemsPlan('T1:5-12｜认识论核心｜掌握实践与真理｜实践、真理',guideDoc,[tbHum],'pages')
  assert.equal(parsedPageItems[0].doc,'tbh','页码清单应直接映射到课本对应页段')
  assert.equal(parsedPageItems[0].start,4)
  assert.equal(parsedPageItems[0].end,11)

  const parsedExamSecs=L.parseExamOnlyOutline('E1:1｜Cache 地址映射｜掌握直接与组相联映射｜Tag、Index、Offset｜E1:1',onlyExams)
  assert.equal(parsedExamSecs.length,1)
  assert.equal(parsedExamSecs[0].weight,'必考')

  const weightSecs=[
    {id:'w1',title:'课程介绍与考核',start:0,end:2,focus:''},
    {id:'w2',title:'Cache 映射与替换',start:3,end:12,focus:'真题高频必考'},
    {id:'w3',title:'虚拟内存页表',start:13,end:20,focus:''}
  ]
  L.assignSectionWeights(weightSecs,{courseConfig:{examScope:'虚拟内存不考；Cache 映射必考'},docs:[]})
  assert.equal(weightSecs[0].weight,'了解')
  assert.equal(weightSecs[1].weight,'必考')
  assert.equal(weightSecs[2].weight,'不考')

  // 5. Textbook directory-to-directory alignment (§5.3) & dynamic budget (§5.5)
  const alignPrompt=L.textbookAlignPrompt(weightSecs,[tbHum])
  assert.match(alignPrompt,/课本目录对目录精准对齐/)
  L.parseTextbookAlign([
    'S1｜无',
    'S2｜T1:p.3-9',
    '课本补充｜S2｜TLB 快表加速｜T1:p.10-12'
  ].join('\n'),weightSecs,[tbHum])
  assert.equal(weightSecs[0].textbookMissing,true)
  assert.deepEqual(weightSecs[1].textbookRanges,[{doc:'tbh',start:2,end:8}])
  assert.equal(weightSecs[1].textbookExtras[0].title,'TLB 快表加速')

  const denseDoc={id:'dd',pages:Array.from({length:10},()=>({text:'密集课件正文内容'.repeat(120)}))}
  const sparseBudget=L.computeTextbookBudget({doc:'sp',start:0,end:1,outlineItem:true},[sparseSlide],'humanities','questions')
  const denseBudget=L.computeTextbookBudget({doc:'dd',start:0,end:9},[denseDoc],'stem','')
  assert.ok(sparseBudget.maxChars>denseBudget.maxChars,'主干越简略（或文科提纲），课本取材预算应越高')

  // 6. Consolidated lecture instructions (<= 1200 chars, STEM / Humanities / Law, line-190 clean) & annotation scrubber
  for(const subj of ['stem','humanities','law']){
    const instr=L.buildLectureInstructions({subject:subj,depth:'score',weight:'必考',hasTextbook:true,pastExamCues:['2022·第1题']})
    assert.ok(instr.length<=1200,`讲法提示词应 <= 1200 字，${subj} 实测 ${instr.length}`)
    assert.match(instr,/\[关键短语\]\(#ref-序号\)/)
    assert.match(instr,/禁止任何.*数字角标/)
  }
  const scrubbed=L.stripStrayLectureAnnotations('这是 [直接映射](#ref-2) 的定义[1][2]（课本补充 p.18），代码 `arr[0]` 与数组 x[1] 和公式 $a[2]+b$ 保持不变。（通用知识）')
  assert.match(scrubbed,/\[直接映射\]\(#ref-2\)/,'回链原文的划线链接必须保留')
  assert.doesNotMatch(scrubbed,/定义\[1\]|课本补充|通用知识/,'多余数字角标与括号来源标注应被清除')
  assert.match(scrubbed,/`arr\[0\]`.*x\[1\].*\$a\[2\]\+b\$/,'代码、数组下标与公式中的方括号绝不误删')

  // 7. Subject-adaptive Practice & Cram Sheet (§5.6 & §5.7)
  assert.match(L.buildPracticeSubjectGuide('humanities',{isOutlineDriven:true}),/踩分词加粗.*关键词填空|关键词填空[\s\S]*踩分词加粗/)
  assert.match(L.buildPracticeSubjectGuide('law'),/构成要件/)
  assert.match(L.buildCramSheetPrompt('stem','计组','重点'),/必记结论与公式/)
  assert.match(L.buildCramSheetPrompt('humanities','马原','重点'),/考点速背清单.*加粗踩分词/)
  assert.match(L.buildCramSheetPrompt('law','民法','重点'),/核心要件表[\s\S]*易混制度对比表/)
})

test('题库整理与出题重构：严防答案页冒充原题配图、解答页智能裁切至解之前、结构化排版与配图归属解析',()=>{
  // 1. Exact regression for Image 1: 习题解答(第五章).pdf page 4 (ASCII big/little endian) has NO stem figure; the figure is the ANSWER!
  const solDoc={
    id:'hw5',name:'习题解答(第五章).pdf',type:'作业',ext:'pdf',visual:true,
    pages:[{
      text:'第五章 5.3\n5.3 用向量表示法，在32位字长的存储器中，用ASCII码分别按左→右（大端方式）和右→左（小端方式）的顺序表示下列字符串：(1) WHAT IS THIS? (2) THIS IS A DISK。\n解：(1) 左→右：W H A T ... 右→左：T A H W ...',
      figure:true
    }]
  }
  const img1Item={
    prompt:'用向量表示法，在32位字长的存储器中，用ASCII码分别按从左到右（大端方式）和从右到左（小端方式）的顺序表示下列字符串：(1) WHAT IS THIS? (2) THIS IS A DISK。',
    answer:'(1) 大端按原序存放；小端每32位字内4字节逆序。',
    why:'题目附有示意图，图示应结合原页查看（页码4）。易错点：小端只是字内字节逆序，不是整串字符倒序。'
  }
  assert.equal(L.promptNeedsStemFigure(img1Item.prompt),false,'题干未引用图，绝不能判为原题配图')
  const cls1=L.classifyBankFigure(img1Item,solDoc,solDoc.pages[0])
  assert.equal(cls1.mode,'answer','答案页图示只能作为展开答案后的可选原卷图解，绝不能在题干下剧透！')
  assert.equal(cls1.isSolutionPage,true)

  // 2. Genuine stem-figure question on a solution slide -> mode === 'stem' AND crops cleanly ABOVE "解："!
  const cpuItem={
    prompt:'下图所示CPU逻辑框图中，有两条独立总线和两个独立存储器。(1) 指出各寄存器位数；(2) 描述ADD指令执行流程。',
    answer:'(1) PC=14位；IR=18位。(2) 取指周期：PCout, IARin。',
    why:'先由存储器容量确定地址位数。易错点：漏掉 PC+1。'
  }
  const cls2=L.classifyBankFigure(cpuItem,solDoc,solDoc.pages[0])
  assert.equal(cls2.mode,'stem')
  const cropLines=[
    {text:'第七章 7.6',box:{x:40,y:40,width:180,height:24}},
    {text:'下图所示CPU逻辑框图中，有两条独立总线',box:{x:40,y:120,width:420,height:20}},
    {text:'解：(1) PC=14位，IR=18位',box:{x:40,y:460,width:320,height:20}},
    {text:'Copyright ©2012 Computer Organization Group. All rights reserved.',box:{x:40,y:760,width:500,height:14}}
  ]
  const crop=L.findSolutionCropRatio(cropLines,800)
  assert.equal(crop.cropped,true)
  assert.equal(crop.allSolution,false)
  assert.ok(crop.bottomRatio<0.58&&crop.bottomRatio>0.45,'应精准裁切在「解：」上方，彻底隐藏答案')

  // All-solution page (solution starts at top) -> must NOT render as stem figure
  const topSolCrop=L.findSolutionCropRatio([{text:'解：直接画出存储图',box:{x:40,y:60,width:240,height:20}}],800)
  assert.equal(topSolCrop.allSolution,true)

  // 3. Clean textbook prose formatter (sub-questions, filler removal, pitfall extraction, inline diagram preservation)
  const fmtPrompt=L.formatQuizProse(img1Item.prompt,'prompt')
  assert.match(fmtPrompt,/\(1\) WHAT IS THIS\?\n\n\(2\) THIS IS A DISK/,'多小问题干应自动分段排开')
  const fmtWhy=L.formatQuizProse(img1Item.why,'why')
  assert.doesNotMatch(fmtWhy.body,/结合原页查看|页码4/,'敷衍的「结合原页查看（页码4）」废话应被清理')
  assert.equal(fmtWhy.pitfall,'易错点：小端只是字内字节逆序，不是整串字符倒序。')

  const ansWithVis=L.formatQuizProse('(1) 大端如下：<br>{{visual: <table><tr><th>31..0</th></tr><tr><td>WHAT</td></tr></table>}}<br>(2) 小端字内逆序。','answer')
  assert.match(ansWithVis,/\{\{visual: <table>.*<\/table>\}\}/,'行内 HTML 表格图示应完整保留')
  assert.match(ansWithVis,/\n\n\{\{visual:/,'行内图示应独立成段避免与正文挤在一起')

  // 4. 9-column curated bank extraction parses figRole & <br> cleanly while remaining 8-col compatible
  const parsed9=L.parseCuratedBankExtract([
    'S1｜第五章5.3｜1｜解答题｜用向量表示法表示：(1) WHAT IS THIS? (2) THIS IS A DISK。｜(1) 大端与小端：<br>{{visual: <table><tr><th>大端</th><th>小端</th></tr><tr><td>WHAT</td><td>TAHW</td></tr></table>}}｜32位字按4字节分组。<br>易错点：小端只逆序字内4字节。｜无｜答案图',
    'S1｜第七章7.6｜1｜综合设计｜下图所示CPU逻辑框图中，求各寄存器位数。｜PC=14位；IR=18位。｜由容量求位数。｜｜题干图'
  ].join('\n'),solDoc,[{id:'s1',title:'数据表示'}],'homework')
  assert.equal(parsed9.items.length,2)
  assert.equal(parsed9.items[0].figRole,'answer')
  assert.deepEqual(parsed9.items[0].options,[])
  assert.match(parsed9.items[0].answer,/\n\{\{visual:/)
  assert.equal(parsed9.items[1].figRole,'stem')
})

test('PPTX、DOCX 与 EPUB 内嵌图片页面自动标记为图示页，扫描版真题空白文字页不再被题库分片跳过',()=>{
  const docPages=L.pagesFromText('# 第一章\n正文说明结构如下：\n[[IMAGE:word/media/image1.png]]\n\f[[IMAGE:OEBPS/images/fig2.jpg]]\n\f第三页纯文字说明')
  assert.equal(docPages.length,3)
  assert.deepEqual(docPages[0].images,['word/media/image1.png'])
  assert.equal(docPages[0].figure,true,'含嵌入图片的 Word/PPT 页面必须自动标记 figure=true 以便讲解与单页提问传图')
  assert.deepEqual(docPages[1].images,['OEBPS/images/fig2.jpg'])
  assert.equal(docPages[1].figure,true,'EPUB 内嵌图片页也必须标记 figure=true')
  assert.equal(Boolean(docPages[2].figure),false)

  // Scanned past-exam PDF with empty text layer MUST NOT be dropped by curatedBankExtractChunks!
  const scanExamDoc={id:'ex2009',name:'2009年真题.pdf',type:'往年题',pages:[{text:'',scan:true},{text:'',blank:true},{text:'',figure:true}]}
  const chunks=L.curatedBankExtractChunks(scanExamDoc,'exam')
  assert.equal(chunks.length,2,'扫描真题页即使文字层为空也不能跳过，空白页才跳过')
  assert.deepEqual(chunks.map(c=>c.pageIndices),[[0],[2]])
  const pr=L.curatedBankExtractPrompt('计算机组成',scanExamDoc,[{id:'s1',title:'导论'}],null,'exam',chunks[0],'【本批原卷附图】图 1 = 第 1 页')
  assert.match(pr,/【本批原卷附图】图 1 = 第 1 页/)
  assert.match(pr,/扫描\/图片页/)
})

test('v6.3：防劈裂列解析（图示内含 | 与 ;）、跨页解答配对、Set-of-Mark 双图绑定（题干图+答案图）与去重合并',()=>{
  // 1. splitSafeCols & parseQuizDetailed NEVER shatter diagrams containing | or ; inside {{wave:...}}, {{mermaid:...}}, {{visual:...}}
  const rawDiagQuiz=[
    '画图/设计｜根据逻辑门 {{wave: {"assign":[["Y",["|",["&","A","B"],["~","C"]]]]}}} 写出表达式并画曲线 {{plot: {"x":[0,2],"curves":[{"fn":"x^2","shade":[0,2]}]}}}｜$Y=AB+\\overline{C}$｜先化简与门与非门，再相或。｜1｜',
    '单选｜下图中树的前序遍历是？{{mermaid: graph TD; A((1))-->|L|B((2)); A-->|R|C((3))}}｜1,2,3｜根左右顺序遍历。｜1｜{{visual: <span style="color:#1f6f54;font-weight:600">1,2,3</span>}}¦2,1,3¦2,3,1¦3,2,1'
  ].join('\n')
  const parsedDiag=L.parseQuizDetailed(rawDiagQuiz,[{doc:'d1',i:0}])
  assert.equal(parsedDiag.items.length,2,'含 | 与 ; 的内联图示题目不应被列分隔符劈坏')
  assert.match(parsedDiag.items[0].prompt,/\{\{wave:.*"\|\".*\}\}/)
  assert.match(parsedDiag.items[0].prompt,/\{\{plot:.*"shade":\[0,2\].*\}\}/)
  assert.match(parsedDiag.items[1].prompt,/\{\{mermaid:.*-->\|L\|.*\}\}/)
  assert.equal(parsedDiag.items[1].options.length,4,'含分号内联 CSS 的选项也不应被错误切分')

  // 2. Smart cross-page continuation pairing: stem on P1 + solution ("解：...") on P2 stay in ONE chunk!
  const crossDoc={
    id:'hw2',name:'电路习题解答.pdf',type:'作业',visual:true,ext:'pdf',
    pages:[
      {text:'1. 如图所示电路，求电流 I 与波形。',figure:true,figBoxes:[{x0:0.1,y0:0.2,x1:0.8,y1:0.55,kind:'bitmap'}]},
      {text:'解：由基尔霍夫定律得等效电路与波形如下。',figure:true,figBoxes:[{x0:0.12,y0:0.25,x1:0.85,y1:0.75,kind:'vector'}]}
    ]
  }
  const pairedChunks=L.curatedBankExtractChunks(crossDoc,'exam')
  assert.equal(pairedChunks.length,1,'下一页以「解：」开头时应与上一页自动合并为同一提取分片以同时绑定题干图与答案图')
  assert.deepEqual(pairedChunks[0].pageIndices,[0,1])

  // 3. Parse Set-of-Mark multi-figure bindings (stem + answer across pages + @[y0,y1] fallback)
  const extractOut=[
    'S1｜习题1｜1｜计算题｜如图所示电路，求稳态电流。｜$I=2A$，波形见图。｜由 KVL 列出回路方程。｜无｜题干:P1-F1; 答案:P2-F1',
    'S1｜习题2｜1｜解答题｜根据页面中部示意图分析状态转换。｜状态依次为 S0→S1→S2。｜按时钟上升沿转移。｜无｜题干:P1@[35,62]; 答案:P2@[20,40,80,70]'
  ].join('\n')
  const parsedBank=L.parseCuratedBankExtract(extractOut,crossDoc,[{id:'s1',title:'电路基础'}],'homework')
  assert.equal(parsedBank.items.length,2)
  const q1=parsedBank.items[0], q2=parsedBank.items[1]
  assert.equal(q1.figRole,'both')
  assert.equal(q1.stemFigs.length,1)
  assert.equal(q1.ansFigs.length,1)
  assert.deepEqual(q1.stemFigs[0].box,{x0:0.1,y0:0.2,x1:0.8,y1:0.55})
  assert.equal(q1.ansFigs[0].page,1,'答案图应精确指向第 2 页 (page=1)')
  assert.deepEqual(q1.ansFigs[0].box,{x0:0.12,y0:0.25,x1:0.85,y1:0.75})
  assert.deepEqual(q2.stemFigs[0].box,{x0:0.02,y0:0.32,x1:0.98,y1:0.655})
  assert.deepEqual(q2.ansFigs[0].box,{x0:0.18,y0:0.37,x1:0.82,y1:0.735})

  const cls=L.classifyBankFigure(q1,crossDoc,crossDoc.pages[0])
  assert.equal(cls.mode,'both','同时具备题干图与答案图时应返回 mode=both')

  // 4. Deduplication merges stemFigs from question page + ansFigs from solution page without dropping either!
  const merged=L.dedupeCuratedBankItems([
    {category:'exam',docId:'hw2',prompt:'求如图所示直流电路中的等效电阻与电流 I。',answer:'见解答',why:'略',stemFigs:[{page:0,figId:'P1-F1',box:{x0:0.1,y0:0.2,x1:0.8,y1:0.5}}]},
    {category:'exam',docId:'hw2',prompt:'求如图所示直流电路中的等效电阻与电流 I。',answer:'R_eq=6Ω, I=2A',why:'串并联化简得等效电阻 6Ω，由欧姆定律 I=12/6=2A。',ansFigs:[{page:1,figId:'P2-F1',box:{x0:0.1,y0:0.3,x1:0.8,y1:0.7}}]}
  ])
  assert.equal(merged.length,1)
  assert.equal(merged[0].figRole,'both')
  assert.equal(merged[0].stemFigs.length,1,'去重合并必须保留题干图')
  assert.equal(merged[0].ansFigs.length,1,'去重合并必须保留答案图')
})

test('v6.3.1：已有练习题零漏图兜底（问题锚定裁切/答案区直显/3页跨页解答）、题卷分离自动配对、原卷保序与 refimg 复用',()=>{
  // 1. Multi-question solution page where Q5.3's "解：" sits at top (y=60/800) and Q5.4 sits in middle (y=260..480) with Q5.4's "解：" at y=500!
  const multiLines=[
    {text:'解：上题 5.3 的结尾结论',box:{x:40,y:60,width:240,height:20}},
    {text:'5.4 如图所示直流电路，求电流 I。',box:{x:40,y:260,width:300,height:20}},
    {text:'解：由基尔霍夫定律得 I = 2A',box:{x:40,y:500,width:280,height:20}},
    {text:'5.5 另一道新题目开始',box:{x:40,y:720,width:240,height:20}}
  ]
  const q54={tag:'第五章5.4',prompt:'如图所示直流电路，求电流 I。'}
  const stemCrop=L.findSolutionCropRatio(multiLines,800,q54)
  assert.equal(stemCrop.allSolution,false,'多题同页时上方旧题的「解：」绝不能误删下方新题 5.4 的题干图！')
  assert.ok(stemCrop.topRatio>0.25&&stemCrop.bottomRatio<0.65,'应精准框在 5.4 题干开始至 5.4 的「解：」之前')

  const ansCrop=L.findAnswerCropRatio(multiLines,800,q54)
  assert.equal(ansCrop.cropped,true)
  assert.ok(ansCrop.topRatio>=0.58&&ansCrop.bottomRatio<=0.92,'答案区应精准从 5.4 的「解：」裁到 5.5 之前')

  // 2. 3-page continuation chunking (P1 stem -> P2 solution -> P3 solution cont.) records answerPages!
  const doc3={
    id:'hw3',name:'习题解答(第三章).pdf',type:'作业',ext:'pdf',visual:true,
    pages:[
      {text:'3.8 如图所示存储芯片连线，设计主存系统。',figure:true},
      {text:'解：先计算片选地址线与位扩展方案。',figure:true},
      {text:'（2）续：画出完整主存逻辑连线图如下。',figure:true}
    ]
  }
  const chunks3=L.curatedBankExtractChunks(doc3,'exam')
  assert.equal(chunks3.length,1,'连续 3 页的跨页题解应自动合并到同一提取分片')
  assert.deepEqual(chunks3[0].pageIndices,[0,1,2])
  const parsed3=L.parseCuratedBankExtract(
    'S1｜3.8｜1｜综合设计｜如图所示存储芯片连线，设计主存系统。｜采用 4 片 16K×4 芯片组成 32K×8 主存。｜先字扩展再位扩展。｜无｜无',
    doc3,[{id:'s1',title:'存储器'}],'homework',chunks3[0].pageIndices
  )
  assert.deepEqual(parsed3.items[0].answerPages,[1,2],'即使模型漏填第 9 列，跨页延续解答页也应自动记录到 answerPages')
  const cls3=L.classifyBankFigure(parsed3.items[0],doc3,doc3.pages[0])
  assert.equal(cls3.mode,'both','跨页解答含图时必须同时展示题干图与答案图')
  assert.equal(cls3.showAnswerDirect,true,'解答含图且正文无内联图时必须直接在答案区展示，不隐藏')

  // 3. Separate exam paper (2022试卷.pdf) + answer key (2022答案.pdf) auto-merge by year & question number!
  const paired=L.dedupeCuratedBankItems([
    {category:'exam',docId:'e22',docName:'2022期末试卷.pdf',tag:'2022·第3题',prompt:'如图所示三总线 CPU 结构，写出减法指令微操作序列并计算周期数。',answer:'待核对',why:'待补充',ref:{doc:'e22',i:1},stemFigs:[{page:1,figId:'P2-F1',box:{x0:0.1,y0:0.2,x1:0.8,y1:0.5}}]},
    {category:'exam',docId:'a22',docName:'2022期末试卷参考答案.pdf',tag:'第3题',prompt:'第3题解答',answer:'取指3拍、执行4拍，共7拍。',why:'三总线可并行传送两操作数，节省节拍。',ref:{doc:'a22',i:2},ansFigs:[{page:2,figId:'P3-F1',box:{x0:0.1,y0:0.3,x1:0.85,y1:0.7}}]}
  ])
  assert.equal(paired.length,1,'题卷分离的同年份同题号题干与答案应自动合并')
  assert.match(paired[0].prompt,/三总线 CPU 结构/)
  assert.match(paired[0].answer,/共7拍/)
  assert.equal(paired[0].stemFigs.length,1)
  assert.equal(paired[0].ansFigs.length,1)
  assert.deepEqual(paired[0].ansRef,{doc:'a22',i:2})

  // 4. Deterministic source ordering prevents concurrent batch scrambling
  const ordered=L.sortBankItemsInSourceOrder([
    {docId:'d2',tag:'2020·第5题',ref:{doc:'d2',i:3},orderIdx:0},
    {docId:'d1',tag:'2015·第2题',ref:{doc:'d1',i:0},orderIdx:1},
    {docId:'d1',tag:'2015·第1题',ref:{doc:'d1',i:0},orderIdx:0}
  ],[{id:'d2',name:'2020.pdf'},{id:'d1',name:'2015.pdf'}])
  assert.deepEqual(ordered.map(x=>x.tag),['2015·第1题','2015·第2题','2020·第5题'])

  // 5. AI quiz {{refimg: N | 图注}} survives parseQuizDetailed without getting split
  const refQuiz=L.parseQuizDetailed('简答｜结合下图分析丝绸之路主要交通节点：{{refimg: 1 | 丝绸之路路线图}}｜长安经河西走廊通往中亚与地中海。｜看图识记核心枢纽节点。｜1｜',[{doc:'hist',i:4}])
  assert.equal(refQuiz.items.length,1)
  assert.match(refQuiz.items[0].prompt,/\{\{refimg: 1 \| 丝绸之路路线图\}\}/)
})

test('v6.3.2：对抗性回归——杜绝同年异卷(期中/期末、A/B卷)、跨大题同题号、短真题残片误判、正文小数(-0.75)错锚点、对比概念误去重与相邻题页误并续解',()=>{
  // 1. User exact repro: 「2022期中·选择题 1」 + 「2022期末·计算题 1」(含 15 字短真题 / 更长答案) 绝不合并、绝不丢题、绝不串答案！
  const midtermMcq={
    category:'exam',docId:'mid22',docName:'2022期中试卷.pdf',
    tag:'2022期中·选择题 1',kind:'单选题',
    prompt:'下列寻址方式中，操作数直接在指令中给出的是？',
    options:['立即寻址','直接寻址','间接寻址','变址寻址'],
    answer:'待核对',why:'待补充',ref:{doc:'mid22',i:0}
  }
  const finalShort={
    category:'exam',docId:'fin22',docName:'2022期末试卷及答案.pdf',
    tag:'2022期末·计算题 1',kind:'简答题',
    prompt:'简述 DMA 的三种传送方式。', // 仅 15 个字！
    answer:'（1）停止 CPU 访问主存；（2）周期挪用（窃取）；（3）DMA 与 CPU 交替访存。',
    why:'按总线与主存控制权移交粒度区分三种方式，周期挪用兼顾 I/O 响应与 CPU 效率。',
    ref:{doc:'fin22',i:2}
  }
  const res1=L.dedupeCuratedBankItems([structuredClone(midtermMcq),structuredClone(finalShort)])
  assert.equal(res1.length,2,'2022期中·选择题1 与 2022期末·计算题1/短题必须完整保留 2 道题，绝不能丢选择题！')
  assert.equal(res1[0].answer,'待核对','期末短题的答案绝不能串接到期中选择题上！')
  assert.equal(res1[1].prompt,'简述 DMA 的三种传送方式。')

  // 2. Paper identity keys strictly separate 期中/期末 and A卷/B卷 while normalizing "2022年" vs "2022"
  assert.notEqual(L.paperPairKey('2022期中试卷.pdf'),L.paperPairKey('2022期末试卷.pdf'))
  assert.notEqual(L.paperPairKey('2021期末A卷.pdf'),L.paperPairKey('2021期末B卷参考答案.pdf'))
  assert.equal(L.paperPairKey('2022年计算机组成期末试卷A卷.pdf'),L.paperPairKey('2022计算机组成期末A卷参考答案.pdf'))

  const abRes=L.dedupeCuratedBankItems([
    {category:'exam',docId:'a21',docName:'2021期末A卷.pdf',tag:'第1题',kind:'简答',prompt:'简述微程序控制器的基本思想。',answer:'待核对',why:'',ref:{doc:'a21',i:0}},
    {category:'exam',docId:'b21',docName:'2021期末B卷参考答案.pdf',tag:'第1题',kind:'简答',prompt:'第1题参考答案',answer:'B卷第1题：采用硬布线组合逻辑产生控制信号。',why:'B卷解析',ref:{doc:'b21',i:0}}
  ])
  assert.equal(abRes.length,1,'B卷裸答案残片不得显示为独立空题，且绝不能串接到 A卷第1题')
  assert.equal(abRes[0].answer,'待核对','B卷参考答案绝不能污染 A卷同题号题目！')

  // 3. Same paper, different major sections (一、选择题1 vs 三、计算题1): never cross-pair, and exact section stubs pair to their own section!
  const samePaperCross=L.dedupeCuratedBankItems([
    {category:'exam',docId:'p22',docName:'2022期末试卷.pdf',tag:'选择题1',kind:'单选',prompt:'IEEE 754 单精度浮点数的阶码移码偏置值为？',options:['127','128','255','1023'],answer:'待核对',why:''},
    {category:'exam',docId:'s22',docName:'2022期末参考答案.pdf',tag:'计算题1',kind:'计算题',prompt:'计算题 1 解答',answer:'主存容量为 64KB，需 8 片 8K×8 芯片，地址线 16 根。',why:'字扩展计算。'}
  ])
  assert.equal(samePaperCross.length,1)
  assert.equal(samePaperCross[0].answer,'待核对','计算题 1 的解答绝不能嫁接到同一份卷子的选择题 1 上！')

  const samePaperExact=L.dedupeCuratedBankItems([
    {category:'exam',docId:'p22',docName:'2022期末试卷.pdf',tag:'一、选择题1',kind:'单选',prompt:'IEEE 754 单精度浮点数的阶码偏置值为？',options:['127','128','255','1023'],answer:'待核对',why:''},
    {category:'exam',docId:'p22',docName:'2022期末试卷.pdf',tag:'三、计算题1',kind:'计算题',prompt:'设主存容量 64KB，用 8K×8 芯片组成，求所需芯片数与片选线。',answer:'待核对',why:''},
    {category:'exam',docId:'s22',docName:'2022期末参考答案.pdf',tag:'三、计算题1',kind:'计算题',prompt:'三、计算题 第1题解答',answer:'共需 8 片芯片，高 3 位地址经 3-8 译码器产生片选。',why:'64KB / 8KB = 8 片。'},
    {category:'exam',docId:'s22',docName:'2022期末参考答案.pdf',tag:'一、选择题1',kind:'单选',prompt:'一、选择题 第1题答案',answer:'127',why:'单精度 8 位移码偏置为 2^7-1=127。'}
  ])
  assert.equal(samePaperExact.length,2,'同一份卷子的一、选择题1 与 三、计算题1 必须双双保留并各自精准配对答案')
  assert.equal(samePaperExact[0].answer,'127')
  assert.match(samePaperExact[1].answer,/共需 8 片芯片/)

  // Ambiguous bare "第1题" twice on the same paper without major section -> refuse blind pairing!
  const ambigRes=L.dedupeCuratedBankItems([
    {category:'exam',docId:'p23',docName:'2023期末真题.pdf',tag:'第1题',kind:'填空',prompt:'补码定点小数所能表示的最小负数为 ______。',answer:'待核对',why:''},
    {category:'exam',docId:'p23',docName:'2023期末真题.pdf',tag:'第1题',kind:'填空',prompt:'海明码检错纠错一位错至少需要满足 2^k >= ______。',answer:'待核对',why:''},
    {category:'exam',docId:'s23',docName:'2023期末参考答案.pdf',tag:'第1题',kind:'填空',prompt:'第1题答案',answer:'-1',why:''}
  ])
  assert.equal(ambigRes.length,2)
  assert.equal(ambigRes[0].answer,'待核对','同卷存在多个无大题号的「第1题」歧义时，必须拒绝盲猜配对！')
  assert.equal(ambigRes[1].answer,'待核对')

  // 4. Short genuine questions (8–15 chars) even inside files named "*答案*" are NEVER misclassified as bare stubs!
  for(const shortPrompt of ['简述 DMA 的三种传送方式。','什么是中断隐指令？','名词解释：DMA','1. 中断向量']){
    assert.equal(L.isBareAnswerKeyStub({docName:'2022真题及参考答案.pdf',prompt:shortPrompt}),false,`真实短题「${shortPrompt}」绝不能被判为裸答案残片`)
  }
  assert.equal(L.isBareAnswerKeyStub({docName:'2022参考答案.pdf',prompt:'第3题解答'}),true)
  assert.equal(L.isBareAnswerKeyStub({docName:'2022参考答案.pdf',prompt:'三、计算题 第1题答案'}),true)

  // 5. extractStructuredQNum NEVER grabs decimals/negatives/units/years from prose ("-0.75", "2.4 GHz", "32 位", "1946 年")
  assert.equal(L.extractStructuredQNum('2022期中','将 -0.75 表示为 IEEE 754 单精度浮点数（十六进制）。'),'')
  assert.equal(L.extractStructuredQNum('','-0.75 的补码规格化表示是什么？'),'')
  assert.equal(L.extractStructuredQNum('','0.5 V 阈值电压下 CMOS 反相器的噪声容限是多少？'),'')
  assert.equal(L.extractStructuredQNum('','2.4 GHz 主频的 CPU 执行一条 4 周期指令耗时多少？'),'')
  assert.equal(L.extractStructuredQNum('','32 位字长的存储器按字节编址，求寻址范围。'),'')
  assert.equal(L.extractStructuredQNum('','1946 年诞生的第一台通用电子计算机是什么？'),'')
  assert.equal(L.extractStructuredQNum('计算题1（15分）','求主存平均访问时间。'),'1')
  assert.equal(L.extractStructuredQNum('第五章 5.3','用向量表示法写出大端与小端字节序。'),'5.3')
  assert.equal(L.extractStructuredQNum('','12. 简述 DMA 的三种传送方式。'),'12')

  // Wrong-anchor protection: prose line containing "-0.75" above target question NEVER hijacks crop anchor!
  const decimalTrapLines=[
    {text:'上题解：真值 x = -0.75 = -0.11B，阶码 126，故机器数为 BF400000H。',box:{x:40,y:60,width:420,height:20}},
    {text:'二、下图所示数据通路中，将 -0.75 送入浮点加法器，求控制信号序列。',box:{x:40,y:280,width:440,height:20}},
    {text:'解：第 1 拍对阶，第 2 拍尾数相加，第 3 拍规格化。',box:{x:40,y:520,width:380,height:20}}
  ]
  const decItem={tag:'2022期中',prompt:'下图所示数据通路中，将 -0.75 送入浮点加法器，求控制信号序列。'}
  const decCrop=L.findSolutionCropRatio(decimalTrapLines,800,decItem)
  assert.equal(decCrop.allSolution,false,'含 -0.75 的题目绝不能误锚定到页首上题解答！')
  assert.ok(decCrop.topRatio>0.28&&decCrop.bottomRatio<0.68,`期望裁切 [0.32, 0.64] 区间，实际 [${decCrop.topRatio}, ${decCrop.bottomRatio}]`)

  // 6. Contrasting sibling short questions on the SAME page (90%+ character overlap!) NEVER deduplicate each other
  const siblingShort=L.dedupeCuratedBankItems([
    {category:'exam',docId:'e1',docName:'2022期末试卷.pdf',tag:'第1题',kind:'简答',prompt:'简述计算机中水平型微指令的基本特点与适用场合。',answer:'并行操作能力强、微指令字较长。',why:'微程序控制器考点。',ref:{doc:'e1',i:1}},
    {category:'exam',docId:'e1',docName:'2022期末试卷.pdf',tag:'第2题',kind:'简答',prompt:'简述计算机中垂直型微指令的基本特点与适用场合。',answer:'微指令字较短、采用微操作码译码。',why:'微程序控制器考点。',ref:{doc:'e1',i:1}},
    {category:'exam',docId:'e1',docName:'2022期末试卷.pdf',tag:'第3题',kind:'简答',prompt:'简述直接映射 Cache 的地址结构与查找过程。',answer:'主存块号模 Cache 行数固定映射。',why:'Cache 映射考点。',ref:{doc:'e1',i:1}},
    {category:'exam',docId:'e1',docName:'2022期末试卷.pdf',tag:'第4题',kind:'简答',prompt:'简述全相联映射 Cache 的地址结构与查找过程。',answer:'主存块可装入任意行，全部标记并行比较。',why:'Cache 映射考点。',ref:{doc:'e1',i:1}}
  ])
  assert.equal(siblingShort.length,4,'同页高字面重合的对比概念简答题（水平型/垂直型、直接映射/全相联）必须全部保留！')

  // 7. Adjacent homework problem slides ("第五章 5.2" -> "第五章 5.3") are NEVER misclassified as continuation answerPages!
  const hwSlides={
    id:'hw5',name:'习题解答(第五章).pdf',type:'作业',ext:'pdf',visual:true,
    pages:[
      {text:'第五章 5.2\n5.2 已知某 32 位机主存容量 4GB，求地址线与数据线根数。\n解：地址线 32 根，数据线 32 根。',figure:true},
      {text:'第五章 5.3\n5.3 用向量表示法，在 32 位字长存储器中按大端与小端表示字符串。\n解：(1) 左→右 WHAT IS THIS?',figure:true}
    ]
  }
  assert.equal(L.isContinuationSolutionPage(hwSlides.pages[1]),false,'带章节题号「第五章 5.3」的新题页绝不能被判为上题续解页！')
  const hwChunks=L.curatedBankExtractChunks(hwSlides,'exam')
  assert.equal(hwChunks.length,2,'相邻两道独立习题页应拆为 2 个独立分片，绝不跨题误并')

  // 8. Pure-text MCQ on a scanned exam page does NOT spam full-page scan image, while figure-referencing question on same page DOES show stem figure
  const scanDoc={id:'sc09',name:'2009真题扫描版.pdf',type:'往年题',ext:'pdf',visual:true,pages:[{text:'1. 冯·诺依曼机的基本工作方式是控制流驱动。\n2. 如图所示运算器数据通路，写出微命令。',scan:false,ocr:true,figBoxes:[{x0:0.12,y0:0.45,x1:0.86,y1:0.78}]}]}
  const pureMcqFig=L.classifyBankFigure({prompt:'冯·诺依曼计算机的基本工作方式是？',options:['控制流驱动','数据流驱动'],answer:'控制流驱动',why:'按地址顺序取指执行。'},scanDoc,scanDoc.pages[0])
  assert.equal(pureMcqFig.mode,'none','扫描试卷上的纯文字选择题不应无脑挂载整页扫描图')
  const refStemFig=L.classifyBankFigure({prompt:'如图所示运算器数据通路，写出完成 R0+R1->R0 的微命令。',answer:'R0out, R1out, ALUadd, R0in',why:'按通路分析。'},scanDoc,scanDoc.pages[0])
  assert.equal(refStemFig.mode,'stem','扫描试卷上引用图示的题目必须挂载题干配图')

  // 9. Year + question number sorting extracts actual question number (1 -> 2 -> 10) rather than tying on year "2020"
  const yrSorted=L.sortBankItemsInSourceOrder([
    {docId:'y20',tag:'2020·第10题',ref:{doc:'y20',i:0}},
    {docId:'y20',tag:'2020·第2题',ref:{doc:'y20',i:0}},
    {docId:'y20',tag:'2020·第1题',ref:{doc:'y20',i:0}}
  ],[{id:'y20',name:'2020.pdf'}])
  assert.deepEqual(yrSorted.map(x=>x.tag),['2020·第1题','2020·第2题','2020·第10题'])
})

test('v6.3.3：题库实测报告全量回归（模拟卷[AI练习]首列恢复、A5官方答案覆盖AI答案、A9多来源保留、A12同页措辞微差合并、A15词序/无前缀配对、B3半角|x|、B10/B11裸题号答案卷端到端配对、B12答案含｜防错位、D4题干改写防串题裁切、D9b/D10作图题防题干挂图、跨页同题号页眉续解）',()=>{
  const secs=[{id:'s1',title:'存储器扩展与Cache'},{id:'s2',title:'算法复杂性与指令系统'}]

  // P0-2: 综合模拟卷 `[AI练习]` written as Column 1 (both replacing 题型 column AND prepended before 题型 column)
  const mockRaw=[
    '[AI练习]｜某系统采用页式存储管理，页大小 4KB，逻辑地址 32 位，则页内偏移占几位？｜12 位｜$4\\text{KB}=2^{12}$ 字节，故页内偏移 12 位。｜1｜10 位¦12 位¦16 位¦20 位',
    '[AI练习]｜多选｜下列属于死锁必要条件的有？｜互斥条件¦循环等待｜死锁四大必要条件：互斥、占有并等待、非抢占、循环等待。｜1｜互斥条件¦可抢占¦循环等待¦时间片轮转',
    '[AI练习]｜银行家算法属于死锁预防策略。｜错｜银行家算法属于死锁避免而非死锁预防。｜1｜',
    '[AI练习]｜试计算 64KB 四路组相联 Cache（块大小 32B）的组数与 Index 位数。｜共 512 组，Index 占 9 位｜$64\\text{KB}/32\\text{B}=2048$ 行，$2048/4=512=2^9$ 组。｜1｜'
  ].join('\n')
  const mockParsed=L.parseQuizDetailed(mockRaw,[{doc:'d1',i:0}])
  assert.equal(mockParsed.items.length,4,'综合模拟卷首列误写 [AI练习] 时必须 100% 恢复全部题卡而非返回 0 题！')
  assert.deepEqual(mockParsed.items.map(x=>x.kind),['单选','多选','判断','计算'])
  assert.equal(mockParsed.items[0].answer,'12 位')
  assert.equal(mockParsed.items[2].answer,'错')

  // Offline B3: Halfwidth `|` delimiter with unwrapped `|x|` absolute-value math inside prompt & explanation
  const b3Quiz=L.parseQuizDetailed([
    '单选|已知函数 f(x) = |x| + |x-2|，求其在实数域上的最小值|2|由三角不等式 |x| + |x-2| >= |x-(x-2)| = 2|1|0¦1¦2¦4',
    '计算|求定积分中 |-3| + |5| 的计算结果|8|因为 |-3|=3 且 |5|=5，相加得 8|1'
  ].join('\n'),[{doc:'m1',i:0}])
  assert.equal(b3Quiz.items.length,2,'B3：半角 | 分隔且题干/解析含裸 |x| 绝对值时不得整行丢弃！')
  assert.match(b3Quiz.items[0].prompt,/\|x\| \+ \|x-2\|/)
  assert.equal(b3Quiz.items[0].answer,'2')
  assert.equal(b3Quiz.items[1].answer,'8')

  // Offline A15a & A15b: "试卷.pdf" <-> "参考答案.pdf" AND "期末试题2022" <-> "2022期末参考答案"
  assert.equal(L.paperPairKey('试卷.pdf'),L.paperPairKey('参考答案.pdf'),'A15a：无前缀的试卷.pdf 与 参考答案.pdf 配对键应一致')
  assert.equal(L.paperPairKey('期末试题2022.pdf'),L.paperPairKey('2022期末参考答案.pdf'),'A15b：词序颠倒的期末试题2022 与 2022期末参考答案配对键应一致')
  assert.notEqual(L.paperPairKey('期中试题2022.pdf'),L.paperPairKey('2022期末参考答案.pdf'))

  // Offline B10, B11 & A5: End-to-end separate Exam Paper (with wrong AI-supplemented answers) + Standalone Answer Key (bare stubs "一、1", "(1)", "第6题")
  const paperDoc={id:'alg-p',name:'期末试题2022.pdf',type:'往年题',pages:[{text:'一、判断题\n(1) 贪心算法总能求得全局最优解。\n二、选择题\n6. 下列复杂度渐进阶最高的是？'}]}
  const ansDoc={id:'alg-a',name:'2022期末参考答案.pdf',type:'往年题',pages:[{text:'一、判断题 (1)× (2)× \n二、选择题 (6) D'}]}
  assert.equal(L.isStandaloneAnswerKeyDoc(ansDoc),true,'独立参考答案文件应进入答案卷专属提取模式')
  assert.match(L.curatedBankExtractPrompt('算法',ansDoc,secs,null,'exam'),/严禁反推或编造题干/)

  const parsedPaper=L.parseCuratedBankExtract([
    'S2｜一、判断1｜1｜判断题｜贪心算法在任何问题上总能求得全局最优解。｜[AI补写] 对｜模型误判为对。｜无｜无',
    'S2｜二、选择6｜1｜单选题｜下列时间复杂度渐进阶最高的是？｜[AI补写] B｜模型误选。｜O(n)¦O(n log n)¦O(n^2)¦O(2^n)｜无'
  ].join('\n'),paperDoc,secs,'exam')
  assert.equal(parsedPaper.items.length,2)
  assert.equal(parsedPaper.items[0].answerSource,'ai','原卷无答案由模型补写时必须标记 answerSource=ai')

  // B10: Bare question-number lines ("一、1", "二、6") under 4 chars MUST NOT be dropped by parseCuratedBankExtract!
  const parsedAnsKey=L.parseCuratedBankExtract([
    'S2｜一、判断1｜1｜判断｜一、1｜×｜反例：0-1 背包问题贪心不最优。｜无｜无',
    'S2｜二、选择6｜1｜单选｜6｜D｜指数阶 O(2^n) 渐进增长最快。｜无｜无'
  ].join('\n'),ansDoc,secs,'exam')
  assert.equal(parsedAnsKey.items.length,2,'B10：答案卷裸题号行（"一、1"、"6"）不得因少于 4 字或单文档预过滤被丢弃！')

  // B11 + A5: Pairing overwrites wrong AI answer ("对" -> "错", "O(n log n)" -> "O(2^n)") with official answer & flips answerSource to "official"!
  const paired=L.dedupeCuratedBankItems([...parsedPaper.items,...parsedAnsKey.items])
  assert.equal(paired.length,2,'B11：题卷与答案卷端到端配对后应合并为 2 道完整题，不残留裸答案卡')
  assert.equal(paired[0].answer,'错','A5：答案卷官方答案（× -> 错）必须覆盖模型补写的错误答案（对）！')
  assert.equal(paired[0].answerSource,'official')
  assert.equal(paired[1].answer,'O(2^n)','A5：答案卷官方选项字母 D 应解析并覆盖模型误选的 B！')
  assert.equal(paired[1].answerSource,'official')
  assert.deepEqual(paired[1].ansRef,{doc:'alg-a',i:0})

  // Generic "试卷.pdf" <-> "参考答案.pdf" pairing (A15a end-to-end)
  const genPair=L.dedupeCuratedBankItems([
    ...L.parseCuratedBankExtract('S1｜第1题｜1｜简答｜简述虚拟存储器的基本特征。｜[AI补写] 多次性｜初稿｜无｜无',{id:'gp',name:'试卷.pdf',pages:[{text:'1. 简述虚拟存储器的基本特征。'}]},secs,'exam').items,
    ...L.parseCuratedBankExtract('S1｜第1题｜1｜简答｜第1题｜多次性、对换性、虚拟性｜官方评分标准三点缺一不可。｜无｜无',{id:'ga',name:'参考答案.pdf',pages:[{text:'1. 多次性、对换性、虚拟性'}]},secs,'exam').items
  ])
  assert.equal(genPair.length,1)
  assert.equal(genPair[0].answer,'多次性、对换性、虚拟性')
  assert.equal(genPair[0].answerSource,'official')

  // Offline A9 / P1-8: Cross-year identical questions merge into 1 card while preserving `alsoSources` so filtering either paper hits!
  const crossYear=L.dedupeCuratedBankItems([
    {category:'exam',docId:'y20',docName:'2020真题.pdf',tag:'2020·第3题',kind:'单选',prompt:'计算机中表示地址时通常采用哪种机器数？',options:['原码','补码','反码','无符号数'],answer:'无符号数',why:'地址非负，采用无符号数表示。',ref:{doc:'y20',i:0}},
    {category:'exam',docId:'y15',docName:'2015真题.pdf',tag:'2015·第3题',kind:'单选',prompt:'计算机中表示地址时通常采用哪种机器数？',options:['原码','补码','反码','无符号数'],answer:'无符号数',why:'地址为非负整数。',ref:{doc:'y15',i:0}}
  ])
  assert.equal(crossYear.length,1)
  assert.equal(crossYear[0].alsoSources?.length,1,'A9：跨年同题合并必须保留另一份真题卷来源 alsoSources')
  assert.equal(crossYear[0].alsoSources[0].docId,'y15')

  // Offline A12: Same document + same page + same question number extracted twice with slight wording variation merges cleanly!
  const samePageParaphrase=L.dedupeCuratedBankItems([
    {category:'exam',docId:'y20',docName:'2020.pdf',tag:'2020·选择2',kind:'单选',prompt:'某机字长 32 位，主存容量 1GB，按字编址的寻址范围是？',options:['256M','512M','1G','4G'],answer:'256M',why:'1GB / 4B = 256M 字。',ref:{doc:'y20',i:2}},
    {category:'exam',docId:'y20',docName:'2020.pdf',tag:'2020·选择2',kind:'单选',prompt:'字长为 32 位的计算机，主存储器容量为 1GB，若按字编址其寻址空间大小为？',options:['256M','512M','1G','4G'],answer:'512M',why:'简略解析。',ref:{doc:'y20',i:2}}
  ])
  assert.equal(samePageParaphrase.length,1,'A12：同页同题号但两次识读措辞略有差异的重复题卡必须合并为 1 张！')

  // Offline B12 / P2-10: Extra `｜` inside `answer` MUST NOT shift `why` into `options` on calculation/comprehensive problems!
  const b12Parsed=L.parseCuratedBankExtract([
    'S1｜2020·四｜2｜计算题｜已知事件 A、B 独立，求条件概率关系与联合结果。｜P(A｜B)=0.5｜由独立性知 P(A｜B)=P(A)=0.5，易错点是混淆条件与交集。｜无｜无',
    'S1｜2020·七｜3｜综合题｜写出两阶段微命令序列。｜T1: PCout｜MARin｜先送地址到 MAR 再启动读命令。｜无'
  ].join('\n'),{id:'p20',name:'2020.pdf',pages:[{},{},{}]},secs,'exam')
  assert.equal(b12Parsed.items.length,2)
  assert.deepEqual(b12Parsed.items[0].options,[],'B12：计算题答案含「｜」时绝不能把解析错位当成假选项！')
  assert.equal(b12Parsed.items[0].answer,'P(A｜B)=0.5')
  assert.match(b12Parsed.items[0].why,/由独立性知/)
  assert.deepEqual(b12Parsed.items[1].options,[])
  assert.equal(b12Parsed.items[1].answer,'T1: PCout｜MARin')
  assert.match(b12Parsed.items[1].why,/先送地址到 MAR/)

  // Offline D4 / P2-11: Paraphrased stem with NO question number in `tag` on a 2-question solution page anchors to Q2, NEVER cropping Q1!
  const twoQPageLines=[
    {text:'1. 某机器字长 16 位，写出定点补码整数的表示范围。',box:{x:40,y:50,width:420,height:20}},
    {text:'解：16 位补码整数范围为 -32768 至 +32767。',box:{x:40,y:130,width:400,height:20}},
    {text:'2. 设某系统主存容量 64KB，Cache 容量 4KB，块大小 16B，如图所示求主存地址字段划分。',box:{x:40,y:340,width:460,height:20}},
    {text:'解：主存地址共 16 位，Tag 4 位、行号 8 位、块内偏移 4 位。',box:{x:40,y:540,width:440,height:20}}
  ]
  const d4Crop=L.findSolutionCropRatio(twoQPageLines,800,{
    tag:'习题解答', // no question number!
    prompt:'已知某计算机的主存容量是 64KB、高速缓存 Cache 为 4KB（块大小 16B），结合下图求地址格式划分。' // paraphrased opening!
  })
  assert.equal(d4Crop.allSolution,false)
  assert.ok(d4Crop.topRatio>0.36&&d4Crop.bottomRatio<0.70,`D4：题干改写且无题号时应模糊锚定到第 2 题 [~0.40, ~0.66]，绝不裁到第 1 题！实际 [${d4Crop.topRatio}, ${d4Crop.bottomRatio}]`)

  // Offline D9b / D10 / P2-12: Drawing tasks ("画出…逻辑图 / 设计…连接电路图") do NOT attach stem figures (no answer spoiler!)
  assert.equal(L.promptNeedsStemFigure('用 8K×8 位芯片构成 32K×16 位存储器，请画出片选逻辑图及与 CPU 连接的电路图。'),false,'D9b：要求学生画逻辑图/电路图的作图题不应触发题干看图标记')
  assert.equal(L.promptNeedsStemFigure('下图所示电路图中，请画出输出端 Y 的时序波形图。'),true,'题干确有「下图所示」引图词时仍须保留题干图')
  const solPageDoc={id:'r3',name:'习题解答(第三章).pdf',ext:'pdf',visual:true,pages:[{text:'3.15 用8K×8位芯片构成存储器，画出逻辑图。\n解：如图',figure:true,figBoxes:[{x0:0.15,y0:0.42,x1:0.85,y1:0.86}]}]}
  const d10Fig=L.classifyBankFigure({
    prompt:'用 8K×8 位芯片构成 32K×16 位存储器，画出该存储器的片选逻辑图。',
    answer:'采用 2-4 译码器产生片选信号。',
    why:'字位同时扩展。',
    stemFigs:[{page:0,figId:'P1-F1',figIdx:0,box:{x0:0.15,y0:0.42,x1:0.85,y1:0.86}}]
  },solPageDoc,solPageDoc.pages[0])
  assert.equal(d10Fig.mode,'answer','D10：作图题即使在解答页或被误绑 stemFigs，也必须仅在答案区展示而不在题干区提前挂图！')
  assert.equal(d10Fig.stemFigs.length,0)
  assert.equal(d10Fig.ansFigs.length,1)

  // P1-6a & P1-6b & P1-7: Visual exam page is NOT split into 3 duplicate-image chunks, and multi-slide problem with repeated "第三章 3.15" header + diagram-only page merges into 1 chunk!
  const visExamDoc={id:'v20',name:'2020.pdf',type:'往年题',visual:true,pages:[{
    text:Array.from({length:6},(_,i)=>`${i+1}. 第 ${i+1} 道带图试卷综合分析题文本描述很长很详细 `.repeat(8)).join('\n'),
    figure:true,figBoxes:[{x0:0.2,y0:0.3,x1:0.8,y1:0.6}]
  }]}
  assert.equal(L.curatedBankExtractChunks(visExamDoc,'exam').length,1,'含图试卷单页绝不拆成多块重复发送整页原图！')

  const r3Deck={
    id:'r3-deck',name:'习题解答(第三章).pdf',type:'作业',visual:true,
    pages:[
      {title:'第三章 3.15',text:'第三章 3.15\n3.15 某机字长 16 位，主存容量 64KB，画出连接图。\n解：(1) 芯片数计算如下',figure:false},
      {title:'第三章 3.15',text:'第三章 3.15\n(2) 片选译码与地址线连接说明如下',figure:false},
      {title:'第三章 3.15',text:'第三章 3.15\nA15..A13 74LS138 CS0# RAM 6000H',figure:true,figBoxes:[{x0:0.12,y0:0.24,x1:0.88,y1:0.84}]},
      {title:'第三章 3.16',text:'第三章 3.16\n3.16 设高速缓存容量为 16KB，求命中率。\n解：命中率为 95%。',figure:false}
    ]
  }
  assert.equal(L.isContinuationSolutionPage(r3Deck.pages[1],r3Deck.pages[0]),true,'重复「第三章 3.15」页眉的续解页必须识别为跨页续解')
  assert.equal(L.isContinuationSolutionPage(r3Deck.pages[2],r3Deck.pages[1]),true,'仅有电路图与引脚短标签的同题号页必须识别为跨页续解图页')
  assert.equal(L.isContinuationSolutionPage(r3Deck.pages[3],r3Deck.pages[2]),false,'题号变为「第三章 3.16」的新题页绝不误判为续页')
  const r3Chunks=L.curatedBankExtractChunks(r3Deck,'exam')
  assert.equal(r3Chunks.length,2,'3 页跨页长题 3.15 与新题 3.16 应精准聚为 [P1–P3] 与 [P4] 两块')
  assert.deepEqual(r3Chunks[0].pageIndices,[0,1,2])
})

test('v6.3.4 操作系统全流程诊断报告回归：资料自动分类、讲义防误入作业库、Typora 标题与内层节号清洗、纯文字真题防整页框误绑、讲义内嵌图提示与折行题卡恢复',()=>{
  // 1. OS course file classification: OS_1999..2015.pdf -> 往年题, 第一次..第五次.md & *problems* -> 作业, *复习*.pdf -> 讲义 (not default spine 课件!)
  assert.equal(L.guessDocType('OS_1999.pdf','pdf',[{text:'Operating Systems Final Exam'}]).type,'往年题')
  assert.equal(L.guessDocType('OS_2015.pdf','pdf',[{text:'一、填空题'}]).type,'往年题')
  assert.equal(L.guessDocType('第一次.md','md',[{text:'# 第一次作业'}]).type,'作业')
  assert.equal(L.guessDocType('第五次.md','md',[{text:'# 第五次'}]).type,'作业')
  assert.equal(L.guessDocType('5.1-5.5problems.md','md',[{text:'5.1 Explain deadlock'}]).type,'作业')
  assert.equal(L.guessDocType('hw2.pdf','pdf',[{text:'简述进程状态'}],'COMP400627-操作系统/作业/第二次/hw2.pdf').type,'作业')
  assert.notEqual(L.guessDocType('CMakeLists.txt','txt',[{text:'cmake_minimum_required(VERSION 3.10)'}],'COMP400627-操作系统/作业/第五次/CMakeLists.txt').type,'作业')
  assert.equal(L.guessDocType('操作系统原理复习.pdf','pdf',[{text:'第一章 操作系统引论 重点总结'}]).type,'讲义','复习总结 PDF 应归为讲义而非默认主干课件')

  // 2. Pure review handout with <20% incidental question lines is NOT misclassified as a homework bank source
  const reviewHandout={
    id:'rev1',name:'操作系统原理复习.pdf',type:'讲义',ext:'pdf',
    pages:Array.from({length:16},(_,i)=>({
      text:i===5?'例 1.1 已知某系统页大小 4KB，求页表项数。\n解：2^20 项。':`第 ${i+1} 节 核心概念与知识点梳理总结 `.repeat(6)
    }))
  }
  const realHwDoc={
    id:'hw1',name:'第一次.md',type:'作业',ext:'md',
    pages:[{text:'1.1 什么是操作系统？\n答：管理硬件与软件资源的系统软件。'}]
  }
  const classified=L.classifyCuratedSourceDocs([reviewHandout,realHwDoc])
  assert.deepEqual(classified.homeworkDocs.map(d=>d.id),['hw1'],'纯知识总结讲义不应混入作业题库抽取')

  // 3. Typora <font> / <img> / :one: heading cleanup & inner numbering strip ("1.1 文件的概念" under [7.1])
  assert.equal(
    L.cleanPlainHeading(":one: <font color='cornflowerblue'>进程与线程的核心区别</font> <img src=\"https://example.com/a.png\" />"),
    '1️⃣ 进程与线程的核心区别'
  )
  assert.equal(
    L.cleanSectionDisplayTitle("文件系统 :: <font color='red'>1.1 文件的概念与结构</font>",'7.1'),
    '文件的概念与结构'
  )

  // 4. Pure-text past exam questions sharing a multi-question section wrapper box (P1-F1) strip bogus stemFigs!
  const osExamDoc={
    id:'os2014',name:'OS_2014.pdf',type:'往年题',ext:'pdf',visual:true,
    pages:[{
      text:'一、单项选择题\n1. 进程调度的基本单位是？\n2. 死锁的四个必要条件不包括？\n3. 如下图 P1-F2 所示进程五态转换图中，箭头③代表什么事件？',
      figure:true,
      figBoxes:[
        {x0:0.05,y0:0.08,x1:0.94,y1:0.56}, // P1-F1: large multi-question frame wrapping Q1 & Q2!
        {x0:0.18,y0:0.62,x1:0.76,y1:0.86}  // P1-F2: genuine process state diagram for Q3!
      ]
    }]
  }
  const rawExamItems=[
    {id:'q1',category:'exam',kind:'单选',tag:'单项选择题·1',prompt:'在引入线程的操作系统中，CPU 调度的基本单位是什么？',options:['进程','线程','作业','管程'],answer:'线程',why:'线程是调度单位。',ref:{doc:'os2014',i:0},sourceDocName:'OS_2014.pdf',figRole:'stem',stemFigs:[{page:0,figId:'P1-F1',figIdx:0,box:osExamDoc.pages[0].figBoxes[0]}],ansFigs:[]},
    {id:'q2',category:'exam',kind:'单选',tag:'单项选择题·2',prompt:'下列选项中，不属于死锁四个必要条件的是哪一项？',options:['互斥','不可剥夺','循环等待','优先级反转'],answer:'优先级反转',why:'死锁四条件为互斥、占有且等待、不可剥夺、循环等待。',ref:{doc:'os2014',i:0},sourceDocName:'OS_2014.pdf',figRole:'stem',stemFigs:[{page:0,figId:'P1-F1',figIdx:0,box:osExamDoc.pages[0].figBoxes[0]}],ansFigs:[]},
    {id:'q3',category:'exam',kind:'简答',tag:'简答题·3',prompt:'如下图所示进程五态转换图中，箭头③代表什么状态转换事件？',options:[],answer:'等待 I/O 事件完成（阻塞态→就绪态）',why:'I/O 完成后回到就绪队列。',ref:{doc:'os2014',i:0},sourceDocName:'OS_2014.pdf',figRole:'stem',stemFigs:[{page:0,figId:'P1-F2',figIdx:1,box:osExamDoc.pages[0].figBoxes[1]}],ansFigs:[]}
  ]
  const cleanedExam=L.dedupeCuratedBankItems(rawExamItems)
  assert.equal(cleanedExam.length,3)
  assert.equal(cleanedExam[0].stemFigs.length,0,'纯文字题 1 误绑的多题共享大框 P1-F1 必须自动剥离')
  assert.equal(cleanedExam[1].stemFigs.length,0,'纯文字题 2 误绑的多题共享大框 P1-F1 必须自动剥离')
  assert.equal(L.classifyBankFigure(cleanedExam[0],osExamDoc,osExamDoc.pages[0]).mode,'none')
  assert.equal(cleanedExam[2].stemFigs.length,1,'真正引用「如下图所示」的五态图真题必须 100% 保留配图')
  assert.equal(L.classifyBankFigure(cleanedExam[2],osExamDoc,osExamDoc.pages[0]).mode,'stem')

  // Even a single unshared large wrapper box on a non-solution exam page is rejected when !promptNeedsStemFigure
  const singleBogus={
    category:'exam',kind:'填空',prompt:'在分页存储管理中，页表的作用是实现页号到______的映射。',
    answer:'物理块号',why:'页表记录页号与页框号映射。',ref:{doc:'os2014',i:0},
    figRole:'stem',stemFigs:[{page:0,figId:'P1-F1',figIdx:0,box:{x0:0.06,y0:0.10,x1:0.92,y1:0.55}}],ansFigs:[]
  }
  assert.equal(L.classifyBankFigure(singleBogus,osExamDoc,osExamDoc.pages[0]).mode,'none')

  // 5. STEM buildLectureInstructions includes concise {{bitfield}} & {{visual}} diagram guidance
  const stemInst=L.buildLectureInstructions({subject:'stem',weight:'必考',depth:'score',hasCompanions:true})
  assert.match(stemInst,/\{\{bitfield:/,'理科讲解指令应包含 {{bitfield}} 位域图提示')
  assert.match(stemInst,/\{\{visual:/,'理科讲解指令应包含 {{visual}} 对比表/示意图提示')

  // 6. parseQuizDetailed recovers wrapped multi-line subjective rows & omitted source-index choice rows
  const wrappedQuiz=[
    '单选｜进程从运行态直接进入阻塞态的原因是？｜等待 I/O 事件｜只有正在运行的进程主动请求等待资源才会进入阻塞态。｜时间片到¦等待 I/O 事件¦更高优先级到达¦I/O 完成',
    '计算｜设页大小 4KB，逻辑地址 0x2A3F：(1) 求页号与页内偏移；｜(1) 页号 = 2，偏移 = 0xA3F；',
    '(2) 若第 2 页映射物理块 9，物理地址 = 0x9A3F。｜4KB = $2^{12}$，低 12 位为偏移。｜1｜'
  ].join('\n')
  const rec=L.parseQuizDetailed(wrappedQuiz,[{doc:'d1',i:0}])
  assert.equal(rec.items.length,2,'漏写来源序号列的单选题与中途折行的计算题都应完整恢复')
  assert.equal(rec.skipped.length,0)
  assert.equal(rec.items[0].answer,'等待 I/O 事件')
  assert.match(rec.items[1].answer,/0x9A3F/)
})

test('v6.3.5 多学科实测回归：多图真题+答案图配对、电路中防误判配图、复习提纲防剧透、出题列漂移与折叠双花括号绘图全量恢复',()=>{
  // 1. Multi-image exam + standalone image answer key pairing (`浙江大学期末真题1/2.png` <-> `浙江大学期末答案.png`)
  assert.equal(L.paperPairKey('浙江大学期末真题1.png'),'浙江大学::期末')
  assert.equal(L.paperPairKey('浙江大学期末真题2.png'),'浙江大学::期末')
  assert.equal(L.paperPairKey('浙江大学期末答案.png'),'浙江大学::期末')
  assert.equal(L.isStandaloneAnswerKeyDoc({name:'浙江大学期末答案.png',pages:[{text:''}]}),true)
  assert.equal(L.isStandaloneAnswerKeyDoc({name:'2018期末A卷答案.pdf',pages:[{text:''}]}),true)
  assert.equal(L.isStandaloneAnswerKeyDoc({name:'作业答案.pdf',pages:[{text:'5.1 试简述传输层与网络层的区别。\n答：网络层提供主机间逻辑通信。'}]}),false,'自包含作业题解不得被误判为无题干答案卡')
  assert.equal(L.isStandaloneAnswerKeyDoc({name:'2020年真题及答案解析.pdf',pages:[{text:''}]}),false)

  const pairedZju=L.dedupeCuratedBankItems([
    {id:'z1',docId:'p1',docName:'浙江大学期末真题1.png',category:'exam',kind:'单选',tag:'一、1',prompt:'TCP 首部中窗口字段的含义是？',options:['发送窗口','接收端通告的可用接收窗口','拥塞窗口','MSS'],answer:'拥塞窗口',answerSource:'ai',why:'AI 猜测',ref:{doc:'p1',i:0}},
    {id:'z2',docId:'p2',docName:'浙江大学期末真题2.png',category:'exam',kind:'简答',tag:'二、1',prompt:'简述距离向量路由中的计数到无穷问题。',options:[],answer:'AI 简答草稿',answerSource:'ai',why:'AI 推导',ref:{doc:'p2',i:0}},
    {id:'za1',docId:'ak',docName:'浙江大学期末答案.png',category:'exam',kind:'单选',tag:'一、1',prompt:'一、1 答案',options:[],answer:'B',answerSource:'official',why:'接收端通告窗口大小',ref:{doc:'ak',i:0}},
    {id:'za2',docId:'ak',docName:'浙江大学期末答案.png',category:'exam',kind:'简答',tag:'二、1',prompt:'简述路由环路与计数到无穷（答案卷重述）',options:[],answer:'坏消息传得慢：链路断开后相邻结点相互用旧距离更新，代价逐轮递增至无穷。',answerSource:'official',why:'官方评分要点',ref:{doc:'ak',i:0}},
    {id:'za_orphan',docId:'ak',docName:'浙江大学期末答案.png',category:'exam',kind:'简答',tag:'二、9',prompt:'二、9 答案',options:[],answer:'孤立残片',answerSource:'official',why:'',ref:{doc:'ak',i:0}}
  ])
  assert.equal(pairedZju.length,2,'多图真题与独立答案图配对后应消除重复答案卡与孤立残片')
  assert.equal(pairedZju[0].answer,'接收端通告的可用接收窗口','答案图的字母 B 应精准覆盖原卷 AI 猜测答案并映射为对应选项全文')
  assert.equal(pairedZju[0].answerSource,'official')
  assert.match(pairedZju[1].answer,/坏消息传得慢/)
  assert.equal(pairedZju[1].answerSource,'official')

  // 2. `promptNeedsStemFigure` precision: no false positive on "组合逻辑电路中" / "在 ADC 电路中", true on "电路如下" / "图示时序逻辑电路"
  assert.equal(L.promptNeedsStemFigure('组合逻辑电路中，冒险分为逻辑冒险和____。'),false)
  assert.equal(L.promptNeedsStemFigure('在 ADC 电路中，为保证转换精度，其采样信号的频率 fs 与输入信号最高频率应满足( )。'),false)
  assert.equal(L.promptNeedsStemFigure('由PROM构成的电路如下，试分析电路，列出真值表。'),true)
  assert.equal(L.promptNeedsStemFigure('图示时序逻辑电路，写出各触发器的状态方程，画出电路的状态转换图。'),true)
  assert.equal(L.promptNeedsStemFigure('在图P3.2所示反相器电路中，求允许的最大灌流负载电流。'),true,'带字母编号的教材题图「图P3.2所示」必须识别为题干引图')

  // 3. Review/solution handout (`信号B补考复习大纲.pdf`) pure-formula question moves bound box to `ansFigs` (zero stem spoiler!)
  const solDoc={id:'rev',name:'信号B补考复习大纲.pdf',ext:'pdf',visual:true,pages:[{text:'习题5-5 求拉氏变换初值终值\n解：用长除法化为真分式',figure:true,figBoxes:[{x0:0.16,y0:0.08,x1:0.89,y1:0.52}]}]}
  const solFormulaItem={
    category:'homework',kind:'计算',tag:'习题5-5(1)',
    prompt:'求下列拉氏变换式对应的原函数的初值和终值：(1) $F(s)=\\dfrac{s^2+8s+10}{s^2+5s+4}$',
    answer:'$f(0^+)=3, f(\\infty)=0$',why:'初值定理与终值定理',ref:{doc:'rev',i:0},
    figRole:'stem',stemFigs:[{page:0,figId:'P1-F1',figIdx:0,box:solDoc.pages[0].figBoxes[0]}],ansFigs:[]
  }
  const solCls=L.classifyBankFigure(solFormulaItem,solDoc,solDoc.pages[0])
  assert.equal(solCls.mode,'answer','解答提纲上无引图线索的纯公式题不得在题干预展手写推导，必须移入答案图区')
  assert.equal(solCls.stemFigs.length,0)
  assert.equal(solCls.ansFigs.length,1)

  // 4. `parseQuizDetailed` recovers ALL real column-drift patterns observed across Networks, Signals, and Digital Circuits:
  //    (a) 8-col split `单选` (both `...|src|why` and `...|why|src`),
  //    (b) swapped `来源序号 <-> 解析` on subjective rows,
  //    (c) swapped `备选项 <-> 来源序号` on choice rows,
  //    (d) collapsed `}}` JSON `{{plot: {...}}` inside single-line quiz rows!
  const driftQuiz=[
    '单选｜关于 IPv4 首部校验和的说法正确的是？｜只校验 IP 首部且每跳重算｜同时校验首部与数据｜路由器转发时不重算｜仅目的主机校验｜1｜转发时 TTL 会变，每跳重算。',
    '单选｜关于逻辑函数最小项表达式的说法正确的是？｜任何逻辑函数的最小项表达式唯一｜不同表达式对应相同电路｜与或式就是最小项式｜只能用与非门实现｜最小项表达式由真值表唯一确定。｜2｜',
    '单选｜已知 $x(k)$ 在 $0\\le k\\le4$ 非零，$h(k)$ 在 $-1\\le k\\le2$ 非零，则 $x(k)*h(k)$ 非零区间为？｜-1≤k≤6｜起点相加 $0-1=-1$，终点相加 $4+2=6$。｜-1≤k≤6¦0≤k≤6¦-1≤k≤4¦0≤k≤4｜1',
    '计算｜一个 1800B UDP 段封装进 20B IP 首部经过 MTU=1200 的链路，求第 1 片总长度。｜1196 字节｜1,2｜最大数据 $(1200-20)=1180$，按 8 字节对齐取 1176B，加 20B 首部得 1196B。',
    '画图/设计｜已知 $f(t)=\\max(0,2-|t|)$ 波形如图：{{plot: {"x":[-2,2],"y":[0,2.5],"curves":[{"fn":"2-abs(x)","label":"f(t)"}]}}。求 $y(t)=f(1-2t)$ 峰值。｜峰值为 2。{{plot: {"x":[-0.5,1.5],"y":[0,2.5],"curves":[{"fn":"2-abs(1-2*x)","label":"y(t)"}]}}｜翻转展缩不改变幅度峰值。｜1｜'
  ].join('\n')
  const parsedDrift=L.parseQuizDetailed(driftQuiz,[{doc:'d1',i:0},{doc:'d1',i:1}])
  assert.equal(parsedDrift.skipped.length,0,`全部 5 种真实漂移格式均应零漏题解析，实际 skipped=${JSON.stringify(parsedDrift.skipped)}`)
  assert.equal(parsedDrift.items.length,5)
  assert.equal(parsedDrift.items[0].options.length,4)
  assert.equal(parsedDrift.items[0].answer,'只校验 IP 首部且每跳重算')
  assert.match(parsedDrift.items[0].why,/TTL/)
  assert.equal(parsedDrift.items[1].options.length,4)
  assert.equal(parsedDrift.items[1].answer,'任何逻辑函数的最小项表达式唯一')
  assert.match(parsedDrift.items[1].why,/真值表/)
  assert.equal(parsedDrift.items[2].answer,'-1≤k≤6')
  assert.equal(parsedDrift.items[3].why,'最大数据 $(1200-20)=1180$，按 8 字节对齐取 1176B，加 20B 首部得 1196B。')
  assert.match(parsedDrift.items[4].prompt,/\{\{plot:/)
  assert.match(parsedDrift.items[4].answer,/\{\{plot:/)

  // 5. Lecture citation prompts never wrap `[关键短语](#ref-序号)` in backticks and explicitly require weaving companion notes
  const lecRule=L.buildLectureInstructions({subject:'stem',weight:'重点',depth:'score'})
  assert.equal(/`\[关键短语\]\(#ref-/.test(lecRule),false,'讲解提示词不得再用反引号包裹 #ref 链接示例')
  assert.equal(/`\[关键短语\]\(#ref-/.test(L.slideLinkRule),false)
  assert.match(lecRule,/顺手织入其直观推导/)
  assert.match(lecRule,/紧贴左侧课件顺序精讲/)
})

test('v6.4 配图与耗时优化：旧版二进制 .doc 内嵌 PNG 提取与 〔图Fk〕 行内锚点绑定、真题 2–3 页分片提速及图注/题带兜底裁切',async()=>{
  // 1. Build a self-contained MS-CFB binary `.doc` with 3 inline `\x01` OfficeArtBlipPNG figures (2 stem figures + 1 answer figure after `解：`)
  const miniPng=Uint8Array.from([
    0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A,0x00,0x00,0x00,0x0D,0x49,0x48,0x44,0x52,
    0x00,0x00,0x00,0x01,0x00,0x00,0x00,0x01,0x08,0x02,0x00,0x00,0x00,0x90,0x77,0x53,
    0xDE,0x00,0x00,0x00,0x00,0x49,0x45,0x4E,0x44,0xAE,0x42,0x60,0x82
  ])
  const buildPicfRecord=(tagByte)=>{
    // 68-byte PICF header (`cbHdr = 0x0044`) + 8-byte OfficeArtBlipPNG header (`0xF01E`) + 17-byte UID + miniPng
    const blipBodyLen=17+miniPng.length
    const totalLen=68+8+blipBodyLen
    const buf=new Uint8Array(160)
    const dv=new DataView(buf.buffer)
    dv.setUint32(0,totalLen,true)
    dv.setUint16(4,0x0044,true)
    dv.setUint16(68,0x6E00,true)
    dv.setUint16(70,0xF01E,true)
    dv.setUint32(72,blipBodyLen,true)
    buf[76]=tagByte
    buf.set(miniPng,76+17)
    return buf
  }
  const dataStream=new Uint8Array(160*3)
  dataStream.set(buildPicfRecord(0x11),0)
  dataStream.set(buildPicfRecord(0x22),160)
  dataStream.set(buildPicfRecord(0x33),320)

  const docText='3.7 门电路如图P3.7(a)所示，输入信号波形如图P3.7(b)所示，试画出输出Y的波形。\r\x01\r\x01\r解：输出波形如图A3.7所示。\r\x01\r3.8 化简逻辑函数 F=AB+AC（纯文字无图题）。\r解：F=A(B+C)。\r'
  const textOff=512
  const picFcs=[]
  const wordDoc=new Uint8Array(1536) // 3 x 512B pages: FIB (0..511), UTF-16LE text (512..1023), CHPX FKP (1024..1535)
  const wDv=new DataView(wordDoc.buffer)
  for(let i=0;i<docText.length;i++){
    const fc=textOff+i*2
    wDv.setUint16(fc,docText.charCodeAt(i),true)
    if(docText.charCodeAt(i)===0x01)picFcs.push(fc)
  }
  assert.equal(picFcs.length,3)
  // Build CHPX FKP at page pn=2 (offset 1024) mapping the 3 `\x01` byte offsets via `sprmCPicLocation = 0x6A03` -> Data offsets 0, 160, 320
  const fkpOff=1024, crun=3
  wordDoc[fkpOff+511]=crun
  const dataOffsets=[0,160,320]
  for(let r=0;r<crun;r++){
    wDv.setUint32(fkpOff+r*4,picFcs[r],true)
    const grpWordOff=120+r*8
    wordDoc[fkpOff+(crun+1)*4+r]=grpWordOff
    const gPos=fkpOff+grpWordOff*2
    wordDoc[gPos]=6 // cb = 6 bytes (2-byte sprm 0x6A03 + 4-byte fcPic)
    wDv.setUint16(gPos+1,0x6A03,true)
    wDv.setUint32(gPos+3,dataOffsets[r],true)
  }
  wDv.setUint32(fkpOff+crun*4,picFcs[2]+2,true)

  // Build `1Table` stream: PlcfBteChpx at offset 0 (12 bytes: fc0, fcEnd, pn=2), CLX at offset 16 (21 bytes: 0x02 + lcb=16 + cp0=0, cp1=len, pcd with fc=512)
  const tableStream=new Uint8Array(64)
  const tDv=new DataView(tableStream.buffer)
  tDv.setUint32(0,textOff,true)
  tDv.setUint32(4,textOff+docText.length*2,true)
  tDv.setUint32(8,2,true) // pn = 2 (fkpOff = 1024)
  tableStream[16]=0x02
  tDv.setUint32(17,16,true)
  tDv.setUint32(21,0,true)
  tDv.setUint32(25,docText.length,true)
  tDv.setUint32(31,textOff,true) // Unicode fc (bit 30 = 0)

  // Populate FIB in WordDocument
  wDv.setUint16(0x000A,0x0200,true) // fWhichTblStm = 1 -> 1Table
  wDv.setUint32(0x004C,docText.length,true)
  wDv.setUint32(0x00FA,0,true)  // fcPlcfBteChpx
  wDv.setUint32(0x00FE,12,true) // lcbPlcfBteChpx
  wDv.setUint32(0x01A2,16,true) // fcClx
  wDv.setUint32(0x01A6,21,true) // lcbClx

  // Wrap streams into a valid 512B-sector MS-CFB container (miniCutoff=0 so every stream reads directly from regular sectors)
  const packCFB=(streams)=>{
    const END=0xFFFFFFFE, FREE=0xFFFFFFFF
    // Sector 0: FAT, Sector 1: Directory, Sector 2+: stream sectors
    const streamMeta=[]
    let nextSec=2
    const chunks=[]
    for(const [nm,bytes] of streams){
      const secs=Math.max(1,Math.ceil(bytes.length/512))
      const padded=new Uint8Array(secs*512)
      padded.set(bytes)
      streamMeta.push({name:nm,startSec:nextSec,secs,size:bytes.length})
      chunks.push(padded)
      nextSec+=secs
    }
    const out=new Uint8Array((1+nextSec)*512)
    const dv=new DataView(out.buffer)
    dv.setUint32(0,0xE011CFD0,true); dv.setUint32(4,0xE11AB1A1,true)
    dv.setUint16(24,0x003E,true); dv.setUint16(26,0x0003,true); dv.setUint16(28,0xFFFE,true)
    dv.setUint16(30,9,true); dv.setUint16(32,6,true) // 512B sectors, 64B mini
    dv.setUint32(44,1,true) // numFatSecs = 1
    dv.setUint32(48,1,true) // firstDirSec = 1
    dv.setUint32(56,0,true) // miniCutoff = 0 (all regular sectors)
    dv.setUint32(60,END,true); dv.setUint32(64,0,true); dv.setUint32(68,END,true); dv.setUint32(72,0,true)
    dv.setUint32(76,0,true) // FAT at sector 0
    for(let i=1;i<109;i++)dv.setUint32(76+i*4,FREE,true)
    // Sector 0 (offset 512): FAT
    for(let i=0;i<128;i++)dv.setUint32(512+i*4,FREE,true)
    dv.setUint32(512+0*4,0xFFFFFFFD,true) // FAT
    dv.setUint32(512+1*4,END,true)        // Dir
    for(const sm of streamMeta){
      for(let k=0;k<sm.secs;k++){
        const s=sm.startSec+k
        dv.setUint32(512+s*4,k===sm.secs-1?END:s+1,true)
      }
    }
    // Sector 1 (offset 1024): Directory entries (Root + streams)
    const writeDir=(idx,nm,type,startSec,size)=>{
      const base=1024+idx*128
      for(let c=0;c<nm.length;c++)dv.setUint16(base+c*2,nm.charCodeAt(c),true)
      dv.setUint16(base+64,(nm.length+1)*2,true)
      out[base+66]=type
      dv.setUint32(base+116,startSec,true)
      dv.setUint32(base+120,size,true)
    }
    writeDir(0,'Root Entry',5,END,0)
    streamMeta.forEach((sm,i)=>writeDir(i+1,sm.name,2,sm.startSec,sm.size))
    let writeOff=1536
    for(const c of chunks){out.set(c,writeOff);writeOff+=c.length}
    return out
  }

  const cfbDoc=packCFB([['WordDocument',wordDoc],['1Table',tableStream],['Data',dataStream]])
  const docPages=await L.office(cfbDoc,'doc')
  assert.equal(docPages.length,1)
  assert.equal(docPages[0].images?.length,3,'二进制 .doc 应通过 PlcfBteChpx 0x6A03 从 Data 流提取全部 3 张内嵌 PNG 图')
  assert.ok(!docPages[0].text.includes('〔图F1〕')&&!docPages[0].text.includes('\x01'),'阅读正文应保持干净不含控制符与锚点标记')
  assert.match(docPages[0].markedText,/〔图F1〕[\s\S]*〔图F2〕[\s\S]*解：输出波形如图A3\.7[\s\S]*〔图F3〕/,'markedText 应在原段落精确位置保留 〔图F1〕..〔图F3〕 锚点')
  const rawPng0=L.slidePicture(cfbDoc,docPages[0].images[0])
  assert.deepEqual([...rawPng0.slice(0,8)],[0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A],'slidePicture 应从 CFB Data 流精确切出合法 PNG 字节')

  // Deterministic zero-LLM-call figure separation across `解：` for sibling questions on the same `.doc` page!
  const fakeDocObj={id:'d3',name:'第3章习题答案.doc',ext:'doc',visual:false,pages:docPages}
  const cls37=L.classifyBankFigure({
    category:'homework',kind:'画图/设计',tag:'3.7',
    prompt:'门电路如图P3.7(a)所示，输入信号波形如图P3.7(b)所示，试画出输出Y的波形。',
    answer:'输出波形如图A3.7所示。',why:'与非门时序分析',ref:{doc:'d3',i:0},
    stemFigs:[],ansFigs:[]
  },fakeDocObj,docPages[0])
  assert.equal(cls37.mode,'both')
  assert.deepEqual(cls37.stemFigs.map(f=>f.imgIdx),[0,1],'题干应精确绑定解上方的 〔图F1〕、〔图F2〕，不漏图也不剧透答案图')
  assert.deepEqual(cls37.ansFigs.map(f=>f.imgIdx),[2],'答案区应精确绑定解下方的 〔图F3〕')

  const cls38=L.classifyBankFigure({
    category:'homework',kind:'计算',tag:'3.8',
    prompt:'化简逻辑函数 F=AB+AC（纯文字无图题）。',
    answer:'F=A(B+C)。',why:'提取公因式',ref:{doc:'d3',i:0},
    stemFigs:[],ansFigs:[]
  },fakeDocObj,docPages[0])
  assert.equal(cls38.mode,'none','同页纯文字题 3.8 不得误串用 3.7 的内嵌图')

  // 2. Multimodal exam chunking speedup: <=8-page single exam runs 1 page/worker for max parallel speed, >=9-page exam -> 2 pages/chunk, >=24-page exam archive -> 3 pages/chunk (20 chunks instead of 58!)
  const exam4={id:'e4',name:'2017信号与系统B期末A卷.pdf',visual:true,pages:Array.from({length:4},()=>({text:'',scan:true}))}
  assert.equal(L.curatedBankExtractChunks(exam4,'exam').length,4,'4 页单份试卷保持 4 路单页并发以获得最低单路生成耗时')
  const exam12={id:'e12',name:'历年期末双卷合集12页.pdf',visual:true,pages:Array.from({length:12},()=>({text:'',scan:true}))}
  const chunks12=L.curatedBankExtractChunks(exam12,'exam')
  assert.equal(chunks12.length,6)
  assert.deepEqual(chunks12[0].pageIndices,[0,1])
  const exam58={id:'e58',name:'S011005065_数字电路历年试卷58页.pdf',visual:true,pages:Array.from({length:58},()=>({text:'',scan:true}))}
  const chunks58=L.curatedBankExtractChunks(exam58,'exam')
  assert.equal(chunks58.length,20,'58 页扫描卷合集应按每片 3 页合并为 20 片，消除 58 进程排队风暴')
  const docPrompt=L.curatedBankExtractPrompt('数字电路',fakeDocObj,[],{codes:new Map()},'homework',{pageIndices:[0]},'')
  assert.match(docPrompt,/〔图F1〕/,'整理题库提示词应传入含 〔图Fk〕 行内位置标记的 markedText')
  assert.match(docPrompt,/P3@\[左%,上%,右%,下%\]/)

  // 3. `findQuestionBandCrop`: deterministic `图1` OCR caption snap + multi-question exam band snap
  const examLines=[
    {text:'二、填空题（每小题 4 分）',box:{x:60,y:80,width:260,height:20}},
    {text:'1. 某周期信号 f(t) 如图1所示，其直流分量为____。',box:{x:60,y:120,width:480,height:20}},
    {text:'图1',box:{x:720,y:250,width:36,height:18}},
    {text:'2. 已知序列 x[n] = u[n] - u[n-4]，求其能量____。',box:{x:60,y:340,width:460,height:20}},
    {text:'3. 线性时不变系统冲激响应为 h(t)，求阶跃响应____。',box:{x:60,y:450,width:470,height:20}}
  ]
  const capCrop=L.findQuestionBandCrop(
    examLines,1000,
    {tag:'二、1',prompt:'某周期信号 f(t) 如图1所示，其直流分量为____。'},
    [{x0:0.64,y0:0.11,x1:0.90,y1:0.24}],
    1000
  )
  assert.ok(capCrop&&capCrop.mode==='caption_box','题干点名「图1」时应直接锚定 OCR 图注并贴合对应图块，绝不回退整页')
  assert.ok(capCrop.x0>=0.60&&capCrop.y1<=0.29,`图注裁切框应紧贴右上图1区域，实际=${JSON.stringify(capCrop)}`)

  const bandCrop=L.findQuestionBandCrop(
    examLines,1000,
    {tag:'二、2',prompt:'已知序列 x[n] = u[n] - u[n-4]，如下波形所示，求其能量____。'},
    [],
    1000
  )
  assert.ok(bandCrop&&bandCrop.mode==='band_strip')
  assert.ok(bandCrop.y0>=0.30&&bandCrop.y1<=0.48,`无独立图块时也应按本小题上下题界裁切题带，实际=${JSON.stringify(bandCrop)}`)
})

test('v6.5 扫描/拍照分流策略、信息有效性评分、多年真题按单年拆分、课本习题定位与宽松零裁切配图合并',()=>{
  // 1. Default scan triage policy: <=10p scanned past exam auto-enabled; >10p scanned past exam pending_split; non-exam scan/photo excluded
  const digitalSlide={id:'d-sl',name:'第1章课件.pdf',type:'课件',ext:'pdf',pages:Array.from({length:20},()=>({text:'足够长的电子版课件正文内容用于测试判断',scan:false}))}
  const scanExam8={id:'d-ex8',name:'2022期末试卷A.pdf',type:'往年题',ext:'pdf',pages:Array.from({length:8},()=>({text:'',scan:true,rawScan:true}))}
  const photoExam={id:'d-ph',name:'2023期末真题拍照.jpg',type:'往年题',ext:'jpg',pages:[{text:'',scan:true,rawScan:true}]}
  const scanExam58={id:'d-ex58',name:'历年真题合集58页.pdf',type:'往年题',ext:'pdf',pages:Array.from({length:58},()=>({text:'',scan:true,rawScan:true}))}
  const scanBook320={id:'d-bk',name:'数字电路教材扫描版.pdf',type:'课本',ext:'pdf',pages:Array.from({length:320},()=>({text:'',scan:true,rawScan:true}))}
  const scanFocus6={id:'d-fc',name:'考前重点提纲.pdf',type:'老师重点',ext:'pdf',pages:Array.from({length:6},()=>({text:'',scan:true,rawScan:true}))}
  const dupSlideScan={id:'d-dup',name:'第1章课件_扫描版.pdf',type:'课件',ext:'pdf',pages:Array.from({length:20},()=>({text:'',scan:true,rawScan:true}))}

  assert.equal(L.computeDefaultScanPolicy(digitalSlide),'digital')
  assert.equal(L.computeDefaultScanPolicy(scanExam8),'auto_exam','<=10页单年扫描真题应自动启用')
  assert.equal(L.computeDefaultScanPolicy(photoExam),'auto_exam','单页拍照真题应自动启用')
  assert.equal(L.computeDefaultScanPolicy(scanExam58),'pending_split','>10页多年扫描真题合集应标记为待按单年拆分')
  assert.equal(L.computeDefaultScanPolicy(scanBook320),'excluded','非真题大部头扫描教材默认不使用')
  assert.equal(L.isDocActiveForStudy(scanExam8),true)
  assert.equal(L.isDocActiveForStudy(scanBook320),false)
  assert.equal(L.isDocActiveForStudy(scanExam58),false)
  // Silent background policy with course context: high-value missing short focus scan auto-enables; huge redundant textbook stays silently excluded
  assert.equal(L.computeDefaultScanPolicy(scanFocus6,[digitalSlide,scanFocus6]),'auto_enabled')
  assert.equal(L.computeDefaultScanPolicy(scanBook320,[digitalSlide,scanBook320]),'excluded')

  // 2. Zero-token Information Utility Scoring
  const allDocs=[digitalSlide,scanExam8,scanBook320,scanFocus6,dupSlideScan]
  const scFocus=L.scoreScannedDocUtility(scanFocus6,allDocs)
  const scBook=L.scoreScannedDocUtility(scanBook320,allDocs)
  const scDup=L.scoreScannedDocUtility(dupSlideScan,allDocs)
  assert.equal(scFocus.tier,'high',`6页缺失的考前重点扫描件应为推荐启用，实际=${JSON.stringify(scFocus)}`)
  assert.equal(scBook.tier,'low',`已有电子课件时320页扫描课本应为建议暂不启用，实际=${JSON.stringify(scBook)}`)
  assert.equal(scDup.tier,'low',`已有同名电子版课件时扫描件应判低分，实际=${JSON.stringify(scDup)}`)

  // 3. Local & multimodal multi-year exam splitting + same-compilation exam/answer pairing without cross-year pollution
  const bookmarkedArchive={
    id:'arch1',name:'历年真题合集.pdf',type:'往年题',ext:'pdf',
    toc:[
      {title:'2017-2018 期末A卷',level:1,start:0,end:5},
      {title:'2017-2018 期末A卷 参考答案',level:1,start:6,end:9},
      {title:'2018-2019 期末A卷',level:1,start:10,end:15}
    ],
    pages:Array.from({length:16},()=>({text:'',scan:true,rawScan:true}))
  }
  const localPapers=L.detectLocalExamPapers(bookmarkedArchive)
  assert.equal(localPapers.length,3)
  assert.equal(localPapers[0].role,'exam')
  assert.equal(localPapers[0].enabled,true)
  assert.equal(localPapers[1].role,'answer')
  assert.equal(localPapers[1].enabled,true)

  const parsedPlan=L.parseExamSplitPlan([
    '1-6｜试卷｜2016-2017 期末A卷',
    '7-10｜答案｜2016-2017 期末A卷 参考答案',
    '11-24｜试卷｜2017-2018 期末B卷',
    '25-29｜答案｜2017-2018 期末B卷 参考答案'
  ].join('\n'),30)
  assert.equal(parsedPlan.length,4)
  assert.equal(parsedPlan[0].enabled,true,'6页单年卷自动勾选')
  assert.equal(parsedPlan[1].role,'answer')
  assert.equal(parsedPlan[1].enabled,true,'已勾选单年卷的配套答案自动勾选')
  assert.equal(parsedPlan[2].enabled,false,'14页超10页不自动勾选')
  assert.equal(parsedPlan[3].enabled,false,'未勾选超页卷的配套答案不得孤立自动勾选')

  // Split compilation remains 'split_exams' even when user unchecks all years, while isDocActiveForStudy becomes false
  const compDoc={...scanExam58,examPapers:parsedPlan.map(p=>({...p,enabled:false}))}
  assert.equal(L.computeDefaultScanPolicy(compDoc),'split_exams')
  assert.equal(L.isDocActiveForStudy(compDoc),false)

  // Per-year extraction chunks run 1 page/worker and preserve ansRef across pages inside the same compilation PDF!
  const singleYearChunks=L.curatedBankExtractChunks(bookmarkedArchive,'exam',{pageSpan:{start:0,end:5}})
  assert.equal(singleYearChunks.length,6,'拆分后的单年真题按 1 页/路并发提取')
  const compStem={id:'q1',category:'exam',docId:'arch1',docName:'2017-2018 期末A卷',paperId:'ep-0',tag:'一、1',kind:'单选',prompt:'逻辑函数 F=AB+A\'B 化简结果是？',options:['A','B','A+B','1'],answer:'A',answerSource:'ai',why:'原估算',ref:{doc:'arch1',i:0}}
  const compStub={id:'a1',category:'exam',docId:'arch1',docName:'2017-2018 期末A卷 参考答案',paperId:'ep-1',tag:'一、1',kind:'单选',prompt:'一、单选 第1题',answer:'B',answerSource:'official',why:'官方解析：B(A+A\')=B',ref:{doc:'arch1',i:6}}
  const compOtherYear={id:'q2',category:'exam',docId:'arch1',docName:'2018-2019 期末A卷',paperId:'ep-2',tag:'一、1',kind:'单选',prompt:'另一年的第一道选择题内容？',options:['X','Y'],answer:'X',answerSource:'ai',why:'解析',ref:{doc:'arch1',i:10}}
  const pairedComp=L.dedupeCuratedBankItems([compStem,compStub,compOtherYear])
  assert.equal(pairedComp.length,2,'同合集内同年份答案自动配对覆盖，不同年份独立保留')
  const matched2017=pairedComp.find(x=>x.docName==='2017-2018 期末A卷')
  assert.equal(matched2017.answer,'B')
  assert.equal(matched2017.answerSource,'official')
  assert.deepEqual(matched2017.ansRef,{doc:'arch1',i:6},'同合集内不同页的官方答案应记录 ansRef')

  // 4. Textbook end-of-chapter exercise locator (TOC bookmarks, bookmarked scanned tail pages, electronic text-layer, vision parse)
  const tocTextbook={
    id:'tb1',name:'数字电子技术基础.pdf',type:'课本',ext:'pdf',
    toc:[
      {title:'第1章 数制和码制',level:1,start:0,end:24},
      {title:'习题',level:2,start:21,end:24},
      {title:'第2章 逻辑代数基础',level:1,start:25,end:59},
      {title:'思考题与习题',level:2,start:55,end:59}
    ],
    pages:Array.from({length:60},()=>({text:'',scan:true,rawScan:true}))
  }
  const tbLoc=L.detectLocalTextbookExercises(tocTextbook)
  assert.equal(tbLoc.spans.length,2,'带书签的扫描课本应零开销定位全部章末习题页')
  assert.equal(tbLoc.spans[0].start,21)
  assert.equal(tbLoc.spans[1].end,59)

  const chapOnlyScanTb={
    id:'tb2',name:'电路扫描教材.pdf',type:'课本',ext:'pdf',
    toc:[
      {title:'第1章 电路模型',level:1,start:0,end:19},
      {title:'第2章 电阻电路',level:1,start:20,end:39}
    ],
    pages:Array.from({length:40},()=>({text:'',scan:true,rawScan:true}))
  }
  const tailLoc=L.detectLocalTextbookExercises(chapOnlyScanTb)
  assert.equal(tailLoc.spans.length,0)
  assert.ok(tailLoc.candidateTailPages.includes(19)&&tailLoc.candidateTailPages.includes(39),'仅有一级章书签的扫描课本应提取各章末尾候选页')

  const parsedExSpans=L.parseTextbookExerciseSpans('22-25｜第1章 课后习题\n56-60｜第2章 课后习题',60)
  assert.equal(parsedExSpans.length,2)
  assert.equal(parsedExSpans[0].start,21)
  assert.equal(parsedExSpans[0].pages,4)

  // 5. Multimodal transcript parser + loose crop safety padding + .doc multi-figure merge when LLM only cited F1
  const trMap=L.parseMultimodalTranscript('=== P1 ===\n第一章 重点公式 $E=mc^2$\n=== P2 ===\n[图示：与非门电路]\n结论如上。',[0,1])
  assert.equal(trMap.size,2)
  assert.match(trMap.get(0),/E=mc\^2/)
  assert.match(trMap.get(1),/\[图示：与非门电路\]/)

  const looseBind=L.parseFigureBindings('题干:P2@[20,45]',2,{pages:[{},{},{}]})
  assert.equal(looseBind.stemFigs.length,1)
  assert.ok(looseBind.stemFigs[0].box.y0<=0.175&&looseBind.stemFigs[0].box.y1>=0.48,'宽松裁剪应对标注坐标自动外扩防切边安全余量')

  const docMultiFig={
    id:'d-doc3',name:'第3章习题答案.doc',ext:'doc',visual:false,
    pages:[{
      text:'3.7 门电路如图P3.7(a)所示，输入信号波形如图P3.7(b)所示，试画出输出Y的波形。\n解：输出波形如图A3.7所示。',
      markedText:'3.7 门电路如图P3.7(a)所示，输入信号波形如图P3.7(b)所示，试画出输出Y的波形。\n〔图F1〕\n〔图F2〕\n解：输出波形如图A3.7所示。\n〔图F3〕',
      images:['doc/img-0.png','doc/img-1.png','doc/img-2.png']
    }]
  }
  const merged37=L.classifyBankFigure({
    category:'homework',kind:'画图/设计',tag:'3.7',
    prompt:'门电路如图P3.7(a)所示，输入信号波形如图P3.7(b)所示，试画出输出Y的波形。',
    answer:'输出波形如图A3.7所示。',why:'与非门分析',ref:{doc:'d-doc3',i:0},
    stemFigs:[{page:0,figId:'P1-F1',figIdx:0,imgIdx:0}],ansFigs:[]
  },docMultiFig,docMultiFig.pages[0])
  assert.deepEqual(merged37.stemFigs.map(f=>f.imgIdx),[0,1],'即使模型只写了 F1，确定性行内定位也必须补全合并 F2，杜绝 (a)/(b) 双图漏图')
  assert.deepEqual(merged37.ansFigs.map(f=>f.imgIdx),[2])

  // 6. Typora nested `> > >` outline-blockquote Markdown unwrapping & zero mid-fence page breaks
  const filler='这是一段进程同步与互斥的详细原理说明。'.repeat(120)
  const typoraNested=[
    '> # 4.4 信号量',
    '> > > '+filler,
    '> > > ```C++',
    '> > > int N=1; //互斥信号量',
    '> > > P1(){ P(N); critical(); V(N); }',
    '> > > P2(){ P(N); critical(); V(N); }',
    '> > > ```',
    '> > >',
    '> > > 反过来想，如果P12同时进入临界区N就会变成负数。',
    '> > > :waning_crescent_moon:相连两个P操作，同步P应该在互斥P之前。',
    '> >',
    '> > ### <font color=\'cornflowerblue\'>4.4.4. 信号量集：多个信号量的集合</font>',
    '> > > :one:概述：同时检查多个信号量'
  ].join('\n')
  const mdPages=L.pagesFromText(typoraNested)
  assert.ok(mdPages.length>=2,'应按结构正常分页')
  for(const pg of mdPages){
    const fences=(pg.text.match(/^\s*(?:```|~~~)/gm)||[]).length
    assert.equal(fences%2,0,`每一页代码围栏必须成对闭合，绝不可截断代码块导致后续中文正文被吸进 CODE 框: ${pg.text.slice(0,120)}`)
    assert.ok(!/^>\s*>\s*>/m.test(pg.text),'Typora 整篇嵌套 `> > >` 大纲引用外框应自动剥离，避免左侧堆叠三条竖线')
  }
  const codePage=mdPages.find(p=>p.text.includes('int N=1;'))
  assert.ok(codePage&&/```C\+\+[\s\S]*int N=1;[\s\S]*```/.test(codePage.text),'C++ 代码块必须完整留在围栏内部')
})

test('v6.7 零外部依赖原生 Office 解析（Symbol 取反号 / MTEF 公式 / WMF-EMF 矢量转 SVG / DOC 表格边界）与题库正式规范质检',async()=>{
  // 1. Symbol / Wingdings / MT Extra decoding & Boolean overbar combiner -> formal LaTeX
  const overbar=L.decodeSymbolFontChar('Symbol',0xF060)
  assert.equal(L.decodeSymbolFontChar('Symbol',0xF0C5),'⊕')
  assert.equal(L.decodeSymbolFontChar('Wingdings',0xF0A4),'⊙')
  const rawBool=`(1)${overbar}A${overbar}C+${overbar}A${overbar}B+BC+${overbar}A${overbar}C${overbar}D=${overbar}A+BC\n(2)AB+${overbar}AC+(${overbar}B+${overbar}C)D=AB+${overbar}AC+D`
  const normBool=L.normalizeOfficeSymbols(rawBool)
  assert.match(normBool,/\$\\overline\{A\}\\overline\{C\}\+\\overline\{A\}\\overline\{B\}\+BC\+\\overline\{A\}\\overline\{C\}\\overline\{D\}=\\overline\{A\}\+BC\$/)
  assert.equal(/\([A-Z]\([A-Z]/.test(normBool),false,'Symbol 0xF060 取反号不得残留为乱码左括号')
  assert.equal(L.normalizeOfficeSymbols('若 F\uF0A2=G\uF0A2，则 \uF0B7 成立'),"若 F'=G'，则 • 成立",'PPT 私有区 Symbol 字符应规范还原')

  // 2. MTEF v3 binary Equation Native -> exact LaTeX (real u_{BE}=0.7V & fraction + piecewise cases)
  const hexToU8=h=>Uint8Array.from(h.trim().split(/\s+/).map(x=>parseInt(x,16)))
  // MTEF v3 `u_{BE}=0.7V`
  const mtefUbe=hexToU8('03 01 01 03 0a 0a 01 12 83 75 00 03 0f 01 00 0b 01 12 83 42 00 12 83 45 00 00 11 00 0a 02 86 3d 00 02 88 30 00 02 82 2e 00 02 88 37 00 12 83 56 00 00 00')
  assert.equal(L.parseMTEFToLatex(mtefUbe),'u_{BE}=0.7V','MTEF v3 下标公式应精准还原为 LaTeX')
  // MTEF v3 `P_3=\overline{AB}`
  const mtefObar=hexToU8('03 01 01 03 0a 0a 01 12 83 50 00 03 0f 01 00 0b 01 02 88 33 00 00 11 00 0a 02 86 3d 00 03 11 00 00 01 12 83 41 00 12 83 42 00 00 00 00 00')
  assert.equal(L.parseMTEFToLatex(mtefObar),'P_3=\\overline{AB}','MTEF v3 上划线公式应还原为 \\overline{...}')
  // MTEF v3 `u_O=?`
  const mtefUo=hexToU8('03 01 01 03 0a 0a 01 12 83 75 00 03 0f 01 00 0b 01 12 83 4f 00 00 11 00 0a 02 86 3d 00 02 82 3f 00 00 00')
  assert.equal(L.parseMTEFToLatex(mtefUo),'u_O=?')

  // 3. Synthetic WMF & EMF pure-JS vector metafile -> crisp SVG
  const wmfRecs=[]
  const pushWmf=(fn,words)=>{
    const buf=new Uint8Array(6+words.length*2)
    const d=new DataView(buf.buffer)
    d.setUint32(0,3+words.length,true); d.setUint16(4,fn,true)
    words.forEach((w,i)=>d.setInt16(6+i*2,w,true))
    wmfRecs.push(buf)
  }
  pushWmf(0x020B,[0,0])          // SETWINDOWORG (0,0)
  pushWmf(0x020C,[200,600])      // SETWINDOWEXT (600,200)
  pushWmf(0x0214,[40,20])        // MOVETO (20,40)
  pushWmf(0x0213,[40,260])       // LINETO (260,40)
  pushWmf(0x0000,[])             // EOF
  const wmfHdr=new Uint8Array(18)
  const whDv=new DataView(wmfHdr.buffer)
  whDv.setUint16(0,1,true); whDv.setUint16(2,9,true); whDv.setUint16(4,0x0300,true)
  const wmfFull=new Uint8Array(18+wmfRecs.reduce((s,c)=>s+c.length,0))
  wmfFull.set(wmfHdr,0); let wp=18; for(const r of wmfRecs){wmfFull.set(r,wp);wp+=r.length}
  const wmfSvg=L.metafileToSvg(wmfFull,'wmf')
  assert.match(wmfSvg,/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
  assert.match(wmfSvg,/<line x1="20" y1="40" x2="260" y2="40"/)

  // Synthetic EMF (EMR_HEADER + EMR_RECTANGLE + EMR_EOF)
  const emfBuf=new Uint8Array(88+24+20)
  const eDv=new DataView(emfBuf.buffer)
  eDv.setUint32(0,1,true); eDv.setUint32(4,88,true)
  eDv.setInt32(8,0,true); eDv.setInt32(12,0,true); eDv.setInt32(16,300,true); eDv.setInt32(20,180,true)
  eDv.setUint32(40,0x464D4520,true) // ' EMF'
  // EMR_RECTANGLE (43), size 24
  eDv.setUint32(88,43,true); eDv.setUint32(92,24,true)
  eDv.setInt32(96,10,true); eDv.setInt32(100,20,true); eDv.setInt32(104,210,true); eDv.setInt32(108,120,true)
  // EMR_EOF (14), size 20
  eDv.setUint32(112,14,true); eDv.setUint32(116,20,true)
  const emfSvg=L.metafileToSvg(emfBuf,'auto')
  assert.match(emfSvg,/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
  assert.match(emfSvg,/<rect x="10\.0" y="20\.0" width="200\.0" height="100\.0"/)

  // 4. Synthetic .doc with `sprmCSymbol` (`0x6A09`) Boolean overbar + `\x07\x07` table boundary followed by normal prose (Question 2.2 must NOT be swallowed into Table 1!)
  const docTxt='2.1 真值表：\rABC\x07F\x07\x07000\r001\x071\r0\x07\x07F1(A,B,C)=∑m(0)\r\r2.2 证明：(A(C+BC=(A+BC\r'
  const textOff=512
  const wordDoc=new Uint8Array(2048)
  const wDv=new DataView(wordDoc.buffer)
  const symFcs=[]
  for(let i=0;i<docTxt.length;i++){
    const fc=textOff+i*2
    wDv.setUint16(fc,docTxt.charCodeAt(i),true)
    if(docTxt[i]==='('&&i>docTxt.indexOf('证明'))symFcs.push(fc)
  }
  assert.equal(symFcs.length,3)
  // CHPX FKP at pn=2 (offset 1024): map the 3 `(` bytes to Symbol 0xF060 overbar via sprmCSymbol (0x6A09)
  const fkpOff=1024
  wordDoc[fkpOff+511]=symFcs.length
  for(let r=0;r<symFcs.length;r++){
    wDv.setUint32(fkpOff+r*4,symFcs[r],true)
    const gw=120+r*8
    wordDoc[fkpOff+(symFcs.length+1)*4+r]=gw
    const gp=fkpOff+gw*2
    wordDoc[gp]=6
    wDv.setUint16(gp+1,0x6A09,true) // sprmCSymbol
    wDv.setUint16(gp+3,1,true)      // ftc = 1 (Symbol)
    wDv.setUint16(gp+5,0xF060,true) // xch = 0xF060 overbar
  }
  wDv.setUint32(fkpOff+symFcs.length*4,symFcs.at(-1)+2,true)
  // SttbFfn at table offset 64: 2 fonts: [0]="Times New Roman", [1]="Symbol"
  const tbl=new Uint8Array(256)
  const tDv=new DataView(tbl.buffer)
  tDv.setUint32(0,textOff,true); tDv.setUint32(4,textOff+docTxt.length*2,true); tDv.setUint32(8,2,true)
  tbl[16]=0x02; tDv.setUint32(17,16,true); tDv.setUint32(21,0,true); tDv.setUint32(25,docTxt.length,true); tDv.setUint32(31,textOff,true)
  let fp=64
  tDv.setUint16(fp,2,true); tDv.setUint16(fp+2,0,true); fp+=4
  for(const fn of ['Times New Roman','Symbol']){
    const recLen=40+(fn.length+1)*2
    tbl[fp]=recLen-1
    for(let k=0;k<fn.length;k++)tDv.setUint16(fp+40+k*2,fn.charCodeAt(k),true)
    fp+=recLen
  }
  wDv.setUint16(0x000A,0x0200,true)
  wDv.setUint32(0x00FA,0,true); wDv.setUint32(0x00FE,12,true)
  wDv.setUint32(0x0112,64,true); wDv.setUint32(0x0116,fp-64,true)
  wDv.setUint32(0x01A2,16,true); wDv.setUint32(0x01A6,21,true)
  // Pack minimal CFB container
  const END=0xFFFFFFFE, FREE=0xFFFFFFFF
  const sMeta=[]; let nextS=2; const sChunks=[]
  for(const [nm,b] of [['WordDocument',wordDoc],['1Table',tbl]]){
    const secs=Math.ceil(b.length/512), pad=new Uint8Array(secs*512); pad.set(b)
    sMeta.push({nm,start:nextS,secs,size:b.length}); sChunks.push(pad); nextS+=secs
  }
  const cfb=new Uint8Array((1+nextS)*512), cdv=new DataView(cfb.buffer)
  cdv.setUint32(0,0xE011CFD0,true); cdv.setUint32(4,0xE11AB1A1,true)
  cdv.setUint16(24,0x3E,true); cdv.setUint16(26,3,true); cdv.setUint16(28,0xFFFE,true)
  cdv.setUint16(30,9,true); cdv.setUint16(32,6,true); cdv.setUint32(44,1,true); cdv.setUint32(48,1,true)
  cdv.setUint32(56,0,true); cdv.setUint32(60,END,true); cdv.setUint32(68,END,true)
  cdv.setUint32(76,0,true); for(let i=1;i<109;i++)cdv.setUint32(76+i*4,FREE,true)
  for(let i=0;i<128;i++)cdv.setUint32(512+i*4,FREE,true)
  cdv.setUint32(512,0xFFFFFFFD,true); cdv.setUint32(516,END,true)
  for(const m of sMeta)for(let k=0;k<m.secs;k++)cdv.setUint32(512+(m.start+k)*4,k===m.secs-1?END:m.start+k+1,true)
  const wrDir=(idx,nm,type,start,size)=>{
    const o=1024+idx*128
    for(let k=0;k<nm.length;k++)cdv.setUint16(o+k*2,nm.charCodeAt(k),true)
    cdv.setUint16(o+64,(nm.length+1)*2,true); cfb[o+66]=type
    cdv.setInt32(o+68,-1,true); cdv.setInt32(o+72,-1,true); cdv.setInt32(o+76,idx===0?1:-1,true)
    cdv.setUint32(o+116,start,true); cdv.setUint32(o+120,size,true)
  }
  wrDir(0,'Root Entry',5,END,0)
  wrDir(1,sMeta[0].nm,2,sMeta[0].start,sMeta[0].size)
  cdv.setInt32(1024+128+72,2,true) // entry[1].right = 2
  wrDir(2,sMeta[1].nm,2,sMeta[1].start,sMeta[1].size)
  let cOff=1536; for(const ch of sChunks){cfb.set(ch,cOff);cOff+=ch.length}
  const parsedDoc=L.office(cfb,'doc')
  const docJoined=parsedDoc.map(p=>p.text).join('\n')
  assert.match(docJoined,/\| ABC \| F \|/,'表格行应正确渲染为 Markdown 表')
  assert.match(docJoined,/\nF1\(A,B,C\)=∑m\(0\)\n/,'表格结束后的正文不得被吸进表格')
  assert.match(docJoined,/2\.2 证明：\$\\overline\{A\}\\overline\{C\}\+BC=\\overline\{A\}\+BC\$/,'sprmCSymbol 逻辑取反号应还原为标准 LaTeX')

  // 5. Curated question bank quality gate rejects broken stubs & garbled meta-excuses while keeping clean formal questions
  assert.equal(L.isBrokenCuratedPrompt('（1）〔原文输入电压条件缺失〕；（2）输入端悬空。'),true)
  assert.equal(L.isBrokenCuratedPrompt('(1)(A(C+(A(B+BC=(A+BC （取反号原文以"("表示）'),true)
  assert.equal(L.isBrokenCuratedPrompt('用公式证明下列等式：(1) $\\overline{A}\\overline{C}+\\overline{A}\\overline{B}+BC=\\overline{A}+BC$'),false)
  const docMock={id:'d-q',name:'第2章习题答案.doc',pages:[{text:'2.5 证明等式'}]}
  const secsMock=[{id:'s1',title:'逻辑代数基础'}]
  const bankOut=L.parseCuratedBankExtract([
    'S1｜作业2.5｜1｜简答｜(1)(A(C+(A(B+BC=(A+BC （取反号原文以"("表示）｜证明略｜利用吸收律｜无｜无',
    'S1｜作业3.1｜1｜计算｜在图P3.1中，当输入端为以下状态时求输出电压：(1)〔原文输入电压条件缺失〕；(2)悬空｜饱和或截止｜分析略｜无｜无',
    'S1｜作业2.5｜1｜证明｜用公式证明下列等式：$\\overline{A}\\overline{C}+\\overline{A}\\overline{B}+BC+\\overline{A}\\overline{C}\\overline{D}=\\overline{A}+BC$｜左式 $= \\overline{A}(\\overline{C}+\\overline{B})+BC = \\overline{A}\\overline{BC}+BC = \\overline{A}+BC$｜利用吸收律 $A+\\overline{A}B=A+B$。｜无｜无'
  ].join('\n'),docMock,secsMock,'homework')
  assert.equal(bankOut.items.length,1,'残缺占位题与乱码注释题必须被质检门禁自动淘汰，仅保留规范 LaTeX 题目')
  assert.equal(bankOut.skipped,2)
  assert.match(bankOut.items[0].prompt,/\\overline\{A\}\\overline\{C\}/)
  const extractPromptTxt=L.curatedBankExtractPrompt('数字电路',docMock,secsMock,null,'homework')
  assert.match(extractPromptTxt,/正式规范表述与残缺题修缮\/淘汰铁律/)
  assert.match(extractPromptTxt,/绝不输出残缺废题/)
})

test('v6.8: cross-year exam dedupe, intro deck collapse, and outline repair safeguards',()=>{
  // 1. Cross-year MCQ with identical substantive stem, different blank lengths, and minor option wording drift merges cleanly
  const q2015={
    id:'e15-1',category:'exam',docId:'d2015',docName:'2015.pdf',tag:'2015·一、1',kind:'单选',
    prompt:'在存储程序计算机中，指令和数据均以二进制形式存放在存储器中，CPU 区别它们的依据是____。',
    options:['A. 指令周期的不同阶段','B. 指令和数据的寻址方式','C. 指令操作码的译码结果','D. 指令和数据所在的存储单元'],
    answer:'指令周期的不同阶段',answerSource:'ai',ref:{doc:'d2015',i:0}
  }
  const q2020={
    id:'e20-1',category:'exam',docId:'d2020',docName:'2020.pdf',tag:'2020·一、1',kind:'单选',
    prompt:'在存储程序计算机中，指令和数据均以二进制形式存放在存储器中，CPU 区别它们的依据是______。',
    options:['A. 指令周期的不同阶段','B. 寻址方式不同','C. 指令译码结果','D. 存放的存储区不同'],
    answer:'指令周期的不同阶段',answerSource:'ai',ref:{doc:'d2020',i:0}
  }
  const mergedMcq=L.dedupeCuratedBankItems([q2015,q2020])
  assert.equal(mergedMcq.length,1,'2015 与 2020 完全同题干的跨年真题应合并为 1 题')
  assert.equal(mergedMcq[0].alsoSources?.length,1,'合并后应保留另一年份来源标记')

  // 2. Cross-year subjective question with sub-part marker differences (1)/(2) vs ①/② merges cleanly
  const q2009Sub={
    id:'e09-5',category:'exam',docId:'d2009',docName:'2009.pdf',tag:'2009·五',kind:'计算',
    prompt:'设某机有 A、B、C、D 四级中断，并支持多重中断，其中断响应优先级按降序排列为 D→C→B→A。若要求实际处理优先级为 B→D→A→C，请回答：①写出各级中断屏蔽字；②画出中断处理过程示意图。',
    answer:'屏蔽字表见解析',answerSource:'ai',ref:{doc:'d2009',i:4}
  }
  const q2015Sub={
    id:'e15-5',category:'exam',docId:'d2015',docName:'2015.pdf',tag:'2015·五',kind:'计算',
    prompt:'设某机有 A、B、C、D 四级中断，并支持多重中断，其中断响应优先级按降序排列为 D→C→B→A。若要求实际处理优先级为 B→D→A→C，请回答：（1）写出各级中断屏蔽字；（2）画出中断处理过程示意图。',
    answer:'屏蔽字表见解析',answerSource:'ai',ref:{doc:'d2015',i:4}
  }
  const mergedSub=L.dedupeCuratedBankItems([q2009Sub,q2015Sub])
  assert.equal(mergedSub.length,1,'子问序号 (1)/(2) 与 ①/② 差异不得阻止跨年同题合并')

  // 3. Generic MCQ stems ("下列说法不正确的是") with DIFFERENT options MUST NOT merge across years
  const gen1={
    id:'g1',category:'exam',docId:'d2015',docName:'2015.pdf',tag:'2015·一、3',kind:'单选',
    prompt:'下列说法不正确的是____。',
    options:['A. RISC 通常采用硬布线控制','B. Cache 容量比主存小','C. DMA 不经过 CPU','D. 虚拟存储器提高访问速度'],
    answer:'虚拟存储器提高访问速度',answerSource:'ai',ref:{doc:'d2015',i:0}
  }
  const gen2={
    id:'g2',category:'exam',docId:'d2020',docName:'2020.pdf',tag:'2020·一、4',kind:'单选',
    prompt:'下列说法不正确的是______。',
    options:['A. 原码 0 有两种表示','B. 补码加减法统一处理','C. 阶码用移码表示','D. 规格化尾数最高位必为 0'],
    answer:'规格化尾数最高位必为 0',answerSource:'ai',ref:{doc:'d2020',i:0}
  }
  const keptGeneric=L.dedupeCuratedBankItems([gen1,gen2])
  assert.equal(keptGeneric.length,2,'泛化题干「下列说法不正确的是」且选项不同时绝不可误合并')

  // 4. Short intro deck (<=18 pages, Chapter0 课程介绍) collapses over-split 3 sections into 1 concise section
  const introDoc={
    id:'d-intro',name:'Chapter0 课程介绍.pdf',
    pages:Array.from({length:13},(_,i)=>({title:'页'+(i+1),text:'课程介绍与教学安排 第'+(i+1)+'页'}))
  }
  const introRepaired=L.validateAndRepairDocOutline(introDoc,[
    {start:0,end:4,title:'课程定位与教学组织框架',goal:'了解课程性质',concepts:'课程概况、层次结构'},
    {start:5,end:9,title:'教学内容四大模块',goal:'掌握四大模块',concepts:'CPU、存储器、I/O'},
    {start:10,end:12,title:'答疑安排与教材资源',goal:'了解考核方式',concepts:'考核比例、教材'}
  ])
  assert.equal(introRepaired.ok,true)
  assert.equal(introRepaired.plan.length,1,'13 页课程介绍短课件应自动收拢为 1 节')
  assert.equal(introRepaired.plan[0].start,0)
  assert.equal(introRepaired.plan[0].end,12)
  assert.match(introRepaired.plan[0].concepts,/课程概况/)
  assert.match(introRepaired.plan[0].concepts,/CPU/)

  // 5. Mock/Exam answer keys ("模拟题答案", "考试模拟题答案", "某年考试题") classify cleanly as 往年题 (never 讲义)
  assert.equal(L.guessDocType('计算机网络模拟题答案.pdf','pdf',[{text:'一、填空题答案'}]).type,'往年题')
  assert.equal(L.guessDocType('OS 考试模拟题答案.pdf','pdf',[{text:'一、选择题参考答案'}]).type,'往年题')
  assert.equal(L.guessDocType('计算机网络某年考试题.pdf','pdf',[{text:'一、填空题'}]).type,'往年题')
})

test('v7.0: 题库排版升级（代码块/Markdown表/子问换行/MIPS $s0 防公式冲突/防半角管道漏答案）、防误报隐藏解答与讲解单遍防重生成',async()=>{
  // 1. Image 1: C code snippet in stem auto-wraps into ```c fenced block & subquestions stay cleanly separated
  const cStem=[
    '运行如下C程序段：',
    'int x1=-124;',
    'int x2=116;',
    'unsigned int y1=x1;',
    'float f1=x1;',
    'int z1=x1+x2;',
    'int z2=x1-x2;',
    '请问：',
    '(1) 表示范围各是什么？(2) 数据表示形式各是多少？(3) 哪些运算发生了溢出？'
  ].join('\n')
  const fmtC=L.formatQuizProse(cStem,'prompt')
  assert.match(fmtC,/```c\nint x1=-124;[\s\S]*int z2=x1-x2;\n```/,'连续 C 代码段必须自动包进 fenced 代码块')
  assert.match(fmtC,/\(1\)[^\n]+\n\n\(2\)[^\n]+\n\n\(3\)/,'多行题干中同行粘连的 (1)(2)(3) 子问必须自动换行分段')

  // 2. Image 2: Inline arrow mapping table converts to Markdown table + (3) breaks cleanly + suppresses redundant table crop
  const arrowStem='某16位机，请回答下列问题：\n(1) 有效地址是多少？\n(2) 存储器内相关内容如下表，取出的数据是什么？（表：003FH→2300H，2000H→2400H，203FH→2500H，23A0H→2700H）(3) 若采用直接寻址，请写出取出的数据。'
  const fmtArrow=L.formatQuizProse(arrowStem,'prompt')
  assert.match(fmtArrow,/\| 地址 \| 内容 \|\n\| --- \| --- \|\n\| `003FH` \| `2300H` \|/,'括号箭头表应转为规范 Markdown 表')
  assert.match(fmtArrow,/\n\n\(3\) 若采用直接寻址/,'(3) 不得粘在 (2) 行尾')

  // 3. Image 3: MIPS `$s0, $s2` must NOT swallow `<br>` as LaTeX math, AND half-width ` | ` answer leak splits cleanly
  const mipsLine='S3｜第二章 2.20｜138｜简答｜就你对PC相对寻址的理解，解释为何汇编器在下面代码序列中直接实现分支指令时可能会有问题：<br>here: beq $s0, $s2, there<br>...<br>there: add $s0, $s0, $s0<br>说明编译器可能如何重写该代码序列来解决这些问题 | 在PC相对寻址中，有效地址 EA=(PC)+A，需要把代码改写为：<br>here: beq $s0, $s2, there - here<br>...<br>there: add $s0, $s0, $s0｜考查分支偏移计算｜无｜无'
  const mipsDoc={id:'d-hw',name:'习题解答.pdf',pages:Array.from({length:140},()=>({text:'2.20'}))}
  const mipsParsed=L.parseCuratedBankExtract(mipsLine,mipsDoc,[{id:'s1',title:'一'},{id:'s2',title:'二'},{id:'s3',title:'寻址方式'}],'homework')
  assert.equal(mipsParsed.items.length,1)
  const qMips=mipsParsed.items[0]
  assert.equal(/<br>/i.test(qMips.prompt),false,'$s0/$s2 绝不得吞掉 <br> 导致字面 <br> 残留')
  assert.equal(/在PC相对寻址中/.test(qMips.prompt),false,'半角 ` | ` 后的答案绝不得漏进题干')
  assert.match(qMips.answer,/在PC相对寻址中/,'被半角 ` | ` 粘连的答案必须恢复进 answer 列')
  const fmtMipsPrompt=L.formatQuizProse(qMips.prompt,'prompt')
  assert.match(fmtMipsPrompt,/```asm\nhere: beq \$s0, \$s2, there\n\.\.\.\nthere: add \$s0, \$s0, \$s0\n```/,'MIPS 汇编片段应自动包进 asm 代码块')

  // Also test renderer.mjs directly: raw MIPS registers `$s0, $s2, there - here <br> ...` must NOT trigger KaTeX math!
  const {renderMarkdownHtml}=await import('../renderer.mjs')
  const renderedAsm=renderMarkdownHtml('beq $s0, $s2, there - here <br> there: add $s0, $s0, $s0')
  assert.equal(/<math\b|katex/.test(renderedAsm.html),false,'MIPS 寄存器 $s0/$s2 不得触发 KaTeX 数学公式渲染')
  const renderedMath=renderMarkdownHtml('已知 $x_1 = -124$ 且 $E = mc^2$')
  assert.equal((renderedMath.html.match(/<math\b/g)||[]).length,2,'正常行内 LaTeX 公式仍应正常渲染')

  // 4. Image 7 (OS_2012.pdf Q6): Strip leading `六. (10分)`, convert flattened page table to Markdown table,
  //    suppress redundant table screenshot, AND never report `solutionHidden` on a pure exam paper!
  const os2012Prompt='六. (10分) 设正在处理器上执行的一个进程的页表如下所示，页的大小为1024字节。\n1. 详述快表转换过程。\n2. 下列十进制虚地址对应于什么物理地址：5579，2232\n进程的页表：虚页号 状态位 访问位 修改位 物理块号\n0 1 1 0 4\n1 1 1 1 7\n2 0 0 0 -\n3 1 0 0 2\n注：当某页被访问时，其访问位置1。'
  const fmtOs=L.formatQuizProse(os2012Prompt,'prompt')
  assert.equal(/^六\.\s*\(10分\)/.test(fmtOs),false,'应剥离题干开头的“六. (10分)”大题号分值前缀')
  assert.match(fmtOs,/\| 虚页号 \| 状态位 \| 访问位 \| 修改位 \| 物理块号 \|\n\| --- \| --- \| --- \| --- \| --- \|\n\| 0 \| 1 \| 1 \| 0 \| 4 \|/,'空格压平的页表应自动转为规范 Markdown 表')
  const osDoc={id:'d-os',name:'OS_2012.pdf',type:'往年题',visual:true,pages:[{text:os2012Prompt,figure:true}]}
  const figCls=L.classifyBankFigure({prompt:os2012Prompt,answer:'物理地址 5579->... ',ref:{doc:'d-os',i:0},figRole:'stem',stemFigs:[{page:0,box:{x0:0.1,y0:0.4,x1:0.9,y1:0.8}}]},osDoc,osDoc.pages[0])
  assert.equal(figCls.mode,'none','题干已渲染规范页表且无几何/电路图时不得再重复挂原题配图')
  // findSolutionCropRatio on a pure exam page with Q5 above Q6 must NOT set solutionHidden=true
  const examLines=[
    {text:'五. (10分) 上一题内容',box:{x:50,y:80,width:300,height:18}},
    {text:'六. (10分) 设正在处理器上执行的一个进程的页表如下所示',box:{x:50,y:420,width:420,height:18}},
    {text:'注：当某页被访问时，其访问位置1。',box:{x:50,y:820,width:300,height:18}}
  ]
  const cropRes=L.findSolutionCropRatio(examLines,1000,{tag:'2012·六',prompt:os2012Prompt})
  assert.equal(cropRes.solutionHidden,false,'纯试卷无解答行时 solutionHidden 必须为 false，绝不误显“已自动隐藏下方解答”')
  assert.equal(L.isSolutionSource('OS_2012.pdf','六. 简述过程\n答：________'),false,'空答题线「答：____」不得将纯试卷误判为解答卷')

  // 5. validateLectureOutput auto-heals a minor unclosed fence on substantial (>=400 char) lecture instead of discarding & regenerating
  const longLect='## 进程调度\n' + '本节按左侧课件顺序讲解进程调度与时间片轮转算法。'.repeat(25) + '\n```c\nint quantum = 10;'
  const vRes=L.validateLectureOutput(longLect,{title:'进程调度'},{depth:'score',pageSpan:10})
  assert.equal(vRes.ok,true,'长讲解仅末尾漏闭合围栏时应原地自动闭合，绝不整篇丢弃重生成')
  assert.ok(vRes.cleaned.endsWith('\n```'))
})


test('v7.1: struct C 代码块识别、承接上一页残题拦截、作图题「并在图中标出」防误挂页、跨年/多文件真题强去重',()=>{
  // 1. Image 4: `struct{ char x; short y; int z; } data; data.x='0'; ...` wraps into fenced `c` code block!
  const structPrompt="在某32位计算机中，存储器按字节编址，采用小端方式存放数据。某C语言程序段如下：\nstruct{ char x; short y; int z; } data;\ndata.x='0';\ndata.y=1026;\ndata.z=258;\n若程序加载时，将data分配在以0x0A000012为首地址的主存区域内，请画图示意。"
  const fmtStruct=L.formatQuizProse(structPrompt,'prompt')
  assert.match(fmtStruct,/```c\nstruct\{ char x; short y; int z; \} data;\ndata\.x='0';\ndata\.y=1026;\ndata\.z=258;\n```/,'struct 定义与成员赋值语句必须自动封装为 C 代码块')

  // 2. Image 5: Continuation fragment `（承接上一页3.11，题干前半部分在上一页）...` is rejected by parser AND purged by deduper!
  const fragPrompt='（承接上一页3.11，题干前半部分在上一页）容量仍为8K×8位。假设SRAM芯片有CS和WE信号控制端。要求：(1)画出地址空间分配图，并在图中标出译码方案。(2)画出该存储器的原理性组成逻辑图；并与CPU总线相连。'
  assert.equal(L.isBrokenCuratedPrompt(fragPrompt),true,'「承接上一页…」半截残题必须判定为不合格残题')
  const parsedFrag=L.parseCuratedBankExtract(
    'S1｜课本习题3.11（续）｜125｜画图｜'+fragPrompt+'｜译码方案见答案｜分步解析｜无｜题干:P125',
    {id:'tb1',name:'Computer-Organization.pdf',pages:Array.from({length:130},()=>({text:''}))},
    [{id:'s1',title:'主存'}],'homework'
  )
  assert.equal(parsedFrag.items.length,0,'解析器必须直接拦截半截跨页残题，不得入库')
  const purgedLegacy=L.dedupeCuratedBankItems([
    {id:'bad1',category:'homework',docId:'tb1',docName:'tb.pdf',tag:'课本习题3.11（续）',prompt:fragPrompt,answer:'解',why:'解析',ref:{doc:'tb1',i:124}}
  ])
  assert.equal(purgedLegacy.length,0,'去重清理必须自动清除历史遗留的半截残题')

  // 3. Image 5 second cause: "画出地址空间分配图，并在图中标出译码方案" is a drawing deliverable, NOT a given stem figure!
  const drawPrompt='某机主存容量 64KB，选用 8K×8 位 SRAM 芯片。要求：(1)画出地址空间分配图，并在图中标出译码方案。(2)画出该存储器的原理性组成逻辑图；并与CPU总线相连。'
  assert.equal(L.promptNeedsStemFigure(drawPrompt),false,'「画出…并在图中标出」是要求学生作图，绝不能误判为题干配图')
  const tbDoc={id:'tb1',name:'[教材]Computer-Organization.pdf',ext:'pdf',visual:true,pages:[{text:'【例3-1】某16位微机...',figure:true}]}
  assert.equal(L.classifyBankFigure({prompt:drawPrompt,answer:'译码方案如下',why:'解析',ref:{doc:'tb1',i:0}},tbDoc,tbDoc.pages[0]).mode,'none','作图题无给定图时绝不能把教材无关例题页挂为原题配图')

  // 4. Upgraded past exam deduplication:
  // (a) Short identical conceptual exam questions across years ("名词解释：虚拟存储器" vs "虚拟存储器")
  const shortDups=L.dedupeCuratedBankItems([
    {category:'exam',docId:'os12',docName:'OS_2012.pdf',tag:'2012·一、4',kind:'名词解释',prompt:'名词解释：虚拟存储器',answer:'具有请求调入和置换功能、逻辑上扩充内存容量的存储器。',why:'核心概念',ref:{doc:'os12',i:0}},
    {category:'exam',docId:'os15',docName:'OS_2015.pdf',tag:'2015·一、2',kind:'名词解释',prompt:'虚拟存储器',answer:'逻辑扩充内存的存储管理机制。',why:'简述',ref:{doc:'os15',i:0}}
  ])
  assert.equal(shortDups.length,1,'跨年短名词解释（有无「名词解释：」前缀）必须合并为 1 道并保留多年来源')
  assert.equal(shortDups[0].alsoSources?.length,1)

  // (b) Score prefix `(5分)` must not trigger false `diffNums`, and shuffled MCQ options across years dedupe cleanly
  const scoreAndOptDups=L.dedupeCuratedBankItems([
    {category:'exam',docId:'os18',docName:'OS_2018.pdf',tag:'2018·二、1',kind:'单选',prompt:'(2分) 在请求分页存储管理系统中，导致缺页中断的主要原因是（ ）',options:['所需页面不在内存','内存已满','快表未命中','越界访问'],answer:'所需页面不在内存',why:'访问位/存在位为0触发缺页。',ref:{doc:'os18',i:1}},
    {category:'exam',docId:'os21',docName:'OS_2021.pdf',tag:'2021·二、5',kind:'单选',prompt:'请求分页存储管理中，发生缺页中断的原因是（ ）',options:['越界访问','快表未命中','内存已满','所需页面不在内存'],answer:'所需页面不在内存',why:'页面未调入主存。',ref:{doc:'os21',i:2}}
  ])
  assert.equal(scoreAndOptDups.length,1,'带分值前缀且选项顺序打乱的跨年真题必须合并去重')

  // (c) Same year appearing in two different files with different continuous vs section numbering dedupes cleanly
  const multiFileSameYear=L.dedupeCuratedBankItems([
    {category:'exam',docId:'f1',docName:'2019期末试卷.pdf',tag:'2019·13',kind:'简答',prompt:'简述死锁产生的四个必要条件，并说明银行家算法属于哪一种死锁处理策略。',answer:'互斥、占有并等待、不可剥夺、循环等待；属于死锁避免。',why:'经典考点',ref:{doc:'f1',i:2}},
    {category:'exam',docId:'f2',docName:'2019期末试题汇总.pdf',tag:'2019·三、3',kind:'简答',prompt:'试述死锁产生的四个必要条件，并说明银行家算法属于哪一种死锁处理策略？',answer:'互斥、请求与保持、不可剥夺、循环等待；死锁避免。',why:'解析',ref:{doc:'f2',i:4}}
  ])
  assert.equal(multiFileSameYear.length,1,'同年不同文件（试卷+汇总）题号体系不同但题干高度一致时必须去重')
})

test('v7.2: 彻底拦截思考泄漏废卡、<<<Q>>> 结构化提取、Markdown 逻辑分段与全链路前缀缓存对齐',()=>{
  const docMd={id:'md4',name:'第四次.md',pages:Array.from({length:6},(_,i)=>({text:'页'+(i+1)}))}
  const secs=Array.from({length:30},(_,i)=>({id:'s'+(i+1),title:'第'+(i+1)+'节'}))

  // 1. Exact Image 1 regression: DeepSeek leaked thinking prose glued onto `S26｜作业8.1｜5｜简答｜...`
  const leakedGlued='So after 解析 there is "｜" then empty then "｜" then "无". Let me make sure.S26｜作业8.1｜5｜简答｜指出内部碎片与外部碎片的区别。｜内部碎片是已分配内存未被利用的空间，外部碎片是未分配但不连续的空闲区。｜分页产生内部碎片，动态分区产生外部碎片。｜无｜无'
  const rescued=L.parseCuratedBankExtract(leakedGlued,docMd,secs,'homework')
  assert.equal(rescued.items.length,1,'粘在思考泄漏后面的真实题目 S26 应被精准抢救，绝不得把思考文本当成题目入库')
  assert.equal(rescued.items[0].sectionId,'s26')
  assert.equal(rescued.items[0].tag,'作业8.1')
  assert.match(rescued.items[0].prompt,/内部碎片与外部碎片/)

  // Pure leaked thinking with 7 pipes must produce 0 items (never silently default to S0 跨章节综合题!)
  const pureLeak='So after 解析 there is "｜" then empty then "｜" then "无". Let me make sure｜col2｜col3｜col4｜col5｜col6｜col7'
  assert.equal(L.parseCuratedBankExtract(pureLeak,docMd,secs,'homework').items.length,0)
  assert.equal(L.isLeakedThinkingCard({tag:'" then empty then',prompt:'无. Let me make sure.S26',answer:'作业8.1',why:'5'}),true)

  // 2. Primary `<<<Q ... Q>>>` labeled block format: multiline C code & tables + ignores stray prose outside blocks
  const blockRaw=[
    'Let me double check all questions carefully before outputting.',
    '<<<Q',
    'sec: S26',
    'tag: 作业8.1',
    'page: 4',
    'kind: 简答',
    'q: 指出内部碎片与外部碎片的区别，并分析下方代码：',
    '```c',
    'int *p = malloc(12);',
    '```',
    'a: 内部碎片位于已分配分区内部；外部碎片位于分区之间。',
    'why: 分页管理会产生内部碎片，段式/动态分区会产生外部碎片。',
    'fig: 无',
    'Q>>>',
    '<<<Q',
    'sec: S1',
    'tag: 2022·一、1',
    'page: 1',
    'kind: 单选',
    'q: 下列哪项会导致缺页中断？',
    'a: [AI补写] B',
    'why: 有效位为 0 时触发缺页。',
    'opt: 快表命中¦页面不在主存¦写只读页¦指令译码错',
    'fig: 无',
    'Q>>>'
  ].join('\n')
  const parsedBlocks=L.parseCuratedBankExtract(blockRaw,docMd,secs,'exam')
  assert.equal(parsedBlocks.items.length,2,'<<<Q ... Q>>> 块应完整解析多行代码与单选选项，同时彻底忽略块外思考文字')
  assert.match(parsedBlocks.items[0].prompt,/malloc\(12\)/)
  assert.equal(parsedBlocks.items[1].answer,'页面不在主存')
  assert.equal(parsedBlocks.items[1].answerSource,'ai')

  // 3. Cache-optimal `curatedBankExtractPrompt`: two different exam files share >1200 chars of identical prefix (rules + outline)
  const pFileA=L.curatedBankExtractPrompt('操作系统',{id:'e1',name:'OS_2012.pdf',pages:[{text:'1. 题A'}]},secs,null,'exam')
  const pFileB=L.curatedBankExtractPrompt('操作系统',{id:'e2',name:'OS_2014.pdf',pages:[{text:'1. 题B'}]},secs,null,'exam')
  let commonLen=0
  while(commonLen<pFileA.length&&commonLen<pFileB.length&&pFileA[commonLen]===pFileB[commonLen])commonLen++
  assert.ok(commonLen>1400,'不同真题文件的提取提示词应把固定规则与课程章节清单置顶共享 KV 缓存，当前公共前缀长度='+commonLen)

  // 4. `buildCanonicalStudyPrefix` excludes 往年题 by default so lectures & AI quizzes share identical prefix even with exam docs!
  const studyWithExam={
    docs:[
      {id:'d1',name:'ch9.pdf',type:'课件',ext:'pdf',pages:[{text:'虚拟内存与请求分页核心内容'}]},
      {id:'d2',name:'OS_2012.pdf',type:'往年题',ext:'pdf',pages:[{text:'2012 真题原卷'}]}
    ],
    sections:[{id:'sec1',doc:'d1',start:0,end:0,title:'请求分页'}]
  }
  const pfxNoExam=L.buildCanonicalStudyPrefix(studyWithExam)
  assert.equal(pfxNoExam.docsIncluded.has('d1'),true)
  assert.equal(pfxNoExam.docsIncluded.has('d2'),false,'公共前缀默认排除往年题，确保讲解与 AI 出题 100% 共享同一 KV 前缀')

  // 5. Markdown logical splitting: no standalone empty `# 第四次` page, no tiny 72-char orphan tail on `# 9.8.`
  const bigTable=Array.from({length:20},(_,i)=>`| ${i} | [1, 2, 3] | 是 |`).join('\n')
  const mdHw=`# 第四次\n\n# 9.4.\n\n什么是写时复制功能？\n\nRe:\n写时复制延迟复制。\n\n# 9.8.\n\n考虑下面的页面引用串：\n\n| 引用 | 帧 | 缺页 |\n| --- | --- | --- |\n${bigTable}\n\n${'详细置换过程分析与计算步骤。'.repeat(70)}\n\n总结：\n- LRU: 18次\n- FIFO: 15次\n\n# 8.1.\n\n指出内部碎片与外部碎片的区别。`
  const mdLogical=L.pagesFromText(mdHw,{markdown:true})
  assert.equal(mdLogical.length,3,'第四次.md 应按真实题目分为 3 段（9.4含标题、9.8完整含表与总结、8.1），绝不拆出空标题页或 72 字孤尾')
  assert.match(mdLogical[0].text,/# 第四次[\s\S]*# 9\.4\./)
  assert.match(mdLogical[1].text,/总结：[\s\S]*FIFO: 15次/)

  // 6. LLM-assisted Markdown logical segmentation round-trip preserves 100% of blocks
  const segPrompt=L.markdownSegmentPrompt('第四次.md',mdHw)
  assert.match(segPrompt,/B1/)
  const blocks=L.extractMarkdownBlocks(mdHw)
  const applied=L.applyMarkdownLogicalPlan(mdHw,`1｜2｜9.4 写时复制\n3｜${blocks.length}｜9.8 与 8.1 内存管理`)
  assert.equal(applied.length,2)
  assert.match(applied[0].text,/写时复制/)
  assert.match(applied[1].text,/内部碎片与外部碎片/)
})

test('v7.3: <<<Q>>> AI 出题块解析、流式逐题产出、refimg 精准索引与旧版 8/9 列漂移全恢复',()=>{
  const refs=Array.from({length:45},(_,i)=>({doc:'d-ch5',i}))
  // 1. Primary <<<Q ... Q>>> block format with multiline Gantt, Markdown table, and {{refimg: 36 | ...}}
  const blockQuiz=[
    '<<<Q',
    'kind: 单选',
    'q: 观察下图所示多级队列调度结构，高优先级队列通常采用哪种策略？',
    '{{refimg: 36 | 多级队列调度结构}}',
    'opt: 前台交互队列采用时间片轮转 RR¦后台批处理队列抢占前台¦所有队列固定先来先服务¦进程可在队列间自由升降',
    'a: 前台交互队列采用时间片轮转 RR',
    'why: 多级队列中各队列彼此固定，前台交互队列注重响应时间故常用 RR，后台批处理常用 FCFS。',
    'src: 36',
    'Q>>>',
    '<<<Q',
    'kind: 计算',
    'q: 三个进程 P1、P2、P3 于 t=0 同时到达，突发时间分别为 20、5、4。画出 FCFS 与非抢占 SJF 的甘特图并计算平均等待时间。',
    'a: {{gantt: FCFS: P1[0,20] P2[20,25] P3[25,29]; SJF: P3[0,4] P2[4,9] P1[9,29]}}',
    'FCFS 平均等待时间 15；SJF 平均等待时间约 4.33。',
    'why: FCFS 等待时间 $(0+20+25)/3=15$；SJF 为 $(0+4+9)/3\\approx 4.33$。',
    'src: 21,44',
    'Q>>>'
  ].join('\n')
  const res=L.parseQuizDetailed(blockQuiz,refs)
  assert.equal(res.skipped.length,0,'<<<Q ... Q>>> 块应 0 跳过完整解析')
  assert.equal(res.items.length,2)
  assert.equal(res.items[0].refMap?.[36]?.i,35,'{{refimg: 36}} 应把真实索引 refs[35] 写入 refMap，不因 q.refs 只有 1 项而丢失原图')
  assert.match(res.items[1].answer,/\{\{gantt:/)
  assert.equal(res.items[1].refs?.length,2)

  // 2. Streaming one-by-one parser ONLY emits closed blocks and detects open block
  const halfStream=blockQuiz+'\n<<<Q\nkind: 判断\nq: 正在流式输出的第三题'
  const live=L.parseStreamingQuizBlocks(halfStream,refs)
  assert.equal(live.items.length,2,'流式解析应即时产出已闭合的前 2 题，且不把半截第 3 题误渲染')
  assert.equal(live.hasOpen,true)
  assert.equal(live.isBlockFormat,true)

  // 3. Legacy v7.2 regression: exact 4 real skipped rows (shifted opts-before-why + pipe-split options with {{refimg: 36}})
  const legacyDrifted=[
    '多选｜关于多级反馈队列（MLFQ）调度的说法正确的有？｜允许进程在队列间移动¦防止饥饿可引入老化机制｜允许进程在队列间移动¦防止饥饿可引入老化机制¦进程永远固定在初始队列¦只使用 FCFS 算法｜MLFQ 动态调整队列优先级并可用老化防止饥饿。｜38,39,44｜',
    '单选｜图 36 给出了多级队列结构，其核心特征是？｜{{refimg: 36 | 多级队列}}队列之间固定划分不可迁移｜队列之间固定划分不可迁移｜进程按 CPU 突发时间自动升降级｜所有队列共享同一时间片｜不支持抢占式调度｜多级队列按作业类型固定归类，不发生队列迁移。｜36｜'
  ].join('\n')
  const recovered=L.parseQuizDetailed(legacyDrifted,refs)
  assert.equal(recovered.skipped.length,0,'旧版多选错序与带 refimg 的 10 列管道拆选项行应全部零跳过恢复')
  assert.equal(recovered.items.length,2)
  assert.equal(recovered.items[0].options.length,4)
  assert.equal(recovered.items[1].options.length,4)
  assert.match(recovered.items[1].prompt,/\{\{refimg:\s*36/)
  assert.equal(recovered.items[1].refMap?.[36]?.i,35)
})

test('v7.8: 电子课件防误判扫描件、文件名优先分类、精确日期/考题答案卷配对与 MathType 伪配图过滤',()=>{
  // 1. Digital PDF defense-in-depth in isScannedOrPhotoDoc
  const digitalMathDoc={
    ext:'pdf',
    pages:Array.from({length:20},(_,i)=>({
      text:`第${i+1}页：设随机变量 X 服从正态分布 N(0,1)，求 E(X^2) 与分布函数。`,
      scan:true
    }))
  }
  const scanInfo=L.isScannedOrPhotoDoc(digitalMathDoc)
  assert.equal(scanInfo.isScanDoc,false,'≥70% 非空白页含真实数字文字的 PDF 绝不得判为扫描件')
  assert.equal(scanInfo.kind,'digital')

  // 2. Filename strong keywords beat parent folder name in guessDocType
  assert.equal(L.guessDocType('概率论考研题第一章.doc','pdf',[],'概率论与数理统计/课件/概率论考研题第一章.doc').type,'往年题')
  assert.equal(L.guessDocType('概率论-笔记知识点总结.pdf','pdf',[],'概率论与数理统计/笔记与习题/概率论-笔记知识点总结.pdf').type,'笔记')
  assert.equal(L.guessDocType('1（4课时）.pdf','pdf',[],'概率论与数理统计/课件/1（4课时）.pdf').type,'课件')

  // 3. Exact exam-date pairing (8-digit & dotted) + 期中考题答案 / 期末考试答案 standalone answer key detection
  assert.equal(L.paperPairKey('20231105概率统计期中考题答案.docx'),'date:2023-11-05')
  assert.equal(L.paperPairKey('20231105概率统计期中试题.doc'),'date:2023-11-05')
  assert.equal(L.paperPairKey('20240427参考答案-最终用.doc'),'date:2024-04-27')
  assert.equal(L.paperPairKey('20240427概率统计期中试题-最终用.doc'),'date:2024-04-27')
  assert.equal(L.paperPairKey('概率统计2018.1.12期末考试答案.pdf'),'date:2018-01-12')
  assert.equal(L.paperPairKey('概率统计2018.1.12期末考试试题.pdf'),'date:2018-01-12')
  assert.equal(L.isStandaloneAnswerKeyDoc({name:'20231105概率统计期中考题答案.docx',pages:[]}),true)
  assert.equal(L.isStandaloneAnswerKeyDoc({name:'概率统计2018.1.12期末考试答案.pdf',pages:[]}),true)

  // Even when an answer PDF also embeds full stems (PPT overlay), dedupe MUST keep the exam paper docName & apply official answer!
  const merged2018=L.dedupeCuratedBankItems([
    {
      id:'q1',category:'exam',sectionId:'s1',tag:'2018·一、1',kind:'填空',
      prompt:'设随机事件 $A,B$ 相互独立，且 $P(A)=0.4, P(B)=0.5$，则 $P(A\\cup B)=$ ___。',
      answer:'0.6',why:'AI初算',answerSource:'ai',docId:'d-exam',docName:'概率统计2018.1.12期末考试试题.pdf',ref:{doc:'d-exam',i:1}
    },
    {
      id:'a1',category:'exam',sectionId:'s1',tag:'2018·一、1',kind:'填空',
      prompt:'设随机事件 $A,B$ 相互独立，且 $P(A)=0.4, P(B)=0.5$，则 $P(A\\cup B)=$ ___。',
      answer:'0.7',why:'$P(A\\cup B)=0.4+0.5-0.2=0.7$',answerSource:'official',docId:'d-ans',docName:'概率统计2018.1.12期末考试答案.pdf',ref:{doc:'d-ans',i:0}
    }
  ],{dropUnmatchedStubs:true})
  assert.equal(merged2018.length,1)
  assert.equal(merged2018[0].docName,'概率统计2018.1.12期末考试试题.pdf','答案卷合并后卡面来源必须保留原试题卷名')
  assert.equal(merged2018[0].answer,'0.7','必须注入答案卷官方答案')
  assert.equal(merged2018[0].answerSource,'official')

  // 4. MathType pure-formula Word-converted PDF suppresses spurious stemFigs, while real figure prompt preserves them
  const wordDoc={
    id:'d-w',name:'20240427概率统计期中试题-最终用.doc',ext:'pdf',convertedFromOffice:true,
    pages:[{text:'题目',figBoxes:[{x0:0.1,y0:0.2,x1:0.7,y1:0.28},{x0:0.2,y0:0.4,x1:0.8,y1:0.7}]}]
  }
  const parsedFigs=L.parseCuratedBankExtract([
    '<<<Q',
    'sec: S1',
    'tag: 2024·2',
    'page: 1',
    'kind: 计算',
    'q: 设随机变量 $X$ 的分布函数为 $F(x)=a+b\\arctan x$，求常数 $a,b$ 及 $P(-1<X\\le 1)$。',
    'a: $a=1/2, b=1/\\pi, P=1/2$',
    'why: 利用分布函数极限性质。',
    'fig: 题干:P1-F1',
    'Q>>>',
    '<<<Q',
    'sec: S1',
    'tag: 2024·3',
    'page: 1',
    'kind: 计算',
    'q: 如图所示概率密度曲线 $f(x)$ 在区间 $[0,2]$ 上呈三角形分布，求面积常数 $c$。',
    'a: $c=1$',
    'why: 密度曲线下面积为 1。',
    'fig: 题干:P1-F2',
    'Q>>>'
  ].join('\n'),wordDoc,[{id:'s1',title:'分布函数'}],'exam')
  assert.equal(parsedFigs.items.length,2)
  assert.equal(parsedFigs.items[0].stemFigs,undefined,'纯公式 Word 试题不应误挂 MathType 公式行截图')
  assert.equal(parsedFigs.items[1].stemFigs?.length,1,'题干明确提及「如图所示」时必须保留原题配图')
})

test('v7.9: 跨学科回归（复习PPT/易错点/题型分类、视觉画图题防误合并与零漏图、多年合集拆卷、行首[1]与D13清洗及句中截断检测）',()=>{
  // 1. guessDocType fixes on PPT review slides, 易错点, and 题型说明
  assert.equal(L.guessDocType('第15周-工程制图期末复-WYF-20241216.ppt','ppt',[],'工程制图/课件/第15周-工程制图期末复-WYF-20241216.ppt').type,'课件')
  assert.equal(L.guessDocType('10-视图、剖视一.pptm','pptm',[],'工程制图/课件/10-视图、剖视一.pptm').type,'课件')
  assert.equal(L.guessDocType('工图易错点.docx','docx',[],'工程制图/笔记与习题/工图易错点.docx').type,'笔记')
  assert.equal(L.guessDocType('思修期末考试题题型.doc','doc',[],'思修/教材与提纲/思修期末考试题题型.doc').type,'老师重点')

  // 2. Single-chapter slides + full-course review outline co-spine so Chapters 1-5 are not dropped
  const sixiuDocs=[
    {id:'s1',name:'思修第六章 补充内容.ppt',type:'课件',pages:[{text:'第六章 学习宪法法律'}]},
    {id:'s2',name:'思修我国刑事法律制度.ppt',type:'课件',pages:[{text:'第六章 刑法'}]},
    {id:'o1',name:'思想道德与法治复习提纲.pdf',type:'老师重点',pages:[
      {text:'第一章 领悟人生真谛'},{text:'第二章 追求远大理想'},{text:'第三章 继承优良传统'},
      {text:'第四章 明确价值要求'},{text:'第五章 遵守道德规范'},{text:'第六章 学习宪法法律'},
      {text:'第七页 汇总'},{text:'第八页 汇总'}
    ]}
  ]
  const picked=L.pickSharedOutlineDocs(sixiuDocs)
  assert.ok(picked.spine.some(d=>d.id==='o1'),'当课件仅覆盖单章而复习提纲覆盖全书多章时，应自动联合纳入主干补全缺失章节')

  // 3. Visual/drawing questions with identical generic text across different pages/papers must NEVER merge!
  const drawItems=[
    {id:'g1',category:'exam',sectionId:'s1',tag:'2014·一',kind:'画图/设计',prompt:'已知主视图和左视图，画出俯视图。',answer:'略',why:'三等关系',docId:'d1',docName:'2019南卷汇.pdf',ref:{doc:'d1',i:2},stemFigs:[{page:3,figIdx:0,figId:'P3-F1'}]},
    {id:'g2',category:'exam',sectionId:'s1',tag:'2016·一',kind:'画图/设计',prompt:'已知主视图和左视图，画出俯视图。',answer:'略',why:'三等关系',docId:'d1',docName:'2019南卷汇.pdf',ref:{doc:'d1',i:4},stemFigs:[{page:5,figIdx:0,figId:'P5-F1'}]},
    {id:'g3',category:'exam',sectionId:'s1',tag:'2023·一',kind:'画图/设计',prompt:'已知主视图和左视图，画出俯视图。',answer:'略',why:'三等关系',docId:'d2',docName:'2023期中.pdf',ref:{doc:'d2',i:0},stemFigs:[{page:1,figIdx:0,figId:'P1-F1'}]}
  ]
  const keptDraw=L.dedupeCuratedBankItems(drawItems)
  assert.equal(keptDraw.length,3,'不同页与不同卷的通用题干画图题绝不得按纯文字合并成缝合卡')

  // Drawing question on visual page with missing `fig:` gets automatic fallback stemFig
  const visDoc={id:'dv',name:'制图2023期中.pdf',ext:'pdf',visual:true,pages:[{text:'二、补全俯视图，完成主视图。',figBoxes:[{x0:0.1,y0:0.2,x1:0.8,y1:0.6}]}]}
  const parsedDraw=L.parseCuratedBankExtract('<<<Q\nsec: S1\ntag: 2023·二\npage: 1\nkind: 画图/设计\nq: 补全俯视图，完成主视图。\na: 见解析\nwhy: 补全虚线与截交线。\nfig: 无\nQ>>>',visDoc,[{id:'s1',title:'补图'}],'exam')
  assert.equal(parsedDraw.items.length,1)
  assert.equal(parsedDraw.items[0].stemFigs?.length,1,'视觉试卷上的画图题缺省 fig 时必须自动兜底绑定原题图块')

  // 4. Multi-year exam compilation with "西安交通大学考试题" headers splits all 6 papers cleanly + answer sheets stay paired
  const multiPages=[]
  for(let k=0;k<6;k++){
    multiPages.push({text:`西安交通大学考试题\n课程名称：思修\n考试时间：201${6+Math.floor(k/2)}年1月\n一、单选`})
    multiPages.push({text:'2、题干继续'})
    multiPages.push({text:'3、题干继续'})
    multiPages.push({text:'四、论述题'})
  }
  multiPages.push({text:'2016 年 1 月 6 日考试试题标准答案与评分标准\n一、单选 1.A 2.B'})
  multiPages.push({text:'2017 年 1 月 2 日考试试题标准答案与评分标准\n一、单选 1.C 2.D'})
  const splitRes=L.detectLocalExamPapers({ext:'pdf',pages:multiPages})
  const enabledExams=splitRes.filter(p=>p.role==='exam'&&p.enabled)
  assert.equal(enabledExams.length,6,'6 套《西安交通大学考试题》应全部识别并启用，绝不塞进被禁用的 24 页卷首部分')

  // If ONLY answer sheets exist after a >10p unsplit prefix, detectLocalExamPapers returns [] (never disables prefix while enabling orphan answers!)
  const orphanAnsPages=[...Array.from({length:16},(_,i)=>({text:`普通题页 ${i+1} 内容较长用于跳过扫描判别`})),{text:'2016 年考试试题标准答案与评分标准\n1.A'},{text:'2017 年考试试题标准答案与评分标准\n1.B'}]
  assert.deepEqual(L.detectLocalExamPapers({ext:'pdf',pages:orphanAnsPages}),[],'仅识别到尾部答案页而遗漏前段超长原卷时应放弃本地拆分，严禁禁用原卷反启孤立答案')

  // 5. stripStrayLectureAnnotations removes line-start [1] and leaked (D13·P30–P35), and validateLectureOutput detects mid-sentence Chinese cutoff
  const stripped=L.stripStrayLectureAnnotations('# 婚姻家庭司法解释专题（D13·P30–P35）精讲\n## 一、为什么要有“表示方法”（[1]–[4]）\n[1] 第 1 页是封面。\n[2] 第 2 页讲解 [民事诉讼时效](#ref-2)。')
  assert.doesNotMatch(stripped,/D13·P30/)
  assert.doesNotMatch(stripped,/\[1\]|\[2\]|\[4\]/)
  assert.match(stripped,/\[民事诉讼时效\]\(#ref-2\)/,'合法的可点击原文链接必须完整保留')

  // Short <=4p scanned note auto-enables; exam header with both "□期中 □期末" doesn't mislabel as 期中
  assert.equal(L.computeDefaultScanPolicy({type:'笔记',ext:'pdf',pages:[{text:'',scan:true},{text:'',scan:true}]}),'auto_enabled')
  const dualBoxPages=[
    {text:'西安交通大学考试题\n考试性质：□期中 □期末\n2016年1月6日\n一、单选'},
    {text:'2、题干'},{text:'3、题干'},{text:'4、题干'},
    {text:'西安交通大学考试题\n考试性质：□期中 □期末\n2017年1月2日\n一、单选'},
    {text:'2、题干'},{text:'3、题干'},{text:'4、题干'},
    {text:'2016 年 1 月 6 日考试试题标准答案与评分标准\n1.A'},
    {text:'2017 年 1 月 2 日考试试题标准答案与评分标准\n1.B'},
    {text:'附加页'}
  ]
  const dualSplit=L.detectLocalExamPapers({ext:'pdf',pages:dualBoxPages})
  assert.ok(dualSplit.filter(p=>p.role==='exam').every(p=>!p.title.includes('期中')),'卷头同时印有 □期中 □期末 复选框时不得盲标为期中卷')

  const cutText=('一、核心投影分析与补图步骤。\n'.repeat(25))+'6. 擦去多余线：轴向孔与侧孔相通的部分，按实际可见轮廓保留或断开，不要'
  const valCut=L.validateLectureOutput(cutText,{title:'斜切面补图'})
  assert.equal(valCut.truncated,true,'中文句中「不要」处硬截断必须被识别触发续写')
  assert.equal(L.validateLectureOutput(cutText+'画出已被遮挡的不可见轮廓线。',{title:'斜切面补图'}).ok,true)

  // 6. Visual-heavy practice guide enforces {{refimg}} / SVG
  const visGuide=L.buildPracticeSubjectGuide('stem',{visualHeavy:true})
  assert.match(visGuide,/\{\{refimg:/)
})

test('v8.0: 三门学科压测回归（AI出题多问判断/无why简答/逗号选项、拍照卷+独立答案配对与零泄漏、多年合集跨段官方答案配对、封面模板过滤、加密PPT拦截与残留角标清洗）',()=>{
  const refs=[{doc:'d1',i:0},{doc:'d1',i:1},{doc:'d1',i:2},{doc:'d1',i:3},{doc:'d1',i:4},{doc:'d1',i:5},{doc:'d1',i:6},{doc:'d1',i:7}]
  // 1. parseQuizDetailed recovers ALL real v8.0 stress-test patterns without dropping valid cards:
  //    (a) multi-part 判断 (`a: 对¦对¦对¦错`) auto-converts to 简答 instead of dropping
  //    (b) subjective `{{refimg: 8}}` card with reasoning folded into `a:` (omitting `why:`) splits cleanly & preserves refMap
  //    (c) comma-separated MCQ `opt:` + explicit `故选 B` recovery
  const rawQuiz=[
    '<<<Q\nkind: 判断\nq: 已知 $A=\\{1,\\{1\\},2\\}$，判断下列四个关系式是否正确：<br>（1）$1\\in A$；（2）$\\{1\\}\\in A$；（3）$\\{1\\}\\subseteq A$；（4）$1\\subseteq A$。\na: 对¦对¦对¦错\nwhy: （1）（2）（3）成立，（4）中 $1$ 是元素而非子集。\nsrc: 1\nQ>>>',
    '<<<Q\nkind: 简答\nq: 参照图示写出左侧与右侧表示的属于关系。<br>{{refimg: 8 | 元素 a 与集合 A 的两种关系}}\na: 左图表示 $a\\in A$，右图表示 $a\\notin A$。\n理由：集合具有确定性，任意个体属于或不属于集合二者必居其一。\nsrc: 8\nQ>>>',
    '<<<Q\nkind: 单选\nq: {{refimg: 3 | 波强与能流密度示意图}}\n如图所示，能流密度的表达式与单位是？\nopt: $I=\\bar{w}u$，单位是 $\\mathrm{J/s}$, $I=\\bar{w}u$，单位是 $\\mathrm{W/m^2}$, $I=wu$，单位是 $\\mathrm{W/m^2}$, $I=\\frac12\\rho A^2\\omega^2$，单位是 $\\mathrm{W/m^2}$\nwhy: 能流密度为单位时间通过单位面积的平均能量，即平均能量密度乘波速，单位 $\\mathrm{W/m^2}$，故选 B。\nsrc: 3\nQ>>>'
  ].join('\n\n')
  const parsedQ=L.parseQuizDetailed(rawQuiz,refs)
  assert.equal(parsedQ.skipped.length,0,`全部 3 类真实压测出题卡均应零丢题解析，实际 skipped=${JSON.stringify(parsedQ.skipped)}`)
  assert.equal(parsedQ.items.length,3)
  assert.equal(parsedQ.items[0].kind,'简答','多问判断题应自动转为简答展示卡而非丢弃')
  assert.equal(parsedQ.items[0].answer,'对；对；对；错')
  assert.equal(parsedQ.items[1].kind,'简答')
  assert.ok(parsedQ.items[1].refMap?.[8],'主观题内联理由拆分后必须保留 refimg:8 映射')
  assert.match(parsedQ.items[1].why,/确定性/)
  assert.equal(parsedQ.items[2].options.length,4,'英文逗号+空格分隔的四项选择题应完整解析')
  assert.match(parsedQ.items[2].answer,/W\/m\^2/)
  assert.ok(parsedQ.items[2].refMap?.[3])

  // 2. Raw PNG photo exams (`25期中-1.png` / `25期中-2.png`) + separate answer PDF (`25期中答案——DeepSeek.pdf`)
  assert.equal(L.paperPairKey('25期中-1.png'),'2025::期中')
  assert.equal(L.paperPairKey('25期中-2.png'),'2025::期中')
  assert.equal(L.paperPairKey('25期中答案——DeepSeek.pdf'),'2025::期中')
  // Standalone answer-key file MUST automatically set `fromAnswerKey: true` even when NOT split sub-paper!
  const ansDoc={id:'ans25',name:'25期中答案——DeepSeek.pdf',ext:'pdf',pages:[{text:'一、单选 1. B 2. C'}]}
  const parsedAns=L.parseCuratedBankExtract(
    '<<<Q\nsec: S1\ntag: 一、1\npage: 1\nkind: 单选\nq: 一、单选 第1题\na: B\nwhy: 由动能定理可得。\nQ>>>\n<<<Q\nsec: S1\ntag: 一、9\npage: 1\nkind: 单选\nq: 一、单选 第9题\na: D\nwhy: 孤立多余答案项。\nQ>>>',
    ansDoc,[{id:'s1',title:'力学'}],'exam'
  )
  assert.equal(parsedAns.items.length,2)
  assert.equal(parsedAns.items[0].fromAnswerKey,true,'独立答案文件即使未经拆卷也必须标记 fromAnswerKey: true 防止泄露成独立题卡')
  const photoStem={
    id:'p25-1',category:'exam',sectionId:'s1',tag:'2025·一、1',kind:'单选',
    prompt:'质量为 $m$ 的质点沿圆弧滑下，底部速度大小为？',
    options:['$\\sqrt{gR}$','$\\sqrt{2gR}$','$\\sqrt{3gR}$','$2\\sqrt{gR}$'],
    answer:'$\\sqrt{gR}$',answerSource:'ai',why:'AI 猜测',docId:'png1',docName:'25期中-1.png',ref:{doc:'png1',i:0}
  }
  const merged25=L.dedupeCuratedBankItems([photoStem,...parsedAns.items])
  assert.equal(merged25.length,1,'25期中-1.png 与 25期中答案——DeepSeek.pdf 应精准配对且孤立答案卡清零')
  assert.equal(merged25[0].answer,'$\\sqrt{2gR}$')
  assert.equal(merged25[0].answerSource,'official')

  // 3. Multi-year circuit exam compilation (`电路真题2002-2009.pdf`):
  //    same `docId`, course-name-omitted `"2007 年参考答案"` + multi-year `"2002-2007 年电路 参考答案"` + Chinese standalone question numbers ("2007·六")!
  assert.equal(L.extractStructuredQNum('2007·六','题6图所示电路中求电流'),'6')
  assert.equal(L.extractStructuredQNum('2005·四','四、求图示电路的等效电阻'),'4')
  const circuitItems=[
    {id:'c07',category:'exam',sectionId:'s1',tag:'2007·六',kind:'计算',prompt:'题6图所示正弦稳态电路中求电压比。',options:[],answer:'AI 推导',answerSource:'ai',why:'AI',docId:'comp1',docName:'2007 年电路',ref:{doc:'comp1',i:14}},
    {id:'c05',category:'exam',sectionId:'s1',tag:'2005·四',kind:'计算',prompt:'求图示二端口网络的 Y 参数矩阵。',options:[],answer:'AI 推导',answerSource:'ai',why:'AI',docId:'comp1',docName:'2005 年电路',ref:{doc:'comp1',i:23}},
    {id:'ca07',category:'exam',sectionId:'s1',tag:'2007·6',kind:'计算',prompt:'2007·6 答案',options:[],answer:'$U_o/U_i = 2\\angle 30^\\circ$',answerSource:'official',why:'官方解答',fromAnswerKey:true,docId:'comp1',docName:'2007 年参考答案',ref:{doc:'comp1',i:46}},
    {id:'ca05',category:'exam',sectionId:'s1',tag:'2005·四',kind:'计算',prompt:'四、答案',options:[],answer:'$Y_{11}=0.5\\text{ S}, Y_{12}=-0.25\\text{ S}$',answerSource:'official',why:'官方解答',fromAnswerKey:true,docId:'comp1',docName:'2002-2007 年电路 参考答案',ref:{doc:'comp1',i:40}}
  ]
  const pairedCircuit=L.dedupeCuratedBankItems(circuitItems)
  assert.equal(pairedCircuit.length,2,'多年电路合集中的独立答案段应精准配对并消除独立答案卡')
  assert.equal(pairedCircuit[0].answerSource,'official','2007 年电路 应与同文件 2007 年参考答案 成功配对')
  assert.match(pairedCircuit[0].answer,/2\\angle 30/)
  assert.equal(pairedCircuit[1].answerSource,'official','2005 年电路 应与 2002-2007 年电路 参考答案 按 tag 年份精准配对')
  assert.match(pairedCircuit[1].answer,/Y_\{11\}=0\.5/)
  // Multi-year answer prompt explicitly asks for 4-digit year in `tag:`
  const multiAnsPrompt=L.curatedBankExtractPrompt('电路',{id:'comp1',name:'电路真题2002-2009.pdf',pages:[{text:'2005年 四、解：Y11=0.5'}]},[{id:'s1',title:'二端口'}],null,'exam',[0],'',{virtualName:'2002-2007 年电路 参考答案',answerKeyOnly:true})
  assert.match(multiAnsPrompt,/4 位年份/)

  // 4. `detectLocalExamPapers` filters out template/cover bookmarks while preserving exact page boundaries
  const nanjuanDoc={
    ext:'pdf',
    pages:Array.from({length:19},(_,i)=>({text:`第 ${i+1} 页正文`})),
    toc:[
      {title:'2019南卷汇模板',level:1,start:0},
      {title:'2012大物上期末试题（含答案）',level:1,start:2},
      {title:'2011大物上期末试题（含答案）',level:1,start:8},
      {title:'2019南卷汇模板',level:1,start:18}
    ]
  }
  const njSplit=L.detectLocalExamPapers(nanjuanDoc)
  assert.equal(njSplit.length,2,'南卷汇首尾模板书签不得作为试卷收入拆分列表')
  assert.deepEqual(njSplit.map(p=>[p.title,p.start,p.end]),[
    ['2012大物上期末试题（含答案）',2,7],
    ['2011大物上期末试题（含答案）',8,17]
  ],'剔除尾页模板书签后，前一份试卷仍应精确止于模板页之前')

  // 5. `guessDocType` classifies `复习纲要` as `老师重点`, and `stripStrayLectureAnnotations` cleans `$o$[1]` / `**加粗**[1]` / `[第27页](#ref-27)[1]`
  assert.equal(L.guessDocType('2022级电路电子学复习纲要.pdf','pdf',[{text:'复习要点'}]).type,'老师重点')
  const cleanedLec=L.stripStrayLectureAnnotations('对单轴晶体，$o$[1]光与**惠更斯作图**[2]见[第27页](#ref-27)[3]，保留代码 `arr[0]` 与 `dp[1]`。')
  assert.doesNotMatch(cleanedLec.replace(/`[^`]*`/g,''),/\[1\]|\[2\]|\[3\]/)
  assert.match(cleanedLec,/\$o\$光/)
  assert.match(cleanedLec,/\[第27页\]\(#ref-27\)/)
  assert.match(cleanedLec,/`arr\[0\]`.*`dp\[1\]`/)

  // 6. Encrypted OLE Office buffer fast detection (`isEncryptedOfficeBuffer` + `office` parser)
  const {isEncryptedOfficeBuffer}=require('../office-convert.js')
  const fakeEncPpt=Buffer.concat([
    Buffer.from([0xD0,0xCF,0x11,0xE0,0xA1,0xB1,0x1A,0xE1]),
    Buffer.alloc(64),
    Buffer.from('EncryptedSummary','utf16le')
  ])
  assert.equal(isEncryptedOfficeBuffer(fakeEncPpt),true,'含 EncryptedSummary 流的加密 OLE PPT 必须被秒级识别')
  const plainBuf=Buffer.from('not an ole file at all, plain markdown content')
  assert.equal(isEncryptedOfficeBuffer(plainBuf),false)
})

test('v8.1: 六门新课压测回归（往年题/考试大纲/第X课分类、无答案卷防误标官方、季节词试卷配对、同章小数子组折叠、第[7]张保护与孤立$$防吃正文）',()=>{
  // 1. `guessDocType` accuracy on diverse real filenames
  assert.equal(L.guessDocType('人工智能导论往年题.pdf','pdf',[{text:'2021期末'}]).type,'往年题')
  assert.equal(L.guessDocType('程序设计往年考题.pdf','pdf',[{text:'2015考试'}]).type,'往年题')
  assert.equal(L.guessDocType('考试回忆.md','md',[{text:'简述A*算法'}]).type,'往年题')
  assert.equal(L.guessDocType('《毛概论》考试大纲(2015修订).doc','doc',[{text:'考核要求与重点'}]).type,'老师重点')
  assert.equal(L.guessDocType('数据结构第20课讲义及考试答疑安排 .pdf','pdf',[{text:'第20课 排序总结'}]).type,'课件')

  // 2. `NO_ANSWER_DOC_RE`: `毛概2017回忆版试题_无答案_.pdf` MUST NOT be treated as official solution doc!
  const noAnsDoc={id:'mg17',name:'毛概2017回忆版试题_无答案_.pdf',ext:'pdf',pages:[{text:'一、简答题\n1. 简述新民主主义革命总路线。'}]}
  assert.equal(L.isStandaloneAnswerKeyDoc(noAnsDoc),false,'带「无答案」字样的试卷绝不可判为答案卷')
  const parsedNoAns=L.parseCuratedBankExtract(
    '<<<Q\nsec: S1\ntag: 2017·一、1\npage: 1\nkind: 简答\nq: 简述新民主主义革命总路线。\na: 无产阶级领导的，人民大众的，反对帝国主义、封建主义和官僚资本主义的革命。\nwhy: 教材第二章核心考点。\nQ>>>',
    noAnsDoc,[{id:'s1',title:'新民主主义革命'}],'exam'
  )
  assert.equal(parsedNoAns.items.length,1)
  assert.equal(parsedNoAns.items[0].answerSource,'ai','含「无答案」的回忆版试卷必须将模型补写答案标为 ai，严禁标为 official')

  // 3. Season-token pairing: `程序设计基础试题2013A唐.doc` <-> `程序设计基础答案与评分标准2013秋A唐.doc`
  const cStem={
    id:'c13-1',category:'exam',sectionId:'s1',tag:'2013·一、1',kind:'单选',
    prompt:'下列 C 语言标识符中合法的是？',options:['2a','_sum','int','a-b'],
    answer:'int',answerSource:'ai',why:'AI 猜测',docId:'doc_c13q',docName:'程序设计基础试题2013A唐.doc',ref:{doc:'doc_c13q',i:0}
  }
  const cAnsDoc={id:'doc_c13a',name:'程序设计基础答案与评分标准2013秋A唐.doc',ext:'doc',pages:[{text:'一、1. B'}]}
  const cAns=L.parseCuratedBankExtract(
    '<<<Q\nsec: S1\ntag: 2013·一、1\npage: 1\nkind: 单选\nq: 一、1 答案\na: B\nwhy: 标识符只能以字母或下划线开头。\nQ>>>',
    cAnsDoc,[{id:'s1',title:'C语言基础'}],'exam'
  )
  const pairedC=L.dedupeCuratedBankItems([cStem,...cAns.items])
  assert.equal(pairedC.length,1,'一侧带季节词「秋」而另一侧省略时应精准配对并消除独立答案卡')
  assert.equal(pairedC[0].answer,'_sum')
  assert.equal(pairedC[0].answerSource,'official')
  // Conflicting same-year spring vs autumn papers MUST NOT cross-pair!
  const springAutumn=L.dedupeCuratedBankItems([
    {id:'sa1',category:'exam',sectionId:'s1',tag:'2022·1',kind:'单选',prompt:'春季卷第1题：求指针大小？',options:['4','8','2','1'],answer:'4',answerSource:'ai',why:'AI',docId:'sp',docName:'程序设计2022春A卷.doc',ref:{doc:'sp',i:0}},
    {id:'sa2',category:'exam',sectionId:'s1',tag:'2022·1',kind:'单选',prompt:'秋季卷第1题：求结构体对齐？',options:['4','8','12','16'],answer:'8',answerSource:'ai',why:'AI',docId:'au',docName:'程序设计2022秋A卷.doc',ref:{doc:'au',i:0}},
    {id:'sa3',category:'exam',sectionId:'s1',tag:'2022·1',kind:'单选',prompt:'答案',options:[],answer:'B',answerSource:'official',why:'官方',fromAnswerKey:true,docId:'au_ans',docName:'程序设计2022秋A卷答案.doc',ref:{doc:'au_ans',i:0}}
  ])
  assert.equal(springAutumn.length,2,'同年并存春/秋两卷时不得互相串配')
  assert.equal(springAutumn.find(x=>x.id==='sa1').answerSource,'ai')
  assert.equal(springAutumn.find(x=>x.id==='sa2').answerSource,'official')

  // 4. `groupSectionsByChapter`: sub-section decimal groups (`4.7`, `4.8`, `4.9`) from same doc fold into `第四章`
  const aiSecs=[
    {id:'s0',doc:'ch1',group:'第一章 绪论',title:'人工智能发展简史',start:0,end:10},
    {id:'s1',doc:'ch4',group:'第四章 机器学习基础',title:'线性回归',start:0,end:10},
    {id:'s2',doc:'ch4',group:'第四章 机器学习基础',title:'决策树',start:11,end:20},
    {id:'s3',doc:'ch4',group:'4.7 聚类',title:'K-Means 聚类',start:21,end:30},
    {id:'s4',doc:'ch4',group:'4.8 降维',title:'主成分分析 PCA',start:31,end:40},
    {id:'s5',doc:'ch4',group:'4.9 特征选择',title:'过滤式与包裹式选择',start:41,end:50}
  ]
  const aiGrouped=L.groupSectionsByChapter(aiSecs)
  assert.equal(aiGrouped.grouped,true)
  assert.equal(aiGrouped.groups.length,2,'同文档的 4.7/4.8/4.9 小数子组应自动折回「第四章 机器学习基础」')
  assert.equal(aiGrouped.groups[1].items.length,5)

  // 5. `stripStrayLectureAnnotations` preserves `第[7]张` -> `第7张`, `[20]–[26]` -> `P20–P26`, and `，[20] 给出 / 在 [26] 处` -> `P20 / P26`
  const fixedSlideNum=L.stripStrayLectureAnnotations('详见第[7]张课件与资料块 [12] 的对比说明，资料 **[20]–[26]** 中，[20] 给出结构，[26] 只是提纲页，再在 [26] 处总结。')
  assert.match(fixedSlideNum,/第7张课件/)
  assert.match(fixedSlideNum,/资料块 12/)
  assert.match(fixedSlideNum,/\*\*P20–P26\*\*/)
  assert.match(fixedSlideNum,/，P20 给出结构，P26 只是提纲页/)
  assert.match(fixedSlideNum,/在 P26 处总结/)
  assert.doesNotMatch(fixedSlideNum,/第张课件|–\[\d+\]|，\s+给出|在\s+处/)

  // 5b. CET `·答案与解析` bookmark sub-paper is recognized as standalone answer key & pairs with same-set question paper
  assert.equal(L.isStandaloneAnswerKeyDoc({name:'2024 年 6 月大学英语六级真题（一）·答案与解析',pages:[{text:'26. A'}]}),true)
  assert.equal(L.paperPairKey('2024 年 6 月大学英语六级真题（一）'),L.paperPairKey('2024 年 6 月大学英语六级真题（一）·答案与解析'))

  // 5c. `parseQuizDetailed` strips trailing inline `// ...` C++ comments on `a:` to match the exact option
  const cppCommentQuiz='<<<Q\nkind: 单选\nq: 下列语句中输出结果与其余三项不同的是？\nopt: cout << "abc\\tde";¦cout << "abc\\\\tde";¦cout << "abc" << \'\\t\' << "de";¦cout << "abc" << "\\tde";\na: cout << "abc\\\\tde";  // 实际显示内容为 abc\\tde\nwhy: 双反斜杠输出字面反斜杠。\nsrc: 1\nQ>>>'
  const parsedCpp=L.parseQuizDetailed(cppCommentQuiz,[{doc:'d1',i:0}])
  assert.equal(parsedCpp.skipped.length,0,'单选答案尾部附带 C++ 行内注释时仍应精确匹配选项')
  assert.equal(parsedCpp.items.length,1)
  assert.equal(parsedCpp.items[0].answer,'cout << "abc\\\\tde";')

  // 6. `validateLectureOutput`: lone orphan `$$` line inside finished prose is stripped instead of appending `\n$$` at EOF!
  const orphanLatex='## 一、矩阵乘法与性质\n\n'+'矩阵乘法满足结合律与分配律，但不满足交换律，推导过程中必须严格区分左乘与右乘。'.repeat(10)+'\n$$\n因此**矩阵乘法一般不满足交换律**，务必注意左乘与右乘的顺序差异，并在求解矩阵方程时检查可逆条件。总结完毕。'
  const valLatex=L.validateLectureOutput(orphanLatex,{title:'矩阵运算'})
  assert.equal(valLatex.ok,true)
  assert.equal(valLatex.truncated,false,'已收尾正文中的孤立单行 $$ 不应触发截断重跑')
  assert.doesNotMatch(valLatex.cleaned,/\$\$/,'修复孤立 $$ 时应移除孤立定界符，绝不能在文末盲补 $$ 导致中间 **加粗** 全被吞成公式')
  assert.match(valLatex.cleaned,/\*\*矩阵乘法一般不满足交换律\*\*/)
})

test('v8.2: 轻量 AI 资料分拣（docTriage）、零正则 AI 答案配对与数字多卷快速文本拆分',()=>{
  const docs=[
    {id:'d1',name:'ch01_intro.pptx',ext:'pdf',origExt:'pptx',type:'课件',pages:[{text:'第一章 绪论与化学热力学'}]},
    {id:'d2',name:'老张期末卷子.doc',ext:'pdf',origExt:'doc',type:'讲义',pages:[{text:'2021年期末考试 一、选择题 1. 下列热力学函数属于状态函数的是？'}]},
    {id:'d3',name:'老师给的解答.doc',ext:'pdf',origExt:'doc',type:'讲义',pages:[{text:'一、1. B  2. D  二、1. ΔG = ΔH - TΔS'}]}
  ]
  const tp=L.docTriagePrompt('大学化学',docs)
  assert.match(tp,/D1｜《ch01_intro\.pptx》/)
  assert.match(tp,/D3｜《老师给的解答\.doc》/)
  const tri=L.parseDocTriage('D1｜课件｜否｜无\nD2｜往年题｜否｜无\nD3｜往年题｜是｜D2',docs)
  assert.equal(tri.length,3)
  assert.equal(tri[1].type,'往年题')
  assert.equal(tri[1].isAnswerKey,false)
  assert.equal(tri[2].type,'往年题')
  assert.equal(tri[2].isAnswerKey,true)
  assert.equal(tri[2].pairDocId,'d2')

  // AI direct pairing works even when filenames share ZERO tokens (`老张期末卷子.doc` <-> `老师给的解答.doc`)!
  const stemItem={id:'st1',category:'exam',sectionId:'s1',tag:'一、1',kind:'单选',prompt:'下列热力学函数属于状态函数的是？',options:['功','热','焓','过程量'],answer:'功',answerSource:'ai',why:'AI',docId:'d2',docName:'老张期末卷子.doc',ref:{doc:'d2',i:0}}
  const ansDoc={id:'d3',name:'老师给的解答.doc',aiAnswerKey:true,aiAnswerPairDocId:'d2',pages:[{text:'一、1. C'}]}
  assert.equal(L.isStandaloneAnswerKeyDoc(ansDoc),true)
  const parsedAns=L.parseCuratedBankExtract('<<<Q\nsec: S1\ntag: 一、1\npage: 1\nkind: 单选\nq: 一、1 答案\na: C\nwhy: 焓 H 是状态函数。\nQ>>>',ansDoc,[{id:'s1',title:'热力学'}],'exam')
  assert.equal(parsedAns.items[0].aiAnswerPairDocId,'d2')
  const paired=L.dedupeCuratedBankItems([stemItem,...parsedAns.items])
  assert.equal(paired.length,1,'AI 语义配对后即使文件名毫无共同词也应精准合并并清零答案卡')
  assert.equal(paired[0].answer,'焓')
  assert.equal(paired[0].answerSource,'official')

  // Digital text-only exam split keeps 14-page digital exam papers enabled (unlike scanned 10p cap!)
  const splitPrompt=L.examTextSplitPrompt('复变函数真题合集.pdf',Array.from({length:28},(_,i)=>({text:i===0?'2022期末试卷 一、计算题':i===14?'2023期末试卷 一、计算题':`第${i+1}页正文`})))
  assert.match(splitPrompt,/\[P1\].*2022期末试卷/)
  const digitalSplit=L.parseExamSplitPlan('1-14｜试卷｜2022期末试卷\n15-28｜试卷｜2023期末试卷',28,{isScan:false})
  assert.equal(digitalSplit.length,2)
  assert.equal(digitalSplit[0].enabled,true,'电子版 14 页单年试卷应默认启用，不被扫描件 10 页阈值误禁')
  assert.equal(digitalSplit[1].enabled,true)

  // v8.2.1 Robustness: CNKI repeated-footer-only PDF is detected as scanned, tiny side-note never steals spine from textbook,
  // multi-answer `kind: 选择` auto-upgrades to `多选`, and corrupted Office ZIP yields clear Chinese error!
  const cnkiDoc={
    id:'cnki',name:'关于Dirichlet积分的十种计算方法.pdf',ext:'pdf',type:'讲义',
    pages:Array.from({length:6},()=>({text:'© 1995-2004 Tsinghua Tongfang Optical Disc Co., Ltd. All rights reserved.'}))
  }
  assert.equal(L.isScannedOrPhotoDoc(cnkiDoc).isScanDoc,true,'仅含每页相同版权页脚的扫描文献（如知网 PDF）应识别为扫描件而非纯文字')
  const pickedSpine=L.pickSharedOutlineDocs([
    cnkiDoc,
    {id:'tb',name:'stein复分析.pdf',ext:'pdf',type:'课本',pages:Array.from({length:120},(_,i)=>({text:`Chapter ${i+1} Holomorphic functions and Cauchy theorem.`}))}
  ])
  assert.deepEqual(pickedSpine.spine.map(d=>d.id),['tb'],'6 页扫描/短侧记讲义不得抢占 120 页教材成为整门课唯一主干')

  const multiChoiceSelect='<<<Q\nkind: 选择\nq: 等截面直杆受轴向力作用，下列关于轴力图的说法正确的是？\nopt: AB段受压¦BC段受拉¦CD段受拉¦突变处有集中轴向外力\na: AB段受压¦突变处有集中轴向外力\nwhy: 轴力正负决定拉压，集中力引起突变。\nsrc: 1\nQ>>>'
  const parsedMultiSel=L.parseQuizDetailed(multiChoiceSelect,[{doc:'d1',i:0}])
  assert.equal(parsedMultiSel.skipped.length,0,'kind: 选择 含多选答案时应自动升级为多选而非丢弃')
  assert.equal(parsedMultiSel.items[0].kind,'多选')

  assert.throws(()=>L.office(new Uint8Array([0x50,0x4B,0x03,0x04,0,0,0,0]),'pptx'),/压缩结构已损坏|重新下载/,'损坏的 Office 压缩包应给出清晰中文报错而非英文 invalid distance')
})

test('v8.3: 化学 mhchem 渲染、缺章讲义并入主干、分拣防巨型题库入真题与 [#ref-N] 清洗',async()=>{
  // 1. Partial slides (Ch3 & Ch6) automatically co-include missing-chapter handouts (Ch5 & Ch7) without duplicating Ch3,
  //    even when body pages cross-reference other chapters (e.g. Ch3 slide mentions 第七章, Ch7 handout mentions 第三章)
  const mpDocs=[
    {id:'p3',name:'数学物理方程--- 3 Bessel 函数X.PPT',ext:'pdf',type:'课件',pages:[{text:'第3章 Bessel 函数'},{text:'p2'},{text:'p3'},{text:'与第七章勒让德多项式对照'}]},
    {id:'p6',name:'数学物理方程--- 6 特征线法.PPT',ext:'pdf',type:'课件',pages:[{text:'第6章 特征线法'}]},
    {id:'h3',name:'第三章分离变量法2.doc',ext:'pdf',type:'讲义',pages:[{text:'第三章 分离变量法'}]},
    {id:'h5',name:'第五章格林函数法.doc',ext:'pdf',type:'讲义',pages:[{text:'第五章 格林函数法'}]},
    {id:'h7',name:'第七章勒让德多项式.doc',ext:'pdf',type:'讲义',pages:[{text:'第七章 勒让德多项式'},{text:'p2'},{text:'p3'},{text:'参见第三章级数解法'}]}
  ]
  const mpPicked=L.pickSharedOutlineDocs(mpDocs)
  assert.deepEqual(mpPicked.spine.map(d=>d.id),['p3','h5','p6','h7'],'部分章节只有课件而另几章只有讲义时，缺失章讲义应按章序自动并入主干')

  // 2. `docTriagePrompt` clearly distinguishes giant practice banks (-> 作业) & single-chapter handouts (!-> 课本)
  const triP=L.docTriagePrompt('军事理论',[{id:'b1',name:'军事理论复习题库.docx',type:'作业',pages:Array.from({length:98},()=>({text:'选择题'}))}])
  assert.match(triP,/复习题库/)
  assert.match(triP,/单个章节的讲授文档/)

  // 3. `stripStrayLectureAnnotations` rewrites literal `[#ref-17](#ref-17)` -> `[第17页](#ref-17)` and strips `（D3 第 4 页｜辅材 ）`
  const cleaned=L.stripStrayLectureAnnotations('## 第 1 章 国际战略格局（D3 第 4 页｜辅材 ）\n先定运动：[#ref-17](#ref-17)')
  assert.doesNotMatch(cleaned,/D3 第 4 页/)
  assert.match(cleaned,/\[第17页\]\(#ref-17\)/)

  // 4. KaTeX mhchem extension renders chemical equations `\ce{H2O}` / `\ce{H2SO4 + 2NaOH -> Na2SO4 + 2H2O}`, and wrapBareLatex wraps bare `\ce{...}`
  const {wrapBareLatex}=await import('../math.mjs')
  assert.match(wrapBareLatex('中和：\\ce{H2SO4 + 2NaOH -> Na2SO4 + 2H2O}'),/\\\(\\ce\{H2SO4 \+ 2NaOH -> Na2SO4 \+ 2H2O\}\\\)/)
  const {default:katex}=await import('katex')
  await import('katex/contrib/mhchem')
  const chemHtml=katex.renderToString('\\ce{H2SO4 + 2NaOH -> Na2SO4 + 2H2O}',{throwOnError:true})
  assert.match(chemHtml,/Na/)
  assert.match(chemHtml,/SO/)
})

test('v8.4: 小助手/知识点不重复并入分章主干、混用全半角管道大纲拆列、提示词去内部术语与带空格粗体容错',async()=>{
  // 1. Chapter handouts + review booklets (小助手/知识点): chapter handouts form spine, review booklets stay companions!
  const calcDocs=[
    {id:'c5',name:'第五章 多元函数微分学及其应用.pdf',ext:'pdf',type:'讲义',pages:Array.from({length:27},(_,i)=>({text:'第五章 p'+(i+1)}))},
    {id:'c6',name:'第六章多元函数积分学及其应用.pdf',ext:'pdf',type:'讲义',pages:Array.from({length:40},(_,i)=>({text:'第六章 p'+(i+1)}))},
    {id:'c7',name:'第七章 无穷级数.pdf',ext:'pdf',type:'讲义',pages:Array.from({length:33},(_,i)=>({text:'第七章 p'+(i+1)}))},
    {id:'h1',name:'2020高数下期末小助手.pdf',ext:'pdf',type:'讲义',pages:Array.from({length:81},(_,i)=>({text:'小助手 p'+(i+1)}))},
    {id:'h2',name:'高数（下）知识点.pdf',ext:'pdf',type:'讲义',pages:Array.from({length:44},(_,i)=>({text:'知识点 p'+(i+1)}))}
  ]
  const calcPicked=L.pickSharedOutlineDocs(calcDocs)
  assert.deepEqual(calcPicked.spine.map(d=>d.id),['c5','c6','c7'],'已有分章讲义时，期末小助手与知识点梳理不得重复并入主干')

  // 2. Slides + 162p 小助手 (even if AI triaged as 讲义): must NOT pull giant review booklet into slide spine
  const acDocs=[
    {id:'s1',name:'1 绪论.ppt',ext:'pdf',type:'课件',pages:[{text:'第一章 绪论'}]},
    {id:'s2',name:'2 数学模型.ppt',ext:'pdf',type:'课件',pages:[{text:'第二章 数学模型'}]},
    {id:'big',name:'自动控制原理小助手 (1).pdf',ext:'pdf',type:'讲义',pages:Array.from({length:162},()=>({text:'第七章 综合'}))}
  ]
  const acPicked=L.pickSharedOutlineDocs(acDocs)
  assert.deepEqual(acPicked.spine.map(d=>d.id),['s1','s2'],'百页小助手不得误作为缺失章讲义并入课件主干')

  // 3. Review-booklet-only course (no chapter slides/handouts) STILL falls back gracefully to anyHandouts!
  const milOnly=[
    {id:'m1',name:'军事理论期末知识梳理.pdf',ext:'pdf',type:'讲义',pages:[{text:'国防概述'}]}
  ]
  assert.deepEqual(L.pickSharedOutlineDocs(milOnly).spine.map(d=>d.id),['m1'],'仅有知识梳理小助手的课程仍可正常作为主干')

  // 4. Mixed full-width `｜` and half-width `|` outline row splits title & goal cleanly while preserving $|x|$
  const {parsePlan}=await import('../material.mjs')
  const plan=parsePlan('1｜绝对值函数 $|x|$ 性质｜掌握绝对值\n20 ｜ 超前校正的影响、限制与设计例题|通过例题理解校正前后性能对比',30)
  assert.equal(plan[0].title,'绝对值函数 $|x|$ 性质')
  assert.equal(plan[1].title,'超前校正的影响、限制与设计例题')
  assert.equal(plan[1].goal,'通过例题理解校正前后性能对比')

  // 5. Internal caching jargon `固定公共前缀` no longer appears in course prompt header
  const prefix=L.buildCanonicalStudyPrefix({docs:calcDocs.slice(0,1)}).text
  assert.doesNotMatch(prefix,/固定公共前缀/)

  // 6. Opening `** ` with a stray single space renders as <strong> instead of raw `**`
  const {renderMarkdownHtml}=await import('../renderer.mjs')
  const {html}=renderMarkdownHtml('常见考法。\n\n** 二重极限、路径法与连续性** 定义如下。')
  assert.match(html,/<strong>二重极限、路径法与连续性<\/strong>/)
  assert.doesNotMatch(html,/\*\*/)
})

test('v8.5: 电子 PPTX 含模板背景图防误判扫描排除、单本 PDF 书签自动分章与单章课件防误拆',async()=>{
  // 1. Converted .pptx slide deck with 64% genuine digital text pages (even if p.scan fired on template backgrounds) MUST stay digital!
  const dpPages=[
    ...Array.from({length:67},(_,i)=>({text:`动态规划状态转移 第${i+1}页`,scan:true})),
    ...Array.from({length:37},()=>({text:'',scan:true}))
  ]
  const dpDoc={name:'DP.pptx',ext:'pdf',origExt:'pptx',type:'课件',pages:dpPages}
  assert.equal(L.isScannedOrPhotoDoc(dpDoc).isScanDoc,false,'67/104 页真实电子文字的 PPTX 课件绝不可误判为扫描件排除')
  assert.equal(L.computeDefaultScanPolicy(dpDoc,[dpDoc]),'digital')

  // 2. Photo-only .docx (0% digital text) and CNKI repeated-footer scan (<25% unique text) MUST STILL be detected as scan!
  const photoDocx={name:'传热学往年题目.docx',ext:'pdf',origExt:'docx',type:'往年题',pages:Array.from({length:18},()=>({text:'',scan:true}))}
  assert.equal(L.isScannedOrPhotoDoc(photoDocx).isScanDoc,true,'0 文字纯图 docx 仍应识别为扫描件')
  const cnkiScan={name:'复变函数文献.pdf',ext:'pdf',type:'讲义',pages:Array.from({length:10},()=>({text:'©1994-2024 China Academic Journal Electronic Publishing House.',scan:true}))}
  assert.equal(L.isScannedOrPhotoDoc(cnkiScan).isScanDoc,true,'仅含每页重复版权页脚的扫描文献仍应识别为扫描件')

  // 3. Multi-chapter single-PDF review guide uses native `doc.toc` bookmarks to group sections into collapsible chapters
  const {inferSectionGroups}=await import('../material.mjs')
  const commPages=Array.from({length:100},(_,i)=>({text:'page '+(i+1)}))
  const commToc=[
    {title:'一 绪论',level:1,start:5},
    {title:'二 传输线理论',level:1,start:14},
    {title:'三，史密斯圆图',level:1,start:28},
    {title:'四，网络理论',level:1,start:39}
  ]
  const commSecs=[
    {start:0,end:13,title:'射频系统导论'},
    {start:14,end:27,title:'传输线方程'},
    {start:28,end:38,title:'史密斯圆图阻抗变换'},
    {start:39,end:55,title:'S参数定义与转换'}
  ]
  const grouped=inferSectionGroups(commPages,commSecs,'通信电子线路复习资料.pdf',commToc)
  assert.deepEqual(grouped.map(s=>s.group),['一 绪论','二 传输线理论','三，史密斯圆图','四，网络理论'])

  // 4. Single-chapter slide file (e.g. `第一章 ...pdf`) MUST NOT be split into multiple chapters by its own sub-bookmarks
  const singleCh=inferSectionGroups(commPages.slice(0,30),[{start:0,end:14,title:'A'},{start:15,end:29,title:'B'}],'第一章 流体及其主要物理性质 -64学时.pdf',[{title:'导论',level:1,start:0},{title:'粘性',level:1,start:15}])
  assert.equal(singleCh.every(s=>!s.group),true,'单章课件不应被自身子书签拆成多个章节')
})

test('v8.6: 网盘txt防抢占主干、单专题PPT自动并入全书讲义、讲座PPT分类、首尾无组防合桶与D1#P2清洗',async()=>{
  // 1. Tiny 1-page .txt Netdisk link file named "*课件.txt" is NOT classified as 课件 and NEVER hijacks spine
  const txtGuess=L.guessDocType('西交商务英语课件.txt','txt',[{text:'链接：https://pan.baidu.com/s/xxx 提取码：abcd'}])
  assert.notEqual(txtGuess.type,'课件','网盘链接 .txt 不得判为课件')
  const engDocs=[
    {id:'t1',name:'西交商务英语课件.txt',ext:'txt',type:'课件',pages:[{text:'链接：https://pan.baidu.com'}]},
    {id:'e1',name:'B级期末考试试题样本.doc',ext:'pdf',type:'往年题',pages:Array.from({length:5},()=>({text:'Part I'}))}
  ]
  assert.deepEqual(L.pickSharedOutlineDocs(engDocs).spine.map(d=>d.id),['e1'],'≤3页微缩课件不得抢占整课主干')

  // 2. Lecture .pptx with 期中/期末讲座 stays 课件, and single-topic .pptx co-includes 148p full DSP guide
  assert.equal(L.guessDocType('高数上册期中讲座（极限计算）202011.pptx','pptx',[{text:'极限'}]).type,'课件')
  const dspDocs=[
    {id:'p1',name:'28 FFT and NTT(ZKX版).pptx',ext:'pdf',origExt:'pptx',type:'课件',pages:Array.from({length:60},(_,i)=>({text:'FFT p'+(i+1)}))},
    {id:'g1',name:'DSP复习资料正式版.pdf',ext:'pdf',type:'讲义',pages:Array.from({length:148},(_,i)=>({text:'DSP p'+(i+1)}))}
  ]
  const dspPicked=L.pickSharedOutlineDocs(dspDocs)
  assert.equal(dspPicked.spine.some(d=>d.id==='g1')&&dspPicked.spine.some(d=>d.id==='p1'),true,'仅有单专题PPT时应自动并入百页全书复习资料')

  // 3. Standalone mock-exam answer key `...模拟题答案及解析...` detected cleanly
  assert.equal(L.isStandaloneAnswerKeyDoc({name:'高数上期中模拟题答案及解析 文治学辅与发展中心.pdf',pages:[{text:'一、1. A'}]}),true)

  // 4. inferSectionGroups separates ungrouped leading intro & trailing exercises instead of colliding into top `其他章节`
  const {inferSectionGroups}=await import('../material.mjs')
  const microSecs=[
    {start:0,end:4,title:'课程说明与知识框架'},
    {start:5,end:20,group:'第一章 基础',title:'数制与编码'},
    {start:21,end:50,group:'第二章 指令',title:'8086寻址'},
    {start:93,end:101,title:'课程综合练习与参考答案'}
  ]
  const fixedMicro=inferSectionGroups(Array.from({length:102},()=>({text:'p'})),microSecs,'微机原理复习资料.pdf')
  assert.notEqual(fixedMicro[0].group,fixedMicro[3].group,'首节导览与尾节综合练习不得混进同一个分组')
  assert.equal(fixedMicro[0].group,'课程导览与概览')
  assert.equal(fixedMicro[3].group,'综合练习与附录')

  // 5. Internal prompt tag `D1#P2` rewritten cleanly to `第2页`
  assert.equal(L.stripStrayLectureAnnotations('直奔课程范围：D1#P2 前言与 D1#P3 考试题型'),'直奔课程范围：第2页 前言与 第3页 考试题型')
})

test('v8.7: 单文件多页导览防乱序(LIS单调章链)+页中章标题、EPUB行内公式alt/折行/插图与D22 P53/箭头页码清洗',async()=>{
  // 1. Multi-page overview (P1-P4 mentioning 第六章/第八章) MUST NOT teleport Ch6/Ch8 ahead of Ch2-Ch5,
  //    and mid-page chapter headings (past char 260) must be recognized cleanly in monotonic order!
  const {inferSectionGroups}=await import('../material.mjs')
  const pad='会计分录与确认计量示例说明文字。'.repeat(24) // >360 chars
  const pages=Array.from({length:37},(_,i)=>({text:`第${i+1}页常规内容。${pad}`}))
  pages[0]={text:'复习思路：\n第二章 存货\n第三章 应收及预付账款\n第四章 固定资产\n第五章 无形资产及投资性房地产'}
  pages[1]={text:`${pad}\n第六章 投资（一）`}
  pages[2]={text:`${pad}\n第七章 投资（二）`}
  pages[3]={text:`${pad}\n第八章 流动负债\n第九章 非流动负债`}
  pages[4]={text:`第二章 存货\n${pad}\n第十章 所有者权益\n第十一章 收入、费用和利润\n第十二章 现金流量表`}
  pages[7]={text:`第三章 应收及预付账款\n${pad}`}
  pages[8]={text:`第四章 固定资产\n${pad}`}
  pages[10]={text:`第五章 无形资产及投资性房地产\n${pad}`}
  pages[13]={text:`${pad}\n第六章 投资（一）\n${pad}`}
  pages[19]={text:`${pad}\n第七章 投资（二）\n${pad}`}
  pages[22]={text:`${pad}\n第八章 流动负债（不考分录题）\n${pad}`}
  pages[23]={text:`${pad}\n第九章 非流动负债\n${pad}`}
  pages[28]={text:`${pad}\n第十一章 所有者权益\n${pad}`}
  pages[31]={text:`${pad}\n第十一章 收入、费用和利润\n${pad}`}
  pages[34]={text:`第十二章 财务报表\n${pad}`}

  const secs=[
    {start:0,end:1,title:'复习范围与导览'},
    {start:4,end:6,title:'存货的取得与计量'},
    {start:7,end:7,title:'应收及预付账款'},
    {start:8,end:9,title:'固定资产'},
    {start:10,end:12,title:'无形资产与投资性房地产'},
    {start:13,end:18,title:'金融资产与债权投资'},
    {start:19,end:21,title:'长期股权投资'},
    {start:22,end:22,title:'流动负债'},
    {start:23,end:27,title:'长期借款与应付债券'},
    {start:28,end:30,title:'所有者权益'},
    {start:31,end:33,title:'收入与利润'},
    {start:34,end:36,title:'财务报表'}
  ]
  const grouped=inferSectionGroups(pages,secs,'中财重点.pdf')
  assert.equal(grouped[0].group,'课程导览与概览','前置多页导览不得被错标为第六章或第二章')
  assert.equal(grouped[1].group,'第二章 存货')
  assert.equal(grouped[2].group,'第三章 应收及预付账款')
  assert.equal(grouped[5].group,'第六章 投资（一）','页中开启的第六章必须准确归组，不被前导提及抢占')
  assert.equal(grouped[6].group,'第七章 投资（二）')
  assert.equal(grouped[7].group,'第八章 流动负债（不考分录题）')
  assert.equal(grouped[8].group,'第九章 非流动负债')
  assert.equal(grouped[9].group,'第十一章 所有者权益')
  assert.equal(grouped[10].group,'第十一章 收入、费用和利润')
  assert.equal(grouped[11].group,'第十二章 财务报表')

  // 2. EPUB parser preserves inline math `<img alt="...">`, collapses hard HTML line wraps,
  //    emits block figures (`〔图F1〕`) right above captions, and converts HTML tables to Markdown!
  const {zipSync,strToU8}=await import('fflate')
  const prevDOMParser=globalThis.DOMParser
  // Tiny zero-dependency XML DOMParser shim for Node tests
  const makeMiniDom=(src)=>{
    const mkEl=(tag,attrs={},parent=null)=>({
      nodeType:1,localName:tag,tagName:tag,attributes:Object.entries(attrs).map(([name,value])=>({name,localName:name.split(':').pop(),value})),
      childNodes:[],parentNode:parent,
      getAttribute(k){const a=this.attributes.find(x=>x.name===k||x.localName===k);return a?a.value:null},
      get textContent(){return this.childNodes.map(c=>c.nodeType===3?c.nodeValue:c.textContent).join('')},
      getElementsByTagName(t){const out=[];const w=n=>{for(const c of n.childNodes)if(c.nodeType===1){if(t==='*'||c.localName===t)out.push(c);w(c)}};w(this);return out},
      getElementsByTagNameNS(_,t){return this.getElementsByTagName(t)},
      querySelectorAll(sel){const set=new Set(sel.split(',').map(s=>s.trim().toLowerCase()));const out=[];const w=n=>{for(const c of n.childNodes)if(c.nodeType===1){if(set.has(c.localName.toLowerCase()))out.push(c);w(c)}};w(this);return out},
      querySelector(sel){return this.querySelectorAll(sel)[0]||null}
    })
    const root=mkEl('#root'), stack=[root]
    const tok=/<\?[\s\S]*?\?>|<\/([a-zA-Z0-9:_-]+)\s*>|<([a-zA-Z0-9:_-]+)((?:\s+[a-zA-Z0-9:_-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g
    for(const m of src.matchAll(tok)){
      if(m[1]){stack.pop();continue}
      if(m[2]){
        const attrs={}
        for(const a of (m[3]||'').matchAll(/([a-zA-Z0-9:_-]+)="([^"]*)"/g))attrs[a[1]]=a[2]
        const el=mkEl(m[2],attrs,stack.at(-1))
        stack.at(-1).childNodes.push(el)
        if(!m[4])stack.push(el)
      }else if(m[5]){
        stack.at(-1).childNodes.push({nodeType:3,nodeValue:m[5],parentNode:stack.at(-1)})
      }
    }
    return root
  }
  globalThis.DOMParser=class{parseFromString(s){return makeMiniDom(s)}}
  try{
    const epubZip=zipSync({
      'OEBPS/content.opf':strToU8(`<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf"><manifest><item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/></spine></package>`),
      'OEBPS/ch1.xhtml':strToU8(`<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><body>
        <h2>Differentiation</h2>
        <p>Suppose we make <img alt="x" src="eq_x.svg" style="width:1.2ex;height:1.0ex;"/> to vary,\nby adding <img alt="d x" src="eq_dx.svg" style="width:2.4ex;height:1.5ex;"/>.</p>
        <div class="fig"><img alt="Right triangle figure" src="fig4.jpg"/><p>Fig. 4.</p></div>
        <table><tr><th>Function</th><th>Derivative</th></tr><tr><td><img alt="x^2" src="eq_x2.svg" style="width:2ex;height:1.4ex;"/></td><td>2x</td></tr></table>
      </body></html>`),
      'OEBPS/fig4.jpg':Uint8Array.from([0xFF,0xD8,0xFF,0xD9])
    })
    const epubPages=L.office(epubZip,'epub')
    assert.equal(epubPages.length>=1,true)
    const p0=epubPages[0]
    assert.match(p0.text,/Suppose we make x to vary, by adding d x\./,'行内数学 SVG 的 alt 必须保留在句中，且 HTML 源码硬折行应合并为空格')
    assert.match(p0.text,/\| Function \| Derivative \|/,'EPUB 表格应转为 Markdown 表格')
    assert.match(p0.text,/\| x\^2 \| 2x \|/)
    assert.deepEqual(p0.images,['OEBPS/fig4.jpg'],'块级配图保留且不把行内小图标 SVG 混入配图列表')
    assert.match(p0.markedText,/〔图F1〕[\s\S]*Fig\. 4\./,'块级配图锚点应紧贴 Fig. 4 图注上方')
  }finally{
    globalThis.DOMParser=prevDOMParser
  }

  // 3. Space-separated internal source tags `(D22 P53–P65)` / `(D2 第35–37页)` / `D2 第 14 页` stripped and arrow page ranges `[15]→[16]` preserved
  assert.equal(L.stripStrayLectureAnnotations('# 群体动画与人群仿真（D22 P53–P65）'),'# 群体动画与人群仿真')
  assert.equal(L.stripStrayLectureAnnotations('# 财务报表与现金流量表（D2 第35–37页）'),'# 财务报表与现金流量表')
  assert.equal(L.stripStrayLectureAnnotations('D2 第 14 页开头承接上一章末尾（D2 页首）'),'第 14 页开头承接上一章末尾')
  assert.equal(L.stripStrayLectureAnnotations('沿课件 [15]→[16] 的顺序推导'),'沿课件 P15→P16 的顺序推导')
})

test('v8.8: 显式大章防误拆、多章讲义防合并覆写、重复下载后缀清洗、多年合集拆卷补漏页与 [#P33] 清洗',async()=>{
  const {cleanChapterGroupTitle,applyCourseOrder}=await import('../material.mjs')

  // 1. Browser duplicate-download suffixes stripped cleanly while preserving meaningful Chinese parentheticals
  assert.equal(cleanChapterGroupTitle('第1讲 绪论(5).ppt'),'第1讲 绪论')
  assert.equal(cleanChapterGroupTitle('第8讲 完全竞争市场(3) (1).pptx'),'第8讲 完全竞争市场')
  assert.equal(cleanChapterGroupTitle('第11讲 要素市场2.ppt(1).pptx'),'第11讲 要素市场2')
  assert.equal(cleanChapterGroupTitle('第4-5讲 消费者理论（上下）(3).ppt'),'第4-5讲 消费者理论（上下）')

  // 2. Explicit numbered mega-chapters (e.g. AutoControl 第二章 6 decks / 26 secs & 第六章 7 decks / 26 secs)
  //    MUST NOT be shattered into individual filenames when the course already has >=3 chapters!
  const mkDeck=(name,secs)=>({doc:{id:name,name},plan:Array.from({length:secs},(_,i)=>({title:`${name}-s${i+1}`,start:i,end:i}))})
  const autoDecks=[
    mkDeck('C1-第一章概述.pdf',3),
    mkDeck('C2-方块图.pdf',4),mkDeck('C3-简化.pdf',4),mkDeck('C5-信号流图.pdf',5),mkDeck('C6-转换.pdf',4),mkDeck('C7-其他模型.pdf',4),mkDeck('C8-非线性.pdf',5),
    mkDeck('C9-时域.pdf',5),
    mkDeck('夏C6-第六章概述.pdf',3),mkDeck('夏C7-BODE1.pdf',4),mkDeck('夏C8-BODE2.pdf',4),mkDeck('夏C9-极坐标.pdf',5),mkDeck('夏C10-稳定性.pdf',5),mkDeck('夏C11-裕度.pdf',5)
  ]
  const orderTxt=[
    'D1｜第一章 概述',
    'D2｜第二章 数学建模','D3｜第二章 数学建模','D4｜第二章 数学建模','D5｜第二章 数学建模','D6｜第二章 数学建模','D7｜第二章 数学建模',
    'D8｜第三章 时域分析',
    'D9｜第六章 频域分析','D10｜第六章 频域分析','D11｜第六章 频域分析','D12｜第六章 频域分析','D13｜第六章 频域分析','D14｜第六章 频域分析'
  ].join('\n')
  const autoMerged=applyCourseOrder(orderTxt,autoDecks)
  const autoGroups=[...new Set(autoMerged.flatMap(e=>e.plan.map(s=>s.group)))]
  assert.deepEqual(autoGroups,['第一章 概述','第二章 数学建模','第三章 时域分析','第六章 频域分析'],'有显式章号的大章不得被拆散回裸文件名')

  // 3. Multi-chapter handout in a multi-doc course preserves its internal Ch10..Ch14 groups instead of being clobbered into one chapter
  const multiDocPlans=[
    {doc:{id:'d1',name:'动物分子生物学.pdf'},plan:[{title:'DNA结构',group:'第一章 DNA结构',start:0,end:3},{title:'复制',group:'第二章 DNA复制',start:4,end:8}]},
    {doc:{id:'d2',name:'分子生物学知识点整理.docx'},plan:[{title:'DNA合成',group:'第十章 DNA的生物合成',start:0,end:3},{title:'RNA转录',group:'第十一章 RNA转录',start:4,end:7},{title:'基因工程',group:'第十四章 基因重组',start:8,end:11}]}
  ]
  const bioMerged=applyCourseOrder('D1｜第一章 分子生物学\nD2｜第十章 DNA的生物合成',multiDocPlans)
  assert.deepEqual(bioMerged[1].plan.map(s=>s.group),['第十章 DNA的生物合成','第十一章 RNA转录','第十四章 基因重组'],'自带多章结构的讲义不得被强行压成单一章名')

  // 4. parseExamSplitPlan fills uncovered inter-paper gaps so ZERO exam pages are dropped
  const sparseSplit=[
    '2-2｜试卷｜1999年大题',
    '3-3｜试卷｜2000年试卷',
    '6-6｜试卷｜2002年试卷',
    '8-8｜试卷｜2003年试卷',
    '12-12｜试卷｜2004年试卷',
    '14-14｜试卷｜2005年试卷'
  ].join('\n')
  const splitPapers=L.parseExamSplitPlan(sparseSplit,14,{isScan:false})
  const covered=new Set()
  for(const p of splitPapers)for(let i=p.start;i<=p.end;i++)covered.add(i)
  assert.equal(covered.size,14,'多年真题合集拆卷后 14 页应 100% 连续覆盖，不得静默漏页')

  // 5. Literal `[#P33](#ref-33)` rewritten cleanly to `[第33页](#ref-33)`
  assert.equal(L.stripStrayLectureAnnotations('## 一、[#P33](#ref-33) 实验一：基因组 DNA'),'## 一、[第33页](#ref-33) 实验一：基因组 DNA')

  // 6. Bridge transient 401 self-healing: invalid new key fails fast (1 call), proven-valid key heals mid-session 401 blip!
  const {fetchWithRelayFallback}=await import('../codex-bridge.js')
  if(typeof fetchWithRelayFallback==='function'){
    let badCalls=0
    const badRes=await fetchWithRelayFallback({
      endpoint:'https://relay.example.test/v1/chat/completions',
      headers:{Authorization:'Bearer sk-invalid-brand-new'},
      payload:{model:'m',messages:[]},
      wireFormat:'chat',
      upstream:{base:'https://relay.example.test/v1',key:'sk-invalid-brand-new'},
      retryBaseMs:10,
      sendFetch:async()=>{badCalls++;return new Response('{"error":"bad key"}',{status:401})}
    })
    assert.equal(badRes.res.status,401)
    assert.equal(badCalls,1,'从未成功过的新无效密钥遇 401 必须立即失败不重试')

    let goodCalls=0
    const okUp={base:'https://relay.example.test/v1',key:'sk-proven-valid-key'}
    await fetchWithRelayFallback({
      endpoint:'https://relay.example.test/v1/chat/completions',
      headers:{Authorization:'Bearer sk-proven-valid-key'},
      payload:{model:'m',messages:[]},
      wireFormat:'chat',
      upstream:okUp,
      retryBaseMs:10,
      sendFetch:async()=>new Response('{"id":"ok"}',{status:200})
    })
    const healedRes=await fetchWithRelayFallback({
      endpoint:'https://relay.example.test/v1/chat/completions',
      headers:{Authorization:'Bearer sk-proven-valid-key'},
      payload:{model:'m',messages:[]},
      wireFormat:'chat',
      upstream:okUp,
      retryBaseMs:10,
      sendFetch:async()=>{
        goodCalls++
        if(goodCalls===1)return new Response('{"error":"transient 401"}',{status:401})
        return new Response('{"id":"healed"}',{status:200})
      }
    })
    assert.equal(healedRes.res.status,200,'已验证有效的密钥在中转站并发抖动偶发 401 时应自动退避自愈')
    assert.equal(goodCalls,2)
  }
})

test('v8.9: 短课件扫描件不误排除、纯扫公式表不挤掉数字考点讲义、exam_only水印标题与散页兜底及[ref-2]清洗',()=>{
  // 1. Short scanned/formula-image slide chapters (<=25p, e.g. 第一章.pdf 7p or 1.1.pptx 5p) stay auto_enabled
  //    even when digital handouts/slides already exist, while a 259p scanned textbook stays excluded!
  const logicDocs=[
    {id:'h1',name:'数理逻辑-考试必备.pdf',ext:'pdf',type:'讲义',pages:Array.from({length:15},(_,i)=>({text:'一阶谓词演算公理系统说明与例题 '.repeat(12)+i}))},
    {id:'c1',name:'第一章.pdf',ext:'pdf',type:'课件',pages:Array.from({length:7},()=>({text:'',scan:true}))},
    {id:'tb',name:'计算理论基础（第二版）.pdf',ext:'pdf',type:'课本',pages:Array.from({length:259},()=>({text:'',scan:true}))}
  ]
  assert.equal(L.computeDefaultScanPolicy(logicDocs[1],logicDocs),'auto_enabled','7页手写/扫描第一章课件不得被静默排除')
  assert.equal(L.computeDefaultScanPolicy(logicDocs[2],logicDocs),'excluded','259页整本扫描教材仍应默认排除')

  // 2. Scanned 3-page formula sheet `物理化学全公式表.pdf` MUST NOT shut out digital 9-page `考点.md`
  const phyDocs=[
    {id:'f1',name:'物理化学全公式表.pdf',ext:'pdf',type:'讲义',pages:Array.from({length:3},()=>({text:'',scan:true}))},
    {id:'k1',name:'考点.md',ext:'md',type:'讲义',pages:Array.from({length:9},(_,i)=>({text:'热力学第一定律与相平衡核心考点 '.repeat(10)+i}))}
  ]
  const phyPicked=L.pickSharedOutlineDocs(phyDocs)
  assert.equal(phyPicked.spine.some(d=>d.id==='k1'),true,'9页数字考点讲义不应被3页纯扫公式表挤出主干')

  // 3. exam_only mode replaces pure 2-5 letter watermark titles ("DSML") from concepts/goal and groups ungrouped tail pages cleanly
  const emDocs=[{id:'e1',name:'2015期末考试.pdf',pages:[{text:'p1'},{text:'p2'},{text:'p3'}]}]
  const emRaw=[
    'E1:1｜静电场 :: 高斯定律与边界条件｜掌握高斯定律｜高斯定律、边界条件｜E1:1',
    'E1:2｜波导与导行波 :: 矩形波导模式｜求截止频率｜矩形波导、TE10模｜E1:2',
    'E1:3｜DSML｜考查平面波极化与垂直入射｜平面波极化、垂直入射｜E1:3'
  ].join('\n')
  const emSecs=L.parseExamOnlyOutline(emRaw,emDocs)
  assert.equal(emSecs.length,3)
  assert.notEqual(emSecs[2].title,'DSML','4字母水印标题应自动替换为真实考点名')
  assert.equal(emSecs[2].group,'综合专题与补充考点','已有多个考点大模块时未分组考点应归入综合专题而非回退裸文件名')

  // 4. Bare `[ref-2](#ref-2)` rewritten cleanly to `[第2页](#ref-2)`
  assert.equal(L.stripStrayLectureAnnotations('图灵机动机 [ref-2](#ref-2) [ref-3](#ref-3)'),'图灵机动机 [第2页](#ref-2) [第3页](#ref-3)')
})

test('v9.0: 笔记主干与短章节手写笔记保活、exam_only滤纯答案卷、简答/名词解释归作业、看图复选框判断解析与占位链接/尾空格粗体清洗',async()=>{
  // 1. Short scanned chapter notes (GoodNotes chapter1_note..chapter10_note, 6-18p) & pure-note scanned course stay auto_enabled
  const biostatDocs=[
    {id:'s1',name:'chapter1.2 scientific experiments.pdf',ext:'pdf',type:'课件',pages:Array.from({length:9},()=>({text:'',scan:true}))},
    {id:'n1',name:'chapter1_note_Probability.pdf',ext:'pdf',type:'笔记',pages:Array.from({length:8},()=>({text:'',scan:true}))},
    {id:'n2',name:'chapter2.1_note_Stats.pdf',ext:'pdf',type:'笔记',pages:Array.from({length:18},()=>({text:'',scan:true}))},
    {id:'n3',name:'chapter3.1_note_Matrix.pdf',ext:'pdf',type:'笔记',pages:Array.from({length:12},()=>({text:'',scan:true}))}
  ]
  for(const d of biostatDocs){
    assert.equal(L.computeDefaultScanPolicy(d,biostatDocs),'auto_enabled',d.name+' 应自动启用')
  }
  const biostatSpine=L.pickSharedOutlineDocs(biostatDocs)
  assert.equal(biostatSpine.spine.length,4,'单章课件加多章笔记时应合并纳入全部章节笔记')

  // 2. Pure-notes course (生物化学 10 份手写笔记) must include ALL notes in spine, NEVER falling back to [ready[0]]
  const biochemDocs=Array.from({length:5},(_,i)=>({
    id:'bc'+i,name:`生化甲笔记-专题${i+1}.pdf`,ext:'pdf',type:'笔记',
    pages:Array.from({length:8},()=>({text:'',scan:true}))
  }))
  assert.equal(L.computeDefaultScanPolicy(biochemDocs[0],biochemDocs),'auto_enabled')
  const bcSpine=L.pickSharedOutlineDocs(biochemDocs)
  assert.equal(bcSpine.spine.length,5,'纯笔记课程应将全部笔记纳入主干而非只留第1份')

  // 3. Multi-chapter notes + narrow single-chapter "重点" doc + 1p "review" handout (USTC 数理方程) must NOT drop Ch1/Ch2/Ch5!
  const pdeDocs=[
    {id:'p1',name:'第一章知识点总结.pdf',ext:'pdf',type:'笔记',pages:[{text:'',scan:true},{text:'',scan:true}]},
    {id:'p2',name:'第二章四类典型方程.pdf',ext:'pdf',type:'笔记',pages:[{text:'',scan:true},{text:'',scan:true}]},
    {id:'p3',name:'第三章勒让德与第四章重点内容.pdf',ext:'pdf',type:'老师重点',pages:[{text:'',scan:true},{text:'',scan:true},{text:'',scan:true}]},
    {id:'p5',name:'第五章知识点总结.pdf',ext:'pdf',type:'笔记',pages:[{text:'',scan:true}]},
    {id:'rev',name:'pdeBreview-黄伟.pdf',ext:'pdf',type:'讲义',pages:[{text:'数理方程总复习摘要'}]}
  ]
  const pdeSpine=L.pickSharedOutlineDocs(pdeDocs)
  assert.deepEqual(pdeSpine.spine.map(d=>d.id).sort(),['p1','p2','p3','p5'],'窄范围单章重点与1页review讲义均不得挤掉其余章节笔记')

  // 3b. Lenient parsePlan clamps off-by-one LLM batch page numbers (e.g. 13 on 1..12 scanned batch) instead of aborting!
  const lenientParsed=L.parsePlan('1｜巢式设计基础｜掌握巢式模型\n13｜交叉巢式设计｜掌握交叉结构',13,{startPage:1,endPage:12,partial:true,lenient:true})
  assert.equal(lenientParsed.length,2)
  assert.equal(lenientParsed[1].start,11,'lenient 模式应将越界页码 13 钳制到批末页 12 而非抛错中断整课大纲')

  // 4. exam_only mode excludes standalone answer keys when real question papers exist
  const tocDocs=[
    {id:'q1',name:'2003-2004.pdf',type:'往年题',pages:[{text:'q1'}]},
    {id:'a1',name:'2004 解析.doc',type:'往年题',aiAnswerKey:true,pages:[{text:'a1'}]},
    {id:'a2',name:'2006-2007 答案.pdf',type:'往年题',pages:[{text:'a2'}]},
    {id:'q2',name:'2017-2018试题.pdf',type:'往年题',pages:[{text:'q2'}]}
  ]
  const tocSpine=L.pickSharedOutlineDocs(tocDocs)
  assert.equal(tocSpine.spineMode,'exam_only')
  assert.deepEqual(tocSpine.spine.map(d=>d.id),['q1','q2'],'exam_only 应滤掉纯答案卷仅留真实考卷做大纲主干')

  // 5. Q&A compilation files -> 作业, and `1407slt.pdf` -> standalone answer key
  assert.equal(L.guessDocType('简答.docx',[{text:'简答题整理'}]).type,'作业')
  assert.equal(L.guessDocType('名词解释.docx',[{text:'名词解释汇总'}]).type,'作业')
  assert.equal(L.isStandaloneAnswerKeyDoc({name:'1407slt.pdf',pages:[{text:''}]}),true)

  // 6. Quiz parser handles `kind: 看图分析` + `\square 正确 ¦ \square 错误` cleanly
  const rawImgJudge=`<<<Q
kind: 看图分析
q: {{refimg: 1 | 轴对称拉普拉斯方程}}
结合图中内容判断正误：径向方程基本解为 $r^n$ 与 $r^{-n}$ 对任意 $n\\ge 0$ 成立。
opt: \\square 正确 ¦ \\square 错误
a: 错误
why: 当 $n=0$ 时两个线性无关解为 $1$ 与 $r^{-1}$。
Q>>>`
  const parsedJ=L.parseQuizDetailed(rawImgJudge,[{doc:'d1',i:0}])
  assert.equal(parsedJ.skipped.length,0,'看图分析 + \\square 正确/错误 不得丢题')
  assert.equal(parsedJ.items.length,1)
  assert.equal(parsedJ.items[0].kind,'判断')
  assert.equal(parsedJ.items[0].answer,'错')

  // 7. Lecture cleanup strips hallucinated `http://example.com` placeholder links & normalizes `[D1#P5 ...](#ref-5)`
  assert.equal(L.stripStrayLectureAnnotations('先总览：[2017–2018 回忆卷](http://example.com) 与 [D1#P5 的三原则图](#ref-5)'),
    '先总览：2017–2018 回忆卷 与 [第5页 的三原则图](#ref-5)')

  // 8. Trailing space inside `**poly(A) **` renders as <strong> without raw `**`
  const {renderMarkdownHtml}=await import('../renderer.mjs')
  const mdOut=renderMarkdownHtml('在 **poly(A) ** 和 ** 空格开头加粗 ** 之间')
  const html=typeof mdOut==='string'?mdOut:mdOut.html
  assert.ok(!html.includes('**'),'带尾空格/首空格的加粗应渲染为 <strong> 不留原始 **')
  assert.match(html,/<strong>poly\(A\)<\/strong>/)
})

test('v9.1: MacRoman乱码文件名修复、同系列编号课件统一、回忆/历年卷/ADS2022/参考题分类、短讲义防劫持与选项跨¦漏闭$恢复',()=>{
  // 1. MacRoman-as-GB18030 ZIP mojibake filename repair without touching normal UTF-8/French/ASCII names
  assert.equal(L.repairMojibakeFilename('3.…Ã“µ“¯––∏∫’Æπ‹¿Ì.ppt'),'3.商业银行负债管理.ppt')
  assert.equal(L.repairMojibakeFilename('2015≈©…Ã––∑¢’π±®∏Ê£∫ÕªŒß÷Æ¬∑.ppt'),'2015农商行发展报告：突围之路.ppt')
  assert.equal(L.repairMojibakeFilename('…Ã“µ“¯––æ≠”™π‹¿Ì—ß.ppt'),'商业银行经营管理学.ppt')
  assert.equal(L.repairMojibakeFilename('商业银行导论.ppt'),'商业银行导论.ppt')
  assert.equal(L.repairMojibakeFilename('Café_Résumé_2024.pdf'),'Café_Résumé_2024.pdf')

  // 2. Numbered sibling slide decks (00_..05_ in CV, 1..5 in Java) stay unified as 课件
  const cvBatch=[
    {id:'c0',name:'00_introduction.pdf',ext:'pdf',type:'课本',typeBy:'guess'},
    {id:'c1',name:'01_linear_algebra.pdf',ext:'pdf',type:'讲义',typeBy:'guess'},
    {id:'c2',name:'02_image_formation.pdf',ext:'pdf',type:'课件',typeBy:'guess'},
    {id:'c3',name:'03_image_processing.pdf',ext:'pdf',type:'课件',typeBy:'guess'},
    {id:'c4',name:'04_Model_fitting.pdf',ext:'pdf',type:'课件',typeBy:'guess'}
  ]
  L.normalizeBatchDocTypes(cvBatch)
  assert.equal(cvBatch[0].type,'课件','00_introduction.pdf 应归入同系列编号课件而非被判为课本踢出主干')
  assert.equal(cvBatch[1].type,'课件','01_linear_algebra.pdf 应归入同系列编号课件')

  const javaBatch=[
    {id:'j1',name:'1 Introduction.pdf',ext:'pdf',type:'课件',typeBy:'guess'},
    {id:'j2',name:'2 Basic Java.pdf',ext:'pdf',type:'讲义',typeBy:'guess'},
    {id:'j3',name:'3 Inheritance.pdf',ext:'pdf',type:'课件',typeBy:'guess'},
    {id:'j4',name:'4 Generic Containers.pdf',ext:'pdf',type:'课件',typeBy:'guess'},
    {id:'j5',name:'5 IO Exception.pdf',ext:'pdf',type:'课件',typeBy:'guess'}
  ]
  L.normalizeBatchDocTypes(javaBatch)
  assert.equal(javaBatch[1].type,'课件','2 Basic Java.pdf 应与 1/3/4/5 同系列统一为课件')

  // 3. Real-world exam/recall/year/Q&A classification
  assert.equal(L.guessDocType('18-19秋冬病理学回忆.pdf','pdf',[{text:'回忆题'}]).type,'往年题')
  assert.equal(L.guessDocType('免疫历年卷作答.docx','docx',[{text:'答案'}]).type,'往年题')
  assert.equal(L.guessDocType('2017-2018.md','md',[{text:'期末'}]).type,'往年题')
  assert.equal(L.guessDocType('ADS2022.pdf','pdf',[{text:'midterm'}]).type,'往年题')
  assert.equal(L.guessDocType('《兽医病理学》复习参考题.docx','docx',[{text:'参考题'}]).type,'作业')
  assert.equal(L.guessDocType('checklist.pdf','pdf',[{text:'review checklist'}]).type,'老师重点')

  // 4. Tiny <=4p handout must NOT shut out substantive notes (63p) or 15p review handout
  const vpDocs=[
    {id:'tiny',name:'零散补充.pdf',type:'讲义',pages:[{text:'一页补充说明'.repeat(15)}]},
    {id:'n1',name:'休克.md',type:'笔记',pages:Array.from({length:10},(_,i)=>({text:'休克病理生理机制 '+i}))},
    {id:'n2',name:'缺氧.md',type:'笔记',pages:Array.from({length:10},(_,i)=>({text:'缺氧病理生理机制 '+i}))}
  ]
  const vpSpine=L.pickSharedOutlineDocs(vpDocs)
  assert.deepEqual(vpSpine.spine.map(d=>d.id),['n1','n2'],'1页零散讲义不得挤掉20页结构化笔记主干')

  // 5. Quiz options with misplaced closing `$` right after `¦` (`$expr¦$ next`) recover cleanly
  const rawBadDollar=`<<<Q
kind: 单选
q: 下列关于第一类贝塞尔函数 $J_n(x)$ 的母函数，正确的是？
opt: $e^{\\frac{x}{2}(z-1/z)}=\\sum_{n=-\\infty}^{\\infty}J_n(x)z^n¦$ $J_{n-1}(x)+J_{n+1}(x)=\\frac{2n}{x}J_n(x)$¦ $J_0(0)=0$¦ $J_n(-x)=J_n(x)$
a: A
why: 第一项是标准母函数展开式。
Q>>>`
  const parsedBD=L.parseQuizDetailed(rawBadDollar,[{doc:'d1',i:0}])
  assert.equal(parsedBD.skipped.length,0,'选项内漏闭 $ 跨 ¦ 边界时应自动修复并保留完整题卡')
  assert.equal(parsedBD.items.length,1)
  assert.equal(parsedBD.items[0].options.length,4)
})

test('v9.2: exam_only 多页真题页码解析、纯笔记去重防小抄抢主干、作答文件官方答案判定、化学结构式题图绑定与裸 <img> 清洗',()=>{
  // 1. parseExamOnlyOutline supports E1:P2, E1-P3, bare P4/第5页/ranges, and cols[4] fallback instead of collapsing to 1-1!
  const ocDoc={id:'oc1',name:'2019春中级有机期中考试.pdf',type:'往年题',pages:Array.from({length:5},(_,i)=>({text:`第${i+1}页`}))}
  const rawExamOutline=[
    'E1:P1｜反应活性比较 :: 相对稳定性判断｜比较分子稳定性｜共轭、诱导｜E1:P1',
    'P2｜烯烃亲电加成 :: 反应速度比较｜判断烯烃活性｜马氏规则｜E1:P2',
    '二、3｜芳香亲电取代 :: 取代基效应与定位｜判断单硝化位点｜定位基｜E1:P3-P4',
    '第5页｜综合有机反应机理 :: 缩合与含氮试剂机理｜推导机理｜缩合反应｜E1:P5'
  ].join('\n')
  const parsedExam=L.parseExamOnlyOutline(rawExamOutline,[ocDoc])
  assert.equal(parsedExam.length,4)
  assert.deepEqual(parsedExam.map(s=>[s.start,s.end]),[[0,0],[1,1],[2,3],[4,4]],'exam_only 大纲必须按实际页码 E1:P1..P5 与范围落页，绝不可全部坍缩到第1页')

  // 2. pickSharedOutlineDocs: full-course classnotes.md + A4/知识点整理/checklist must NOT duplicate the course 4x!
  const naDocs=[
    {id:'cn',name:'classnotes.md',type:'笔记',pages:[
      {text:'Chapter 1 误差分析与不动点迭代'},
      {text:'Chapter 2 插值与样条'},
      {text:'Chapter 3 数值积分'},
      {text:'Chapter 4 常微分方程数值解'}
    ]},
    {id:'a4',name:'A4.pdf',type:'笔记',pages:Array.from({length:4},(_,i)=>({text:'A4 考前速查页 '+i}))},
    {id:'sum',name:'知识点整理.pdf',type:'笔记',pages:Array.from({length:5},(_,i)=>({text:'全课知识点整理 '+i}))},
    {id:'chk',name:'checklist.pdf',type:'老师重点',pages:[{text:'Final review checklist'},{text:'ODE stability checklist'}]},
    {id:'ex',name:'24fall.pdf',type:'往年题',pages:Array.from({length:4},(_,i)=>({text:'2024 Fall Exam Q'+i}))}
  ]
  const naSpine=L.pickSharedOutlineDocs(naDocs)
  assert.deepEqual(naSpine.spine.map(d=>d.id),['cn'],'存在完整笔记 classnotes.md 时，A4/知识点整理/checklist 应退居关联参考，不可 4 份重复进主干')

  // 3. `作答` exam files (e.g. 免疫历年卷作答.docx) mark answers as official/original, not ai
  const immunDoc={id:'im1',name:'免疫历年卷作答.docx',type:'往年题',pages:[{text:'现代免疫：机体识别和排除抗原性异物的功能。'}]}
  const immunExt=L.parseCuratedBankExtract(`<<<Q
s: 1
tag: 2018·名词解释·1
p: 1
kind: 名词解释
q: 现代免疫
opt: 无
a: 机体识别和排除抗原性异物、维持内环境稳定的生理功能。
why: 免疫学基本定义。
fig: 无
Q>>>`,immunDoc,[{id:'s1',title:'绪论'}],'exam')
  assert.equal(immunExt.items.length,1)
  assert.equal(immunExt.items[0].answerSource,'official','含「作答」字样的历年卷答案文件不应被错标为 ai 生成答案')

  // 4. Organic chemistry structural-formula prompts auto-bind stemFig even without literal "如图"
  const chemDoc={id:'ch1',name:'2019春中级有机期中考试.pdf',type:'往年题',visual:true,pages:[{text:'二、比较下列烯烃亲电加成速度',figure:true,figBoxes:[{x0:0.1,y0:0.2,x1:0.9,y1:0.5}]}]}
  const chemExt=L.parseCuratedBankExtract(`<<<Q
s: 1
tag: 2019·二、1
p: 1
kind: 简答
q: 下列烯烃进行亲电加成反应的相对反应速度：判断以下四种烯烃的相对反应速率顺序（由快到慢）。
opt: 无
a: [AI参考答案] 供电子基越多、碳正离子越稳定则反应越快。
why: 决速步为形成碳正离子中间体。
fig: 无
Q>>>`,chemDoc,[{id:'s1',title:'烯烃亲电加成'}],'exam')
  assert.equal(chemExt.items.length,1)
  assert.ok(chemExt.items[0].stemFigs.length>=1,'有机化学结构式比较题即使未写「如图」也应自动绑定原卷题图')

  // 5. stripStrayLectureAnnotations strips bare hallucinated `<img>` / `<image>` / `<figure>` tags
  const cleanedLec=L.stripStrayLectureAnnotations('## 一、网络架构 <img> 这一页展示了三幅图 <image/> 和表格。')
  assert.equal(/<\/?(?:img|image|figure)/i.test(cleanedLec),false,'正文中的裸 <img>/<image> 占位标签应被清除')
  assert.match(cleanedLec,/网络架构\s+这一页展示了三幅图/)

  // 6. Choice answer matching ignores `$...$` math wrappers (`$34$ 分` == `34 分`) & choice with `opt: 无` degrades to 简答
  assert.equal(L.promptNeedsStemFigure('比较下列分子的相对稳定性：以下四种烯烃的亲电加成反应速率'),true,'化学结构式题干应保留题图而非被 dedupe 误清')
  const qRecover=L.parseQuizDetailed(`<<<Q
kind: 单选
q: 实验部分对总评成绩的贡献是多少？
opt: $34$ 分¦$85$ 分¦$40$ 分¦$8.5$ 分
a: 34 分
why: 归一化均分 85，占 40% 得 34 分。
Q>>>
<<<Q
kind: 单选
q: 根据图表写出排名前三的编程语言。
opt: 无
a: 前三名依次为 C、Python、Java。
why: 直接读取排行榜前三行即可。
Q>>>`,[{doc:'d1',i:0}])
  assert.equal(qRecover.skipped.length,0)
  assert.equal(qRecover.items.length,2)
  assert.equal(qRecover.items[0].answer,'$34$ 分')
  assert.equal(qRecover.items[1].kind,'简答')
})

test('v9.3: 3页单专题PPT防劫持10份主题笔记、纯作业课全量进主干、春夏学年真题分类与[57]指出保页号',()=>{
  // 1. Single 3-page topic PPT (redBlackTree-FSM.pptx) must NOT wipe out 10 full topic-named algorithm notes (161p)!
  const algoDocs=[
    {id:'ppt',name:'redBlackTree-FSM.pptx',type:'课件',pages:Array.from({length:3},(_,i)=>({text:'红黑树状态机 '+i}))},
    ...['algorithm-general.md','b-tree.md','fib-heap.md','graph.md','sort.md'].map((nm,idx)=>({
      id:'n'+idx,name:nm,type:'笔记',pages:Array.from({length:12},(_,i)=>({text:nm+' 内容 '+i}))
    }))
  ]
  const algoSpine=L.pickSharedOutlineDocs(algoDocs)
  assert.equal(algoSpine.spine.length,6,'3页单专题PPT不得挤掉5份60页主题笔记，应合并纳入主干')

  // 2. Pure homework/exercise-solution course (10 weekly Exercise Answer PDFs) includes ALL exercises in spine!
  const icDocs=Array.from({length:5},(_,i)=>({
    id:'ex'+i,name:`23-Exercise${i+1} - Answer.pdf`,type:'作业',pages:[{text:'MOS transistor '+i},{text:'CMOS layout '+i}]
  }))
  const icSpine=L.pickSharedOutlineDocs(icDocs)
  assert.equal(icSpine.spine.length,5,'纯作业/习题解答课程不得跌落为只留1份，应全部纳入大纲主干')

  // 3. `2017-2018春夏.docx` & `2021-2022春夏.docx` classify immediately as 往年题
  assert.equal(L.guessDocType('2017-2018春夏.docx','docx',[{text:'一、简答题'}]).type,'往年题')
  assert.equal(L.guessDocType('2021-2022春夏.docx','docx',[{text:'一、计算题'}]).type,'往年题')

  // 4. `[57] 指出，` preserves `P57 指出，`; `（[51]、[52]）` strips cleanly without leaving `（P51、）`
  const p57=L.stripStrayLectureAnnotations('[57] 指出，创业理想背后是创业动机。')
  assert.match(p57,/P57\s*指出/)
  const p51=L.stripStrayLectureAnnotations('## 一、整体路线：先采集，再离线分析（[51]、[52]）')
  assert.equal(p51,'## 一、整体路线：先采集，再离线分析','括号内多页脚标（[51]、[52]）应完整清理，不得残留「（P51、）」')
})

test('v9.4: outline_first/exam_only Markdown表格外层竖线与序号列漂移恢复 + 自动按章分组',()=>{
  const histDoc={
    id:'h1',name:'中国近代史纲要 大纲.doc',
    pages:[
      {text:'第一章 反对外国侵略的斗争\n1、资本—帝国主义的入侵给中国带来了什么？'},
      {text:'2、近代中国进行的反侵略战争具有什么意义？'},
      {text:'第二章 对国家出路的早期探索\n3、农民群众斗争风暴的起落'},
      {text:'第三章 辛亥革命与君主专制制度的终结\n4、辛亥革命为何失败'}
    ]
  }
  // Case A: Markdown table with outer pipes `| 1 | 标题 | 目标 | 知识点 |` and separator row
  const mdTable=[
    '| 页码 | 章节或条目标题 | 学习目标 | 核心知识点 |',
    '| --- | --- | --- | --- |',
    '| 1 | [简答] 资本—帝国主义的入侵给中国带来了什么 | 掌握双重影响 | 政治控制、经济掠夺 |',
    '| 1-2 | [简答] 近代反侵略战争的意义 | 理解反侵略精神 | 粉碎瓜分图谋 |',
    '| 3 | [论述] 农民群众斗争风暴的起落 | 分析太平天国历史意义 | 太平天国、天朝田亩制度 |',
    '| 4 | [简答] 辛亥革命为何失败 | 总结资产阶级局限性 | 辛亥革命、资产阶级软弱性 |'
  ].join('\n')
  const parsedA=L.parseOutlineItemsPlan(mdTable,histDoc,[],'questions')
  assert.equal(parsedA.length,4,'Markdown 表格带首尾 | 应完整解析全部 4 节并跳过分隔行')
  assert.equal(parsedA[0].title,'[简答] 资本—帝国主义的入侵给中国带来了什么','绝不可把页码 1 / 1-2 当成小节标题')
  assert.equal(parsedA[1].start,0)
  assert.equal(parsedA[1].end,1)
  assert.equal(parsedA[2].start,2)
  assert.ok(new Set(parsedA.map(s=>s.group).filter(Boolean)).size>=2,'未写 :: 分组时应按原文「第一章/第二章/第三章」自动折出大章')

  // Case B: Model prepends an extra sequence number column `1｜1-2｜标题｜目标｜知识点`
  const seqShifted='1｜1-2｜近代反侵略战争的意义｜理解历史意义｜反侵略\n2｜3-4｜辛亥革命的成败｜总结教训｜辛亥革命'
  const parsedB=L.parseOutlineItemsPlan(seqShifted,histDoc,[],'general')
  assert.equal(parsedB.length,2)
  assert.equal(parsedB[0].title,'近代反侵略战争的意义')
  assert.equal(parsedB[0].start,0)
  assert.equal(parsedB[0].end,1)
  assert.equal(parsedB[1].start,2)
  assert.equal(parsedB[1].end,3)

  // Case C: exam_only Markdown table with outer pipes + leading sequence column
  const examDocs=[{id:'e1',name:'2020卷.pdf',pages:[{text:'p1'},{text:'p2'},{text:'p3'}]}]
  const examMd='| 序号 | 位置 | 标题 | 目标 | 知识点 | 关联 |\n|---|---|---|---|---|---|\n| 1 | E1:P2 | 共聚反应 | 掌握竞聚率 | 竞聚率 | E1:P2-P3 |'
  const parsedE=L.parseExamOnlyOutline(examMd,examDocs)
  assert.equal(parsedE.length,1)
  assert.equal(parsedE[0].title,'共聚反应')
  assert.equal(parsedE[0].start,1)
})

test('v9.5: 145页低字图集防劫持outline_first、提纲117节爆炸自动聚合与exam_only含「第1章」标题防误左移',()=>{
  // 1. Giant 145p low-text photo atlas (`组织胚胎学实验考试切片大全(1).pdf`) must NOT hijack outline_first over digital review notes!
  const atlas={
    id:'atlas',name:'组织胚胎学实验考试切片大全(1).pdf',type:'老师重点',
    pages:Array.from({length:145},(_,i)=>({text:i<8?'切片名 '+i:''}))
  }
  const revNote={
    id:'rev',name:'18组胚复习资料.docx',type:'笔记',
    pages:Array.from({length:24},(_,i)=>({text:'上皮组织与结缔组织复习要点 '+i}))
  }
  const picked=L.pickSharedOutlineDocs([atlas,revNote])
  assert.notEqual(picked.spineMode,'outline_first','145页低字切片图集不得以 outline_first 挤掉 24 页完整复习笔记')
  assert.ok(picked.spine.some(d=>d.id==='rev'))

  // 2. Runaway 117-item syllabus outline auto-coalesces into <=36 balanced study sections
  const chemDoc={id:'ch',name:'《普通化学》知识点学习要求.pdf',pages:[{text:'p1'},{text:'p2'},{text:'p3'},{text:'p4'}]}
  const lines117=Array.from({length:117},(_,i)=>`${Math.min(4,Math.floor(i/30)+1)}｜第${Math.floor(i/15)+1}章 :: 考点${i+1}｜目标${i+1}｜词条${i+1}`).join('\n')
  const coalesced=L.parseOutlineItemsPlan(lines117,chemDoc,[],'general')
  assert.ok(coalesced.length>=12&&coalesced.length<=36,`117 条细碎知识点应自动聚合为 12–36 节，实际 ${coalesced.length} 节`)

  // 3. exam_only line `1｜第1章 偏好与效用｜比较不同效用函数...` must NEVER shift `第1章 偏好与效用` into page spec!
  const microDocs=[{id:'m1',name:'中微历年卷整理.docx',pages:[{text:'历年卷'}]}]
  const parsedM=L.parseExamOnlyOutline('1｜第1章 偏好与效用｜比较不同效用函数的边际替代率｜效用函数、MRS｜E1:P1',microDocs)
  assert.equal(parsedM.length,1)
  assert.equal(parsedM[0].title,'第1章 偏好与效用','含「第1章」的标题绝不可被误判为页码而左移丢弃')
})

test('v9.6: 851页巨型真题汇编书归入作业不阻塞后台自动抽题 + 15页缺ToUnicode重点PDF自动启用看图',()=>{
  const giantTpoPages=Array.from({length:851},(_,i)=>({text:'TOEFL Reading Passage '+i}))
  assert.equal(L.guessDocType('阅读真题.pdf','pdf',giantTpoPages).type,'作业','851页巨型真题书应归入选配作业题库而非后台自动全量抽取')
  const smallExamPages=Array.from({length:12},(_,i)=>({text:'2020期末试卷 '+i}))
  assert.equal(L.guessDocType('2020期末真题.pdf','pdf',smallExamPages).type,'往年题','12页正常高校真题仍归往年题自动整理')

  const garbledOutline={
    id:'logic15',name:'数理逻辑-考试必备-童世炜.pdf',type:'老师重点',ext:'pdf',
    pages:Array.from({length:15},()=>({text:'',scan:true,garbled:true}))
  }
  assert.equal(L.computeDefaultScanPolicy(garbledOutline,[garbledOutline]),'auto_enabled','15页矢量乱码重点文档应自动启用(auto_enabled)走原生多模态看图')
})

test('v9.7: 30页单两章节选防抢379页教材主干、双全书教材择优单主干(保留上下册)、选项<br>分隔恢复与***中文粗斜体渲染',async()=>{
  // 1. 30-page Ch1-Ch2 excerpt (`管理学原理.pdf`) must defer to complete 379p digital textbook (`管理学.pdf`),
  //    AND two full alternate textbooks (`管理学.pdf` 379p + `管理学概论.pdf` 264p) pick ONE primary textbook!
  const excerpt={
    id:'ex30',name:'管理学原理.pdf',type:'讲义',ext:'pdf',
    pages:Array.from({length:30},(_,i)=>({text:i===6?'目录\n第一章 管理学概论\n第二章 管理的本质\n第三章 决策\n第四章 计划\n第五章 组织':i===10?'第一章 管理学概论 管理思想演进 详细介绍文本内容长度充足':i===27?'第二章 管理的本质 管理的目标与手段 详细介绍文本内容长度充足':'管理学原理正文段落内容 '+i}))
  }
  const book1={
    id:'bk1',name:'管理学.pdf',type:'课本',ext:'pdf',
    pages:Array.from({length:379},(_,i)=>({text:'马克思主义理论研究和建设工程重点教材管理学正文段落内容 '+i}))
  }
  const book2={
    id:'bk2',name:'管理学概论.pdf',type:'课本',ext:'pdf',
    pages:Array.from({length:264},(_,i)=>({text:'经济管理出版社管理学概论正文段落内容 '+i}))
  }
  const mgmtPick=L.pickSharedOutlineDocs([excerpt,book1,book2])
  assert.equal(mgmtPick.spineMode,'textbook','30页仅两章节选不得挤掉379页完整数字教材')
  assert.deepEqual(mgmtPick.spine.map(d=>d.id),['bk1'],'多本非上下册同类完整教材应择优单本做主干，其余作辅材')

  // Multi-volume textbook set (`上册` + `下册`) must STILL both stay in spine!
  const vol1={id:'v1',name:'高等数学上册.pdf',type:'课本',ext:'pdf',pages:Array.from({length:260},(_,i)=>({text:'微积分极限与导数正文段落内容 '+i}))}
  const vol2={id:'v2',name:'高等数学下册.pdf',type:'课本',ext:'pdf',pages:Array.from({length:240},(_,i)=>({text:'多元函数积分学与级数正文段落内容 '+i}))}
  const volPick=L.pickSharedOutlineDocs([vol1,vol2])
  assert.equal(volPick.spine.length,2,'上册+下册分卷教材应共同保留为主干')

  // 2. `<br>`-separated options in quiz block recover cleanly without skipping!
  const brQuiz=L.parseQuizDetailed(`<<<Q
kind: 单选
q: 下列哪个公式是命题逻辑的永真式？
opt: A. $p \\to q$<br>B. $p \\to (q \\to p)$<br>C. $p \\land \\neg p$<br>D. $p \\lor q$
a: B
why: 这是经典公理 L1。
Q>>>`,[{doc:'d1',i:0}])
  assert.equal(brQuiz.skipped.length,0,'<br> 分隔的选择题选项应完整解析零跳过')
  assert.equal(brQuiz.items.length,1)
  assert.equal(brQuiz.items[0].options.length,4)
  assert.match(brQuiz.items[0].answer,/\$p \\to \(q \\to p\)\$/)

  // 3. `***...***` bordering CJK punctuation renders cleanly without leaving literal `**`!
  const {renderMarkdownHtml}=await import('../renderer.mjs')
  const {html}=renderMarkdownHtml('这是***“四气五味”***和** 「相须」 **的考点。')
  assert.equal(html.includes('**'),false,`中文标点紧邻的 *** 与带空格粗体不得残留裸 **，实际：${html}`)
  assert.match(html,/<strong><em>“四气五味”<\/em><\/strong>/)
  assert.match(html,/<strong>「相须」<\/strong>/)
})

test('v9.8: 分章编号多份老师重点总结防坍缩为单文件 + AI分拣跨年/跨学期/AB卷错误答案卷配对拦截',()=>{
  // 1. 7 numbered chapter summary PDFs all triaged as 老师重点 must ALL stay in spine (`handout`), NEVER collapse to 1 file!
  const analogDocs=[
    '1 二极管、三极管和场效应管.pdf',
    '2 放大电路.pdf',
    '3 FET 放大电路.pdf',
    '4 负反馈放大电路.pdf',
    '5 功率放大电路.pdf',
    '6 ACDC 变换电路.pdf',
    '7 信号发生电路.pdf'
  ].map((name,i)=>({id:'a'+i,name,type:'老师重点',ext:'pdf',pages:Array.from({length:i===3?6:2},(_,p)=>({text:name+' p'+p}))}))
  const analogPick=L.pickSharedOutlineDocs(analogDocs)
  assert.equal(analogPick.spine.length,7,'7 份分章编号的知识点总结全部保留为主干，绝不可坍缩为单份第 4 章')
  assert.equal(analogPick.spineMode,'handout')

  // Whole-course duplicate outlines (`期中` + `期末`) STILL pick single best outline!
  const dupOutlines=[
    {id:'o1',name:'线代期中考试复习知识点概要.pdf',type:'老师重点',ext:'pdf',pages:Array.from({length:6},()=>({text:'期中'}))},
    {id:'o2',name:'线代期末考试复习知识点概要.pdf',type:'老师重点',ext:'pdf',pages:Array.from({length:11},()=>({text:'期末'}))}
  ]
  const linalgPick=L.pickSharedOutlineDocs(dupOutlines)
  assert.equal(linalgPick.spineMode,'outline_first')
  assert.deepEqual(linalgPick.spine.map(d=>d.id),['o2'])

  // 2. parseDocTriage rejects cross-year / cross-term / cross-AB-variant false pairings!
  const examDocs=[
    {id:'e07',name:'2007-2008春夏学期《线代》期终考卷.pdf',type:'往年题'},
    {id:'e10',name:'2010-2011秋冬 答案.pdf',type:'往年题'},
    {id:'e19q',name:'2019秋线代期中考试试卷.pdf',type:'往年题'},
    {id:'e19a',name:'2019秋线代期中考试试卷解析.pdf',type:'往年题'}
  ]
  const tri=L.parseDocTriage('D1｜往年题｜否｜无\nD2｜往年题｜是｜D1\nD3｜往年题｜否｜无\nD4｜往年题｜是｜D3',examDocs)
  assert.equal(tri.find(x=>x.id==='e10').pairDocId,'','2010-2011秋冬答案绝不可错配给2007-2008春夏试卷')
  assert.equal(tri.find(x=>x.id==='e19a').pairDocId,'e19q','同年度同期的2019秋期中解析应正常配对')
})

test('v9.9: 纯数字课件防跨章吞节 + 扫描卷防单页编造暴走/残缺续页拦截 + 未标章号清理 + 跨软换行粗体',async()=>{
  const M=await import('../material.mjs')
  const {renderMarkdownHtml}=await import('../renderer.mjs')

  // 1. Pure-number decks (`2.ppt` vs `3.ppt`) AND cross-chapter groups NEVER swallow distinct sections without body overlap!
  const doc2={id:'d2',name:'2.ppt',pages:Array.from({length:120},(_,i)=>({text:`一维连续型随机变量概率密度函数 f(x) 分布函数 F(x) 均匀分布正态分布 第${i+1}页`}))}
  const doc3={id:'d3',name:'3.ppt',pages:Array.from({length:132},(_,i)=>({text:`二元连续型随机变量联合概率密度 f(x,y) 边缘密度 条件密度 卷积公式 商分布 第${i+1}页`}))}
  const secs=[
    {id:'s2a',doc:'d2',group:'第二章 随机变量及其分布',title:'连续型随机变量与概率密度',concepts:'概率密度、分布函数',start:20,end:50},
    {id:'s2b',doc:'d2',group:'第二章 随机变量及其分布',title:'随机变量函数的分布',concepts:'单调函数分布',start:80,end:119},
    {id:'s3a',doc:'d3',group:'第三章 多元随机变量及其分布',title:'二元离散型随机变量及其条件分布',concepts:'联合分布律',start:0,end:28},
    {id:'s3b',doc:'d3',group:'第三章 多元随机变量及其分布',title:'二元连续型随机变量与概率密度',concepts:'联合概率密度、边缘密度',start:29,end:60},
    {id:'s3c',doc:'d3',group:'第三章 多元随机变量及其分布',title:'随机变量的独立性',concepts:'独立性判定',start:61,end:84},
    {id:'s3d',doc:'d3',group:'第三章 多元随机变量及其分布',title:'二元随机变量函数的分布',concepts:'和分布、商分布',start:85,end:117},
    {id:'s3e',doc:'d3',group:'第三章 多元随机变量及其分布',title:'最大值、最小值及系统寿命的分布',concepts:'极值分布',start:118,end:131}
  ]
  const kept=M.mergeOverlappingSpineSections(secs,[doc2,doc3])
  assert.equal(kept.filter(s=>s.doc==='d3').length,5,'3.ppt 全部 5 节必须完整保留，不得被 2.ppt 跨章吞并产生 65 页缺口')

  // 2. courseOrderPrompt omits `（未标章号）` and applyCourseOrder strips leaked `未标章号` prefix
  const orderP=M.courseOrderPrompt('马克思主义基本原理概论',[
    {doc:{id:'m1',name:'基本概念.md',pages:[{text:'唯物论与辩证法'}]},plan:[{title:'基本概念'}]},
    {doc:{id:'m2',name:'定理及推论.md',pages:[{text:'认识论与真理观'}]},plan:[{title:'定理及推论'}]}
  ])
  assert.equal(orderP.includes('未标章号'),false,'courseOrderPrompt 不应注入易被模型照抄的「未标章号」字样')
  const ordered=M.applyCourseOrder('D1｜基本概念.md｜未标章号 马克思主义基本概念\nD2｜定理及推论.md｜（未标章号）辩证法定理与推论',[
    {doc:{id:'m1',name:'基本概念.md',pages:[{}]},plan:[{title:'基本概念',start:0,end:0}]},
    {doc:{id:'m2',name:'定理及推论.md',pages:[{}]},plan:[{title:'定理及推论',start:0,end:0}]}
  ])
  assert.equal(ordered[0].plan[0].group,'马克思主义基本概念')
  assert.equal(ordered[1].plan[0].group,'辩证法定理与推论')

  // 3. `书名` / `扉页` / `版权页` front-matter PDF bookmarks are filtered out of chapter groups
  const bookPages=Array.from({length:100},(_,i)=>({text:`page ${i+1}`}))
  const bookToc=[{title:'书名',level:1,start:0},{title:'版权页',level:1,start:1},{title:'第一章 绪论',level:1,start:2},{title:'第二章 轴向拉伸与压缩',level:1,start:40}]
  const grouped=M.inferSectionGroups(bookPages,[{title:'材料力学导论',start:0,end:39},{title:'轴向拉压应力',start:40,end:99}],'材料力学.pdf',bookToc)
  assert.equal(grouped[0].group,'第一章 绪论','书名/版权页书签不应成为独立大章组')

  // 4. Rejects `（承接第1页…无法完整还原。）` + `无法提取` stub card & detects runaway 138-item hallucination on 1 scan page
  const scanExam={id:'ex17',name:'2017-2018春夏A.pdf',type:'往年题',visual:true,pages:[{text:'',scan:true},{text:'',scan:true}]}
  const brokenStubRaw=`<<<Q
sec: S1
tag: 2017·一（第2页续）
page: 2
kind: 填空
q: （承接第1页，题干缺少第(1)问开头，无法完整还原。）
a: 无法提取
why: 缺少题干
Q>>>`
  const stubParsed=L.parseCuratedBankExtract(brokenStubRaw,scanExam,[{id:'s1',title:'概率'}],'exam',[1])
  assert.equal(stubParsed.items.length,0,'跨页残缺占位卡（承接第1页/无法完整还原/无法提取）必须被拦截')

  const fake138=Array.from({length:60},(_,k)=>({id:'f'+k,tag:`2017·一、${(k%15)+1}`,kind:'填空',prompt:`随机变量性质${k}`,ref:{doc:'ex17',i:0}}))
  const runHit=L.isRunawayCuratedExtract(fake138,[0],scanExam)
  assert.equal(runHit.runaway,true,'单页扫描卷吐出 60 题必须触发 runaway 暴走拦截')
  const normal12=Array.from({length:12},(_,k)=>({id:'n'+k,tag:`2017·一、${k+1}`,kind:'填空',prompt:`正常题干${k}`,ref:{doc:'ex17',i:0}}))
  assert.equal(L.isRunawayCuratedExtract(normal12,[0],scanExam).runaway,false,'正常 12 题扫描卷不得误杀')

  // 5. `‖` (U+2016) fallback option separator works without breaking `$‖x‖$` math norms
  const dblBar=L.parseQuizDetailed(`<<<Q
kind: 单选
q: 下列关于刚体静力学平衡条件的说法正确的是？
opt: 合力为零‖合力矩为零‖合力与合力矩均为零‖惯性力为零
a: C
why: 空间力系平衡需要主矢与主矩同时为零。
Q>>>`,[{doc:'d1',i:0}])
  assert.equal(dblBar.items.length,1)
  assert.equal(dblBar.items[0].options.length,4,'非数学场景下 ‖ 选项分隔符应正确拆分')

  // 6. Soft-newline inside `**\n...**` renders cleanly as <strong> without leaving raw `**`!
  const {html}=renderMarkdownHtml('因此，同一份禽畜寄生虫资料中，**\n#ref-6前是牛猪吸虫，#ref-6、#ref-7 是禽吸虫**。')
  assert.equal(html.includes('**'),false,`软换行粗体不得残留裸 **，实际：${html}`)
  assert.match(html,/<strong>[\s\S]*禽吸虫<\/strong>/)
})

test('v9.11: 大纲小节标题照抄「完整章节学习大纲」自动按知识点修复',async()=>{
  const M=await import('../material.mjs')
  const doc={id:'d6',name:'&6.ppt',pages:Array.from({length:14},(_,i)=>({text:`QuickSort slide ${i+1}`}))}
  const res=M.validateAndRepairDocOutline(doc,[{
    start:0,end:13,title:'完整章节学习大纲',group:'第四章 排序',
    goal:'理解快速排序与比较排序下界',concepts:'快速排序、三数取中分区、最坏与平均复杂度'
  }])
  assert.equal(res.ok,true)
  assert.equal(res.plan[0].title,'快速排序与三数取中分区','照抄提示词「完整章节学习大纲」的标题必须自动替换为实质知识点标题')

  // Unpaired regular exam booklet (e.g. `2010-2011.doc` with blank "Answer Sheet" on page 1) MUST NOT be flagged as orphan standalone answer key!
  const dsExams=[
    {id:'e10',name:'2010-2011.doc',type:'往年题'},
    {id:'e11',name:'2011-2012.doc',type:'往年题'},
    {id:'e11s',name:'2011-2012-solution.pdf',type:'往年题'}
  ]
  const tri2=L.parseDocTriage('D1｜往年题｜是｜无\nD2｜往年题｜否｜无\nD3｜往年题｜是｜D2',dsExams)
  assert.equal(tri2.find(x=>x.id==='e10').isAnswerKey,false,'无配对试卷且文件名不含答案标识的 2010-2011.doc 不得被误判为孤立纯答案卷而跳过')
  assert.equal(tri2.find(x=>x.id==='e11s').isAnswerKey,true,'有配对且带 solution 标识的答案卷仍正常识别为纯答案卷')
})

test('v9.12: 无配对「试卷解答/含题干答案卷」自动识别并保留提取，纯答案无题干卷仍保持过滤',()=>{
  const fullWithSolDoc={
    id:'e07',name:'2007-2008春 答案.pdf',type:'往年题',
    pages:[{text:'浙江大学 2007-2008 学年春季学期《数据库系统原理》课程期末试卷解答\n1. Entity-Relationship Model (15 points)\nTransform the following ER diagram into a minimum number of relation schemas.\n2. SQL Queries (20 points)\nWrite SQL queries for the following requirements.'}]
  }
  const pureAnsSheet={
    id:'e18a',name:'2017-2018答案.pdf',type:'往年题',
    pages:[{text:'浙江大学 2017-2018 学年春夏学期《数据库系统》课程期末考试试卷（A 卷）参考答案及评分细则\nAnswers of Problem 1: (12 points)\n(1) select c1.cno, c1.name from card as c1;\nAnswers of Problem 2: (10 points)\n(1) BCNF decomposition.'}]
  }
  const pureGridAns={
    id:'e19a',name:'2019期末答案.pdf',type:'往年题',
    pages:[{text:'参考答案\n一、判断：(1)√ (2)× (3)√ (4)× (5)√\n二、选择：1.A 2.B 3.C 4.D 5.A'}]
  }
  assert.equal(L.hasSelfContainedExamQuestions(fullWithSolDoc),true,'含完整题干与分值的「期末试卷解答」应识别为独立完整试卷')
  assert.equal(L.hasSelfContainedExamQuestions(pureAnsSheet),false,'纯「参考答案及评分细则 / Answers of Problem 1」无题干，不应误判为完整试卷')
  assert.equal(L.hasSelfContainedExamQuestions(pureGridAns),false,'纯客观题答案表绝不可误判为完整试卷')

  const tri=L.parseDocTriage('D1｜往年题｜是｜无\nD2｜往年题｜是｜无', [fullWithSolDoc, pureAnsSheet])
  assert.equal(tri.find(x=>x.id==='e07').isAnswerKey,false,'无配对试卷但印有完整题干与分值的 2007-2008春 答案.pdf 不应标为纯答案卷而被跳过')
  assert.equal(tri.find(x=>x.id==='e18a').isAnswerKey,true,'纯答案无题干的 2017-2018答案.pdf 仍保持纯答案卷标记')
})

test('v9.13: outline_first 提纲模型省略首列页码时绝不把学习目标错当标题，并自动单调锚定真实页码覆盖全书',()=>{
  const fiDoc={
    id:'fi',name:'固定收益证券模型考纲.pdf',
    pages:[
      {text:'第一章\nBasic fixed income securities No Arbitrage repo swap option'},
      {text:'第二章\ndiscount factor Coupon Bond Bootstrap Yield to Maturity\n第三章\nTerm Structure of Interest Rate'},
      {text:'第四章\nDuration VaR asset liability\n第五章\nConvexity Barbell-bullet portfolio strategy'},
      {text:'第六章\nforward rate swap\n第七章\nInterest rate futures Brownian Motion Ho-Lee'}
    ]
  }
  const omittedPageRaw=[
    '第一章 :: 固定收益证券基础｜能识别各类固定收益证券并说明货币市场利率与回购互换。｜固定收益证券、无套利、回购、互换',
    '第二章 :: 贴现因子与息票债券定价｜能用自举法从息票债券推导零息债券价格。｜贴现因子、自举法、到期收益率',
    '第四章 :: 久期、VaR 与资产负债管理｜能理解久期与 VaR 概念及 ALM 框架。｜久期、VaR、资产负债管理',
    '第七章 :: 利率期货与利率模型｜能理解利率期货与 Ho-Lee 模型基本概念。｜利率期货、布朗运动、Ho-Lee'
  ].join('\n')
  const parsed=L.parseOutlineItemsPlan(omittedPageRaw,fiDoc,[],'scope')
  assert.equal(parsed.length,4)
  assert.equal(parsed[0].group,'第一章','省略页码列时必须正确解析首列的大章名')
  assert.equal(parsed[0].title,'固定收益证券基础','绝不可把第二列「能识别…」学习目标错当小节标题')
  assert.match(parsed[0].goal,/^能识别/)
  assert.deepEqual(parsed.map(s=>s.start),[0,1,2,3],'省略页码列时应按原文内容自动锚定到真实第 1–4 页而非全堆在第 1 页')
})

test('v9.14: 互补双模块课程合并主干、极短截图笔记不挤掉多章习题主干、与两位学年文件名(20-21.md)识别真题',()=>{
  // 1. Complementary two-part course (`光学公式2016秋.pdf` 13p + `原子物理复习要点.pdf` 19p) includes BOTH halves in spine!
  const optics={
    id:'opt',name:'光学公式2016秋.pdf',type:'讲义',
    pages:Array.from({length:13},(_,i)=>({text:`几何光学 折射 干涉 杨氏双缝 衍射 光栅 偏振 马吕斯定律 布儒斯特角 ${i}`}))
  }
  const atomic={
    id:'atm',name:'原子物理复习要点.pdf',type:'老师重点',
    pages:Array.from({length:19},(_,i)=>({text:`玻尔氢原子模型 电子自旋 泡利不相容原理 精细结构 塞曼效应 X射线 原子核衰变 ${i}`}))
  }
  const sameTopicOutline={
    id:'opt_out',name:'光学重点提纲.pdf',type:'老师重点',
    pages:Array.from({length:10},(_,i)=>({text:`几何光学 折射 干涉 衍射 偏振 公式汇总 ${i}`}))
  }
  const twoHalf=L.pickSharedOutlineDocs([optics,atomic])
  assert.equal(twoHalf.spine.length,2,'互补半课《原子物理复习要点》与《光学公式》主题无重叠，应双双并入主干不漏掉半门课')
  const twoHalfBothOut=L.pickSharedOutlineDocs([{...optics,type:'老师重点'},atomic])
  assert.equal(twoHalfBothOut.spine.length,2,'两份互补半课同时归为老师重点时也必须双双保留在主干')
  assert.equal(twoHalfBothOut.spineMode,'handout')
  const dupTopic=L.pickSharedOutlineDocs([optics,sameTopicOutline])
  assert.equal(dupTopic.spine.length,1,'同主题《光学重点提纲》仍作辅材，不与《光学公式》重复并入主干')

  // 2. Two 1-page photo notes (2p total) MUST NOT drop 5 chapter-numbered exercise-solution PDFs (74p, Ch2–8)!
  const hwSeries=[2,3,4,5,7].map(ch=>({
    id:`hw${ch}`,name:`信息论与编码第${ch}章习题解答.pdf`,type:'作业',
    pages:Array.from({length:15},(_,i)=>({text:`第${ch}章 信息熵 信道容量 霍夫曼编码 ${i}`}))
  }))
  const twoPhotos=[
    {id:'p1',name:'K复杂度.jpg',type:'笔记',pages:[{text:'',scan:true}]},
    {id:'p2',name:'贝叶斯判别.png',type:'笔记',pages:[{text:'',scan:true}]}
  ]
  const infoPicked=L.pickSharedOutlineDocs([...hwSeries,...twoPhotos])
  assert.equal(infoPicked.spine.length,7,'2页截图笔记不得挤掉75页分章习题解答主干，应合并覆盖全课')

  // 3. Short academic-year filename `20-21.md` is recognized as 往年题 (without misfiring on `01-02.pdf` chapter decks!)
  assert.equal(L.guessDocType('20-21.md','md',[{text:'## 名词解释5*3\n## 判断15*2'}]).type,'往年题')
  assert.notEqual(L.guessDocType('01-02.pdf','pdf',[{text:'第一章 绪论'}]).type,'往年题')
})

test('v9.15: 140页纯扫复习指南默认拦截不误启用、exam_only单节塌缩重试判定、与反引号整行包裹选项恢复',()=>{
  // 1. 140p pure-scanned review guide (`type='讲义'`, `textP=0`) MUST stay excluded (NEVER auto_enabled!)
  const hugeScanGuide={
    id:'ky1',name:'全国研究生入学考试数学复习指南-1.pdf',type:'讲义',ext:'pdf',
    pages:Array.from({length:140},()=>({text:'',scan:true}))
  }
  assert.equal(L.computeDefaultScanPolicy(hugeScanGuide,[hugeScanGuide]),'excluded','140页纯扫复习指南必须默认 excluded，绝不可误 auto_enabled')
  const shortScanNote={
    id:'sn1',name:'大学化学实验期末复习.pdf',type:'讲义',ext:'pdf',
    pages:Array.from({length:7},()=>({text:'',scan:true}))
  }
  assert.equal(L.computeDefaultScanPolicy(shortScanNote,[shortScanNote]),'auto_enabled','7页短手写复习笔记仍应自动启用')

  // 2. shouldRetryExamOnlyOutline catches single-section collapse on multi-page exam
  const examDoc={
    id:'vet',name:'23-24回忆.md',type:'往年题',
    pages:[
      {text:'23-24兽医影像学回忆 名词解释 回声增强 声影 射频磁场 T1加权成像 梯度回旋序列 CT概念'},
      {text:'选择 左心衰常见的症状 胃扩张扭转要看见幽门如何摆位 什么骨膜反应能体现侵袭性病变'},
      {text:'填空 膀胱肿瘤 心脏时钟图 CT信号单位 动脉导管未闭 肾梗死 骨质溶解 ALARA三要素'},
      {text:'简答题 看图说脏器结构 68排CT原理和技术特点 CT和MRI物理原理 T1WI和T2WI信号表现'}
    ]
  }
  assert.equal(L.shouldRetryExamOnlyOutline([{doc:'vet',start:0,end:0,title:'超声与磁共振'}],[examDoc]),true,'4页真题仅聚出1节时必须触发重试')
  assert.equal(L.shouldRetryExamOnlyOutline([
    {doc:'vet',start:0,end:0,title:'超声与MRI基础'},
    {doc:'vet',start:1,end:1,title:'心胸与消化影像'},
    {doc:'vet',start:2,end:2,title:'泌尿骨骼与防护'},
    {doc:'vet',start:3,end:3,title:'CT与MRI综合对比'}
  ],[examDoc]),false,'已覆盖全卷的多节考点大纲不再重复重试')

  // 3. Outer backticks wrapping entire `opt:` line (`opt1¦opt2¦opt3¦opt4`) parse cleanly & match answer!
  const rawQuiz=[
    '<<<Q',
    'kind: 单选',
    'q: 若只允许使用 `~` 和 `&`，下列哪一个表达式能正确实现 `bitXor(x, y)`？',
    'opt: `~(~x & ~y)¦~(~(~x & y) & ~(x & ~y))¦(~x & y) & (x & ~y)¦~(x & ~y)`',
    'a: `~(~(~x & y) & ~(x & ~y))`',
    'why: 由德摩根律可得 $x\\oplus y = \\neg(\\neg(x\\land\\neg y)\\land\\neg(\\neg x\\land y))$。',
    'src: 1',
    'Q>>>'
  ].join('\n')
  const parsed=L.parseQuizDetailed(rawQuiz)
  assert.equal(parsed.items.length,1,'整行反引号包裹的 ¦ 选项必须正确解析且匹配答案，不得丢弃有效代码选择题')
  assert.equal(parsed.skipped.length,0)
  assert.equal(parsed.items[0].options.length,4)
  assert.equal(parsed.items[0].answer,'~(~(~x & y) & ~(x & ~y))')
})

test('v9.16: parseExamOnlyOutline 漏首列页码不把学习目标移进标题、全角｜选项容错、［N］#ref-N 清洗与同名双格式课件合并',async()=>{
  // 1. parseExamOnlyOutline recovers cleanly when model omits col-0 page spec (`title｜goal｜concepts｜refs`)
  const examDocs=[
    {id:'e1',name:'QM-2010.pdf',pages:[{text:''}]},
    {id:'e2',name:'QM-2014.pdf',pages:[{text:''},{text:''}]},
    {id:'e3',name:'QM-2018.pdf',pages:[{text:''},{text:''}]}
  ]
  const shiftedRaw=[
    '量子力学基本假设与全同性原理｜辨析基本假设、实验依据及各原理的区别，明确适用条件｜基本假设、全同性原理、Pauli不相容｜E1:P1, E2:P1',
    'Ehrenfest定理与波包演化｜由 Ehrenfest 定理分析波包中心运动，求解高斯波包演化并判断扩散｜Ehrenfest定理、高斯波包｜E2:P2',
    'Dirac方程与旋量解｜掌握 Dirac 方程的建立、旋量结构及场和矩阵的洛伦兹变换性质｜Dirac方程、旋量解｜QM-2018 第2页'
  ].join('\n')
  const mapped=L.parseExamOnlyOutline(shiftedRaw,examDocs)
  assert.equal(mapped.length,3)
  assert.deepEqual(mapped.map(s=>s.title),['量子力学基本假设与全同性原理','Ehrenfest定理与波包演化','Dirac方程与旋量解'],'漏写首列页码时必须保留真实小节标题，绝不可把学习目标长句移入标题')
  assert.deepEqual(mapped.map(s=>s.doc),['e1','e2','e3'],'应从尾列引用和年份自动定位对应试卷，不得全部堆在第一份试卷')
  assert.equal(mapped[1].start,1,'E2:P2 应映射到 0-based 第1页')
  assert.equal(mapped[2].start,1,'QM-2018 第2页 应映射到 e3 的 0-based 第1页')

  // 2. Fullwidth pipe `｜` option separator fallback in quiz blocks
  const fwQuiz=[
    '<<<Q',
    'kind: 单选',
    'q: 下列哪项属于流密码的典型特征？',
    'opt: 逐比特或逐字节加密｜只能对 128 位分组加密｜必须使用非对称密钥对｜不支持密钥流同步',
    'a: 逐比特或逐字节加密',
    'why: 流密码生成密钥流逐位异或明文。',
    'src: 1',
    'Q>>>'
  ].join('\n')
  const fwParsed=L.parseQuizDetailed(fwQuiz)
  assert.equal(fwParsed.items.length,1,'全角｜分隔的选择题选项应正常解析')
  assert.equal(fwParsed.items[0].options.length,4)
  assert.equal(fwParsed.items[0].answer,'逐比特或逐字节加密')

  // 3. Malformed `[text](［9］#ref-9)` ref link normalized to `[text](#ref-9)`
  assert.equal(L.stripStrayLectureAnnotations('### 1. [社会名流问题](［9］#ref-9) 与 [图论]([3]#ref-3)'),'### 1. [社会名流问题](#ref-9) 与 [图论](#ref-3)')

  // 4. Same-stem dual-format exports (`16-Making_Simple_Decisions.pdf` + `.ppt`) fold overlapping sections by body text even when titles differ slightly
  const {mergeOverlappingSpineSections}=await import('../material.mjs')
  const sameBody='Rational decisions expected utility function lottery axioms monotonicity substitutability continuity preference ordering decision theory'
  const docs=[
    {id:'dPdf',name:'16-Making_Simple_Decisions.pdf',pages:Array.from({length:15},()=>({text:sameBody}))},
    {id:'dPpt',name:'16-Making_Simple_Decisions.ppt',pages:Array.from({length:15},()=>({text:sameBody}))}
  ]
  const secs=[
    {id:'s1',doc:'dPdf',group:'第十五章 简单决策',start:0,end:14,title:'理性决策、预期效用与效用函数',concepts:'效用函数、公理'},
    {id:'s2',doc:'dPpt',group:'第十五章 简单决策',start:0,end:13,title:'期望效用与理性决策基础',concepts:'理性决策、期望效用'}
  ]
  const merged=mergeOverlappingSpineSections(secs,docs)
  assert.equal(merged.length,1,'同名双格式导出的重叠页段正文几乎一致时应折叠去重，不留单节残缺重复项')
  assert.equal(merged[0].links?.length,1)
})

test('v9.17: parseDocTriage 首页卷头冲突拦截与同卷竞争去重、自含题干真题识别、同卷配套解答配对防重复与单题大节配对',()=>{
  // 1. Regression for r54_sysust (`0607.pdf` 2009 A卷 full Q+A wrongly paired to `（已用）软件测试B卷.pdf` alongside `B卷答案.pdf`)
  const doc0607={
    id:'d1',
    name:'0607.pdf',
    type:'往年题',
    pages:[{text:'中山大学软件学院\n06、 07 级 软 件 工 程 专 业 (2009 学年秋季学期)\n《 软 件 测 试 技 术 》 期 末 试 题 答案(A 卷)\n一、判断对错、并说明理由（每小题 5 分，共 50 分）\n(1) A good tester relentlessly strives for perfection.\n答：错。好的测试员知道何时完美无法企及。\nA1: False.\n(2) Visiting all the states that a program has assures that you have traversed all transitions.\n答：错。不能保证遍历全部迁移。\nA2: False.\n(3) It is an unfair test to perform stress testing at the same time you perform load testing.\n答：错。任何测试都是合理的。\nA3: False.'}]
  }
  const docB={id:'d2',name:'（已用）软件测试B卷.pdf',type:'往年题',pages:[{text:'软件测试技术 期末试题 B卷'}]}
  const docBAns={id:'d3',name:'（已用）软件测试B卷答案.pdf',type:'往年题',pages:[{text:'一、选择 1.A 2.B 3.C 4.D'}]}
  assert.equal(L.hasSelfContainedExamQuestions(doc0607),true,'带每小题分值与完整英文题干+答：交替结构的 0607.pdf 必须识别为自含题干真题')
  const tri=L.parseDocTriage(
    'D1｜往年题｜是｜D2\nD2｜往年题｜否｜无\nD3｜往年题｜是｜D2',
    [doc0607,docB,docBAns]
  )
  const r1=tri.find(x=>x.id==='d1'), r3=tri.find(x=>x.id==='d3')
  assert.equal(r1.pairDocId,'','首页卷头标注 (A 卷) 的 0607.pdf 绝不得配给 B 卷')
  assert.equal(r1.isAnswerKey,false,'取消误配后的自含题干真题 0607.pdf 必须翻回 isAnswerKey=false 正常提取')
  assert.equal(r3.pairDocId,'d2','真实配套的 B卷答案.pdf 必须保留配对给 B卷.pdf')

  // Even without A/B header on docX, competing-pair dedup must still prefer `B卷答案.pdf` and unpair unrelated `misc09.pdf`!
  const docMisc={
    id:'d4',
    name:'misc09.pdf',
    type:'往年题',
    pages:[{text:'软件测试期末试卷\n(1) Explain why boundary value analysis complements equivalence partitioning.\n答：边界处最容易引入 off-by-one 缺陷。\n(2) Distinguish verification from validation with examples.\n答：验证确认做对，确认检验做对的事。\n(3) Describe statement coverage versus branch coverage.\n答：分支覆盖强于语句覆盖。'}]
  }
  const triComp=L.parseDocTriage('D1｜往年题｜是｜D2\nD2｜往年题｜否｜无\nD3｜往年题｜是｜D2',[docMisc,docB,docBAns])
  assert.equal(triComp.find(x=>x.id==='d4').pairDocId,'','同卷竞争时弱匹配文件不得抢占已有精确答案卷的 pairDocId')
  assert.equal(triComp.find(x=>x.id==='d4').isAnswerKey,false)
  assert.equal(triComp.find(x=>x.id==='d3').pairDocId,'d2')

  // 2. Regression for r54_hustca: `个人答案` strips cleanly in paperPairKey + findPairedExamPaper pairs full-copy solved exams
  assert.equal(L.paperPairKey('2024年复变函数与积分变换试题个人答案.pdf'),L.paperPairKey('2024年复变函数与积分变换试题.pdf'))
  const hustDocs=[
    {id:'p19',name:'2019.pdf',type:'往年题',scanPolicy:'digital',pages:[{},{},{},{}]},
    {id:'a19',name:'2019答案.pdf',type:'往年题',scanPolicy:'digital',aiAnswerKey:false,pages:Array.from({length:11},()=>({}))},
    {id:'p24',name:'2024年复变函数与积分变换试题.pdf',type:'往年题',scanPolicy:'digital',pages:[{},{},{}]},
    {id:'a24',name:'2024年复变函数与积分变换试题个人答案.pdf',type:'往年题',scanPolicy:'digital',aiAnswerKey:false,pages:[{},{},{},{},{},{}]}
  ]
  assert.equal(L.findPairedExamPaper(hustDocs[1],hustDocs)?.id,'p19','即使 aiAnswerKey=false，2019答案.pdf 也必须识别为 2019.pdf 的配套解答卷')
  assert.equal(L.findPairedExamPaper(hustDocs[3],hustDocs)?.id,'p24','2024年复变函数与积分变换试题个人答案.pdf 必须精确配对 2024试题.pdf')
  assert.equal(L.findPairedExamPaper(doc0607,[doc0607,docB,docBAns]),null,'0607.pdf 无同名无冲突原卷时不得误配')

  // 3. Companion answer stubs (`fromAnswerKey: true, aiAnswerPairDocId`) merge both MCQs and single-question Chinese major sections (`2019·七` <-> `七、解答1`) with 0 duplicate cards!
  const deduped=L.dedupeCuratedBankItems([
    {category:'exam',docId:'p19',docName:'2019.pdf',tag:'2019·一、1',kind:'单选',prompt:'复数 $(1+i)^i$ 的值为（ ）',options:['$e^{-\\pi/4}e^{i\\ln\\sqrt{2}}$','$e^{\\pi/4}$','$1$','$0$'],answer:'$e^{\\pi/4}$',answerSource:'ai',why:'AI',ref:{doc:'p19',i:0}},
    {category:'exam',docId:'p19',docName:'2019.pdf',tag:'2019·七',kind:'计算',prompt:'求一共形映射将区域 $D$ 映射到上半平面。',answer:'AI 推导',answerSource:'ai',why:'AI',ref:{doc:'p19',i:3}},
    {category:'exam',docId:'a19',docName:'2019答案.pdf',tag:'一、1',kind:'单选',prompt:'一、单选 第1题',answer:'A',answerSource:'official',why:'主值分支计算',fromAnswerKey:true,aiAnswerPairDocId:'p19',ref:{doc:'a19',i:4}},
    {category:'exam',docId:'a19',docName:'2019答案.pdf',tag:'七、解答1',kind:'计算',prompt:'七、计算 第1题',answer:'w = (z-i)/(z+i)',answerSource:'official',why:'官方分步解答',fromAnswerKey:true,aiAnswerPairDocId:'p19',ansFigs:[{page:8,figId:'P9-F1'}],ref:{doc:'a19',i:8}},
    {category:'exam',docId:'a19',docName:'2019答案.pdf',tag:'八、解答1',kind:'计算',prompt:'八、计算 第1题',answer:'unmatched stub',answerSource:'official',why:'无匹配题干应丢弃',fromAnswerKey:true,aiAnswerPairDocId:'p19',ref:{doc:'a19',i:9}}
  ])
  assert.equal(deduped.length,2,'配套答案存根应精确合入原卷且绝不产生任何重复或孤立答案卡')
  assert.equal(deduped[0].answerSource,'official')
  assert.equal(deduped[0].answer,'$e^{-\\pi/4}e^{i\\ln\\sqrt{2}}$')
  assert.equal(deduped[1].answerSource,'official')
  assert.equal(deduped[1].answer,'w = (z-i)/(z+i)','单题大节 `2019·七` 必须与 `七、解答1` 精确配对')
  assert.equal(deduped[1].ansFigs?.length,1)
})

test('v9.18: 单份短课件不挤掉完整复习大课、「答案版」精确配对防重复卡、及含「选5题每小题4分」自含题干参考答案识别',()=>{
  // 1. Regression for r55_thusys: 11p `1.pdf` must NOT drop 43p full-course review lecture `复习+往年期末小题，2017年春.pdf`!
  const docsSys=[
    {id:'s1',name:'1.pdf',type:'课件',pages:Array.from({length:11},()=>({text:'频率特性相角换算系统响应分析内容较多足够长的一页课件文本内容'}))},
    {id:'s2',name:'复习+往年期末小题，2017年春.pdf',type:'课件',pages:Array.from({length:43},()=>({text:'系统分析与控制总复习拉普拉斯变换传递函数状态方程校正极点配置'}))}
  ]
  const picked=L.pickSharedOutlineDocs(docsSys)
  assert.equal(picked.spine.length,2,'仅有 1 份 11 页单次课课件时绝不能把 43 页总复习大课挤出主干')
  assert.ok(picked.spine.some(d=>d.id==='s2'))

  // Still drops redundant review slides when a full multi-chapter slide set (>=3 decks) already exists
  const fullSlides=[
    {id:'c1',name:'Ch1.pdf',type:'课件',pages:Array.from({length:25},()=>({text:'Chapter 1 content '.repeat(12)}))},
    {id:'c2',name:'Ch2.pdf',type:'课件',pages:Array.from({length:25},()=>({text:'Chapter 2 content '.repeat(12)}))},
    {id:'c3',name:'Ch3.pdf',type:'课件',pages:Array.from({length:25},()=>({text:'Chapter 3 content '.repeat(12)}))},
    {id:'rev',name:'总复习.pdf',type:'课件',pages:Array.from({length:30},()=>({text:'Review summary '.repeat(12)}))}
  ]
  const pickedFull=L.pickSharedOutlineDocs(fullSlides)
  assert.equal(pickedFull.spine.length,3,'已有完整 3+ 份分章课件时仍应过滤冗余总复习课件')
  assert.equal(pickedFull.spine.some(d=>d.id==='rev'),false)

  // 2. Regression for r55_sysusolid: `答案版` pairs cleanly with original exam paper!
  assert.equal(
    L.paperPairKey('中山大学本科生期末考试试卷2015-2016年-A卷-答案版.pdf'),
    L.paperPairKey('中山大学本科生期末考试试卷2015-2016年-A卷.pdf'),
    '「答案版」后缀应剥离「版」字与原卷精确对齐'
  )
  const solidDocs=[
    {id:'a15',name:'中山大学本科生期末考试试卷2015-2016年-A卷.pdf',type:'往年题',scanPolicy:'digital',pages:[{},{},{}]},
    {id:'a15ans',name:'中山大学本科生期末考试试卷2015-2016年-A卷-答案版.pdf',type:'往年题',scanPolicy:'digital',pages:Array.from({length:8},()=>({}))}
  ]
  assert.equal(L.findPairedExamPaper(solidDocs[1],solidDocs)?.id,'a15')

  // 3. Regression for r55_sysusolid: unpaired `固体物理2012级期末考卷 B卷参考答案.pdf` with `---一、名词解释题（选5题，每小题4分，共20分）` is recognized as self-contained!
  const b2012={
    id:'b12',
    name:'固体物理2012级期末考卷 B卷参考答案.pdf',
    type:'往年题',
    pages:[{text:'中山大学本科生期末考试\n------------以下为试题区域，共五道大题，总分 100 分,考生请在答题纸上作答-----------一、名词解释题（选5题，每小题4分，共20分）\n1. 晶胞：反映晶体对称性的最小体积重复单元。\n2. 晶面指数：用于表征一族相互平行晶面取向的一组互质整数数字。\n3. 能态密度：单位体积中动量空间中等能面附近的状态数目。\n4. 费米面：绝对零度下区分电子占据与未占据的等能面。'}]
  }
  assert.equal(L.hasSelfContainedExamQuestions(b2012),true,'含试题区域分隔符与「选5题，每小题4分」的未配对完整答案卷必须识别为自含题干真题')
})

test('v9.19: outline_first 错位页码按章名自动校回真实页、Tutorial.ppt 不混入完整分章课件主干、多属性判断题转简答保活',()=>{
  // 1. Regression for r56_sysuegov: model wrote sequential index `6` for 第六章 on a 9-page outline where 第六章 is actually on P3 and 第十章 is on P6!
  const egovDoc={
    id:'egov',
    name:'电子政务导论提纲.doc',
    pages:[
      {text:'第一章 电子政务概要\n1. 电子政务（P6）'},
      {text:'第三章 电子政务与政府管理模式的变革\n第四章 电子政务的运营理念'},
      {text:'第五章 政府内部的电子化公务处理\n第六章 政府电子化公共服务'},
      {text:'第七章 政府信息资源开发利用与管理'},
      {text:'第八章 电子政务安全管理\n第九章 电子政务法制建设'},
      {text:'第十章 政府流程的设计与优化'},
      {text:'第十一章 中国电子政务发展战略'},
      {text:'第十二章 中国电子政务的发展基础'}
    ]
  }
  const shiftedPlan=[
    '1｜第一章 :: 电子政务概要｜掌握概念｜电子政务',
    '3｜第三章 :: 电子政务与政府管理模式的变革｜理解变革｜管理模式',
    '6｜第六章 :: 政府电子化公共服务｜掌握公共服务｜公共服务',
    '6｜第十章 :: 政府流程的设计与优化｜掌握流程优化｜政府流程'
  ].join('\n')
  const fixed=L.parseOutlineItemsPlan(shiftedPlan,egovDoc,[],'general')
  assert.equal(fixed.length,4)
  assert.equal(fixed[0].start,0,'第一章在 P1 (index 0)')
  assert.equal(fixed[1].start,1,'第三章误标第3页应自动校回真实所在的 P2 (index 1)')
  assert.equal(fixed[2].start,2,'第六章误标第6页（实为第十章）应自动校回真实所在的 P3 (index 2)')
  assert.equal(fixed[3].start,5,'第十章本来就匹配 P6 (index 5)，保持不变')

  // 2. Regression for r56_sjtusig: Tutorial.ppt moves to companion dock when full Ch1..Ch7 slides exist,
  //    but stays in spine when tutorials ARE the only slides!
  const sigSlides=[
    {id:'c1',name:'ch1-Introduction.ppt',type:'课件',pages:Array.from({length:40},()=>({text:'Signals '.repeat(15)}))},
    {id:'c2',name:'ch2-LTI.ppt',type:'课件',pages:Array.from({length:40},()=>({text:'LTI '.repeat(15)}))},
    {id:'c3',name:'Ch3-Fourier.ppt',type:'课件',pages:Array.from({length:40},()=>({text:'Fourier '.repeat(15)}))},
    {id:'tut',name:'Tutorial.ppt',type:'课件',pages:Array.from({length:42},()=>({text:'Exercises '.repeat(15)}))}
  ]
  const sigPick=L.pickSharedOutlineDocs(sigSlides)
  assert.equal(sigPick.spine.length,3,'已有完整分章课件时 Tutorial.ppt 应自动归入配套参考区，不重复列出第2–7章')
  assert.equal(sigPick.spine.some(d=>d.id==='tut'),false)
  const tutOnly=L.pickSharedOutlineDocs([sigSlides[3]])
  assert.equal(tutOnly.spine.length,1,'仅有 Tutorial 课件时仍应保留作主干')

  // 3. Regression for r56_sjtusig: multi-property judgment (`因果；非线性；时不变。`) converts cleanly to 简答 instead of being skipped!
  const multiJudge=[
    '<<<Q',
    'kind: 判断',
    'q: 对系统 $y[n]=(\\frac12)^{n+1}x^3[n-1]$，判断其是否因果，并判断它是否为线性时不变系统。',
    'opt: 无',
    'a: 因果；非线性；时不变。',
    'why: 输出只依赖 $x[n-1]$ 故因果；含三次方故非线性；时移不变。',
    'src: 1',
    'Q>>>'
  ].join('\n')
  const parsedJ=L.parseQuizDetailed(multiJudge)
  assert.equal(parsedJ.items.length,1,'多属性复合判断题应自动转为简答卡保活，不得静默丢弃')
  assert.equal(parsedJ.items[0].kind,'简答')
})

test('Issue #9: 52 份 1500 页资料连续切换主干资料缓存命中无卡顿，且页面变更/OCR/改类型自动失效',async()=>{
  const makePages=(n,kind)=>Array.from({length:n},(_,i)=>({
    title:`第${(i%10)+1}章 知识点 ${i+1}`,
    text:Array.from({length:28},(_,li)=>
      li===0?'某高校课程讲义页眉 2026':
      li===27?`第 ${i+1} 页`:
      `这是第 ${i+1} 页第 ${li} 行正文内容 (${kind}-${i}-${li})，包含 Cache / Pipeline / Virtual Memory。`
    ).join('\n')
  }))
  const docs=[]
  const specs=[['课件',18,30],['讲义',12,28],['老师重点',6,25],['课本',4,80],['笔记',8,12],['往年题',4,9]]
  let id=0
  for(const [type,count,pEach] of specs){
    for(let i=0;i<count;i++){
      docs.push({id:`d-${++id}`,name:`第${i+1}讲_${type}_${id}.pdf`,ext:'pdf',type,scanPolicy:'digital',pages:makePages(pEach,type)})
    }
  }
  // 1. Warm once (initial open)
  const first=L.pickSharedOutlineDocs(docs,null)
  assert.equal(first.spine.length,18)

  // 2. 10 consecutive custom backbone toggles should hit both scan & recommended caches (<100ms total; previously ~4500-13000ms)
  const t0=performance.now()
  for(let k=1;k<=10;k++){
    const ids=docs.slice(0,k+5).map(d=>d.id)
    const r=L.pickSharedOutlineDocs(docs,ids)
    assert.equal(r.spine.length,k+5)
    assert.equal(r.isCustom,true)
    assert.equal(r.recommended.length,18)
  }
  const elapsed=performance.now()-t0
  assert.ok(elapsed<100,`10 次 52 份资料主干切换总耗时应 < 100ms，实测 ${elapsed.toFixed(2)}ms`)

  // 3. Returned scan result copy must not pollute internal cache
  const scanRes=L.isScannedOrPhotoDoc(docs[0])
  assert.equal(scanRes.isScanDoc,false)
  scanRes.isScanDoc=true
  assert.equal(L.isScannedOrPhotoDoc(docs[0]).isScanDoc,false,'外部修改返回对象不得污染缓存')

  // 4. Cache invalidates automatically when pages are mutated/replaced (e.g. scan->OCR or file replacement) or type changes
  const mutDoc={
    id:'mut-1',
    name:'扫描教材.pdf',
    ext:'pdf',
    type:'课本',
    pages:Array.from({length:6},()=>({text:'',scan:true}))
  }
  assert.equal(L.isScannedOrPhotoDoc(mutDoc).isScanDoc,true)
  // Replace pages with digital text -> cache must invalidate immediately
  mutDoc.pages=Array.from({length:6},(_,i)=>({text:`第 ${i+1} 章 完整数字版教材正文内容，介绍操作系统虚拟内存与调度原理。`}))
  assert.equal(L.isScannedOrPhotoDoc(mutDoc).isScanDoc,false,'替换 pages 为数字文本后扫描件缓存应自动失效')
  // In-place page mutation (marking scan/garbled & clearing text) -> cache must also invalidate
  for(const p of mutDoc.pages){p.text='';p.scan=true;p.garbled=true}
  assert.equal(L.isScannedOrPhotoDoc(mutDoc).isScanDoc,true,'原地修改页面文本/标记后扫描件缓存应自动失效')

  // 5. pickSharedOutlineDocs recommended cache invalidates when a doc's type changes
  const mutDocs=[
    {id:'a',name:'Ch1.pdf',ext:'pdf',type:'课件',pages:makePages(6,'s1')},
    {id:'b',name:'Ch2.pdf',ext:'pdf',type:'讲义',pages:makePages(6,'h1')}
  ]
  assert.deepEqual(L.pickSharedOutlineDocs(mutDocs).recommended.map(d=>d.id),['a'])
  mutDocs[1].type='课件'
  assert.deepEqual(L.pickSharedOutlineDocs(mutDocs).recommended.map(d=>d.id),['a','b'],'资料类型变化后推荐缓存应自动失效')

  // 6. Frontend regression: buildSpinePicker forwards picked result to onChange and buildTopicStyleCard updates in place
  const studyUiSrc=await fs.readFile(join(__dirname,'../web/study.js'),'utf8')
  assert.match(studyUiSrc,/const nextPicked=renderPicker\(\)\s*\n\s*onChange\?\.\(nextPicked\)/)
  assert.match(studyUiSrc,/syncHeaderBadges\(picked,dirty\)/)
})
