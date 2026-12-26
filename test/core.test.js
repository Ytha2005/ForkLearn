const test=require('node:test')
const assert=require('node:assert/strict')
const F=require('../web/core.js')

test('重复引文、表情、Markdown 和跨段选择使用显示文字定位',()=>{
  const m=F.message('assistant','🟢 **原文**\n第二处 `原文`\n```js\nfoo()\n```')
  const shown=F.visible(m)
  assert.equal(shown,'🟢 原文\n第二处 原文\nfoo()\n')
  const i=shown.lastIndexOf('原文')
  const a=F.anchor(m,i,i+2)
  assert.equal(a.quote,'原文')
  assert.notEqual(a.start,shown.indexOf('原文'))
  assert.equal(F.anchor(m,i,i+8).quote,'原文\nfoo()')
  assert.throws(()=>F.anchor(m,i,i+100))
})
test('侧边首问只携带所选文字，排除父节点全文、其他分支和历史',()=>{
  const m=F.message('assistant','先读依赖，再看更新')
  const r=F.root('主线','Codex',[m,F.message('user','未来内容')])
  const a=F.child(r,F.anchor(m,2,4),'依赖是什么')
  const b=F.child(r,F.anchor(m,7,9),'更新是什么')
  const reply=F.message('assistant','属性的订阅者')
  a.messages.push(reply,F.message('user','分支后续内容'))
  const t=F.child(a,F.anchor(reply,3,6),'举个例子')
  const nodes=[r,b,a,t,F.root('无关','other',[F.message('user','隐私')])]
  const prompt=F.prompt(nodes,t)
  assert.equal(prompt,'「订阅者」\n举个例子')
  assert.match(prompt,/订阅者/)
  assert.match(prompt,/举个例子/)
  assert.doesNotMatch(prompt,/更新是什么|未来内容|分支后续内容|隐私/)
  assert.deepEqual(F.path(nodes,t),[r,a,t])
})
test('长上下文依然包含选中的原话',()=>{
  const m=F.message('assistant','x'.repeat(30000)+'终点')
  const r=F.root('主','文本',[m])
  const t=F.child(r,F.anchor(m,30000,30002),'如何理解')
  const prompt=F.prompt([r,t],t)
  assert.match(prompt,/终点/)
  assert.ok(prompt.length<16000)
})
test('Codex JSONL 排除工具、推理和重复事件',()=>{
  const record=(role,text)=>({type:'response_item',payload:{type:'message',role,content:[{type:'output_text',text}]}})
  const data=F.parse([record('developer','internal'),record('user','问题'),record('assistant','回答'),
    {type:'event_msg',payload:{type:'agent_message',message:'回答'}},
    {type:'response_item',payload:{type:'reasoning',text:'hidden'}}].map(v=>JSON.stringify(v)).join('\n'))
  assert.equal(data.source,'Codex')
  assert.deepEqual(data.messages.map(v=>v.text),['问题','回答'])
})
test('Claude Code JSONL 只收录文本块',()=>{
  const record=(type,content)=>({type,message:{role:type,content}})
  const data=F.parse([record('user','原问题'),record('assistant',[{type:'text',text:'解释'},{type:'tool_use'}]),
    record('user',[{type:'tool_result',text:'原始返回值'}])].map(v=>JSON.stringify(v)).join('\n'))
  assert.equal(data.source,'Claude Code')
  assert.deepEqual(data.messages.map(v=>v.text),['原问题','解释'])
})
test('备份可还原，拒绝断裂引用、循环及损坏文件',()=>{
  const m=F.message('assistant','原文')
  const r=F.root('主','文本',[m])
  const a=F.child(r,F.anchor(m,0,2),'什么')
  const nodes=[r,a]
  const parse=()=>F.parse(JSON.stringify({format:'forklearn/v1',nodes}))
  assert.deepEqual(parse().nodes.map(n=>n.title),['主','什么'])
  a.anchor.quote='伪造'
  assert.throws(parse)
  a.anchor=F.anchor(a.messages[0],0,2)
  a.parent=a.id
  assert.throws(parse)
  assert.throws(()=>F.parse('{oops','bad.jsonl'))
})
test('复用同一助手只传四个字，换助手不带会话句柄，可选择只发问题',()=>{
  const n=F.root('主','Codex',[F.message('assistant','原文很长'.repeat(5000))])
  n.thread={engine:'codex',key:'original'}
  const p=F.prepare(n,'codex','举个例子')
  assert.equal(p.prompt,'举个例子')
  assert.equal(p.thread,'original')
  const next=F.prepare(n,'agy','举个例子')
  assert.equal(next.thread,undefined)
  assert.ok(next.prompt.length<660)
  assert.equal(F.prepare(n,'claude','举个例子',true).prompt,'举个例子')
})
test('跟随中的记录不可恢复时拒绝发送，明确选择独立提问后预览与实际输入一致',()=>{
  const record=(native,engine='agy')=>{
    const n=F.root('主','Antigravity',[F.message('user','看看项目'),F.message('assistant','很长的回答'.repeat(400))])
    n.link={engine,key:'k'.repeat(64),version:'1',native}
    return n
  }
  // App 与 IDE 日志没有原生编号，CLI 有
  for(const native of [false,undefined]) {
    const n=record(native), before=structuredClone(n)
    const p=F.route(n,'agy','读一下 src 目录')
    assert.equal(p.kind,'blocked')
    assert.equal(p.prompt,'')
    assert.equal(p.source,undefined)
    assert.equal(p.thread,undefined)
    assert.equal(p.detach,false)
    assert.deepEqual(n,before)
  }
  const cli=F.route(record(true),'agy','读一下 src 目录')
  assert.equal(cli.kind,'origin')
  assert.equal(cli.source,'k'.repeat(64))
  assert.equal(cli.prompt,'读一下 src 目录')
  assert.deepEqual([cli.tools,cli.mode],[true,'ask'])
  assert.equal(F.route({...record(true),link:{...record(true).link,error:'会话已不在原位置'}},'agy','问').kind,'blocked')
  // 换助手也算离开原会话，需要显式选择
  assert.equal(F.route(record(true),'claude','问').kind,'blocked')
  assert.equal(F.route(record(false),'api','问').kind,'blocked')
  const app=record(false), before=structuredClone(app)
  const alone=F.route(app,'agy','读一下 src 目录',{standalone:true})
  assert.equal(alone.kind,'study')
  assert.equal(alone.source,undefined)
  assert.equal(alone.detach,true)
  assert.equal(alone.prompt,F.prepare(app,'agy','读一下 src 目录').prompt)
  assert.ok(alone.prompt.endsWith('\n读一下 src 目录'))
  assert.equal(F.route(app,'agy','问',{standalone:true,minimal:true}).prompt,'问')
  assert.deepEqual(app,before)
  // 已停止跟随的节点和普通分支直接走独立会话
  assert.equal(F.route({...app,localOnly:true},'agy','问').kind,'study')
  assert.equal(F.route({...app,localOnly:true},'agy','问').detach,false)
  const branch=F.route({anchor:{quote:'选段'},messages:[]},'codex','什么意思')
  assert.deepEqual([branch.kind,branch.prompt,branch.detach],['study','「选段」\n什么意思',false])
  assert.equal(F.route(app,'manual','问').kind,'manual')
})
test('原会话增长保留已有消息 ID，原文变化则拒绝覆盖',()=>{
  const a=F.message('assistant','原文')
  const node=F.mergeHistory([a],[{role:'assistant',text:'原文'},{role:'user',text:'更新'}])
  assert.equal(node[0].id,a.id)
  assert.equal(node[1].text,'更新')
  assert.throws(()=>F.mergeHistory(node,[{role:'assistant',text:'已改'}]))
})
test('按界面角色读取 Codex 分页历史，过滤进度事件',()=>{
  const entries=[
    {type:'userMessage',content:[{type:'text',text:'第一问'}]},
    {type:'agentMessage',phase:'commentary',text:'我会检查'},
    {type:'agentMessage',phase:'final_answer',text:'结果'}]
  assert.deepEqual(F.parse(JSON.stringify(entries)).messages.map(m=>m.text),['第一问','结果'])
})
test('Antigravity 仅保留 USER_REQUEST，忽略界面元信息',()=>{
  const rows=[{type:'USER_INPUT',content:'<USER_REQUEST>什么是树？</USER_REQUEST>\n<ADDITIONAL_METADATA>隐藏</ADDITIONAL_METADATA>'},
    {type:'PLANNER_RESPONSE',thinking:'隐藏',content:'节点组成的结构'}]
  assert.deepEqual(F.parse(JSON.stringify(rows)).messages.map(m=>m.text),['什么是树？','节点组成的结构'])
})
test('Claude 忽略任务通知和登录错误，不误删实际文字',()=>{
  const rows=[{type:'user',message:{role:'user',content:'<task-notification>不显示</task-notification>'}},
    {type:'user',message:{role:'user',content:'<system-reminder>隐藏</system-reminder>\n实际问题'}},
    {type:'assistant',isApiErrorMessage:true,message:{role:'assistant',content:'401'}}]
  assert.deepEqual(F.parse(JSON.stringify(rows)).messages.map(m=>m.text),['实际问题'])
})
test('删除分支包含已归档后代，保留兄弟分支和其他会话',()=>{
  const a={id:'a',parent:null},b={id:'b',parent:null,archived:true}
  const branch={id:'x',parent:'a'},sibling={id:'y',parent:'a'}
  const archived={id:'z',parent:'x',archived:true},leaf={id:'leaf',parent:'z'}
  const nodes=[leaf,sibling,b,archived,a,branch]
  assert.deepEqual(F.subtree(nodes,branch),new Set([branch,archived,leaf]))
  assert.deepEqual(F.subtree(nodes,a),new Set([a,branch,sibling,archived,leaf]))
  assert.deepEqual(F.subtree(nodes,b),new Set([b]))
})
test('对话树 Markdown 导出支持路径、考前盲区清单、分支子树与全树，排除已归档节点',()=>{
  const r=F.root('线性代数','学习主题',[
    F.message('user','什么是特征值？'),
    Object.assign(F.message('assistant','满足 Av=λv 的标量 λ。'),{refs:[{doc:'d1',i:2}]})
  ])
  const a=F.anchor(r.messages[1],0,6)
  const b1=Object.assign(F.child(r,a,'为什么需要求行列式 det(A-λI)=0？'),{label:'考前重点'})
  b1.messages.push(F.message('assistant','因为非零解存在当且仅当矩阵奇异。'))
  const b2=Object.assign(F.child(r,a,'相似矩阵的特征值相同吗？'),{done:true})
  b2.messages.push(F.message('assistant','相同，特征多项式不变。'))
  const b3=Object.assign(F.child(r,a,'已归档的误问'),{archived:true})
  const nodes=[r,b1,b2,b3]
  const cap=ref=>ref.doc+':p.'+(ref.i+1)
  const reviewMd=F.exportTreeMarkdown(nodes,r,{mode:'review',caption:cap})
  assert.ok(reviewMd.includes('考前重点')&&reviewMd.includes('det(A-λI)=0'))
  assert.ok(!reviewMd.includes('相似矩阵')&&!reviewMd.includes('已归档的误问'))
  const pathMd=F.exportTreeMarkdown(nodes,r,{mode:'path',targetId:b1.id,caption:cap})
  assert.ok(pathMd.includes('d1:p.3')&&pathMd.includes('非零解存在')&&!pathMd.includes('相似矩阵'))
  const allMd=F.exportTreeMarkdown(nodes,r,{mode:'all',caption:cap})
  assert.ok(allMd.includes('相似矩阵')&&allMd.includes('det(A-λI)=0')&&!allMd.includes('已归档的误问'))
  assert.deepEqual(F.branchStats(nodes,r),{total:2,done:1,todo:1})
  assert.deepEqual(F.branchStats(nodes,b1),{total:0,done:0,todo:0})
})

