import test from 'node:test'
import assert from 'node:assert/strict'
import {
  renderWaveDromSVG,
  renderPlotSVG,
  renderCircuitSVG,
  renderGanttSVG,
  compileSafeMathExpr,
  normalizeChemSpec,
  replaceInlineDiagramTags
} from '../diagram-engines.mjs'

test('WaveDrom 渲染数字时序波形与逻辑门电路，扁平化消除 <use>/<style> 以便严格消毒后完好展示',()=>{
  const waveSvg=renderWaveDromSVG('{signal:[{name:"CLK",wave:"p....."},{name:"REQ",wave:"0.1..0"},{name:"DATA",wave:"x..=..",data:["0x3F"]}]}')
  assert.match(waveSvg,/^<svg\b/)
  assert.match(waveSvg,/CLK/)
  assert.match(waveSvg,/0x3F/)
  assert.equal(waveSvg.includes('<use'),false,'不应包含 <use> 引用以免被 DOMPurify 过滤')
  assert.equal(waveSvg.includes('<style'),false,'不应包含 <style> 块以免被 DOMPurify 过滤')

  const gateSvg=renderWaveDromSVG('{assign:[["Y",["|",["&","A","B"],["~","C"]]]]}')
  assert.match(gateSvg,/^<svg\b/)
  assert.match(gateSvg,/Y/)
  assert.match(gateSvg,/stroke="#182420"/,'逻辑门连线（ONML 数组 class）必须正确展开为可见描边')
  assert.match(gateSvg,/fill="#edf5f1"/,'逻辑门输入引脚框必须有浅色填充避免黑底')
  assert.equal(gateSvg.includes('<style'),false)
  assert.equal(renderWaveDromSVG('not valid json'),'')
})

test('数学/物理/经济/统计 Plot 引擎：安全无 eval 表达式解析、积分阴影、矢量、柱状与离散序列',()=>{
  const fn=compileSafeMathExpr('2x^2 - 3x + sin(pi/2)')
  assert.ok(fn)
  assert.ok(Math.abs(fn(2)-(8-6+1))<1e-9)
  assert.equal(compileSafeMathExpr('process.exit(1)'),null,'必须拒绝非法代码表达式')
  assert.equal(compileSafeMathExpr('constructor.constructor("return 1")()'),null)

  const plotSvg=renderPlotSVG(JSON.stringify({
    title:'微积分与受力综合示意',
    x:[-2,4],y:[-1,5],xLabel:'x',yLabel:'y',
    curves:[{fn:'x^2',label:'y=x^2',shade:[0,2]},{fn:'1/x',dashed:true}],
    vectors:[[0,0,2,3,'F']],
    points:[{x:2,y:4,label:'P(2,4)'}],
    circles:[{cx:1,cy:2,r:0.8,label:'圆'}],
    bars:[{x:3,y:2.5,label:'B'}],
    stem:[{x:-1,y:1.5,label:'x[-1]'}]
  }))
  assert.match(plotSvg,/^<svg\b/)
  assert.match(plotSvg,/微积分与受力综合示意/)
  assert.match(plotSvg,/P\(2,4\)/)
  assert.match(plotSvg,/<polygon\b/,'应包含积分阴影多边形与箭头')
  assert.match(plotSvg,/<polyline\b/,'应包含函数曲线')
  assert.equal(plotSvg.includes('<script'),false)
})

test('模拟/物理电路网格引擎：标准元件符号与 >=3 支路自动节点黑点',()=>{
  const svg=renderCircuitSVG(JSON.stringify({
    title:'RC 分压电路',
    items:[
      ['V',0,2,0,0,'12V'],
      ['R',0,0,2,0,'4Ω'],
      ['C',2,0,2,2,'2μF'],
      ['R',2,0,4,0,'6Ω'],
      ['L',4,0,4,2,'1mH'],
      ['W',0,2,4,2],
      ['GND',2,2,2,2],
      ['OPAMP',5,1,6,1,'U1']
    ]
  }))
  assert.match(svg,/^<svg\b/)
  assert.match(svg,/12V/)
  assert.match(svg,/4Ω/)
  assert.match(svg,/2μF/)
  assert.match(svg,/r="3\.4"/,'三支路汇合节点 (2,0) 与 (2,2) 必须自动绘制节点黑点')
})

