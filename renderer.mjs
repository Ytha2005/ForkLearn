import MarkdownIt from 'markdown-it'
import DOMPurify from 'dompurify'
import katex from 'katex'
import 'katex/contrib/mhchem'
import hl from 'highlight.js/lib/common'
import {renderMermaidSVG} from 'beautiful-mermaid'
import {wrapBareLatex} from './math.mjs'
import {renderWaveDromSVG,renderPlotSVG,renderCircuitSVG,renderChemSVG,renderGanttSVG,replaceInlineDiagramTags} from './diagram-engines.mjs'

const markdown=new MarkdownIt({
  html:false,linkify:true,breaks:true,
  highlight(code,language){
    if(!language||!hl.getLanguage(language)||code.length>80000) return ''
    return hl.highlight(code,{language,ignoreIllegals:true}).value
  }
})
let activeAllowDocImages=false
// Never fetch embedded remote media in AI chat responses. In user-imported Markdown study notes
// (`allowDocImages: true`), allow `https://` note illustrations with lazy no-referrer loading & fallback link.
markdown.renderer.rules.image=(tokens,index)=>{
  const t=tokens[index], src=t.attrGet('src')||'', ref=src.match(/^#ref-(\d+)$/)
  const alt=markdown.utils.escapeHtml(t.content||'〔图片〕')
  if(ref) return '<span class="slideFigure figref-'+ref[1]+'">'+alt+'</span>'
  if(activeAllowDocImages&&activeDiagrams&&/^https:\/\/[^\s"'<>]+$/i.test(src)){
    const id=activeDiagrams.length
    activeDiagrams.push({kind:'docimg',src,alt:t.content||'笔记插图',zoomPct:null})
    return `@@FLDIAG_${id}@@`
  }
  return alt
}

const isDarkTheme=()=>typeof document!=='undefined'&&document.documentElement?.dataset?.theme==='dark'
const MERMAID_THEME_LIGHT={bg:'#f8fbf9',fg:'#1a2420',accent:'#1f6f54',border:'#c5d8cf',surface:'#ffffff',line:'#4a6d60',muted:'#586d65'}
const MERMAID_THEME_DARK={bg:'#16201c',fg:'#e6efeb',accent:'#48c499',border:'#324940',surface:'#1d2b26',line:'#7aa899',muted:'#9cb2a8'}
const BITFIELD_PALETTE_LIGHT=[
  ['#e7f4ee','#1f6f54'],
  ['#eaf1fb','#2b5d9a'],
  ['#fdf3e2','#9c6018'],
  ['#f3ebfa','#6c3fa0'],
  ['#fdeaea','#a63838'],
  ['#e8f6f7','#1d6f7a']
]
const BITFIELD_PALETTE_DARK=[
  ['#16372c','#4dc79c'],
  ['#1a2d47','#6ea8eb'],
  ['#3b2b15','#e0a64b'],
  ['#2d2042','#b388eb'],
  ['#3f1f22','#e87c7c'],
  ['#16353a','#5ec2cf']
]

function escXml(s){
  return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')
}

// Deterministic textbook-grade hardware bitfield / register / Cache / instruction format SVG renderer.
// Accepts e.g. "符号位 S(1位) | 阶码 E(8位) | 尾数 M(23位)" or "Tag:11 | Index:7 | Offset:6".
function renderBitfieldSVG(spec){
  const raw=String(spec||'').trim()
  if(!raw||raw.length>2000) return ''
  const parts=raw.split(/[|｜;；\n]+/).map(s=>s.trim()).filter(Boolean)
  if(!parts.length||parts.length>18) return ''
  const fields=parts.map(p=>{
    let label=p, bits=null
    const paren=p.match(/^(.+?)\s*[（(]\s*(\d+)\s*(?:位|bits?|b)?\s*[)）]\s*$/i)
    const colon=p.match(/^(.+?)\s*[:：]\s*(\d+)\s*(?:位|bits?|b)?\s*$/i)
    if(paren){label=paren[1].trim();bits=Number(paren[2])}
    else if(colon){label=colon[1].trim();bits=Number(colon[2])}
    return {label:label||p,bits:Number.isFinite(bits)&&bits>0?bits:null}
  })
  const allBits=fields.every(f=>f.bits>0)
  const totalBits=allBits?fields.reduce((a,f)=>a+f.bits,0):0
  const padX=16, topY=allBits?26:12, boxH=46, botH=22
  const widths=fields.map(f=>{
    const txtW=[...f.label].reduce((a,ch)=>a+(ch.codePointAt(0)>127?13.5:8),0)+26
    const bitW=f.bits?Math.min(220,Math.max(54,Math.round(Math.sqrt(f.bits)*38))):96
    return Math.max(70,Math.ceil(Math.max(txtW,bitW)))
  })
  const totalW=Math.max(260,widths.reduce((a,w)=>a+w,0)+padX*2)
  const totalH=topY+boxH+botH+10
  const dark=isDarkTheme()
  const palette=dark?BITFIELD_PALETTE_DARK:BITFIELD_PALETTE_LIGHT
  const labelInk=dark?'#e6efeb':'#18221e'
  const mutedInk=dark?'#98afa5':'#5b6f67'
  const pieces=[]
  let x=padX, bitCursor=totalBits-1
  fields.forEach((f,idx)=>{
    const w=widths[idx]
    const [fill,stroke]=palette[idx%palette.length]
    pieces.push(`<rect x="${x}" y="${topY}" width="${w}" height="${boxH}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="1.35"/>`)
    pieces.push(`<text x="${x+w/2}" y="${topY+(f.bits?21:27)}" text-anchor="middle" font-size="13" font-weight="600" fill="${labelInk}">${escXml(f.label)}</text>`)
    if(f.bits){
      pieces.push(`<text x="${x+w/2}" y="${topY+38}" text-anchor="middle" font-size="11" fill="${stroke}">${f.bits} 位</text>`)
    }
    if(allBits){
      const hi=bitCursor, lo=bitCursor-f.bits+1
      bitCursor=lo-1
      const rangeTxt=hi===lo?`b${hi}`:`${hi}..${lo}`
      pieces.push(`<text x="${x+w/2}" y="${topY-8}" text-anchor="middle" font-size="10.5" fill="${mutedInk}">${rangeTxt}</text>`)
    }
    x+=w
  })
  if(allBits){
    pieces.push(`<text x="${totalW-padX}" y="${topY+boxH+17}" text-anchor="end" font-size="11" fill="${mutedInk}">共 ${totalBits} 位（高位在左 → 低位在右）</text>`)
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" role="img" aria-label="位域结构图">${pieces.join('')}</svg>`
}

function sanitizeDiagramSVG(rawSvg,kind='svg'){
  if(typeof rawSvg!=='string'||!/<svg\b/i.test(rawSvg)) return null
  // Strip embedded <style> blocks (including any @import external fonts) and dangerous XML headers.
  const stripped=rawSvg
    .replace(/<\?xml[\s\S]*?\?>/gi,'')
    .replace(/<!DOCTYPE[\s\S]*?>/gi,'')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'')
  const frag=DOMPurify.sanitize(stripped,{
    USE_PROFILES:{svg:true},
    RETURN_DOM_FRAGMENT:true,
    FORBID_TAGS:['script','style','foreignObject','iframe','object','embed','animate','animateTransform','animateMotion','set','a','image','use'],
    FORBID_ATTR:['style','href','xlink:href','onload','onerror','onclick','onmouseover']
  })
  const svg=frag.querySelector('svg')
  if(!svg) return null
  let vw=0, vh=0
  const vb=svg.getAttribute('viewBox')
  if(vb){
    const parts=vb.trim().split(/[\s,]+/).map(Number)
    if(parts.length===4&&parts[2]>0&&parts[3]>0){vw=parts[2];vh=parts[3]}
  }else{
    const w=parseFloat(svg.getAttribute('width')), h=parseFloat(svg.getAttribute('height'))
    if(Number.isFinite(w)&&Number.isFinite(h)&&w>0&&h>0){vw=w;vh=h;svg.setAttribute('viewBox',`0 0 ${w} ${h}`)}
  }
  svg.removeAttribute('width')
  svg.removeAttribute('height')
  // Prevent wide Mermaid/raw SVGs from shrinking down to unreadable ant-sized text: keep legible min-width and scroll horizontally if needed.
  if(vw>0&&vh>0){
    if(kind==='mermaid'){
      const minW=Math.round(Math.min(vw,Math.max(vw*0.82,Math.min(vw,340))))
      svg.style.width=Math.round(vw)+'px'
      svg.style.minWidth=minW+'px'
      svg.style.maxWidth=vw>680?Math.round(vw)+'px':'100%'
    }else if(['svg','wave','plot','circuit','chem','gantt'].includes(kind)){
      const maxCap=kind==='chem'?380:kind==='wave'?680:640
      const minW=Math.round(Math.min(vw,Math.max(vw*0.75,Math.min(vw,260))))
      svg.style.width=Math.round(Math.min(vw,maxCap))+'px'
      svg.style.minWidth=minW+'px'
      svg.style.maxWidth='100%'
    }
  }
  return svg
}

const SAFE_CSS_PROPS=new Set([
  'display','flex','flex-direction','flex-wrap','flex-grow','flex-shrink','justify-content','justify-items','align-items','align-content','align-self','place-items','gap','row-gap','column-gap',
  'grid-template-columns','grid-template-rows','grid-column','grid-row','grid-auto-flow',
  'position','top','right','bottom','left','z-index','transform',
  'width','min-width','max-width','height','min-height','max-height','aspect-ratio',
  'padding','padding-top','padding-right','padding-bottom','padding-left',
  'margin','margin-top','margin-right','margin-bottom','margin-left',
  'border','border-top','border-right','border-bottom','border-left','border-style','border-color','border-width','border-radius','border-collapse','border-spacing',
  'background','background-color','background-image','box-shadow','color','font-size','font-weight','font-style','font-family','line-height','text-decoration',
  'text-align','vertical-align','white-space','letter-spacing','box-sizing','opacity','overflow','overflow-x','overflow-y'
])
function cleanSafeStyle(raw){
  if(!raw||typeof raw!=='string') return ''
  const out=[]
  for(const decl of raw.split(';')){
    const colon=decl.indexOf(':')
    if(colon<=0) continue
    const prop=decl.slice(0,colon).trim().toLowerCase()
    const val=decl.slice(colon+1).trim()
    if(!SAFE_CSS_PROPS.has(prop)||!val||val.length>160) continue
    if(/(?:url\s*\(|expression\s*\(|javascript:|@import|behavior|data:)/i.test(val)) continue
    if(prop==='position'&&!/^(?:relative|absolute|static)$/i.test(val)) continue
    if(prop==='z-index'&&!/^-?\d{1,3}$/.test(val)) continue
    if(prop==='background-image'&&!/^(?:linear-gradient|radial-gradient)\(/i.test(val)) continue
    out.push(prop+':'+val)
  }
  return out.join(';')
}
function renderInlineMathInsideDom(root){
  if(typeof document==='undefined'||!root) return
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT)
  const nodes=[]
  while(walker.nextNode()){
    const t=walker.currentNode
    if(t.parentElement?.closest('svg,code,pre')) continue
    if(/\$[^$\n]+\$|\\\([^)\n]+\\\)/.test(t.data)) nodes.push(t)
  }
  for(const tn of nodes){
    const s=tn.data
    const rep=document.createDocumentFragment()
    let last=0, changed=false
    for(const m of s.matchAll(/\$([^$\n]{1,300})\$|\\\(([^)\n]{1,300})\\\)/g)){
      const expr=(m[1]||m[2]||'').trim()
      if(!expr) continue
      if(m.index>last) rep.append(s.slice(last,m.index))
      try{
        const html=katex.renderToString(expr,{output:canUseKatexHtml()?'html':'mathml',displayMode:false,trust:false,maxExpand:300,maxSize:10,strict:'ignore'}).replace(/<annotation\b[^>]*>[\s\S]*?<\/annotation>/g,'')
        const safe=DOMPurify.sanitize(html,{
          USE_PROFILES:{html:true,svg:true,mathMl:true},RETURN_DOM_FRAGMENT:true,
          FORBID_TAGS:['script','style','iframe','object','embed','a','img','form','input'],
          FORBID_ATTR:['href','xlink:href','src','srcset','id','name','onload','onerror','onclick']
        })
        rep.append(safe)
        changed=true
      }catch{
        rep.append(m[0])
      }
      last=m.index+m[0].length
    }
    if(!changed) continue
    if(last<s.length) rep.append(s.slice(last))
    tn.replaceWith(rep)
  }
}
function sanitizeVisualHTML(rawHtml){
  if(typeof rawHtml!=='string'||!rawHtml.trim()||rawHtml.length>50000) return null
  const stripped=rawHtml
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'')
  const frag=DOMPurify.sanitize(stripped,{
    USE_PROFILES:{html:true,svg:true,mathMl:true},
    RETURN_DOM_FRAGMENT:true,
    FORBID_TAGS:['script','style','iframe','object','embed','form','input','textarea','select','button','link','meta','base','img','audio','video','foreignObject','animate','animateTransform','animateMotion','set','a','use'],
    FORBID_ATTR:['href','xlink:href','src','srcset','id','name','class','onload','onerror','onclick','onmouseover','onfocus']
  })
  const walker=document.createTreeWalker(frag,NodeFilter.SHOW_ELEMENT)
  const els=[]
  while(walker.nextNode()) els.push(walker.currentNode)
  for(const el of els){
    if(el.hasAttribute('style')){
      const cleaned=cleanSafeStyle(el.getAttribute('style'))
      if(cleaned) el.setAttribute('style',cleaned)
      else el.removeAttribute('style')
    }
  }
  renderInlineMathInsideDom(frag)
  if(!frag.textContent.trim()&&!frag.querySelector('svg')) return null
  const wrap=document.createElement('div')
  wrap.className='visualInner'
  wrap.append(frag)
  return wrap
}

function normalizeDiagramKind(rawKind){
  const k=String(rawKind||'').toLowerCase()
  if(k==='wavedrom'||k==='wave') return 'wave'
  if(k==='plot'||k==='chart') return 'plot'
  if(k==='circuit') return 'circuit'
  if(k==='chem'||k==='smiles') return 'chem'
  if(k==='gantt'||k==='timeline') return 'gantt'
  if(k==='visual'||k==='html-diagram'||k==='diagram') return 'visual'
  return k
}

function tryRenderDiagram(kind,code){
  try {
    const k=normalizeDiagramKind(kind)
    if(k==='mermaid'){
      let trimmed=String(code||'').trim()
      if(!trimmed||trimmed.length>30000) return ''
      // Allow single-line {{mermaid: graph TD; A-->B; B-->C}} inside quiz cards
      if(!trimmed.includes('\n')&&trimmed.includes(';')){
        trimmed=trimmed.replace(/\s*;\s*/g,'\n')
      }
      // Normalize compact arrows ("A-->B", "A-->|L|B") so beautiful-mermaid parses every node reliably
      trimmed=trimmed.replace(/([^\s-])(-->|-\.->|==>|---|<-->)(?:\|([^|\n]+)\|)?([^\s>])/g,(_,a,arr,lbl,b)=>lbl?`${a} ${arr}|${lbl}| ${b}`:`${a} ${arr} ${b}`)
      return renderMermaidSVG(trimmed,isDarkTheme()?MERMAID_THEME_DARK:MERMAID_THEME_LIGHT)
    }
    if(k==='bitfield') return renderBitfieldSVG(code)
    if(k==='wave') return renderWaveDromSVG(code)
    if(k==='plot') return renderPlotSVG(code)
    if(k==='circuit') return renderCircuitSVG(code)
    if(k==='chem') return renderChemSVG(code)
    if(k==='gantt') return renderGanttSVG(code)
    if(k==='svg'){
      const trimmed=String(code||'').trim()
      if(!trimmed.startsWith('<svg')||!trimmed.includes('</svg>')||trimmed.length>60000) return ''
      return trimmed
    }
    if(k==='visual'){
      const trimmed=String(code||'').trim()
      if(!trimmed||!/<[a-z]/i.test(trimmed)||trimmed.length>50000) return ''
      return trimmed
    }
  } catch {}
  return ''
}

let activeDiagrams=null, activeMaths=null
const canUseKatexHtml=()=>typeof location!=='undefined'&&location.protocol!=='file:'
function renderKatexToken(content,displayMode,maxExpand=500){
  if(activeMaths&&canUseKatexHtml()){
    const html=katex.renderToString(content,{output:'html',displayMode,trust:false,maxExpand,maxSize:12,strict:'ignore'})
    const id=activeMaths.length
    activeMaths.push(html)
    return `@@FLMATH_${id}@@`
  }
  return katex.renderToString(content,{output:'mathml',displayMode,trust:false,maxExpand,maxSize:12,strict:'ignore'}).replace(/<annotation\b[^>]*>[\s\S]*?<\/annotation>/g,'')
}
const defaultFence=markdown.renderer.rules.fence
markdown.renderer.rules.fence=(tokens,idx,options,env,self)=>{
  const token=tokens[idx]
  const lang=(token.info||'').trim().split(/\s+/)[0].toLowerCase()
  if(activeDiagrams&&['mermaid','svg','bitfield','wave','wavedrom','plot','chart','circuit','chem','smiles','gantt','timeline','visual','html-diagram','diagram'].includes(lang)){
    const normKind=normalizeDiagramKind(lang)
    const raw=tryRenderDiagram(lang,token.content)
    if(raw){
      const id=activeDiagrams.length
      activeDiagrams.push({kind:normKind,payload:raw})
      return `<p>@@FLDIAG_${id}@@</p>\n`
    }
  }
  return defaultFence?defaultFence(tokens,idx,options,env,self):self.renderToken(tokens,idx,options)
}

function findClose(src,from,close,max=src.length){
  let pos=from
  while(pos<max){
    const idx=src.indexOf(close,pos)
    if(idx<0||idx>=max) return -1
    let slashes=0
    for(let k=idx-1;k>=from&&src[k]==='\\';k--) slashes++
    if(slashes%2===0) return idx
    pos=idx+1
  }
  return -1
}

// Block-level display math: $$ … $$ and \[ … \] (single-line or multi-line, including \begin{aligned}…)
markdown.block.ruler.before('fence','math_block',(state,startLine,endLine,silent)=>{
  const startPos=state.bMarks[startLine]+state.tShift[startLine]
  const maxPos=state.eMarks[startLine]
  const firstLine=state.src.slice(startPos,maxPos)
  const pair=firstLine.startsWith('$$')?['$$','$$']:firstLine.startsWith('\\[')?['\\[','\\]']:null
  if(!pair) return false

  const restFirst=firstLine.slice(pair[0].length)
  // Single-line display math block: $$ formula $$
  const sameEnd=findClose(restFirst,0,pair[1])
  if(sameEnd>=0&&restFirst.slice(sameEnd+pair[1].length).trim()===''){
    if(silent) return true
    const t=state.push('math_block','math',0)
    t.block=true
    t.content=restFirst.slice(0,sameEnd).trim()
    t.map=[startLine,startLine+1]
    state.line=startLine+1
    return true
  }

  // Multi-line display math block
  let nextLine=startLine+1, found=false, lastContent=''
  const lines=restFirst.trim()?[restFirst]:[]
  for(;nextLine<endLine;nextLine++){
    const lStart=state.bMarks[nextLine]+state.tShift[nextLine]
    const lMax=state.eMarks[nextLine]
    const line=state.src.slice(lStart,lMax)
    const closeIdx=findClose(line,0,pair[1])
    if(closeIdx>=0&&line.slice(closeIdx+pair[1].length).trim()===''){
      lastContent=line.slice(0,closeIdx)
      if(lastContent.trim()) lines.push(lastContent)
      found=true
      break
    }
    lines.push(state.src.slice(state.bMarks[nextLine],lMax))
  }
  if(!found) return false
  if(silent) return true
  const t=state.push('math_block','math',0)
  t.block=true
  t.content=lines.join('\n').trim()
  t.map=[startLine,nextLine+1]
  state.line=nextLine+1
  return true
})

const spacedMathCue=/\\[A-Za-z]+|[_^=<>±×÷→←⇒⇔∀∃¬∧∨∈∉≤≥≠≈]/
const asmRegStartRe=/^(?:s[0-7]|t[0-9]|a[0-3]|v[01]|k[01]|gp|sp|fp|ra|at|zero)\b/
const asmOpcodeRe=/(?:^|[\s,:;(])(?:beq|bne|blt|bge|addi?u?|subu?|lw|sw|lb|sb|jalr?|jr|lui|ori|andi|xori|slti?|sll|srl|sra|mov[lqbw]?|jmp|cmp|nop)\s+/i

markdown.inline.ruler.before('escape','math',(state,silent)=>{
  const start=state.pos
  const input=state.src
  const pair=[['$$','$$'],['\\[','\\]'],['\\(','\\)'],['$','$']].find(p=>input.startsWith(p[0],start))
  if(!pair) return false
  const from=start+pair[0].length
  const end=findClose(input,from,pair[1],state.posMax)
  if(end<=from||end-from>4000) return false
  const rawFormula=input.slice(from,end)
  if(pair[0]==='$'){
    if(/\n/.test(rawFormula)) return false
    // Reject HTML tags (<br>) or assembly/MIPS registers ($s0, $s2, there...) accidentally paired across two $ signs
    if(/<\/?(?:br|p|div|span|table|tr|td|th)\b[^>]*>/i.test(rawFormula)) return false
    if(asmOpcodeRe.test(rawFormula)) return false
    if(asmRegStartRe.test(rawFormula)&&/^[^\s\\]*[,;\s)]/.test(rawFormula)) return false
    if(asmRegStartRe.test(input.slice(end+1))&&/[,\s:]/.test(rawFormula)) return false
    const hasEdgeSpace=/^\s|\s$/.test(rawFormula)
    if(hasEdgeSpace){
      const trimmed=rawFormula.trim()
      const withoutTags=trimmed.replace(/<\/?[a-z][^>]*>/gi,'')
      if(!withoutTags||!spacedMathCue.test(withoutTags)) return false
      // Reject prose accidentally spanning two $ signs (e.g. "$100 and $200" or "$ 与 $")
      const withoutText=withoutTags.replace(/\\text\s*\{[^}]*\}/g,'')
      if(/[\u4e00-\u9fff]/.test(withoutText)) return false
    } else if(/^\d/.test(rawFormula)&&/\d/.test(input[end+1]||'')) {
      return false
    }
  }
  if(!silent) {
    const t=state.push('math','math',0)
    t.content=rawFormula.trim()
    t.block=['$$','\\['].includes(pair[0])
  }
  state.pos=end+pair[1].length
  return true
})

