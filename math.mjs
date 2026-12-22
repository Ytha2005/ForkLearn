// Answers sometimes write LaTeX without $…$ (for example "\frac{a}{b}" in the middle of a
// sentence). Wrap such spans so they render as formulas instead of raw commands. Multi-line
// $$…$$ / \[…\] blocks, code fences, inline code, links and already-delimited spans stay intact.
const commands='frac|dfrac|tfrac|sqrt|sum|prod|int|iint|oint|lim|limsup|liminf|alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|upsilon|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Phi|Psi|Omega|infty|partial|nabla|cdot|cdots|ldots|dots|times|div|pm|mp|leq|geq|le|ge|neq|ne|approx|equiv|sim|simeq|propto|to|rightarrow|Rightarrow|leftarrow|Leftarrow|leftrightarrow|iff|implies|mapsto|in|notin|subset|subseteq|supset|cup|cap|emptyset|forall|exists|neg|land|lor|mathbf|mathrm|mathbb|mathcal|boldsymbol|vec|hat|bar|tilde|dot|ddot|overline|underline|left|right|log|ln|exp|sin|cos|tan|arcsin|arccos|arctan|sinh|cosh|det|max|min|sup|inf|arg|binom|choose|operatorname|text|ce|pu|quad|qquad|langle|rangle|lfloor|rfloor|lceil|rceil|circ|angle|perp|parallel|prime|xrightarrow|xleftarrow|dashleftarrow|dashrightarrow|models|vdash'
const command=new RegExp('\\\\(?:'+commands+')(?![A-Za-z])')
// A span: LaTeX-ish characters (including \text{中文} / \ce{H2O}) around at least one known command, kept on one line.
const atom='(?:\\\\(?:text|mathrm|textbf|textit|operatorname|ce|pu)\\s*\\{[^}\\n]*\\}|[A-Za-z0-9 ^_{}()\\[\\]+\\-*/=<>.,:;\'!|&]|\\\\[A-Za-z]+|\\\\[{}|,;! ])'
const span=new RegExp(atom+'*\\\\(?:'+commands+')(?![A-Za-z])'+atom+'*','g')
// Protected inline tokens: inline code, existing math delimiters, or URLs.
const protectedToken=/`[^`]*`|\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$(?:\\.|[^$\\])+\$|https?:\/\/\S+/g

function wrapPlainChunk(chunk) {
  if(!command.test(chunk)) return chunk
  return chunk.replace(span,m=>{
    const t=m.trim()
    if(!command.test(t)) return m
    const left=m.slice(0,m.indexOf(t)), right=m.slice(m.indexOf(t)+t.length)
    return left+'\\('+t+'\\)'+right
  })
}

function wrapLine(line) {
  if(!command.test(line)) return line
  const hasProtected=/`|\$|\\\(|\\\[|https?:\/\//.test(line)
  if(!hasProtected) {
    const body=line.replace(/^(\s*(?:[-*+]\s+|\d+[.)]\s+|>\s*)?)/,'')
    const lead=line.slice(0,line.length-body.length)
    // A line that is nothing but a formula becomes a display formula.
    if(body.trim()&&body.replace(span,'').trim()==='') return lead+'$$'+body.trim()+'$$'
    return wrapPlainChunk(line)
  }
  let out='', last=0
  for(const hit of line.matchAll(protectedToken)) {
    if(hit.index>last) out+=wrapPlainChunk(line.slice(last,hit.index))
    out+=hit[0]
    last=hit.index+hit[0].length
  }
  if(last<line.length) out+=wrapPlainChunk(line.slice(last))
  return out
}

function stripInlineCode(line) {
  return line.replace(/`[^`]*`/g,'')
}

export function wrapBareLatex(text) {
  if(!text||!command.test(text)) return text
  let fence=false, mathBlock=''
  return text.split('\n').map(line=>{
    const trimmed=line.trim()
    if(!mathBlock&&/^\s*(```|~~~)/.test(line)) {fence=!fence;return line}
    if(fence) return line
    const clean=stripInlineCode(line)
    if(mathBlock==='$$') {
      const count=(clean.match(/(?<!\\)\$\$/g)||[]).length
      if(count%2===1) mathBlock=''
      return line
    }
    if(mathBlock==='\\[') {
      if(/\\\]/.test(clean)) mathBlock=''
      return line
    }
    // Detect lines opening an unclosed multi-line $$ or \[ block
    const ddCount=(clean.match(/(?<!\\)\$\$/g)||[]).length
    if(ddCount%2===1) {
      mathBlock='$$'
      return line
    }
    const openBr=(clean.match(/\\\[/g)||[]).length, closeBr=(clean.match(/\\\]/g)||[]).length
    if(openBr>closeBr) {
      mathBlock='\\['
      return line
    }
    if(trimmed.startsWith('$$')&&trimmed.endsWith('$$')) return line
    return wrapLine(line)
  }).join('\n')
}