test('化学 SMILES 规范化（单分子标注 + 人类可读反应式）与平衡花括号内联标签扫描',()=>{
  const single=normalizeChemSpec('CC(=O)Oc1ccccc1C(=O)O | 阿司匹林')
  assert.equal(single.expr,'CC(=O)Oc1ccccc1C(=O)O')
  assert.equal(single.caption,'阿司匹林')
  assert.equal(single.isReaction,false)

  const rxn=normalizeChemSpec('CC(=O)O + CCO -> CC(=O)OCC + O | 酯化反应')
  assert.equal(rxn.expr,'CC(=O)O.CCO>>CC(=O)OCC.O')
  assert.equal(rxn.caption,'酯化反应')
  assert.equal(rxn.isReaction,true)

  const seen=[]
  const replaced=replaceInlineDiagramTags(
    '看曲线 {{plot: {"x":[0,2],"curves":[{"fn":"x^2","shade":[0,2]}]}}} 与逻辑门 {{wave: {"assign":[["Y",["|",["&","A","B"],"C"]]]}}} 再看 {{mermaid: graph TD; A-->|1|B}}',
    (tag,body)=>{seen.push([tag,body]);return `[${tag}]`}
  )
  assert.equal(replaced,'看曲线 [plot] 与逻辑门 [wave] 再看 [mermaid]')
  assert.equal(seen.length,3)
  assert.deepEqual(JSON.parse(seen[0][1]),{x:[0,2],curves:[{fn:'x^2',shade:[0,2]}]})
  assert.match(seen[1][1],/\["\|",/)
  assert.equal(seen[2][1],'graph TD; A-->|1|B')

  // v6.3.5 regression: LLMs frequently collapse triple closing braces `}}}` into `}}` after a JSON diagram spec!
  const collapsedSeen=[]
  const collapsedOut=replaceInlineDiagramTags(
    '已知波形如图所示：{{plot: {"x":[-2,2],"y":[0,2.5],"curves":[{"fn":"2-abs(x)","label":"f(t)"}],"points":[{"x":-2,"y":0,"label":"(-2,0)"},{"x":2,"y":0,"label":"(2,0)"}]}}。再看时序 {{wave: {"signal":[{"name":"clk","wave":"p..."}]}}！',
    (tag,body)=>{collapsedSeen.push([tag,body]);return `<SVG:${tag}>`}
  )
  assert.equal(collapsedOut,'已知波形如图所示：<SVG:plot>。再看时序 <SVG:wave>！')
  assert.equal(collapsedSeen.length,2)
  assert.ok(renderPlotSVG(collapsedSeen[0][1]).includes('<svg'))
  assert.ok(renderWaveDromSVG(collapsedSeen[1][1]).includes('<svg'))
})

test('v6.4：plot 与 circuit 绘图引擎自动避让相邻点位/元件标签，消除 SVG 文字重叠',()=>{
  const plotSvg=renderPlotSVG({
    x:[-2,4],y:[-1,5],
    points:[
      {x:1,y:2,label:'极点 P1(1,2)'},
      {x:1.05,y:2.02,label:'零点 Z1(1,2)'},
      {x:1.02,y:1.98,label:'工作点 Q'}
    ]
  })
  const plotLabelYs=[...plotSvg.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>(?:极点|零点|工作点)[^<]*<\/text>/g)].map(m=>({x:Number(m[1]),y:Number(m[2])}))
  assert.equal(plotLabelYs.length,3)
  assert.ok(
    Math.abs(plotLabelYs[0].y-plotLabelYs[1].y)>=10||Math.abs(plotLabelYs[0].x-plotLabelYs[1].x)>=45,
    `重合坐标点的文字标注应自动错开避免叠字，实际=${JSON.stringify(plotLabelYs)}`
  )

  const circuitSvg=renderCircuitSVG({
    items:[
      ['R',0,0,1,0,'R1=10kΩ'],
      ['NODE',0.5,0,'Va_mid'],
      ['W',0,0,1,0,'支路 i1']
    ]
  })
  const cCoords=[...circuitSvg.matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>(?:R1=10kΩ|Va_mid|支路 i1)<\/text>/g)].map(m=>({x:Number(m[1]),y:Number(m[2])}))
  assert.equal(cCoords.length,3)
  assert.notEqual(`${cCoords[0].x},${cCoords[0].y}`,`${cCoords[2].x},${cCoords[2].y}`,'同支路元件与导线标签应自动上下错开')

  // Matplotlib-style polyline & discrete stem tuple shorthand emitted in real Signals & Systems drawing answers
  const mplSvg=renderPlotSVG('{"x":[[0,2],[4,0]],"xlim":[-1,5],"ylim":[0,2.5],"xlabel":"t","ylabel":"y(t)"}')
  assert.ok(mplSvg.includes('<polyline')&&mplSvg.includes('>y(t)</text>'),'Matplotlib 风格 x 折线点对 + xlim/ylim/xlabel/ylabel 应直接渲染 SVG 波形')
  const stemTupleSvg=renderPlotSVG('{"xlim":[-2,3],"ylim":[-1.5,2.5],"stem":[[-1,2],[0,-1],[1,2],[2,1]],"xlabel":"k","ylabel":"f(k)"}')
  assert.equal((stemTupleSvg.match(/<circle /g)||[]).length,4,'离散序列 stem 二元组数组应完整渲染 4 根脉冲杆')

  // WaveDrom `signals` + `states` array shorthand emitted in real Digital Circuits timing waveform answers
  const statesWaveSvg=renderWaveDromSVG('{"title":"P\'与P的电压波形","time":["0","1.7","2.0"],"signals":[{"name":"P\'","states":["Z","1","1","0","0","1","Z"]},{"name":"P","states":["0","0","0","1","1","0","1"]}]}')
  assert.ok(statesWaveSvg.includes('<svg')&&statesWaveSvg.includes('<tspan>P</tspan>'),'signals + states 数组简写应自动规整为 WaveJSON 并渲染数字时序波形 SVG')
})