// Fix CommonMark right/left-flanking emphasis failures when **...** borders CJK punctuation (“”（）《》：。),
// brackets, or inline LaTeX ($...$). Recursively tokenizes inner content so math, links & inline code stay intact.
markdown.inline.ruler.before('emphasis','cjk_strong',(state,silent)=>{
  const src=state.src, start=state.pos, max=state.posMax
  if(start+4>max||src.charCodeAt(start)!==0x2A||src.charCodeAt(start+1)!==0x2A) return false
  const isTriple=src.charCodeAt(start+2)===0x2A&&src.charCodeAt(start+3)!==0x2A
  if(src.charCodeAt(start+2)===0x2A&&!isTriple) return false // leave ****+ untouched
  const openLen=isTriple?3:2
  if(start+openLen*2>max) return false
  if(start>0&&src.charCodeAt(start-1)===0x5C) return false // escaped \**
  const firstCh=src[start+openLen]
  if(!firstCh) return false
  let contentStart=start+openLen
  let nlCount=0
  if(/\s/.test(firstCh)){
    // Tolerate a single stray space or soft newline right after opening `**` (e.g. `** 二重极限**` or `**\n#ref-6前...**`)
    // when preceded by start-of-line / whitespace / punctuation and followed by non-space non-`*` text.
    const prevOk=start===0||/[\s\n\u4e00-\u9fff，。；：、（）()【】「」『』“”‘’《》—→\-.,!?;:([\]]/.test(src[start-1])
    if((firstCh===' '||firstCh==='\n')&&prevOk&&start+openLen+1<max&&!/\s/.test(src[start+openLen+1])&&src[start+openLen+1]!=='*'){
      if(firstCh==='\n') nlCount++
      contentStart=start+openLen+1
    }else return false
  }
  // Scan forward for matching closing ** (or ***), skipping inline code spans and $...$ math spans
  let pos=contentStart, close=-1, closeContentEnd=-1
  while(pos+openLen-1<max){
    const c=src.charCodeAt(pos)
    if(c===0x5C){pos+=2;continue} // backslash escape
    if(c===0x0A){
      // Allow at most 1 soft line break inside a short bold phrase (<=240 chars) within the same paragraph
      if(++nlCount>1||pos-contentStart>240) return false
      pos++
      continue
    }
    if(c===0x60){ // inline code `...`
      let ticks=1
      while(pos+ticks<max&&src.charCodeAt(pos+ticks)===0x60) ticks++
      const endTick=src.indexOf('`'.repeat(ticks),pos+ticks)
      if(endTick<0||endTick>=max){pos+=ticks;continue}
      pos=endTick+ticks
      continue
    }
    if(c===0x24){ // $...$ math span
      const isDouble=src.charCodeAt(pos+1)===0x24
      const delim=isDouble?'$$':'$'
      const endM=findClose(src,pos+delim.length,delim,max)
      if(endM>pos&&endM<max){pos=endM+delim.length;continue}
    }
    const matchesClose=isTriple
      ?(c===0x2A&&src.charCodeAt(pos+1)===0x2A&&src.charCodeAt(pos+2)===0x2A&&src.charCodeAt(pos+3)!==0x2A)
      :(c===0x2A&&src.charCodeAt(pos+1)===0x2A&&src.charCodeAt(pos+2)!==0x2A)
    if(matchesClose){
      if(nlCount>0&&pos-contentStart>240) return false
      const prevCh=src[pos-1]
      if(prevCh&&prevCh!=='*'){
        if(!/\s/.test(prevCh)){close=pos;closeContentEnd=pos;break}
        // Tolerate a single stray space or soft newline right before closing `**` (e.g. `**poly(A) **`)
        const nextCh=pos+openLen<max?src[pos+openLen]:''
        const nextOk=!nextCh||/[\s\n\u4e00-\u9fff，。；：、（）()【】「」『』“”‘’《》—→\-.,!?;:)\]]/.test(nextCh)
        if((prevCh===' '||prevCh==='\n')&&nextOk&&pos-1>contentStart&&!/\s/.test(src[pos-2])&&src[pos-2]!=='*'){
          close=pos;closeContentEnd=pos-1;break
        }
      }
    }
    pos++
  }
  if(close<=contentStart||closeContentEnd<=contentStart) return false
  const inner=src.slice(contentStart,closeContentEnd)
  // Avoid hijacking pure numeric exponentiation like 2**3**4
  if(!isTriple&&/^\d+$/.test(inner)&&start>0&&/\d/.test(src[start-1])&&close+2<max&&/\d/.test(src[close+2])) return false
  if(silent){
    // Never cross a link label's own closing ']' when markdown-it's parseLinkLabel calls skipToken.
    let depth=0
    for(let k=contentStart;k<closeContentEnd;k++){
      if(src[k]==='[') depth++
      else if(src[k]===']'){if(depth===0) return false; depth--}
    }
    state.pos=close+openLen
    return true
  }
  const openTok=state.push('strong_open','strong',1)
  openTok.markup='**'
  if(isTriple){const emOpen=state.push('em_open','em',1);emOpen.markup='*'}
  const oldPos=state.pos, oldMax=state.posMax
  state.pos=contentStart
  state.posMax=closeContentEnd
  state.md.inline.tokenize(state)
  state.pos=close+openLen
  state.posMax=oldMax
  if(isTriple){const emClose=state.push('em_close','em',-1);emClose.markup='*'}
  const closeTok=state.push('strong_close','strong',-1)
  closeTok.markup='**'
  return true
})