test('有组织对话核心：脉络目录、收藏与结论汇总、汇入主线、搜索片段、结构化纪要与安全上下文附带',()=>{
  const q1=F.message('user','Redis 和 PostgreSQL 选哪个做任务队列？')
  const a1=F.message('assistant','先看约束。\n\n**01　吞吐与延迟**\nRedis 极快。\n```sql\n## not a heading inside code\nSELECT 1;\n```\n## 02 持久化与事务\nPostgreSQL 与业务库强一致。')
  a1.pinned=true
  const q2=F.message('user','单机 8G 内存怎么选？')
  const a2=F.message('assistant','低并发直接用 PG SKIP LOCKED，免维护第二套组件。')
  const r=F.root('队列选型','Claude Code',[q1,a1,q2,a2])
  r.brief='单机 8G 内存，团队熟悉 SQL，追求低运维成本'
  r.pinned=true
  const b1=F.child(r,F.anchor(a1,0,4),'PG 吞吐上限是多少？')
  b1.label='性能'
  b1.takeaway='单机 PG SKIP LOCKED 稳定支持每秒数千任务，足够当前量级。'
  b1.messages.push(F.message('assistant','实测单表数千 TPS 没问题。'))
  const b2=F.child(r,F.anchor(q1,0,5),'换模型对比：从运维视角看')
  b2.done=true
  b2.messages.push(F.message('assistant','少一个中间件能减少一半故障点。'))
  const b3=F.child(r,F.anchor(a1,0,4),'已归档误问')
  b3.archived=true
  b3.takeaway='不应出现在统计中'
  b3.messages[0].pinned=true
  const nodes=[r,b1,b2,b3]

  // 1. 脉络目录：提取轮次、Markdown 标题与编号粗体标题，忽略代码块里的 ##
  const out=F.outline(nodes,r)
  assert.equal(out.length,2)
  assert.equal(out[0].pinned,true)
  assert.equal(out[0].branchCount,2)
  assert.deepEqual(out[0].headings,['01　吞吐与延迟','02 持久化与事务'])

  // 2. 收藏、结论与结论看板汇总（排除已归档节点）
  const sum=F.treeSummary(nodes,r)
  assert.equal(sum.total,3)
  assert.equal(sum.branches,2)
  assert.equal(sum.done,1)
  assert.equal(sum.todo,1)
  assert.equal(sum.pinnedCount,1)
  assert.equal(sum.takeawayCount,1)
  assert.equal(sum.byLabel.length,1)
  assert.equal(sum.byLabel[0].label,'性能')

  // 3. 多分支结论汇入主线与综合总结草稿（纯自然语言，不要求 JSON）
  const carry=F.composeCarry([b1,b2])
  assert.match(carry,/【分支结论汇入】/)
  assert.match(carry,/稳定支持每秒数千任务/)
  assert.match(carry,/少一个中间件/)
  const synth=F.composeCarry([b1,b2],{goal:'synthesize'})
  assert.match(synth,/合并整理/)
  assert.doesNotMatch(synth,/JSON/i)

  // 4. 跨树检索返回按相关性排序的结果与上下文片段
  const hits=F.searchTree(nodes,'SKIP LOCKED',{study:false})
  assert.ok(hits.length>=2)
  assert.ok(hits.some(h=>h.node===b1&&h.kind==='结论'))
  assert.ok(hits.some(h=>h.node===r&&h.mid===a2.id))
  assert.equal(F.searchTree(nodes,'不应出现在统计中',{study:false}).length,0)
  assert.equal(F.searchTree(nodes,'不应出现在统计中',{study:false,includeArchived:true}).length,1)

  // 5. 结构化对话纪要导出（digest）包含背景、结论、收藏与待探索分支
  const digest=F.exportTreeMarkdown(nodes,r,{mode:'digest'})
  assert.match(digest,/## 会话背景与目标/)
  assert.match(digest,/单机 8G 内存/)
  assert.match(digest,/## 核心结论（1）/)
  assert.match(digest,/## 收藏要点（1）/)
  assert.match(digest,/## 待消化 \/ 待探索分支（1）/)
  assert.doesNotMatch(digest,/不应出现在统计中/)

  // 6. 显式附带会话背景与收藏只对非原生续聊生效，跟随原会话严格保持只发新问题
  const extras={brief:r.brief,pins:[{title:r.title,text:a1.text}]}
  const standalonePlan=F.route(r,'claude','给出最终落地方案',{extras})
  assert.match(standalonePlan.prompt,/【会话背景】/)
  assert.match(standalonePlan.prompt,/【参考收藏】/)
  assert.match(standalonePlan.label,/背景/)
  const minimalPlan=F.route(r,'claude','只问这个',{minimal:true,extras})
  assert.equal(minimalPlan.prompt,'只问这个')
  const nativeNode={...r,link:{engine:'agy',key:'k'.repeat(64),version:'1',native:true}}
  const nativePlan=F.route(nativeNode,'agy','继续',{extras})
  assert.equal(nativePlan.kind,'origin')
  assert.equal(nativePlan.prompt,'继续')

  // 7. 备份校验支持并保护新增可选元数据
  const parsed=F.parse(JSON.stringify({format:'forklearn/v1',nodes}))
  assert.equal(parsed.nodes[0].brief,r.brief)
  assert.equal(parsed.nodes[0].pinned,true)
  assert.equal(parsed.nodes[1].takeaway,b1.takeaway)
  const bad=structuredClone(nodes)
  bad[0].pinned='yes'
  assert.throws(()=>F.validate(bad))
})

test('学习主题的章节节点挂在主题根节点下，不需要引文；其他子节点仍必须引文',()=>{
  const root=F.root('操作系统','学习主题',[F.message('assistant','可以直接提问')])
  const chapter={...F.root('虚拟内存','学习主题',[F.message('user','讲解本节 · 标准'),F.message('assistant','先看页表')]),parent:root.id,chapter:'sec-3'}
  const m=chapter.messages[1]
  const branch=F.child(chapter,F.anchor(m,0,2),'为什么要页表？')
  assert.doesNotThrow(()=>F.validate([root,chapter,branch]))
  // A chapter node must hang off the topic root, and carries no quote.
  assert.throws(()=>F.validate([root,chapter,{...F.root('嵌套','学习主题',[F.message('user','x')]),parent:chapter.id,chapter:'sec-4'}]))
  assert.throws(()=>F.validate([root,{...chapter,anchor:branch.anchor}]))
  assert.throws(()=>F.validate([root,{...chapter,chapter:''}]))
  // Without a chapter id, a child still needs a quote.
  const {chapter:_,...plain}=chapter
  assert.throws(()=>F.validate([root,plain]))
  // Sending from a chapter node: no quote to prepend, the question goes as is.
  const fresh={...chapter,messages:[F.message('user','讲解本节')]}
  assert.equal(F.route(fresh,'claude','讲解本节').prompt,'讲解本节')
})

test('「标为不懂」的待问位置随节点备份，必须引用本节点消息里的原文',()=>{
  const root=F.root('会话','Claude Code',[F.message('user','问'),F.message('assistant','自注意力用 Q、K、V 计算')])
  const m=root.messages[1]
  const a=F.anchor(m,4,11)
  assert.doesNotThrow(()=>F.validate([{...root,unclear:[{id:'u1',...a}]}]))
  assert.throws(()=>F.validate([{...root,unclear:[{id:'u1',...a,mid:'nope'}]}]))
  assert.throws(()=>F.validate([{...root,unclear:[{id:'u1',...a,end:a.end+1}]}]))
  assert.throws(()=>F.validate([{...root,unclear:'x'}]))
})

test('本节练习作为独立专属节点可挂在章节节点或主题根节点下，单题答疑作为其子分支',()=>{
  const root=F.root('操作系统','学习主题',[F.message('assistant','导览')])
  const chapter={...F.root('虚拟内存','学习主题',[F.message('user','讲这一节'),F.message('assistant','TLB 原理')]),parent:root.id,chapter:'sec-3'}
  const qMsg=F.message('assistant','单选｜TLB 的作用？｜加速地址转换｜缓存页表项｜1｜加速地址转换¦扩大内存')
  const practice={...F.root('练习 · 虚拟内存','学习主题',[F.message('user','出练习'),qMsg]),parent:chapter.id,practice:'sec-3'}
  const rootPractice={...F.root('练习 · 进程调度','学习主题',[]),parent:root.id,practice:'sec-1'}
  const doubt=F.child(practice,F.anchor(qMsg,3,11),'为什么不是扩大内存？')
  assert.doesNotThrow(()=>F.validate([root,chapter,practice,rootPractice,doubt]))
  assert.throws(()=>F.validate([root,chapter,{...practice,chapter:'sec-3'}]))
  assert.throws(()=>F.validate([root,chapter,{...practice,anchor:doubt.anchor}]))
  assert.throws(()=>F.validate([root,chapter,practice,doubt,{...rootPractice,parent:doubt.id}]))
})

test('单张课件子提问节点（pageAsk）挂在所属章节节点下，且全局搜索支持多关键词交集匹配',()=>{
  const root=F.root('课程主题','学习主题',[])
  root.study={docs:[],sections:[],notes:[],quizzes:[]}
  const chapter={...F.root('框架表示法与专家系统','学习主题',[]),parent:root.id,chapter:'sec-7'}
  const slideQ={
    ...F.root('第 77 页：地震框架槽与侧面怎么区分','Claude Code',[
      F.message('user','地震框架里的槽和侧面有什么区别？'),
      F.message('assistant','框架由槽组成，每个槽又包含若干侧面用于描述属性约束。')
    ]),
    parent:chapter.id,
    pageAsk:{doc:'doc-1',i:76}
  }
  assert.doesNotThrow(()=>F.validate([root,chapter,slideQ]))
  // Invalid pageAsk shapes or attaching pageAsk to a practice node must fail validation
  const practice={...F.root('练习','学习主题',[]),parent:chapter.id,practice:'sec-7'}
  assert.throws(()=>F.validate([root,chapter,{...slideQ,pageAsk:{doc:'',i:0}}]))
  assert.throws(()=>F.validate([root,chapter,{...slideQ,pageAsk:{doc:'doc-1',i:-1}}]))
  assert.throws(()=>F.validate([root,chapter,practice,{...slideQ,parent:practice.id}]))

  // Multi-token AND search (including cross-field title + body matching!)
  const hits=F.searchTree([root,chapter,slideQ],'第 77 页 属性约束',{study:true})
  assert.equal(hits.length,1)
  assert.equal(hits[0].node.id,slideQ.id)
  assert.equal(F.searchTree([root,chapter,slideQ],'地震 不存在词',{study:true}).length,0)
})

test('searchTree 摘要切片在含 Unicode 大小写伸缩字符时仍精确对齐命中词，且未讲章节直接提问留在当前章节',()=>{
  const prefix='İ'.repeat(30)+'前导说明文字，用于验证不会因为大小写字符长度变化而偏离命中词：'
  const root=F.root('知识工程','学习主题',[])
  root.study={docs:[],sections:[],notes:[],quizzes:[]}
  const chapter={
    ...F.root('产生式表示法与产生式系统','学习主题',[
      F.message('user','产生式系统和普通程序有什么区别？'),
      F.message('assistant',prefix+'冲突消解策略决定哪条产生式规则优先触发。')
    ]),
    parent:root.id,
    chapter:'sec-6'
  }
  assert.doesNotThrow(()=>F.validate([root,chapter]))
  const hits=F.searchTree([root,chapter],'冲突消解策略',{study:true})
  assert.equal(hits.length,1)
  assert.ok(hits[0].snippet.includes('冲突消解策略'))
  assert.equal(hits[0].mid,chapter.messages[1].id)
})

test('exportTreeMarkdown: 解除长篇截断、合并连续页码出处、清洗内部死链并保留多段精讲（过滤旧版重讲）',()=>{
  const vm=require('node:vm')
  const fs=require('node:fs')
  const path=require('node:path')

  const root=F.root('概率论与数理统计','学习主题',[])
  root.study={docs:[{id:'d1',name:'第2章 随机变量的分布与数字特征.ppt'}],sections:[{id:'sec-2',doc:'d1',start:0,end:65}],notes:[],quizzes:[]}

  const oldTeach=Object.assign(F.message('assistant','旧版被覆盖的精讲内容不应出现在导出里'),{task:'teach',refs:[{doc:'d1',i:0}]})
  const part1Body='## 第一部分：离散型分布\n\n对照[产品抽检](#ref-65)直接套用 0-1 分布。\n\n![均匀分布示意图](#ref-2)\n\n{{refimg: 3 | 分布律表}}\n\n<<<FIGCACHE\npage=1 desc="temp"\nFIGCACHE>>>\n\n```md\n[代码块里的链接](#ref-1) 不应被修改\n```\n\n'+'这是用于验证零截断的长段落内容，需要完整保留到文档末尾。'.repeat(180)
  const part2Body='\n\n## 第66页：n个点上的均匀分布\n\n$$\nEX = \\frac{1}{n}\\sum_{i=1}^{n} x_i\n$$\n\n完整结尾标记_END_OF_LECTURE'
  const refs66=Array.from({length:66},(_,i)=>({doc:'d1',i}))
  const teachPart1=Object.assign(F.message('assistant',part1Body),{task:'teachPart',refs:refs66.slice(0,33)})
  const teachPart2=Object.assign(F.message('assistant',part2Body.trim()),{task:'teachPart',refs:refs66.slice(33)})
  const followQ=F.message('user','为什么均值等于 1/n 求和？')
  const followA=Object.assign(F.message('assistant','因为每个点等概率出现，概率权重都是 1/n。\n\n$$\nE[X] = \\sum_{i=1}^n x_i \\cdot \\frac{1}{n}\n$$'),{pinned:true,refs:refs66})

  const chapter={
    ...F.root('第2章 随机变量的分布与数字特征','学习主题',[
      F.message('user','讲解本节 · 理解'),oldTeach,
      F.message('user','讲解本节 · 第 1 段'),teachPart1,
      F.message('user','继续讲解 · 第 2 段'),teachPart2,
      followQ,followA
    ]),
    parent:root.id,
    chapter:'sec-2'
  }
  const nodes=[root,chapter]
  const cap=ref=>ref.doc==='d1'?'第2章 随机变量的分布与数字特征.ppt · 第 '+(ref.i+1)+' 页'
    :ref.doc==='d2'?'补充讲义.pdf · P'+(ref.i+1)
    :ref.doc==='v1'?'录播.srt · 01:23'
    :ref.doc+':p.'+(ref.i+1)

  // 1. Default full export: zero truncation, merged ranges, cleaned dead links, code block untouched, multi-part preserved, superseded skipped
  const branchMd=F.exportTreeMarkdown(nodes,root,{mode:'branch',targetId:chapter.id,caption:cap})
  assert.ok(branchMd.length>5000,'should export full >5000 chars without truncation')
  assert.ok(branchMd.includes('完整结尾标记_END_OF_LECTURE'))
  assert.ok(branchMd.includes('$$\nEX = \\frac{1}{n}\\sum_{i=1}^{n} x_i\n$$'))
  assert.ok(!branchMd.includes('旧版被覆盖的精讲内容不应出现在导出里'))
  assert.ok(!branchMd.includes('讲解本节 · 第 1 段'))
  assert.ok(branchMd.includes('第一部分：离散型分布'))
  assert.ok(branchMd.includes('第66页：n个点上的均匀分布'))
  assert.ok(branchMd.includes('对照产品抽检直接套用'))
  assert.ok(!branchMd.includes('[产品抽检](#ref-65)'))
  assert.ok(branchMd.includes('> *图示：均匀分布示意图（第2章 随机变量的分布与数字特征.ppt · 第 2 页）*'))
  assert.ok(branchMd.includes('*[配图：分布律表]*'))
  assert.ok(!branchMd.includes('FIGCACHE'))
  assert.ok(branchMd.includes('[代码块里的链接](#ref-1) 不应被修改'))
  assert.ok(branchMd.includes('第2章 随机变量的分布与数字特征.ppt · 第 1–66 页'))
  assert.equal(branchMd.includes('第 43 页'),false,'should compact consecutive pages instead of repeating each page')
  assert.ok(branchMd.includes('**答**：\n\n因为每个点等概率出现'))

  // 2. Digest pinned message is also NOT truncated by default
  const digestMd=F.exportTreeMarkdown(nodes,root,{mode:'digest',caption:cap})
  assert.ok(digestMd.includes('## 收藏要点（1）'))
  assert.ok(digestMd.includes('E[X] = \\sum_{i=1}^n'))

  // 3. Explicit maxAnswerChars still truncates (used by summarizeTree AI prompt)
  const limitedMd=F.exportTreeMarkdown(nodes,root,{mode:'branch',targetId:chapter.id,caption:cap,maxAnswerChars:1200})
  assert.ok(!limitedMd.includes('完整结尾标记_END_OF_LECTURE')||limitedMd.length<branchMd.length)
  assert.ok(limitedMd.length<branchMd.length-2000)

  // 4. Mixed jumping ranges, P-style pages, and non-page refs compact accurately
  const mixNode={
    ...F.root('混合引用','学习主题',[
      Object.assign(F.message('assistant','ok'),{refs:[
        {doc:'d1',i:0},{doc:'d1',i:1},{doc:'d1',i:2},{doc:'d1',i:4},{doc:'d1',i:7},{doc:'d1',i:8},{doc:'d1',i:9},
        {doc:'d2',i:0},{doc:'d2',i:1},{doc:'d2',i:2},{doc:'d2',i:3},{doc:'d2',i:6},
        {doc:'v1',i:0},
        {doc:'other',i:2}
      ]})
    ])
  }
  const mixMd=F.exportTreeMarkdown([mixNode],mixNode,{mode:'all',caption:cap})
  assert.ok(mixMd.includes('第2章 随机变量的分布与数字特征.ppt · 第 1–3、5、8–10 页'))
  assert.ok(mixMd.includes('补充讲义.pdf · P1–P4、P7'))
  assert.ok(mixMd.includes('录播.srt · 01:23'))
  assert.ok(mixMd.includes('other:p.3'))

  // 5. Syntax verification for core.js and app.js
  new vm.Script(fs.readFileSync(path.join(__dirname,'..','web','core.js'),'utf8'),{filename:'web/core.js'})
  new vm.Script(fs.readFileSync(path.join(__dirname,'..','web','app.js'),'utf8'),{filename:'web/app.js'})
})