test('v7.3：比例甘特图引擎 renderGanttSVG（单行/多行对比/JSON）与 inline {{gantt}}/{{webimg}} 扫描',()=>{
  const multiRow=renderGanttSVG('FCFS: P1[0,20] P2[20,25] P3[25,29]; SJF: P3[0,4] P2[4,9] P1[9,29]')
  assert.ok(multiRow.startsWith('<svg')&&multiRow.includes('</svg>'))
  assert.ok(multiRow.includes('>FCFS</text>')&&multiRow.includes('>SJF</text>'),'多行对比甘特图应带算法行标签')
  assert.ok(multiRow.includes('>29</text>')&&multiRow.includes('>P1</text>'),'应渲染准确时间刻度与进程名')

  const jsonGantt=renderGanttSVG('{"title":"MLFQ 调度","unit":"ms","rows":[{"label":"CPU","segs":[{"name":"P1(Q0)","start":0,"end":3},{"name":"Idle","start":3,"end":5},{"name":"P2(Q1)","start":5,"end":11}]}]}')
  assert.ok(jsonGantt.includes('MLFQ 调度')&&jsonGantt.includes('stroke-dasharray="4,2"'),'Idle 段应使用虚线区分并显示标题与单位')

  const seen=[]
  replaceInlineDiagramTags('答：{{gantt: P1[0,4] P2[4,9]}} 与 {{webimg: Roman Colosseum | 古罗马斗兽场}}',(tag,body)=>{
    seen.push([tag,body])
    return '[OK]'
  })
  assert.equal(seen.length,2)
  assert.equal(seen[0][0],'gantt')
  assert.equal(seen[1][0],'webimg')
})