// Study prompts ask for delimited LaTeX so formulas render in the reader.
export const mathRule='数学公式一律用 LaTeX：行内写在 $…$ 中，单独成行写在 $$…$$ 中；不要用纯文本、代码块或 Unicode 拼写公式。'
export const diagramRule='配图克制原则：严禁为了凑格式把简单线性步骤画成冗余流程图（简单因果链用一行「A → B → C」文字即可），也严禁用 ASCII 字符画图！仅在图解确实能帮学生一眼看懂时按学科选用对应原生渲染块：① 调度甘特图/时间轴/流水线排程用 ```gantt（支持多行对比，如 `FCFS: P1[0,20] P2[20,25] P3[25,29]; SJF: P3[0,4] P2[4,9] P1[9,29]`）；② 位域/指令格式/Cache地址/浮点数用 ```bitfield（分号分隔）；③ 数字时序波形或逻辑门电路用 ```wave（WaveJSON，支持 `{"signal":[...]}` 波形与 `{"assign":[...]}` 逻辑门）；④ 数学函数/积分阴影/概率密度/供需曲线/受力矢量/几何/柱状图与离散序列用 ```plot（JSON，如 `{"x":[-3,3],"y":[-1,5],"curves":[{"fn":"x^2","label":"y=x^2","shade":[0,2]}],"vectors":[[0,0,2,3,"F"]],"points":[{"x":2,"y":4,"label":"(2,4)"}]}`）；⑤ 模拟/物理电路原理图用 ```circuit（整数网格 JSON，元件 `V/AC/I/R/C/L/D/SW/A/VM/OPAMP/GND/W`，如 `{"items":[["V",0,2,0,0,"12V"],["R",0,0,2,0,"4Ω"],["C",2,0,2,2,"2μF"],["W",0,2,2,2]]}`）；⑥ 有机化学分子或反应式用 ```chem（标准 SMILES 或反应式 `A + B -> C + D | 标注`）；⑦ 树/图/有限自动机/状态转换/类图用精简纵向 ```mermaid（节点 ≤ 8 个）；⑧ 内存映射/真值表/卡诺图/法学关系图/历史时间轴/复杂图文排版用 ```visual 写语义 HTML（支持 `<table>`、flex/grid、`position:relative/absolute` 卡片及行内 `$…$` 公式）；⑨ 其余定制几何或硬件框图用简洁 ```svg（带 `viewBox`，宽 ≤ 560，字号 ≥ 13，不写 `<style>` 或脚本）。'
export const quizDiagramRule='全学科配图与排版支持（题干、选项、参考答案与解析均适用）：严禁用 ASCII 字符画图，严禁只写“见原图/见解析”敷衍！**只要题干要求画出/作出/绘出甘特图、波形、频谱、逻辑图、电路图、状态图、曲线、内存布局或表格，答案（`a:`）或解析（`why:`）中必须直接内联对应的渲染图示（绝不能只写干涩纯文字）**；同时若本节包含结构图/流程图/曲线/电路/历史文物地图等视觉考点，请自然设计 1～2 道「看图作答」题：① 直接复用上方参考资料 `[序号]` 页中的原图/电路/框图用 `{{refimg: 序号 | 图注}}`（零延迟零失真）；② 调度甘特图/多算法对比甘特图用 `{{gantt: FCFS: P1[0,20] P2[20,25] P3[25,29]; SJF: P3[0,4] P2[4,9] P1[9,29]}}`；③ 位域/指令格式 `{{bitfield: 符号(1位); 阶码(8位); 尾数(23位)}}`；④ 数字时序波形或逻辑门电路 `{{wave: {"signal":[{"name":"CLK","wave":"p..."},{"name":"D","wave":"01.0"}]}}}` 或 `{{wave: {"assign":[["Y",["|",["&","A","B"],["~","C"]]]]}}}`；⑤ 函数图像/积分阴影/概率曲线/供需曲线/几何图形/物理受力矢量/柱状与离散序列 `{{plot: {"x":[-2,4],"y":[-1,5],"curves":[{"fn":"x^2","label":"y=x²","shade":[0,2]}],"points":[{"x":2,"y":4,"label":"P"}]}}}`；⑥ 模拟与物理电路 `{{circuit: {"items":[["V",0,2,0,0,"12V"],["R",0,0,2,0,"4Ω"],["C",2,0,2,2,"2μF"],["W",0,2,2,2]]}}}`；⑦ 化学分子式/反应式 `{{chem: CC(=O)Oc1ccccc1C(=O)O | 阿司匹林}}`；⑧ 树/图/自动机/状态机 `{{mermaid: graph TD; A((1))-->B((2)); A-->C((3))}}`；⑨ 表格/存储格/真值表/卡诺图/关系图/时间轴可直接嵌入安全 HTML：`{{visual: <table>…</table>}}` 或 `{{visual: <div style="display:flex;gap:8px">…</div>}}`；⑩ 文史/地理/生物/艺术等需真实实拍图、历史地图或解剖图且课件未附时，可用 `{{webimg: 简短英文检索关键词 | 中文图注}}`（从维基共享知识库自动配图）。纯文字概念题不要硬凑图。'

// The left pane already displays the exact source slide; guide attention via clickable inline anchors instead of pasting duplicate slide screenshots.
export const figureRule='【不重复贴课件原页】左侧阅读栏已经与右侧同步显示完整原课件页，严禁在右侧讲解里使用 Markdown 图片语法（`![...](#ref-N)`）把整页课件原图再贴一遍！需要对照左侧某张结构图、计算图或曲线时，直接用可点击内联链接（如 `[BP 计算图](#ref-序号)`）自然引导；仅当需要补充左侧没有的拆解视图（如位域划分、数值代入表格）时，才克制地使用 ```bitfield 或 ```visual。'
// Natural, deep conceptual teaching flow instead of choppy slide-number recitation.
export const styleRule='【行文与排版】开门见山（严禁寒暄寄语，自动忽略封面、目录与致谢页）；按知识内在脉络展开，不机械报页码流水账，专业术语首次出现附英文，加粗留给关键考点词或踩分词，结尾用「这一节记住」收束；切忌为普通直观概念硬凑 4～6 条牵强易错点（确有真实高频失分坑时最多 1～2 句点破，否则省略）；除链接回原文的内联划线 `[短语](#ref-序号)` 外，禁止出现 `[1]`、`[2]` 数字角标、结尾参考清单或多余括号来源标注。'