function tryRenderWrappableProseMath(content){
  if(!/[\u4e00-\u9fff]/.test(content)||!/\\text\s*\{/.test(content)) return ''
  if(/\\(?:begin|end|frac|dfrac|tfrac|sqrt|sum|int|prod|lim|binom|matrix|cases)\b|\\\\/.test(content)) return ''
  const parts=[]
  let pos=0
  const re=/\\text\s*\{/g
  let m
  while((m=re.exec(content))){
    if(m.index>pos) parts.push({kind:'math',raw:content.slice(pos,m.index)})
    let depth=1,k=m.index+m[0].length
    while(k<content.length&&depth>0){
      if(content[k]==='\\'&&k+1<content.length){k+=2;continue}
      if(content[k]==='{') depth++
      else if(content[k]==='}') depth--
      k++
    }
    if(depth!==0) return ''
    const inner=content.slice(m.index+m[0].length,k-1)
    if(/[\\{}]/.test(inner)) return ''
    parts.push({kind:'text',raw:inner})
    pos=k
    re.lastIndex=k
  }
  if(pos<content.length) parts.push({kind:'math',raw:content.slice(pos)})
  if(parts.some(p=>p.kind==='math'&&/[_^]/.test(p.raw))) return ''
  const htmlParts=[]
  for(const p of parts){
    if(p.kind==='text'){
      if(p.raw) htmlParts.push('<span class="mathProse">'+markdown.utils.escapeHtml(p.raw)+'</span>')
    }else{
      const stripped=p.raw.replace(/\\(?:;|,|:|!|quad|qquad)\b|\\ /g,'').trim()
      if(!stripped) continue
      const mml=renderKatexToken(stripped,false,200)
      htmlParts.push('<span class="mathOp">'+mml+'</span>')
    }
  }
  return htmlParts.length?'<div class="mathBlock mathFlow">'+htmlParts.join('')+'</div>':''
}

function renderKatex(content,displayMode){
  try {
    if(displayMode){
      const flow=tryRenderWrappableProseMath(content)
      if(flow) return flow
    }
    const rendered=renderKatexToken(content,displayMode,500)
    return displayMode?'<div class="mathBlock">'+rendered+'</div>':rendered
  } catch {return markdown.utils.escapeHtml(content)}
}

markdown.renderer.rules.math=(tokens,i)=>renderKatex(tokens[i].content,tokens[i].block)
markdown.renderer.rules.math_block=(tokens,i)=>renderKatex(tokens[i].content,true)

const SAFE_FONT_COLOR_RE=/^(?:#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,24}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/
const RENDER_SHORTCODES={
  zero:'0️⃣',one:'1️⃣',two:'2️⃣',three:'3️⃣',four:'4️⃣',five:'5️⃣',six:'6️⃣',seven:'7️⃣',eight:'8️⃣',nine:'9️⃣',keycap_ten:'🔟',
  star:'⭐',star2:'🌟',sparkles:'✨',warning:'⚠️',bulb:'💡',fire:'🔥',memo:'📝',pushpin:'📌',round_pushpin:'📌',
  white_check_mark:'✅',heavy_check_mark:'✅',check:'✅',ballot_box_with_check:'☑️',x:'❌',cross_mark:'❌',question:'❓',grey_question:'❔',
  exclamation:'❗',heavy_exclamation_mark:'❗',bangbang:'‼️',interrobang:'⁉️',information_source:'ℹ️',
  point_right:'👉',point_left:'👈',point_up:'☝️',point_down:'👇',
  arrow_right:'➡️',arrow_left:'⬅️',arrow_up:'⬆️',arrow_down:'⬇️',arrows_counterclockwise:'🔄',
  heavy_plus_sign:'➕',heavy_minus_sign:'➖',heavy_multiplication_x:'✖️',heavy_division_sign:'➗',
  waning_crescent_moon:'🌘',waxing_crescent_moon:'🌒',crescent_moon:'🌙',first_quarter_moon:'🌓',last_quarter_moon:'🌗',full_moon:'🌕',new_moon:'🌑',sunny:'☀️',cloud:'☁️',zap:'⚡',
  bell:'🔔',mega:'📣',loudspeaker:'📢',bookmark:'🔖',label:'🏷️',mag:'🔍',pencil:'📝',pencil2:'✏️',
  rocket:'🚀',eyes:'👀',thumbsup:'👍','+1':'👍',thumbsdown:'👎',clap:'👏',tada:'🎉','100':'💯',heart:'❤️',
  book:'📖',books:'📚',key:'🔑',lock:'🔒',link:'🔗',checkered_flag:'🏁',triangular_flag_on_post:'🚩',dart:'🎯',trophy:'🏆',gem:'💎',
  red_circle:'🔴',blue_circle:'🔵',green_circle:'🟢',yellow_circle:'🟡',orange_circle:'🟠',purple_circle:'🟣',white_circle:'⚪',black_circle:'⚫',
  large_blue_diamond:'🔷',large_orange_diamond:'🔶',small_blue_diamond:'🔹',small_orange_diamond:'🔸',small_red_triangle:'🔺',small_red_triangle_down:'🔻',
  black_small_square:'▪️',white_small_square:'▫️',radio_button:'🔘',
  gear:'⚙️',wrench:'🔧',hammer:'🔨',computer:'💻',floppy_disk:'💾',file_folder:'📁',page_facing_up:'📄',clipboard:'📋',bar_chart:'📊',chart_with_upwards_trend:'📈',
  alarm_clock:'⏰',hourglass:'⏳',stop_sign:'🛑',no_entry:'⛔',recycle:'♻️',thought_balloon:'💭',speech_balloon:'💬'
}

function unwrapTyporaOutlineBlockquotes(raw=''){
  const lines=String(raw||'').replace(/\r\n?/g,'\n').split('\n')
  let nonEmpty=0, quoted=0, quotedStructural=0
  for(const ln of lines){
    const tr=ln.trim()
    if(!tr)continue
    nonEmpty++
    if(tr.startsWith('>')){
      quoted++
      const inner=tr.replace(/^(?:>\s*)+/,'')
      if(/^(?:#{1,6}\s+|`{3,}|~{3,})/.test(inner))quotedStructural++
    }
  }
  if(!nonEmpty||(quotedStructural===0&&quoted/nonEmpty<0.45))return lines
  return lines.map(ln=>/^\s*>/.test(ln)?ln.replace(/^\s*(?:>[ \t]?)+/,''):ln)
}

function repairUnbalancedPageFences(lines){
  const fences=[]
  for(let i=0;i<lines.length;i++){
    const stripped=lines[i].trim().replace(/^(?:>\s*)+/,'').trim()
    const m=stripped.match(/^(`{3,}|~{3,})(.*)$/)
    if(m)fences.push({i,ch:m[1][0],len:m[1].length,info:(m[2]||'').trim()})
  }
  if(fences.length%2===0)return lines
  const out=lines.slice()
  const first=fences[0]
  // Classic legacy mid-fence page break: page starts with bare code lines (`int N=1; P1(){...}`) followed by an orphan closing ```!
  const beforeCode=out.slice(0,first.i).filter(l=>l.trim())
  const looksLikeCodeBefore=beforeCode.length>0&&beforeCode.some(l=>/[;{}()]|\b(?:int|void|char|return|if|else|for|while|def|class|struct|const|let|var)\b|\/\//.test(l))
  if(!first.info&&looksLikeCodeBefore){
    out.unshift(first.ch.repeat(first.len))
  }else{
    const last=fences.at(-1)
    out.push(last.ch.repeat(last.len))
  }
  return out
}

// Safely preprocess Typora `<font color="...">`, `<mark>...</mark>`, `<img src="https://..." style="zoom:50%"/>`, and `:one:` emoji shortcodes
// OUTSIDE fenced code blocks and inline backticks, keeping `markdown-it` html:false completely intact!
function preprocessTyporaMarkdown(raw,{allowDocImages=false,diagrams=[],fontColors=[]}={}){
  const rawLines=allowDocImages?unwrapTyporaOutlineBlockquotes(raw):String(raw||'').replace(/\r\n?/g,'\n').split('\n')
  const lines=allowDocImages?repairUnbalancedPageFences(rawLines):rawLines
  let inFence='', inFenceLen=0, outLines=[]
  for(const line of lines){
    const trimmed=line.trim()
    const stripped=trimmed.replace(/^(?:>\s*)+/,'').trim()
    const fenceHit=stripped.match(/^(`{3,}|~{3,})(.*)$/)
    if(fenceHit){
      const ch=fenceHit[1][0], fl=fenceHit[1].length, rest=(fenceHit[2]||'').trim()
      if(!inFence){inFence=ch;inFenceLen=fl}
      else if(inFence===ch&&fl>=inFenceLen&&!rest){inFence='';inFenceLen=0}
      outLines.push(line)
      continue
    }
    if(inFence){outLines.push(line);continue}
    // Split line preserving inline backtick spans `...` untouched
    let pos=0, acc='', segStart=0
    const transformPlain=seg=>{
      let s=seg.replace(/:([a-z0-9_+-]{1,28}):/gi,(full,nm)=>RENDER_SHORTCODES[nm.toLowerCase()]||full)
      s=s.replace(/<font\b([^>]*)>/gi,(full,attrs)=>{
        const cm=String(attrs||'').match(/\bcolor\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'>]+))/i)
        const col=(cm?.[1]||cm?.[2]||cm?.[3]||'').trim()
        if(col&&SAFE_FONT_COLOR_RE.test(col)){
          const id=fontColors.length
          fontColors.push({color:col})
          return `@@FLFONTO_${id}@@`
        }
        return ''
      }).replace(/<\/font\s*>/gi,'@@FLFONTC@@')
      s=s.replace(/<mark\b[^>]*>/gi,()=>{
        const id=fontColors.length
        fontColors.push({mark:true})
        return `@@FLFONTO_${id}@@`
      }).replace(/<\/mark\s*>/gi,'@@FLFONTC@@')
    if(allowDocImages){
      // Support GFM task list checkboxes (`- [x] ...`, `- [ ] ...`) cleanly
      s=s.replace(/^(\s*[-*+]\s+)\[([xX ])\]\s+/,'$1@@FLTASK_$2@@ ')
      s=s.replace(/〔图F(\d+)〕/g,(_,num)=>{
        const id=diagrams.length
        diagrams.push({kind:'officefig',figNum:Number(num)})
        return `\n\n@@FLDIAG_${id}@@\n\n`
      })
      s=s.replace(/<img\b([^>]*?)\/?>/gi,(full,attrs)=>{
        const sm=String(attrs||'').match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s"'>]+))/i)
        const src=(sm?.[1]||sm?.[2]||sm?.[3]||'').trim()
        if(!/^https:\/\/[^\s"'<>]+$/i.test(src)) return full
        const am=String(attrs||'').match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i)
        const alt=(am?.[1]??am?.[2]??'笔记插图').trim()
        const zm=String(attrs||'').match(/zoom\s*:\s*(\d{1,3})\s*%/i)||String(attrs||'').match(/\bwidth\s*=\s*["']?(\d{1,3})%/i)
        const zoomPct=zm?Math.max(15,Math.min(100,Number(zm[1]))):null
        const id=diagrams.length
        diagrams.push({kind:'docimg',src,alt,zoomPct})
        return `\n\n@@FLDIAG_${id}@@\n\n`
      })
    }
      return s
    }
    while(pos<line.length){
      if(line[pos]==='`'){
        if(pos>segStart)acc+=transformPlain(line.slice(segStart,pos))
        let ticks=1
        while(pos+ticks<line.length&&line[pos+ticks]==='`')ticks++
        const endTick=line.indexOf('`'.repeat(ticks),pos+ticks)
        if(endTick>=0){
          const codeBody=line.slice(pos+ticks,endTick).trim()
          if(ticks===1&&(/^\[[^\]\n]+\]\(\s*(?:#?ref[-:]|#?p\.?\s*|#)\d+\s*\)$/i.test(codeBody)||/^\{\{\s*(?:bitfield|wave|wavedrom|plot|chart|circuit|chem|smiles|mermaid|visual|refimg)\s*[:：][\s\S]+\}\}$/i.test(codeBody))){
            acc+=codeBody
          }else{
            acc+=line.slice(pos,endTick+ticks)
          }
          pos=endTick+ticks
          segStart=pos
          continue
        }
        acc+=line.slice(pos)
        segStart=line.length
        break
      }
      pos++
    }
    if(segStart<line.length)acc+=transformPlain(line.slice(segStart))
    outLines.push(acc)
  }
  return outLines.join('\n')
}

function hydrateTyporaFontSpans(fragment,fontColors){
  if(!fontColors.length) return
  const blocks=fragment.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,td,th,blockquote')
  const targets=blocks.length?[...blocks]:[fragment]
  const tokRe=/@@FLFONTO_(\d+)@@|@@FLFONTC@@/
  for(const blk of targets){
    if(!blk.textContent||(!blk.textContent.includes('@@FLFONTO_')&&!blk.textContent.includes('@@FLFONTC@@'))) continue
    let guard=0
    while(guard++<40){
      const walker=document.createTreeWalker(blk,NodeFilter.SHOW_TEXT)
      let openNode=null, openIdx=-1, openLen=0, colorVal='', closeNode=null, closeIdx=-1, closeLen=0
      while(walker.nextNode()){
        const tn=walker.currentNode, txt=tn.data
        if(!openNode){
          const om=txt.match(/@@FLFONTO_(\d+)@@/)
          if(om){
            openNode=tn;openIdx=om.index;openLen=om[0].length;colorVal=fontColors[Number(om[1])]||''
            const rest=txt.slice(openIdx+openLen)
            const cm=rest.match(/@@FLFONTC@@/)
            if(cm){closeNode=tn;closeIdx=openIdx+openLen+cm.index;closeLen=cm[0].length;break}
          }
        }else{
          const cm=txt.match(/@@FLFONTC@@/)
          if(cm){closeNode=tn;closeIdx=cm.index;closeLen=cm[0].length;break}
        }
      }
      if(!openNode) break
      if(!closeNode){
        openNode.data=openNode.data.slice(0,openIdx)+openNode.data.slice(openIdx+openLen)
        continue
      }
      const makeStyledEl=spec=>{
        if(spec&&spec.mark){
          const mk=document.createElement('mark')
          mk.className='mdMark'
          return mk
        }
        const sp=document.createElement('span')
        sp.className='mdFontColor'
        const col=typeof spec==='string'?spec:(spec?.color||'')
        if(col) sp.style.color=col
        return sp
      }
      if(openNode===closeNode){
        const before=openNode.data.slice(0,openIdx)
        const inner=openNode.data.slice(openIdx+openLen,closeIdx)
        const after=openNode.data.slice(closeIdx+closeLen)
        const frag=document.createDocumentFragment()
        if(before) frag.append(before)
        const sp=makeStyledEl(colorVal)
        sp.textContent=inner
        frag.append(sp)
        if(after) frag.append(after)
        openNode.replaceWith(frag)
      }else{
        try{
          closeNode.data=closeNode.data.slice(0,closeIdx)+closeNode.data.slice(closeIdx+closeLen)
          openNode.data=openNode.data.slice(0,openIdx)+openNode.data.slice(openIdx+openLen)
          const range=document.createRange()
          range.setStart(openNode,openIdx)
          range.setEnd(closeNode,closeIdx)
          const sp=makeStyledEl(colorVal)
          sp.append(range.extractContents())
          range.insertNode(sp)
        }catch{break}
      }
    }
    // Strip any unmatched stray close markers
    const cleanW=document.createTreeWalker(blk,NodeFilter.SHOW_TEXT)
    while(cleanW.nextNode()){
      if(tokRe.test(cleanW.currentNode.data)){
        cleanW.currentNode.data=cleanW.currentNode.data.replace(/@@FLFONTO_\d+@@|@@FLFONTC@@/g,'')
      }
    }
  }
}

export function renderMarkdownHtml(text=''){
  const maths=[]
  activeMaths=maths
  try{
    const html=markdown.render(String(text||''))
    return {html,maths}
  }finally{
    activeMaths=null
  }
}

const cache=new WeakMap()
if(typeof window!=='undefined') window.renderStudy=m=>{
  if(m.excerpt) return document.createTextNode(m.text)
  const old=cache.get(m)
  if(old?.value===m.text&&old?.allowDocImages===!!m.allowDocImages) return old.fragment.cloneNode(true)
  let fragment
  try {
    const diagrams=[], maths=[], fontColors=[]
    activeDiagrams=diagrams
    activeMaths=maths
    activeAllowDocImages=!!m.allowDocImages
    let normalized=preprocessTyporaMarkdown(m.text,{allowDocImages:!!m.allowDocImages,diagrams,fontColors})
    normalized=wrapBareLatex(normalized).replace(/\]\(\s*(?:#?ref[-:]|#?p\.?\s*|#)(\d+)\s*\)/gi,'](#ref-$1)')
    // Support balanced inline {{bitfield:}}, {{wave:}}, {{plot:}}, {{circuit:}}, {{chem:}}, {{gantt:}}, {{mermaid:}}, {{visual:}}, {{refimg:}}, {{webimg:}} and <svg>
    normalized=replaceInlineDiagramTags(normalized,(tag,body,full)=>{
      if(tag==='refimg'){
        const mRef=String(body||'').trim().match(/^#?(?:ref[-:]?|p\.?)?(\d+)(?:\s*[-_]F(\d+))?(?:\s*[|｜]\s*(.+))?$/i)
        if(!mRef) return full
        const refN=Number(mRef[1])
        const figK=mRef[2]?Number(mRef[2]):0
        const lbl=(mRef[3]||'资料配图').trim()
        const id=diagrams.length
        diagrams.push({kind:'refimg',refN,figK,label:lbl})
        return `\n\n@@FLDIAG_${id}@@\n\n`
      }
      if(tag==='webimg'){
        const parts=String(body||'').split(/[|｜]/).map(s=>s.trim()).filter(Boolean)
        const query=(parts[0]||'').slice(0,120)
        const lbl=(parts[1]||query||'网络参考图').slice(0,80)
        if(!query) return full
        const id=diagrams.length
        diagrams.push({kind:'webimg',query,label:lbl})
        return `\n\n@@FLDIAG_${id}@@\n\n`
      }
      const normKind=normalizeDiagramKind(tag)
      const raw=tryRenderDiagram(normKind,body)
      if(!raw) return full
      const id=diagrams.length
      diagrams.push({kind:normKind,payload:raw})
      return `\n\n@@FLDIAG_${id}@@\n\n`
    })
    // Auto-upgrade plain-text scheduling Gantt notation (`甘特图：P1[0,20] P2[20,25] P3[25,29]`) into crisp proportional SVG!
    if(!m.allowDocImages&&/甘特图/.test(normalized)&&!/@@FLDIAG_/.test(normalized)){
      const ganttMatches=[...normalized.matchAll(/(?:([A-Za-z0-9()（），\-]{1,18})\s*[:：]\s*)?甘特图\s*[:：]?\s*((?:[A-Za-z0-9_\u4e00-\u9fff/+-]+(?:\([^)\[\]]{1,12}\))?\s*\[\s*\d+(?:\.\d+)?\s*[,，\-~～]\s*\d+(?:\.\d+)?\s*\][\s,，→>]*){2,})/g)]
      if(ganttMatches.length){
        const specRows=ganttMatches.map(gm=>(gm[1]?gm[1].trim()+': ':'')+gm[2].trim())
        const gSvg=renderGanttSVG(specRows.join('; '))
        if(gSvg){
          const id=diagrams.length
          diagrams.push({kind:'gantt',payload:gSvg})
          normalized=normalized+`\n\n@@FLDIAG_${id}@@\n\n`
        }
      }
    }
    normalized=normalized.replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi,(match)=>{
      if(match.length>40000) return match
      const id=diagrams.length
      diagrams.push({kind:'svg',payload:match})
      return `\n\n@@FLDIAG_${id}@@\n\n`
    })
    // Allow safe Typora/GitHub HTML constructs (<table> with rowspan/colspan, <center>, <sub>, <sup>, <details>, <br>, <kbd>)
    // when rendering user-imported study documents, strictly sanitized via DOMPurify + cleanSafeStyle!
    const prevHtmlOpt=markdown.options.html
    markdown.options.html=!!m.allowDocImages
    let body
    try{body=markdown.render(normalized)}finally{markdown.options.html=prevHtmlOpt}
    fragment=DOMPurify.sanitize(body,{
      USE_PROFILES:{html:true,mathMl:true},RETURN_DOM_FRAGMENT:true,
      FORBID_TAGS:['script','style','iframe','object','embed','img','audio','video','form','input','textarea','select','button','link','meta','base','annotation','annotation-xml'],
      FORBID_ATTR:m.allowDocImages
        ?['id','name','src','srcset','onload','onerror','onclick','onmouseover','onfocus']
        :['id','style','name','src','srcset'],
      ALLOW_DATA_ATTR:false
    })
    if(m.allowDocImages){
      const sWalk=document.createTreeWalker(fragment,NodeFilter.SHOW_ELEMENT)
      const styled=[]
      while(sWalk.nextNode()) if(sWalk.currentNode.hasAttribute?.('style')) styled.push(sWalk.currentNode)
      for(const el of styled){
        const cleaned=cleanSafeStyle(el.getAttribute('style'))
        if(cleaned) el.setAttribute('style',cleaned)
        else el.removeAttribute('style')
      }
      // Hydrate GFM task list tokens
      const tWalk=document.createTreeWalker(fragment,NodeFilter.SHOW_TEXT)
      const tHits=[]
      while(tWalk.nextNode()) if(/@@FLTASK_[xX ]@@/.test(tWalk.currentNode.data)) tHits.push(tWalk.currentNode)
      for(const tn of tHits){
        const rep=document.createDocumentFragment()
        let last=0
        for(const hit of tn.data.matchAll(/@@FLTASK_([xX ])@@/g)){
          if(hit.index>last) rep.append(tn.data.slice(last,hit.index))
          const done=hit[1]!==' '
          const chk=document.createElement('span')
          chk.className='mdTaskBox'+(done?' isDone':'')
          chk.textContent=done?'☑':'☐'
          rep.append(chk)
          last=hit.index+hit[0].length
        }
        if(last<tn.data.length) rep.append(tn.data.slice(last))
        tn.replaceWith(rep)
      }
    }
    const buildDiagramFig=entry=>{
      if(!entry) return null
      if(entry.kind==='officefig'){
        const slot=document.createElement('div')
        slot.className='docInlineFigSlot'
        slot.dataset.figIdx=String(Math.max(0,(entry.figNum||1)-1))
        return slot
      }
      if(entry.kind==='docimg'){
        const fig=document.createElement('figure')
        fig.className='studyDiagram is-docimg'
        const img=document.createElement('img')
        img.className='studyDocImg'
        img.src=entry.src
        img.alt=entry.alt||'插图'
        img.loading='lazy'
        img.referrerPolicy='no-referrer'
        if(entry.zoomPct) img.style.maxWidth=entry.zoomPct+'%'
        img.onerror=()=>{
          const fb=document.createElement('a')
          fb.href=entry.src
          fb.target='_blank'
          fb.rel='noreferrer noopener'
          fb.className='docImgFallback'
          fb.textContent='🖼 '+(entry.alt||'原图链接')+' ↗'
          fig.replaceChildren(fb)
        }
        fig.append(img)
        return fig
      }
      if(entry.kind==='refimg'){
        const span=document.createElement('span')
        span.className='quizRefImg refimg-'+entry.refN+(entry.figK?' figidx-'+entry.figK:'')
        span.textContent=entry.label||'资料配图'
        return span
      }
      if(entry.kind==='webimg'){
        const span=document.createElement('span')
        span.className='quizWebImg'
        span.dataset.query=entry.query||''
        span.textContent=entry.label||entry.query||'网络参考图'
        return span
      }
      const elNode=entry.kind==='visual'?sanitizeVisualHTML(entry.payload):sanitizeDiagramSVG(entry.payload,entry.kind)
      if(!elNode) return null
      const fig=document.createElement('figure')
      fig.className='studyDiagram is-'+entry.kind
      fig.append(elNode)
      return fig
    }
    if(maths.length){
      const mWalker=document.createTreeWalker(fragment,NodeFilter.SHOW_TEXT)
      const mNodes=[]
      while(mWalker.nextNode()) if(/@@FLMATH_\d+@@/.test(mWalker.currentNode.data)) mNodes.push(mWalker.currentNode)
      for(const tn of mNodes){
        const rep=document.createDocumentFragment()
        let last=0
        for(const hit of tn.data.matchAll(/@@FLMATH_(\d+)@@/g)){
          if(hit.index>last) rep.append(tn.data.slice(last,hit.index))
          const rawMathHtml=maths[Number(hit[1])]
          if(rawMathHtml){
            const safeMath=DOMPurify.sanitize(rawMathHtml,{
              USE_PROFILES:{html:true,svg:true},RETURN_DOM_FRAGMENT:true,
              FORBID_TAGS:['script','style','iframe','object','embed','a','img','form','input'],
              FORBID_ATTR:['href','xlink:href','src','srcset','id','name','onload','onerror','onclick']
            })
            rep.append(safeMath)
          }
          last=hit.index+hit[0].length
        }
        if(last<tn.data.length) rep.append(tn.data.slice(last))
        tn.replaceWith(rep)
      }
    }
    if(diagrams.length){
      const walker=document.createTreeWalker(fragment,NodeFilter.SHOW_TEXT)
      const hitNodes=[]
      while(walker.nextNode()) if(/@@FLDIAG_\d+@@/.test(walker.currentNode.data)) hitNodes.push(walker.currentNode)
      for(const tn of hitNodes){
        const parent=tn.parentElement
        const onlyChild=parent?.tagName==='P'&&parent.childNodes.length===1&&/^@@FLDIAG_(\d+)@@$/.test(tn.data.trim())
        if(onlyChild){
          const idx=Number(tn.data.trim().match(/^@@FLDIAG_(\d+)@@$/)[1])
          const fig=buildDiagramFig(diagrams[idx])
          if(fig){parent.replaceWith(fig);continue}
        }
        const rep=document.createDocumentFragment()
        let last=0
        for(const hit of tn.data.matchAll(/@@FLDIAG_(\d+)@@/g)){
          if(hit.index>last) rep.append(tn.data.slice(last,hit.index))
          const fig=buildDiagramFig(diagrams[Number(hit[1])])
          if(fig) rep.append(fig)
          last=hit.index+hit[0].length
        }
        if(last<tn.data.length) rep.append(tn.data.slice(last))
        tn.replaceWith(rep)
      }
    }
    if(fontColors.length) hydrateTyporaFontSpans(fragment,fontColors)
    for(const link of fragment.querySelectorAll('a')) {
      const href=link.getAttribute('href')||''
      const refHit=href.match(/^#ref-(\d+)$/)
      if(refHit) {
        link.removeAttribute('href')
        link.className='slideRefMark'
        link.dataset.ref=refHit[1]
      } else if(!/^https?:\/\//i.test(href)) link.removeAttribute('href')
      else {link.target='_blank';link.rel='noreferrer noopener'}
    }
    for(const table of fragment.querySelectorAll('table')) {
      const wrap=document.createElement('div')
      wrap.className='tableScroll'
      table.replaceWith(wrap)
      wrap.append(table)
    }
    fragment.normalize()
  } catch {fragment=document.createDocumentFragment()}
  finally {activeDiagrams=null;activeMaths=null;activeAllowDocImages=false}
  if(!fragment.textContent.trim()&&!fragment.querySelector('svg,.visualInner,img.studyDocImg,.docInlineFigSlot')) fragment.replaceChildren(document.createTextNode(m.text))
  cache.set(m,{value:m.text,allowDocImages:!!m.allowDocImages,fragment})
  return fragment.cloneNode(true)
}
