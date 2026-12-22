// Offline, deterministic, zero-network multi-disciplinary SVG diagram engines for ForkLearn:
// 1) WaveDrom (`wave` / `wavedrom`): digital timing waveforms + combinational/sequential logic gate schematics.
// 2) Math/Physics/Stats/Econ Plot (`plot` / `chart`): functions, integral shading, probability curves,
//    discrete stems/bars, geometry shapes & physics force/ray vectors (zero eval, recursive-descent math parser).
// 3) Analog & Physics Circuit (`circuit`): integer-grid schematics (R, C, L, V, AC, I, D, LED, SW, GND, A, VM, LAMP, OPAMP, W).
// 4) Chemistry (`chem` / `smiles`): organic molecules & reaction equations via smiles-drawer SvgDrawer/ReactionDrawer.
// 5) Balanced inline tag scanner (`replaceInlineDiagramTags`) supporting nested JSON braces inside `{{tag: ...}}`.

import wavedrom from 'wavedrom'
import defaultSkin from 'wavedrom/skins/default.js'
import json5 from 'json5'
import SmilesDrawer from 'smiles-drawer'

function escXml(s){
  return String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')
}

function fmtNum(n){
  if(!Number.isFinite(n))return '0'
  return Math.abs(n)<1e-9?'0':String(Math.round(n*100)/100)
}

function parseRelaxedJson(raw){
  if(raw&&typeof raw==='object')return raw
  const s=String(raw||'').trim()
  if(!s||s.length>24000)return null
  try{return json5.parse(s)}catch{}
  try{return JSON.parse(s)}catch{}
  return null
}

// ============================================================================
// 1. WaveDrom (Timing Waveforms + Logic Gate Schematics)
// Flattens <defs> + <use xlink:href="#..."> and inlines CSS classes into pure
// SVG presentation attributes so strict DOMPurify sanitization keeps 100% intact.
// ============================================================================
const WAVEDROM_CLASS_ATTRS={
  s1:{fill:'none',stroke:'#182420','stroke-width':'1.25','stroke-linecap':'round','stroke-linejoin':'round'},
  s2:{fill:'none',stroke:'#182420','stroke-width':'1.25','stroke-linecap':'round','stroke-linejoin':'round'},
  s3:{fill:'#dce7e2',stroke:'none'},
  s4:{fill:'#1f6f54',stroke:'none'},
  s5:{fill:'#e7f4ee',stroke:'none'},
  s6:{fill:'#fdf3e2',stroke:'none'},
  s7:{fill:'#eaf1fb',stroke:'none'},
  s8:{fill:'#f3ebfa',stroke:'none'},
  s9:{fill:'#fdeaea',stroke:'none'},
  s10:{fill:'#e8f6f7',stroke:'none'},
  s11:{fill:'none',stroke:'#9fb3aa','stroke-width':'0.75','stroke-dasharray':'2,2'},
  s12:{fill:'none',stroke:'#1f6f54','stroke-width':'1.4'},
  s13:{fill:'#1f6f54',stroke:'none'},
  s14:{fill:'none',stroke:'#9c6018','stroke-width':'1.2'},
  s15:{fill:'#1f6f54',stroke:'none'},
  muted:{fill:'#6c7f77'},
  warning:{fill:'#b06c14'},
  error:{fill:'#b83a3a'},
  info:{fill:'#2563a8'},
  success:{fill:'#1f6f54'},
  gate:{fill:'#e7f4ee',stroke:'#1f6f54','stroke-width':'1.3'},
  dff:{fill:'#eaf1fb',stroke:'#2b5d9a','stroke-width':'1.3'},
  port:{fill:'#fdf3e2',stroke:'#9c6018','stroke-width':'1.2'},
  bind:{fill:'#fdeaea',stroke:'#b83a3a','stroke-width':'1.2'},
  siglabel:{fill:'#edf5f1',stroke:'#9fb8ac','stroke-width':'1.1'},
  bodylabel:{fill:'#182420','font-size':'12','font-weight':'600','text-anchor':'middle','font-family':'ui-monospace,Menlo,monospace'},
  slicelabel:{fill:'#182420','font-size':'11','font-weight':'500','text-anchor':'middle','font-family':'ui-monospace,Menlo,monospace'},
  wire:{fill:'none',stroke:'#182420','stroke-width':'1.4'},
  vector:{'stroke-width':'2.6'},
  zeroer:{'stroke-width':'0.75','stroke-dasharray':'2,2'},
  grid:{fill:'#ffffff',stroke:'none'},
  pinname:{fill:'#182420','font-size':'12','font-weight':'600','text-anchor':'end','font-family':'ui-monospace,Menlo,monospace'},
  wirename:{fill:'#1f6f54','font-size':'12','font-weight':'600','text-anchor':'start','font-family':'ui-monospace,Menlo,monospace'}
}

function parseStyleToAttrs(styleStr){
  const out={}
  if(typeof styleStr!=='string')return out
  const allowed=new Set(['fill','fill-opacity','stroke','stroke-width','stroke-opacity','stroke-dasharray','stroke-linecap','stroke-linejoin','font-size','font-weight','font-family','text-anchor','dominant-baseline'])
  for(const decl of styleStr.split(';')){
    const idx=decl.indexOf(':')
    if(idx<=0)continue
    const k=decl.slice(0,idx).trim().toLowerCase()
    const v=decl.slice(idx+1).trim()
    if(allowed.has(k)&&v&&!/url\s*\(|javascript:/i.test(v))out[k]=v
  }
  return out
}

function flattenWaveOnml(root){
  const defs=new Map()
  const collectDefs=node=>{
    if(!Array.isArray(node))return
    const [tag,attrs,...children]=node
    if(tag==='defs'){
      for(const ch of children){
        if(Array.isArray(ch)&&ch[1]?.id)defs.set('#'+ch[1].id,ch)
      }
      return
    }
    for(const ch of children)collectDefs(ch)
  }
  collectDefs(root)

  const cloneClean=(node,depth=0)=>{
    if(typeof node==='string'||typeof node==='number')return node
    if(!Array.isArray(node)||depth>24)return null
    const [tag,rawAttrs,...children]=node
    if(tag==='defs'||tag==='style'||tag==='script')return null
    const attrs=(rawAttrs&&typeof rawAttrs==='object'&&!Array.isArray(rawAttrs))?{...rawAttrs}:{}
    const body=(rawAttrs&&typeof rawAttrs==='object'&&!Array.isArray(rawAttrs))?children:[rawAttrs,...children]

    if(tag==='use'){
      const href=attrs['xlink:href']||attrs.href
      const ref=href?defs.get(href):null
      if(!ref)return null
      const wrapAttrs={}
      if(attrs.transform)wrapAttrs.transform=attrs.transform
      if(attrs.x||attrs.y){
        const tr=`translate(${Number(attrs.x)||0},${Number(attrs.y)||0})`
        wrapAttrs.transform=wrapAttrs.transform?(wrapAttrs.transform+' '+tr):tr
      }
      const expanded=cloneClean(ref,depth+1)
      if(!expanded)return null
      return ['g',wrapAttrs,expanded]
    }

    const nextAttrs={}
    if(attrs.class){
      const clsList=Array.isArray(attrs.class)?attrs.class:String(attrs.class).split(/[\s,]+/)
      for(const cls of clsList){
        if(WAVEDROM_CLASS_ATTRS[cls])Object.assign(nextAttrs,WAVEDROM_CLASS_ATTRS[cls])
      }
    }
    if(attrs.style)Object.assign(nextAttrs,parseStyleToAttrs(attrs.style))
    for(const [k,v] of Object.entries(attrs)){
      if(k==='id'||k==='class'||k==='style'||k==='xlink:href'||k==='href'||k==='xmlns:xlink'||k==='xml:space')continue
      if(v!==undefined&&v!==null&&v!=='')nextAttrs[k]=v
    }
    if(tag==='text'){
      if(!nextAttrs['font-family'])nextAttrs['font-family']='-apple-system,BlinkMacSystemFont,Helvetica,Arial,sans-serif'
      if(!nextAttrs['font-size'])nextAttrs['font-size']='12'
      if(!nextAttrs.fill)nextAttrs.fill='#182420'
    }
    if(tag==='svg'){
      nextAttrs.xmlns='http://www.w3.org/2000/svg'
      nextAttrs.role='img'
      nextAttrs['aria-label']='数字时序/逻辑电路图'
    }
    const nextChildren=[]
    for(const ch of body){
      const c=cloneClean(ch,depth+1)
      if(c!==null&&c!==undefined&&c!=='')nextChildren.push(c)
    }
    return [tag,nextAttrs,...nextChildren]
  }
  return cloneClean(root,0)
}

export function renderWaveDromSVG(spec){
  const obj=parseRelaxedJson(spec)
  if(!obj||typeof obj!=='object')return ''
  if(!Array.isArray(obj.signal)&&Array.isArray(obj.signals))obj.signal=obj.signals
  if(Array.isArray(obj.signal)){
    obj.signal=obj.signal.map(sig=>{
      if(!sig||typeof sig!=='object'||typeof sig.wave==='string')return sig
      const arr=Array.isArray(sig.wave)?sig.wave:Array.isArray(sig.states)?sig.states:Array.isArray(sig.values)?sig.values:Array.isArray(sig.levels)?sig.levels:null
      if(!arr||!arr.length)return sig
      let wave='', prevTok=''
      const data=Array.isArray(sig.data)?sig.data.slice():[]
      for(const rawV of arr){
        const s=String(rawV??'').trim()
        let tok='x', label=''
        if(s==='0'||/^low$/i.test(s)||s==='L')tok='0'
        else if(s==='1'||/^high$/i.test(s)||s==='H')tok='1'
        else if(/^(?:z|hi-?z|高阻|高阻态)$/i.test(s))tok='z'
        else if(/^(?:x|unknown|不定)$/i.test(s))tok='x'
        else if(/^(?:clk|p|n)$/i.test(s))tok=s.toLowerCase()[0]==='n'?'n':'p'
        else if(s){tok='=';label=s}
        if(tok!=='='&&tok===prevTok){
          wave+='.'
        }else if(tok==='='&&prevTok==='='&&data.at(-1)===label){
          wave+='.'
        }else{
          wave+=tok
          if(tok==='=')data.push(label)
          prevTok=tok
        }
      }
      return {...sig,wave,...(data.length?{data}:{})}
    })
    if(typeof obj.title==='string'&&obj.title.trim()&&!obj.head){
      obj.head={text:obj.title.trim()}
    }
  }
  if(!Array.isArray(obj.signal)&&!Array.isArray(obj.assign)&&!Array.isArray(obj.reg))return ''
  try{
    const ml=wavedrom.renderAny(0,obj,defaultSkin)
    if(!Array.isArray(ml))return ''
    const flat=flattenWaveOnml(ml)
    if(!Array.isArray(flat))return ''
    const svg=wavedrom.onml.stringify(flat)
    return svg&&svg.includes('<svg')?svg:''
  }catch{
    return ''
  }
}

// ============================================================================
// 2. Deterministic Math / Physics / Statistics / Economics Plot Engine (`plot`)
// Zero eval / zero new Function — safe recursive-descent mathematical evaluator.
// ============================================================================
const MATH_FUNCS={
  sin:Math.sin,cos:Math.cos,tan:Math.tan,
  asin:Math.asin,acos:Math.acos,atan:Math.atan,
  sinh:Math.sinh,cosh:Math.cosh,tanh:Math.tanh,
  exp:Math.exp,ln:Math.log,log:Math.log10,log2:Math.log2,log10:Math.log10,
  sqrt:Math.sqrt,cbrt:Math.cbrt,abs:Math.abs,
  floor:Math.floor,ceil:Math.ceil,round:Math.round,
  sign:Math.sign,sgn:Math.sign,
  step:x=>x>=0?1:0,u:x=>x>=0?1:0,
  sinc:x=>Math.abs(x)<1e-9?1:Math.sin(Math.PI*x)/(Math.PI*x),
  gauss:x=>Math.exp(-0.5*x*x)/Math.sqrt(2*Math.PI),
  min:Math.min,max:Math.max,pow:Math.pow
}
const MATH_CONSTS={pi:Math.PI,π:Math.PI,e:Math.E,tau:2*Math.PI}

export function compileSafeMathExpr(exprStr){
  const raw=String(exprStr||'').trim().replace(/^y\s*=\s*/i,'').replace(/²/g,'^2').replace(/³/g,'^3').replace(/×/g,'*').replace(/÷/g,'/').replace(/−/g,'-')
  if(!raw||raw.length>240)return null
  // Tokenize numbers, identifiers, operators, parens, commas
  const tokens=[]
  let i=0
  while(i<raw.length){
    const ch=raw[i]
    if(/\s/.test(ch)){i++;continue}
    if(/[0-9.]/.test(ch)){
      let j=i
      while(j<raw.length&&/[0-9.]/.test(raw[j]))j++
      if(j<raw.length&&(raw[j]==='e'||raw[j]==='E')&&/[+-0-9]/.test(raw[j+1]||'')){
        j++;if(raw[j]==='+'||raw[j]==='-')j++
        while(j<raw.length&&/[0-9]/.test(raw[j]))j++
      }
      const num=Number(raw.slice(i,j))
      if(!Number.isFinite(num))return null
      tokens.push({t:'num',v:num});i=j;continue
    }
    if(/[A-Za-z_π]/.test(ch)){
      let j=i
      while(j<raw.length&&/[A-Za-z0-9_π]/.test(raw[j]))j++
      tokens.push({t:'id',v:raw.slice(i,j).toLowerCase()});i=j;continue
    }
    if('+-*/^(),'.includes(ch)){
      tokens.push({t:ch,v:ch});i++;continue
    }
    return null
  }
  if(!tokens.length)return null
  // Insert implicit multiplication (e.g. 2x, 2(x+1), x sin(x), (x+1)(x-1))
  const expanded=[]
  for(let k=0;k<tokens.length;k++){
    const cur=tokens[k], prev=expanded.at(-1)
    if(prev){
      const prevVal=prev.t==='num'||prev.t===')'||(prev.t==='id'&&!MATH_FUNCS[prev.v])
      const curStart=cur.t==='('||cur.t==='id'||cur.t==='num'
      if(prevVal&&curStart&&!(prev.t==='id'&&cur.t==='('&&MATH_FUNCS[prev.v])){
        expanded.push({t:'*',v:'*'})
      }
    }
    expanded.push(cur)
  }
  let pos=0
  const peek=()=>expanded[pos]
  const consume=()=>expanded[pos++]
  const parseExpr=()=>{
    let left=parseTerm()
    if(!left)return null
    while(peek()&&(peek().t==='+'||peek().t==='-')){
      const op=consume().t, right=parseTerm()
      if(!right)return null
      const l=left, r=right
      left=op==='+'?(x=>l(x)+r(x)):(x=>l(x)-r(x))
    }
    return left
  }
  const parseTerm=()=>{
    let left=parseUnary()
    if(!left)return null
    while(peek()&&(peek().t==='*'||peek().t==='/')){
      const op=consume().t, right=parseUnary()
      if(!right)return null
      const l=left, r=right
      left=op==='*'?(x=>l(x)*r(x)):(x=>l(x)/r(x))
    }
    return left
  }
  const parseUnary=()=>{
    if(peek()?.t==='-'){consume();const inner=parseUnary();return inner?(x=>-inner(x)):null}
    if(peek()?.t==='+'){consume();return parseUnary()}
    return parsePower()
  }
  const parsePower=()=>{
    const base=parsePrimary()
    if(!base)return null
    if(peek()?.t==='^'){
      consume()
      const expFn=parseUnary()
      if(!expFn)return null
      return x=>Math.pow(base(x),expFn(x))
    }
    return base
  }
  const parsePrimary=()=>{
    const tok=peek()
    if(!tok)return null
    if(tok.t==='num'){consume();const v=tok.v;return ()=>v}
    if(tok.t==='('){
      consume()
      const inner=parseExpr()
      if(!inner||peek()?.t!==')')return null
      consume()
      return inner
    }
    if(tok.t==='id'){
      consume()
      if(tok.v==='x'||tok.v==='t'||tok.v==='n')return x=>x
      if(Object.prototype.hasOwnProperty.call(MATH_CONSTS,tok.v)){const c=MATH_CONSTS[tok.v];return ()=>c}
      if(Object.prototype.hasOwnProperty.call(MATH_FUNCS,tok.v)){
        const fn=MATH_FUNCS[tok.v]
        if(peek()?.t!=='(')return null
        consume()
        const args=[]
        if(peek()?.t!==')'){
          while(true){
            const a=parseExpr()
            if(!a)return null
            args.push(a)
            if(peek()?.t===','){consume();continue}
            break
          }
        }
        if(peek()?.t!==')')return null
        consume()
        return x=>fn(...args.map(a=>a(x)))
      }
      return null
    }
    return null
  }
  const compiled=parseExpr()
  if(!compiled||pos!==expanded.length)return null
  return compiled
}

const PLOT_PALETTE=['#1f6f54','#2563a8','#c25e1a','#7c3fa8','#b83a3a','#1a7f8a']

function niceStep(span,targetTicks=5){
  if(!Number.isFinite(span)||span<=0)return 1
  const rough=span/Math.max(2,targetTicks)
  const pow=Math.pow(10,Math.floor(Math.log10(rough)))
  const norm=rough/pow
  const mult=norm<=1.5?1:norm<=3?2:norm<=7?5:10
  return mult*pow
}

export function renderPlotSVG(spec){
  const obj=parseRelaxedJson(spec)
  if(!obj||typeof obj!=='object')return ''
  const isCoordPairList=arr=>Array.isArray(arr)&&arr.length>=2&&Array.isArray(arr[0])&&arr[0].length>=2&&Number.isFinite(Number(arr[0][0]))&&Number.isFinite(Number(arr[0][1]))
  const rawCurves=Array.isArray(obj.curves)?obj.curves.slice():((obj.fn||obj.expr)?[{fn:obj.fn||obj.expr,label:obj.label||'',shade:obj.shade}]:[])
  const explicitXLim=Array.isArray(obj.xlim)?obj.xlim:Array.isArray(obj.xRange)?obj.xRange:null
  const explicitYLim=Array.isArray(obj.ylim)?obj.ylim:Array.isArray(obj.yRange)?obj.yRange:null
  if(isCoordPairList(obj.x))rawCurves.push({pts:obj.x,label:obj.label||''})
  for(const k of ['pts','polyline','line','data']){
    if(isCoordPairList(obj[k]))rawCurves.push({pts:obj[k],label:obj.label||''})
  }
  if(Array.isArray(obj.lines)){
    for(const ln of obj.lines){
      if(isCoordPairList(ln))rawCurves.push({pts:ln})
      else if(ln&&typeof ln==='object')rawCurves.push(ln)
    }
  }
  let zippedXY=false
  if(!rawCurves.length&&Array.isArray(obj.x)&&Array.isArray(obj.y)&&!Array.isArray(obj.x[0])&&!Array.isArray(obj.y[0])&&obj.x.length===obj.y.length&&(obj.x.length>=3||(obj.x.length===2&&(explicitXLim||explicitYLim)))){
    rawCurves.push({pts:obj.x.map((xv,i)=>[Number(xv),Number(obj.y[i])]),label:obj.label||''})
    zippedXY=true
  }
  const curves=rawCurves
  const points=Array.isArray(obj.points)?obj.points:[]
  const segments=Array.isArray(obj.segments)?obj.segments:[]
  const vectors=Array.isArray(obj.vectors)?obj.vectors:[]
  const circles=Array.isArray(obj.circles)?obj.circles:[]
  const polygons=Array.isArray(obj.polygons)?obj.polygons:[]
  const bars=(Array.isArray(obj.bars)?obj.bars:[]).map(b=>Array.isArray(b)?{x:b[0],y:b[1],label:b[2]}:b)
  const stem=(Array.isArray(obj.stem)?obj.stem:Array.isArray(obj.stems)?obj.stems:[]).map(s=>Array.isArray(s)?{x:s[0],y:s[1],label:s[2]}:s)
  const labels=Array.isArray(obj.labels)?obj.labels:[]
  const hasAny=curves.length||points.length||segments.length||vectors.length||circles.length||polygons.length||bars.length||stem.length
  if(!hasAny)return ''

  // Compile curve expressions first
  const compiledCurves=curves.slice(0,8).map((c,idx)=>{
    const fn=typeof c==='string'?compileSafeMathExpr(c):compileSafeMathExpr(c?.fn||c?.expr||'')
    const ptsRaw=c?.pts||c?.points||c?.data||(isCoordPairList(c)?c:null)
    const pts=Array.isArray(ptsRaw)?ptsRaw:null
    return {
      fn,pts,
      from:Number.isFinite(Number(c?.from))?Number(c.from):null,
      to:Number.isFinite(Number(c?.to))?Number(c.to):null,
      color:typeof c?.color==='string'&&/^#[0-9a-fA-F]{3,6}$/.test(c.color)?c.color:PLOT_PALETTE[idx%PLOT_PALETTE.length],
      dashed:!!c?.dashed,
      label:typeof c?.label==='string'?c.label:'',
      shade:Array.isArray(c?.shade)&&c.shade.length>=2?[Number(c.shade[0]),Number(c.shade[1])]:null
    }
  }).filter(c=>c.fn||c.pts?.length)

  if(!compiledCurves.length&&!points.length&&!segments.length&&!vectors.length&&!circles.length&&!polygons.length&&!bars.length&&!stem.length)return ''

  // Determine x and y bounds
  const xs=[], ys=[]
  const pushXY=(x,y)=>{if(Number.isFinite(x))xs.push(x);if(Number.isFinite(y))ys.push(y)}
  for(const p of points)pushXY(Number(p.x??p[0]),Number(p.y??p[1]))
  for(const s of segments){
    const a=s.from||[s[0],s[1]], b=s.to||[s[2],s[3]]
    pushXY(Number(a[0]),Number(a[1]));pushXY(Number(b[0]),Number(b[1]))
  }
  for(const v of vectors){
    const a=v.from||[v[0],v[1]], b=v.to||[v[2],v[3]]
    pushXY(Number(a[0]),Number(a[1]));pushXY(Number(b[0]),Number(b[1]))
  }
  for(const c of circles){
    const cx=Number(c.cx??c.x??0), cy=Number(c.cy??c.y??0), r=Math.abs(Number(c.r||1))
    pushXY(cx-r,cy-r);pushXY(cx+r,cy+r)
  }
  for(const pg of polygons){
    for(const pt of (pg.pts||pg||[]))if(Array.isArray(pt))pushXY(Number(pt[0]),Number(pt[1]))
  }
  for(const b of bars){pushXY(Number(b.x??0),0);pushXY(Number(b.x??0),Number(b.y??0))}
  for(const st of stem){pushXY(Number(st.x??0),0);pushXY(Number(st.x??0),Number(st.y??0))}
  for(const c of compiledCurves){
    if(c.pts)for(const pt of c.pts)if(Array.isArray(pt))pushXY(Number(pt[0]),Number(pt[1]))
  }

  const xRangeArr=explicitXLim||(!zippedXY&&Array.isArray(obj.x)&&obj.x.length===2&&!Array.isArray(obj.x[0])?obj.x:null)
  const yRangeArr=explicitYLim||(!zippedXY&&Array.isArray(obj.y)&&obj.y.length===2&&!Array.isArray(obj.y[0])?obj.y:null)
  let xMin=xRangeArr&&Number.isFinite(Number(xRangeArr[0]))?Number(xRangeArr[0]):(xs.length?Math.min(...xs)-1:-5)
  let xMax=xRangeArr&&Number.isFinite(Number(xRangeArr[1]))?Number(xRangeArr[1]):(xs.length?Math.max(...xs)+1:5)
  if(xMax<=xMin){xMin-=2;xMax+=2}

  // Sample functions to estimate y bounds when yRangeArr isn't specified
  if(!yRangeArr||!Number.isFinite(Number(yRangeArr[0]))||!Number.isFinite(Number(yRangeArr[1]))){
    for(const c of compiledCurves){
      if(!c.fn)continue
      const lo=c.from!=null?Math.max(xMin,c.from):xMin
      const hi=c.to!=null?Math.min(xMax,c.to):xMax
      for(let k=0;k<=80;k++){
        const xv=lo+(hi-lo)*(k/80)
        const yv=c.fn(xv)
        if(Number.isFinite(yv)&&Math.abs(yv)<1e4)ys.push(yv)
      }
    }
  }
  let yMin=yRangeArr&&Number.isFinite(Number(yRangeArr[0]))?Number(yRangeArr[0]):(ys.length?Math.min(...ys):0)
  let yMax=yRangeArr&&Number.isFinite(Number(yRangeArr[1]))?Number(yRangeArr[1]):(ys.length?Math.max(...ys):5)
  if(yMax<=yMin){yMin-=1;yMax+=1}
  if(!yRangeArr){
    const pad=(yMax-yMin)*0.12
    yMin-=pad;yMax+=pad
  }

  const W=460, H=280
  const padL=48, padR=24, padT=obj.title?34:18, padB=38
  const pw=W-padL-padR, ph=H-padT-padB
  const sx=x=>padL+((x-xMin)/(xMax-xMin))*pw
  const sy=y=>padT+ph-((y-yMin)/(yMax-yMin))*ph

  const out=[]
  out.push(`<rect x="0" y="0" width="${W}" height="${H}" rx="8" fill="#fbfdfc" stroke="#d5e2dc" stroke-width="1"/>`)
  if(obj.title){
    out.push(`<text x="${W/2}" y="21" text-anchor="middle" font-size="13" font-weight="600" fill="#182420">${escXml(obj.title)}</text>`)
  }
  // Light grid
  const xStep=niceStep(xMax-xMin,6), yStep=niceStep(yMax-yMin,5)
  const showGrid=obj.grid!==false
  const showAxes=obj.axes!==false
  if(showGrid){
    for(let xv=Math.ceil(xMin/xStep)*xStep;xv<=xMax+xStep*0.001;xv+=xStep){
      const px=sx(xv)
      if(px<padL-1||px>W-padR+1)continue
      out.push(`<line x1="${fmtNum(px)}" y1="${padT}" x2="${fmtNum(px)}" y2="${padT+ph}" stroke="#e7efeb" stroke-width="1"/>`)
    }
    for(let yv=Math.ceil(yMin/yStep)*yStep;yv<=yMax+yStep*0.001;yv+=yStep){
      const py=sy(yv)
      if(py<padT-1||py>padT+ph+1)continue
      out.push(`<line x1="${padL}" y1="${fmtNum(py)}" x2="${padL+pw}" y2="${fmtNum(py)}" stroke="#e7efeb" stroke-width="1"/>`)
    }
  }
  // Axes & ticks
  const axisX_y=(yMin<=0&&yMax>=0)?sy(0):(padT+ph)
  const axisY_x=(xMin<=0&&xMax>=0)?sx(0):padL
  if(showAxes){
    out.push(`<line x1="${padL}" y1="${fmtNum(axisX_y)}" x2="${padL+pw+8}" y2="${fmtNum(axisX_y)}" stroke="#425951" stroke-width="1.3"/>`)
    out.push(`<polygon points="${padL+pw+10},${fmtNum(axisX_y)} ${padL+pw+3},${fmtNum(axisX_y-3.5)} ${padL+pw+3},${fmtNum(axisX_y+3.5)}" fill="#425951"/>`)
    out.push(`<line x1="${fmtNum(axisY_x)}" y1="${padT+ph}" x2="${fmtNum(axisY_x)}" y2="${padT-8}" stroke="#425951" stroke-width="1.3"/>`)
    out.push(`<polygon points="${fmtNum(axisY_x)},${padT-10} ${fmtNum(axisY_x-3.5)},${padT-3} ${fmtNum(axisY_x+3.5)},${padT-3}" fill="#425951"/>`)
    // Tick labels
    for(let xv=Math.ceil(xMin/xStep)*xStep;xv<=xMax+xStep*0.001;xv+=xStep){
      if(Math.abs(xv)<xStep*0.02&&xMin<0&&xMax>0)continue
      const px=sx(xv)
      if(px<padL+4||px>W-padR-4)continue
      out.push(`<line x1="${fmtNum(px)}" y1="${fmtNum(axisX_y-3)}" x2="${fmtNum(px)}" y2="${fmtNum(axisX_y+3)}" stroke="#425951" stroke-width="1"/>`)
      out.push(`<text x="${fmtNum(px)}" y="${fmtNum(Math.min(H-14,axisX_y+15))}" text-anchor="middle" font-size="10.5" fill="#526860">${escXml(fmtNum(xv))}</text>`)
    }
    for(let yv=Math.ceil(yMin/yStep)*yStep;yv<=yMax+yStep*0.001;yv+=yStep){
      if(Math.abs(yv)<yStep*0.02&&yMin<0&&yMax>0)continue
      const py=sy(yv)
      if(py<padT+4||py>padT+ph-4)continue
      out.push(`<line x1="${fmtNum(axisY_x-3)}" y1="${fmtNum(py)}" x2="${fmtNum(axisY_x+3)}" y2="${fmtNum(py)}" stroke="#425951" stroke-width="1"/>`)
      out.push(`<text x="${fmtNum(Math.max(10,axisY_x-7))}" y="${fmtNum(py+3.5)}" text-anchor="end" font-size="10.5" fill="#526860">${escXml(fmtNum(yv))}</text>`)
    }
    if(xMin<0&&xMax>0&&yMin<0&&yMax>0){
      out.push(`<text x="${fmtNum(axisY_x-6)}" y="${fmtNum(axisX_y+14)}" text-anchor="end" font-size="10.5" fill="#526860">O</text>`)
    }
    out.push(`<text x="${padL+pw+12}" y="${fmtNum(axisX_y+4)}" font-size="11.5" font-style="italic" fill="#182420">${escXml(obj.xLabel||obj.xlabel||'x')}</text>`)
    out.push(`<text x="${fmtNum(axisY_x+7)}" y="${padT-4}" font-size="11.5" font-style="italic" fill="#182420">${escXml(obj.yLabel||obj.ylabel||'y')}</text>`)
  }

  // Polygons (shaded geometric/economic regions)
  for(const pg of polygons){
    const arr=Array.isArray(pg)?pg:(pg.pts||[])
    if(arr.length<3)continue
    const ptsStr=arr.map(pt=>`${fmtNum(sx(Number(pt[0])))},${fmtNum(sy(Number(pt[1])))}`).join(' ')
    const fill=pg.fill||'rgba(31,111,84,0.14)'
    const stroke=pg.stroke||'#1f6f54'
    out.push(`<polygon points="${ptsStr}" fill="${escXml(fill)}" stroke="${escXml(stroke)}" stroke-width="1.4"/>`)
    if(pg.label){
      const cx=arr.reduce((a,p)=>a+Number(p[0]),0)/arr.length
      const cy=arr.reduce((a,p)=>a+Number(p[1]),0)/arr.length
      out.push(`<text x="${fmtNum(sx(cx))}" y="${fmtNum(sy(cy)+4)}" text-anchor="middle" font-size="11.5" fill="#182420">${escXml(pg.label)}</text>`)
    }
  }

  // Bars (histograms / statistics)
  if(bars.length){
    const bw=Math.min(34,Math.max(10,(pw/(bars.length+1))*0.65))
    bars.forEach((b,idx)=>{
      const bx=sx(Number(b.x??idx+1)), by=sy(Number(b.y??0)), baseY=sy(0)
      const top=Math.min(by,baseY), h=Math.max(1,Math.abs(baseY-by))
      const col=b.color||PLOT_PALETTE[idx%PLOT_PALETTE.length]
      out.push(`<rect x="${fmtNum(bx-bw/2)}" y="${fmtNum(top)}" width="${fmtNum(bw)}" height="${fmtNum(h)}" rx="2" fill="${escXml(col)}" fill-opacity="0.72" stroke="${escXml(col)}" stroke-width="1"/>`)
      if(b.label)out.push(`<text x="${fmtNum(bx)}" y="${fmtNum(top-5)}" text-anchor="middle" font-size="10.5" fill="#182420">${escXml(b.label)}</text>`)
    })
  }

  // Discrete stem plot (signals & systems x[n])
  for(const st of stem){
    const bx=sx(Number(st.x??0)), by=sy(Number(st.y??0)), baseY=sy(0)
    out.push(`<line x1="${fmtNum(bx)}" y1="${fmtNum(baseY)}" x2="${fmtNum(bx)}" y2="${fmtNum(by)}" stroke="#1f6f54" stroke-width="1.8"/>`)
    out.push(`<circle cx="${fmtNum(bx)}" cy="${fmtNum(by)}" r="3.6" fill="#1f6f54"/>`)
    if(st.label)out.push(`<text x="${fmtNum(bx)}" y="${fmtNum(by-7)}" text-anchor="middle" font-size="10.5" fill="#182420">${escXml(st.label)}</text>`)
  }

  // Shaded curve integrals + curve paths
  const legendItems=[]
  for(const c of compiledCurves){
    if(c.label)legendItems.push({label:c.label,color:c.color,dashed:c.dashed})
    if(c.fn&&c.shade){
      const a=Math.max(xMin,Math.min(xMax,Math.min(c.shade[0],c.shade[1])))
      const b=Math.max(xMin,Math.min(xMax,Math.max(c.shade[0],c.shade[1])))
      if(b>a){
        const pts=[`${fmtNum(sx(a))},${fmtNum(sy(Math.max(yMin,Math.min(yMax,0))))}`]
        for(let k=0;k<=60;k++){
          const xv=a+(b-a)*(k/60), yv=c.fn(xv)
          if(Number.isFinite(yv)){
            const clampedY=Math.max(yMin,Math.min(yMax,yv))
            pts.push(`${fmtNum(sx(xv))},${fmtNum(sy(clampedY))}`)
          }
        }
        pts.push(`${fmtNum(sx(b))},${fmtNum(sy(Math.max(yMin,Math.min(yMax,0))))}`)
        out.push(`<polygon points="${pts.join(' ')}" fill="${escXml(c.color)}" fill-opacity="0.16" stroke="none"/>`)
      }
    }
    const segPaths=[]
    if(c.fn){
      const lo=c.from!=null?Math.max(xMin,c.from):xMin
      const hi=c.to!=null?Math.min(xMax,c.to):xMax
      const steps=200
      let cur=[], prevY=null
      for(let k=0;k<=steps;k++){
        const xv=lo+(hi-lo)*(k/steps)
        const yv=c.fn(xv)
        const inRange=Number.isFinite(yv)&&yv>=yMin-(yMax-yMin)*0.3&&yv<=yMax+(yMax-yMin)*0.3
        const jumped=prevY!==null&&Math.abs(yv-prevY)>(yMax-yMin)*0.7
        if(!inRange||jumped){
          if(cur.length>=2)segPaths.push(cur)
          cur=[];prevY=null;continue
        }
        const cyClamped=Math.max(yMin,Math.min(yMax,yv))
        cur.push(`${fmtNum(sx(xv))},${fmtNum(sy(cyClamped))}`)
        prevY=yv
      }
      if(cur.length>=2)segPaths.push(cur)
    }else if(c.pts?.length){
      const cur=c.pts.filter(p=>Array.isArray(p)&&Number.isFinite(Number(p[0]))&&Number.isFinite(Number(p[1])))
        .map(p=>`${fmtNum(sx(Number(p[0])))},${fmtNum(sy(Number(p[1])))}`)
      if(cur.length>=2)segPaths.push(cur)
    }
    const dash=c.dashed?' stroke-dasharray="5,4"':''
    for(const seg of segPaths){
      out.push(`<polyline points="${seg.join(' ')}" fill="none" stroke="${escXml(c.color)}" stroke-width="2"${dash}/>`)
    }
  }

  // Circles (geometry / unit circle / physics orbits)
  for(const c of circles){
    const cx=sx(Number(c.cx??c.x??0)), cy=sy(Number(c.cy??c.y??0))
    const rx=Math.abs((Number(c.r||1)/(xMax-xMin))*pw)
    const ry=Math.abs((Number(c.r||1)/(yMax-yMin))*ph)
    const dash=c.dashed?' stroke-dasharray="4,3"':''
    out.push(`<ellipse cx="${fmtNum(cx)}" cy="${fmtNum(cy)}" rx="${fmtNum(rx)}" ry="${fmtNum(ry)}" fill="${escXml(c.fill||'none')}" stroke="${escXml(c.color||'#2563a8')}" stroke-width="1.6"${dash}/>`)
    if(c.label)out.push(`<text x="${fmtNum(cx)}" y="${fmtNum(cy-ry-6)}" text-anchor="middle" font-size="11.5" fill="#182420">${escXml(c.label)}</text>`)
  }

  // Line segments (geometry / projection dashed lines / triangles)
  // Greedy bounding-box label collision avoidance so nearby point/vector/segment labels never overlap
  const placedLabels=[]
  const estTextWidth=(txt,fs)=>[...String(txt||'')].reduce((w,ch)=>w+(ch.charCodeAt(0)>255?fs*0.96:fs*0.58),4)
  const placePlotLabel=(ax,ay,txt,{fs=11.5,anchor='start',candidates=[[0,0],[0,-13],[0,14],[10,-8],[-10,-8],[10,12],[-10,12],[0,-24],[0,24]]}={})=>{
    const tw=estTextWidth(txt,fs), th=fs+3
    let bestX=ax, bestY=ay, bestPen=Infinity
    for(const [ox,oy] of candidates){
      let cx=ax+ox, cy=ay+oy
      let x0=anchor==='middle'?cx-tw/2:anchor==='end'?cx-tw:cx
      if(x0<4){cx+=4-x0;x0=4}
      if(x0+tw>W-4){cx-=(x0+tw)-(W-4);x0=W-4-tw}
      let y0=cy-th+3
      if(y0<3){cy+=3-y0;y0=3}
      if(y0+th>H-3){cy-=(y0+th)-(H-3);y0=H-3-th}
      const rect={x0,y0,x1:x0+tw,y1:y0+th}
      let pen=Math.hypot(ox,oy)*0.05
      for(const r of placedLabels){
        const ix=Math.min(rect.x1,r.x1)-Math.max(rect.x0,r.x0)
        const iy=Math.min(rect.y1,r.y1)-Math.max(rect.y0,r.y0)
        if(ix>-2&&iy>-2)pen+=(ix+2)*(iy+2)+500
      }
      if(pen<bestPen){bestPen=pen;bestX=cx;bestY=cy;if(pen<1)break}
    }
    const fx0=anchor==='middle'?bestX-tw/2:anchor==='end'?bestX-tw:bestX
    placedLabels.push({x0:fx0,y0:bestY-th+3,x1:fx0+tw,y1:bestY+3})
    return {x:bestX,y:bestY}
  }

  for(const s of segments){
    const a=s.from||[s[0],s[1]], b=s.to||[s[2],s[3]]
    const x1=sx(Number(a[0])), y1=sy(Number(a[1])), x2=sx(Number(b[0])), y2=sy(Number(b[1]))
    const dash=(s.dashed||s[5])?' stroke-dasharray="4,3"':''
    const col=s.color||'#425951'
    out.push(`<line x1="${fmtNum(x1)}" y1="${fmtNum(y1)}" x2="${fmtNum(x2)}" y2="${fmtNum(y2)}" stroke="${escXml(col)}" stroke-width="1.5"${dash}/>`)
    const lbl=s.label||s[4]
    if(lbl){
      const pos=placePlotLabel((x1+x2)/2,(y1+y2)/2-6,lbl,{fs:11,anchor:'middle'})
      out.push(`<text x="${fmtNum(pos.x)}" y="${fmtNum(pos.y)}" text-anchor="middle" font-size="11" fill="#182420">${escXml(lbl)}</text>`)
    }
  }

  // Vectors (physics forces, velocities, electric fields, light rays, math vectors)
  vectors.forEach((v,idx)=>{
    const a=v.from||[v[0],v[1]], b=v.to||[v[2],v[3]]
    const x1=sx(Number(a[0])), y1=sy(Number(a[1])), x2=sx(Number(b[0])), y2=sy(Number(b[1]))
    const col=v.color||v[5]||PLOT_PALETTE[(idx+2)%PLOT_PALETTE.length]
    const ang=Math.atan2(y2-y1,x2-x1), head=9
    const ax1=x2-head*Math.cos(ang-0.42), ay1=y2-head*Math.sin(ang-0.42)
    const ax2=x2-head*Math.cos(ang+0.42), ay2=y2-head*Math.sin(ang+0.42)
    out.push(`<line x1="${fmtNum(x1)}" y1="${fmtNum(y1)}" x2="${fmtNum(x2-Math.cos(ang)*5)}" y2="${fmtNum(y2-Math.sin(ang)*5)}" stroke="${escXml(col)}" stroke-width="2.1"/>`)
    out.push(`<polygon points="${fmtNum(x2)},${fmtNum(y2)} ${fmtNum(ax1)},${fmtNum(ay1)} ${fmtNum(ax2)},${fmtNum(ay2)}" fill="${escXml(col)}"/>`)
    const lbl=v.label||v[4]
    if(lbl){
      const pos=placePlotLabel(x2+Math.cos(ang)*11,y2+Math.sin(ang)*11+4,lbl,{fs:12,anchor:'middle'})
      out.push(`<text x="${fmtNum(pos.x)}" y="${fmtNum(pos.y)}" text-anchor="middle" font-size="12" font-weight="600" fill="${escXml(col)}">${escXml(lbl)}</text>`)
    }
  })

  // Points
  for(const p of points){
    const px=sx(Number(p.x??p[0])), py=sy(Number(p.y??p[1]))
    const col=p.color||'#b83a3a'
    out.push(`<circle cx="${fmtNum(px)}" cy="${fmtNum(py)}" r="3.8" fill="${p.hollow?'#ffffff':escXml(col)}" stroke="${escXml(col)}" stroke-width="1.6"/>`)
    const lbl=p.label??p[2]
    if(lbl){
      const pos=placePlotLabel(px+7,py-6,lbl,{fs:11.5,anchor:'start',candidates:[[0,0],[0,15],[-14,0],[-14,15],[0,-12],[8,20],[-18,-10]]})
      out.push(`<text x="${fmtNum(pos.x)}" y="${fmtNum(pos.y)}" font-size="11.5" font-weight="500" fill="#182420">${escXml(lbl)}</text>`)
    }
  }

  // Standalone labels
  for(const lb of labels){
    const lx=sx(Number(lb.x??lb[0])), ly=sy(Number(lb.y??lb[1]))
    const txt=lb.text??lb.label??lb[2]
    if(txt){
      const pos=placePlotLabel(lx,ly,txt,{fs:11.5,anchor:'start'})
      out.push(`<text x="${fmtNum(pos.x)}" y="${fmtNum(pos.y)}" font-size="11.5" fill="#182420">${escXml(txt)}</text>`)
    }
  }

  // Legend pill top-right
  if(legendItems.length){
    let ly=padT+12
    for(const lg of legendItems.slice(0,4)){
      const dash=lg.dashed?' stroke-dasharray="4,2"':''
      out.push(`<line x1="${W-padR-112}" y1="${ly-3}" x2="${W-padR-94}" y2="${ly-3}" stroke="${escXml(lg.color)}" stroke-width="2"${dash}/>`)
      out.push(`<text x="${W-padR-90}" y="${ly}" font-size="11" fill="#182420">${escXml(lg.label.slice(0,22))}</text>`)
      ly+=16
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="函数与几何示意图">${out.join('')}</svg>`
}

// ============================================================================
// 3. Deterministic Analog & Physics Circuit Schematic Engine (`circuit`)
// Simple integer-grid JSON:
//   {"items": [["V",0,2,0,0,"12V"], ["R",0,0,2,0,"4Ω"], ["C",2,0,2,2,"2μF"], ["W",0,2,2,2]]}
// ============================================================================
export function renderCircuitSVG(spec){
  const obj=parseRelaxedJson(spec)
  const rawItems=Array.isArray(obj)?obj:(Array.isArray(obj?.items)?obj.items:Array.isArray(obj?.elements)?obj.elements:null)
  if(!rawItems||!rawItems.length)return ''
  const items=[]
  for(const it of rawItems.slice(0,60)){
    if(Array.isArray(it)&&it.length>=5){
      items.push({type:String(it[0]||'W').toUpperCase(),x1:Number(it[1]),y1:Number(it[2]),x2:Number(it[3]),y2:Number(it[4]),label:String(it[5]||'')})
    }else if(Array.isArray(it)&&it.length>=3&&/^(?:GND|NODE|TERM|DOT)$/i.test(String(it[0]||''))){
      const x1=Number(it[1]), y1=Number(it[2])
      items.push({type:String(it[0]).toUpperCase(),x1,y1,x2:x1,y2:y1,label:String(it[3]||'')})
    }else if(it&&typeof it==='object'){
      const x1=Number(it.x1??it.x??0), y1=Number(it.y1??it.y??0)
      const x2=Number(it.x2??x1), y2=Number(it.y2??y1)
      items.push({type:String(it.type||it.t||'W').toUpperCase(),x1,y1,x2,y2,label:String(it.label||it.v||'')})
    }
  }
  const valid=items.filter(it=>Number.isFinite(it.x1)&&Number.isFinite(it.y1)&&Number.isFinite(it.x2)&&Number.isFinite(it.y2))
  if(!valid.length)return ''

  const allX=valid.flatMap(it=>[it.x1,it.x2]), allY=valid.flatMap(it=>[it.y1,it.y2])
  const minX=Math.min(...allX), maxX=Math.max(...allX), minY=Math.min(...allY), maxY=Math.max(...allY)
  const step=88, padX=60, padT=obj?.title?60:46, padB=48
  const cols=Math.max(1,maxX-minX), rows=Math.max(1,maxY-minY)
  const W=Math.min(640,Math.max(260,cols*step+padX*2))
  const H=Math.min(460,Math.max(180,rows*step+padT+padB))
  const uStep=Math.min(step,(W-padX*2)/Math.max(1,cols),(H-padT-padB)/Math.max(1,rows))
  const px=x=>padX+(x-minX)*uStep
  const py=y=>padT+(y-minY)*uStep
  const placedCircuitLabels=[]
  const placeCircuitLabel=(ax,ay,txt,{fs=11.5,anchor='middle',candidates=[[0,0],[0,32],[0,-16],[18,0],[-18,0],[0,44],[0,-28]]}={})=>{
    const tw=[...String(txt||'')].reduce((w,ch)=>w+(ch.charCodeAt(0)>255?fs*0.96:fs*0.58),4), th=fs+3
    let bestX=ax, bestY=ay, bestAnchor=anchor, bestPen=Infinity
    for(const cand of candidates){
      const ox=cand[0], oy=cand[1], anc=cand[2]||anchor
      let cx=ax+ox, cy=ay+oy
      let x0=anc==='middle'?cx-tw/2:anc==='end'?cx-tw:cx
      if(x0<4){cx+=4-x0;x0=4}
      if(x0+tw>W-4){cx-=(x0+tw)-(W-4);x0=W-4-tw}
      let y0=cy-th+3
      if(y0<4){cy+=4-y0;y0=4}
      if(y0+th>H-4){cy-=(y0+th)-(H-4);y0=H-4-th}
      const rect={x0,y0,x1:x0+tw,y1:y0+th}
      let pen=Math.hypot(ox,oy)*0.04
      for(const r of placedCircuitLabels){
        const ix=Math.min(rect.x1,r.x1)-Math.max(rect.x0,r.x0)
        const iy=Math.min(rect.y1,r.y1)-Math.max(rect.y0,r.y0)
        if(ix>-2&&iy>-2)pen+=(ix+2)*(iy+2)+500
      }
      if(pen<bestPen){bestPen=pen;bestX=cx;bestY=cy;bestAnchor=anc;if(pen<1)break}
    }
    const fx0=bestAnchor==='middle'?bestX-tw/2:bestAnchor==='end'?bestX-tw:bestX
    placedCircuitLabels.push({x0:fx0,y0:bestY-th+3,x1:fx0+tw,y1:bestY+3})
    return {x:bestX,y:bestY,anchor:bestAnchor}
  }

  // Count branch endpoints per coordinate to place automatic junction dots where >= 3 branches meet
  const nodeDeg=new Map()
  const addNode=(x,y)=>{const k=x+','+y;nodeDeg.set(k,(nodeDeg.get(k)||0)+1)}
  for(const it of valid){
    addNode(it.x1,it.y1)
    if(it.x2!==it.x1||it.y2!==it.y1)addNode(it.x2,it.y2)
  }

  const out=[]
  out.push(`<rect x="0" y="0" width="${fmtNum(W)}" height="${fmtNum(H)}" rx="8" fill="#fbfdfc" stroke="#d5e2dc" stroke-width="1"/>`)
  if(obj?.title){
    out.push(`<text x="${fmtNum(W/2)}" y="20" text-anchor="middle" font-size="13" font-weight="600" fill="#182420">${escXml(obj.title)}</text>`)
  }

  for(const it of valid){
    const x1=px(it.x1), y1=py(it.y1), x2=px(it.x2), y2=py(it.y2)
    const dx=x2-x1, dy=y2-y1, len=Math.hypot(dx,dy)
    const t=it.type

    if(t==='GND'){
      out.push(`<line x1="${fmtNum(x1)}" y1="${fmtNum(y1)}" x2="${fmtNum(x1)}" y2="${fmtNum(y1+14)}" stroke="#182420" stroke-width="1.8"/>`)
      out.push(`<line x1="${fmtNum(x1-12)}" y1="${fmtNum(y1+14)}" x2="${fmtNum(x1+12)}" y2="${fmtNum(y1+14)}" stroke="#182420" stroke-width="1.8"/>`)
      out.push(`<line x1="${fmtNum(x1-8)}" y1="${fmtNum(y1+19)}" x2="${fmtNum(x1+8)}" y2="${fmtNum(y1+19)}" stroke="#182420" stroke-width="1.6"/>`)
      out.push(`<line x1="${fmtNum(x1-4)}" y1="${fmtNum(y1+24)}" x2="${fmtNum(x1+4)}" y2="${fmtNum(y1+24)}" stroke="#182420" stroke-width="1.4"/>`)
      continue
    }
    if(t==='NODE'||t==='TERM'||t==='DOT'){
      out.push(`<circle cx="${fmtNum(x1)}" cy="${fmtNum(y1)}" r="4" fill="#ffffff" stroke="#182420" stroke-width="1.8"/>`)
      if(it.label){
        const pos=placeCircuitLabel(x1+8,y1-6,it.label,{fs:12,anchor:'start',candidates:[[0,0],[0,18],[-16,0,'end'],[-16,18,'end'],[0,-12]]})
        out.push(`<text x="${fmtNum(pos.x)}" y="${fmtNum(pos.y)}" text-anchor="${pos.anchor}" font-size="12" font-weight="600" fill="#1f6f54">${escXml(it.label)}</text>`)
      }
      continue
    }
    if(len<1)continue
    if(t==='W'||t==='WIRE'){
      out.push(`<line x1="${fmtNum(x1)}" y1="${fmtNum(y1)}" x2="${fmtNum(x2)}" y2="${fmtNum(y2)}" stroke="#182420" stroke-width="1.8"/>`)
      if(it.label){
        const horizW=Math.abs(dx)>=Math.abs(dy)
        const pos=horizW
          ?placeCircuitLabel((x1+x2)/2,(y1+y2)/2-7,it.label,{fs:11,anchor:'middle',candidates:[[0,0],[0,22],[0,-12]]})
          :placeCircuitLabel((x1+x2)/2+10,(y1+y2)/2+4,it.label,{fs:11,anchor:'start',candidates:[[0,0],[-20,0,'end'],[0,-14],[0,14]]})
        out.push(`<text x="${fmtNum(pos.x)}" y="${fmtNum(pos.y)}" text-anchor="${pos.anchor}" font-size="11" fill="#526860">${escXml(it.label)}</text>`)
      }
      continue
    }

    // Transform into local coordinates centered at midpoint along +X axis
    const mx=(x1+x2)/2, my=(y1+y2)/2
    const deg=(Math.atan2(dy,dx)*180)/Math.PI
    const half=len/2
    const sym=[]
    if(t==='R'||t==='RES'){
      const bw=Math.min(36,len*0.52), bh=14
      sym.push(`<line x1="${fmtNum(-half)}" y1="0" x2="${fmtNum(-bw/2)}" y2="0" stroke="#182420" stroke-width="1.8"/>`)
      sym.push(`<rect x="${fmtNum(-bw/2)}" y="${fmtNum(-bh/2)}" width="${fmtNum(bw)}" height="${bh}" rx="2" fill="#e7f4ee" stroke="#1f6f54" stroke-width="1.8"/>`)
      sym.push(`<line x1="${fmtNum(bw/2)}" y1="0" x2="${fmtNum(half)}" y2="0" stroke="#182420" stroke-width="1.8"/>`)
    }else if(t==='C'||t==='CAP'){
      const g=4.5, ph=15
      sym.push(`<line x1="${fmtNum(-half)}" y1="0" x2="${fmtNum(-g)}" y2="0" stroke="#182420" stroke-width="1.8"/>`)
      sym.push(`<line x1="${fmtNum(-g)}" y1="${-ph}" x2="${fmtNum(-g)}" y2="${ph}" stroke="#2563a8" stroke-width="2.2"/>`)
      sym.push(`<line x1="${fmtNum(g)}" y1="${-ph}" x2="${fmtNum(g)}" y2="${ph}" stroke="#2563a8" stroke-width="2.2"/>`)
      sym.push(`<line x1="${fmtNum(g)}" y1="0" x2="${fmtNum(half)}" y2="0" stroke="#182420" stroke-width="1.8"/>`)
    }else if(t==='L'||t==='IND'){
      const span=Math.min(36,len*0.52), r=span/6
      sym.push(`<line x1="${fmtNum(-half)}" y1="0" x2="${fmtNum(-span/2)}" y2="0" stroke="#182420" stroke-width="1.8"/>`)
      sym.push(`<path d="M ${fmtNum(-span/2)},0 A ${fmtNum(r)},${fmtNum(r)} 0 0,1 ${fmtNum(-span/6)},0 A ${fmtNum(r)},${fmtNum(r)} 0 0,1 ${fmtNum(span/6)},0 A ${fmtNum(r)},${fmtNum(r)} 0 0,1 ${fmtNum(span/2)},0" fill="none" stroke="#7c3fa8" stroke-width="1.8"/>`)
      sym.push(`<line x1="${fmtNum(span/2)}" y1="0" x2="${fmtNum(half)}" y2="0" stroke="#182420" stroke-width="1.8"/>`)
    }else if(t==='V'||t==='DC'||t==='BAT'){
      const r=15
      sym.push(`<line x1="${fmtNum(-half)}" y1="0" x2="${fmtNum(-r)}" y2="0" stroke="#182420" stroke-width="1.8"/>`)
      sym.push(`<circle cx="0" cy="0" r="${r}" fill="#fdf3e2" stroke="#9c6018" stroke-width="1.8"/>`)
      sym.push(`<g transform="translate(6,0) rotate(${fmtNum(-deg)})"><line x1="-3.2" y1="0" x2="3.2" y2="0" stroke="#9c6018" stroke-width="1.6"/><line x1="0" y1="-3.2" x2="0" y2="3.2" stroke="#9c6018" stroke-width="1.6"/></g>`)
      sym.push(`<g transform="translate(-6,0) rotate(${fmtNum(-deg)})"><line x1="-3.2" y1="0" x2="3.2" y2="0" stroke="#9c6018" stroke-width="1.6"/></g>`)
      sym.push(`<line x1="${fmtNum(r)}" y1="0" x2="${fmtNum(half)}" y2="0" stroke="#182420" stroke-width="1.8"/>`)
    }else if(t==='AC'||t==='VS'){
      const r=15
      sym.push(`<line x1="${fmtNum(-half)}" y1="0" x2="${fmtNum(-r)}" y2="0" stroke="#182420" stroke-width="1.8"/>`)
      sym.push(`<circle cx="0" cy="0" r="${r}" fill="#fdf3e2" stroke="#9c6018" stroke-width="1.8"/>`)
      sym.push(`<path d="M -8,0 Q -4,-8 0,0 T 8,0" fill="none" stroke="#9c6018" stroke-width="1.7"/>`)
      sym.push(`<line x1="${fmtNum(r)}" y1="0" x2="${fmtNum(half)}" y2="0" stroke="#182420" stroke-width="1.8"/>`)
    }else if(t==='I'||t==='IS'){
      const r=15
      sym.push(`<line x1="${fmtNum(-half)}" y1="0" x2="${fmtNum(-r)}" y2="0" stroke="#182420" stroke-width="1.8"/>`)
      sym.push(`<circle cx="0" cy="0" r="${r}" fill="#eaf1fb" stroke="#2563a8" stroke-width="1.8"/>`)
      sym.push(`<line x1="-8" y1="0" x2="7" y2="0" stroke="#2563a8" stroke-width="1.8"/>`)
      sym.push(`<polygon points="9,0 3,-4 3,4" fill="#2563a8"/>`)
      sym.push(`<line x1="${fmtNum(r)}" y1="0" x2="${fmtNum(half)}" y2="0" stroke="#182420" stroke-width="1.8"/>`)
    }else if(t==='D'||t==='DIODE'||t==='LED'){
      sym.push(`<line x1="${fmtNum(-half)}" y1="0" x2="-9" y2="0" stroke="#182420" stroke-width="1.8"/>`)
      sym.push(`<polygon points="-9,-10 -9,10 9,0" fill="#fdeaea" stroke="#b83a3a" stroke-width="1.7"/>`)
      sym.push(`<line x1="9" y1="-10" x2="9" y2="10" stroke="#b83a3a" stroke-width="2"/>`)
      sym.push(`<line x1="9" y1="0" x2="${fmtNum(half)}" y2="0" stroke="#182420" stroke-width="1.8"/>`)
    }else if(t==='SW'||t==='S'){
      sym.push(`<line x1="${fmtNum(-half)}" y1="0" x2="-12" y2="0" stroke="#182420" stroke-width="1.8"/>`)
      sym.push(`<circle cx="-12" cy="0" r="2.6" fill="#ffffff" stroke="#182420" stroke-width="1.6"/>`)
      sym.push(`<line x1="-10" y1="-1" x2="11" y2="-11" stroke="#182420" stroke-width="1.8"/>`)
      sym.push(`<circle cx="12" cy="0" r="2.6" fill="#ffffff" stroke="#182420" stroke-width="1.6"/>`)
      sym.push(`<line x1="12" y1="0" x2="${fmtNum(half)}" y2="0" stroke="#182420" stroke-width="1.8"/>`)
    }else if(t==='A'||t==='VM'||t==='LAMP'){
      const r=14, letter=t==='A'?'A':t==='VM'?'V':'⊗'
      sym.push(`<line x1="${fmtNum(-half)}" y1="0" x2="${fmtNum(-r)}" y2="0" stroke="#182420" stroke-width="1.8"/>`)
      sym.push(`<circle cx="0" cy="0" r="${r}" fill="#ffffff" stroke="#1f6f54" stroke-width="1.8"/>`)
      sym.push(`<text x="0" y="4.5" text-anchor="middle" font-size="13" font-weight="700" fill="#1f6f54" transform="rotate(${fmtNum(-deg)})">${letter}</text>`)
      sym.push(`<line x1="${fmtNum(r)}" y1="0" x2="${fmtNum(half)}" y2="0" stroke="#182420" stroke-width="1.8"/>`)
    }else if(t==='OPAMP'){
      sym.push(`<line x1="${fmtNum(-half)}" y1="-10" x2="-18" y2="-10" stroke="#182420" stroke-width="1.8"/>`)
      sym.push(`<line x1="${fmtNum(-half)}" y1="10" x2="-18" y2="10" stroke="#182420" stroke-width="1.8"/>`)
      sym.push(`<polygon points="-18,-22 -18,22 20,0" fill="#e7f4ee" stroke="#1f6f54" stroke-width="1.8"/>`)
      sym.push(`<text x="-13" y="-6" font-size="12" font-weight="700" fill="#1f6f54">−</text>`)
      sym.push(`<text x="-13" y="13" font-size="12" font-weight="700" fill="#1f6f54">+</text>`)
      sym.push(`<line x1="20" y1="0" x2="${fmtNum(half)}" y2="0" stroke="#182420" stroke-width="1.8"/>`)
    }else{
      sym.push(`<line x1="${fmtNum(-half)}" y1="0" x2="${fmtNum(half)}" y2="0" stroke="#182420" stroke-width="1.8"/>`)
    }
    out.push(`<g transform="translate(${fmtNum(mx)},${fmtNum(my)}) rotate(${fmtNum(deg)})">${sym.join('')}</g>`)
    if(it.label){
      const horiz=Math.abs(dx)>=Math.abs(dy)
      const pos=horiz
        ?placeCircuitLabel(mx,my-16,it.label,{fs:11.5,anchor:'middle',candidates:[[0,0],[0,36],[0,-14],[16,0],[-16,0]]})
        :placeCircuitLabel(mx+22,my+4,it.label,{fs:11.5,anchor:'start',candidates:[[0,0],[-44,0,'end'],[0,-16],[0,16]]})
      out.push(`<text x="${fmtNum(pos.x)}" y="${fmtNum(pos.y)}" text-anchor="${pos.anchor}" font-size="11.5" font-weight="600" fill="#182420">${escXml(it.label)}</text>`)
    }
  }

  // Draw solid junction dots where >= 3 branches connect
  for(const [k,deg] of nodeDeg){
    if(deg<3)continue
    const [gx,gy]=k.split(',').map(Number)
    out.push(`<circle cx="${fmtNum(px(gx))}" cy="${fmtNum(py(gy))}" r="3.4" fill="#182420"/>`)
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${fmtNum(W)} ${fmtNum(H)}" role="img" aria-label="电路原理图">${out.join('')}</svg>`
}

// ============================================================================
// 4. Chemistry Molecules & Reaction Equations (`chem` / `smiles`) via smiles-drawer
// Supports single SMILES ("CC(=O)Oc1ccccc1C(=O)O"), optional caption ("...|阿司匹林"),
// and reaction syntax ("CC(=O)O.CCO>>CC(=O)OCC.O" or "CC(=O)O + CCO -> CC(=O)OCC + O").
// ============================================================================
export function normalizeChemSpec(spec){
  const raw=String(spec||'').trim()
  if(!raw||raw.length>1200)return null
  let expr=raw, caption=''
  const capMatch=raw.match(/^(.+?)\s*(?:｜|\|\s*(?=[^|]*$))\s*([^\s].*)$/)
  if(capMatch&&!capMatch[1].includes('>>')&&/[A-Za-z0-9@\[\]()=#+-]/.test(capMatch[1])){
    // Treat trailing "| 中文标注" as caption only when right side isn't SMILES
    if(/[\u4e00-\u9fff]/.test(capMatch[2])||/\s/.test(capMatch[2])){
      expr=capMatch[1].trim();caption=capMatch[2].trim()
    }
  }
  // Allow human-friendly "A + B -> C + D" or "A + B => C + D" reaction syntax
  if(!expr.includes('>>')&&/\s*(?:->|→|=>|⟶)\s*/.test(expr)){
    const parts=expr.split(/\s*(?:->|→|=>|⟶)\s*/)
    if(parts.length===2){
      const left=parts[0].split(/\s+\+\s+/).map(s=>s.trim()).filter(Boolean).join('.')
      const right=parts[1].split(/\s+\+\s+/).map(s=>s.trim()).filter(Boolean).join('.')
      if(left&&right)expr=`${left}>>${right}`
    }
  }
  const isReaction=expr.includes('>>')||expr.includes('>')
  return {expr,caption,isReaction}
}

let chemSvgSeq=0
function normalizeSmilesSvgDom(svgEl,caption=''){
  if(!svgEl)return ''
  // Prefix internal mask/gradient IDs so multiple chemistry diagrams on the same page never collide
  const pfx='flc'+(++chemSvgSeq)+'_'
  const idMap=new Map()
  for(const el of svgEl.querySelectorAll('[id]')){
    const oldId=el.getAttribute('id')
    if(oldId){
      const newId=pfx+oldId
      idMap.set(oldId,newId)
      el.setAttribute('id',newId)
    }
  }
  if(idMap.size){
    for(const el of svgEl.querySelectorAll('[mask],[clip-path],[fill],[stroke]')){
      for(const attr of ['mask','clip-path','fill','stroke']){
        const val=el.getAttribute(attr)
        if(!val||!val.includes('url(#'))continue
        el.setAttribute(attr,val.replace(/url\(#([^)]+)\)/g,(_,id)=>`url(#${idMap.get(id)||id})`))
      }
    }
  }
  // Convert inline `style="transform: translateX(Xpx) translateY(Ypx)"` into native SVG `transform`
  // attributes so DOMPurify (which strips `style`) preserves every single atom label position!
  for(const el of svgEl.querySelectorAll('[style]')){
    const st=el.getAttribute('style')||''
    const tx=st.match(/translateX\(\s*([+-]?[\d.]+)(?:px)?\s*\)/i)
    const ty=st.match(/translateY\(\s*([+-]?[\d.]+)(?:px)?\s*\)/i)
    if(tx||ty){
      const x=tx?tx[1]:'0', y=ty?ty[1]:'0'
      const prev=el.getAttribute('transform')||''
      el.setAttribute('transform',(prev?prev+' ':'')+`translate(${x},${y})`)
    }
    const fontM=st.match(/font\s*:\s*([\d.]+px)\s+([^;]+)/i)
    if(fontM){
      el.setAttribute('font-size',fontM[1])
      el.setAttribute('font-family',fontM[2].trim())
    }
    el.removeAttribute('style')
  }
  for(const stEl of svgEl.querySelectorAll('style'))stEl.remove()
  for(const txt of svgEl.querySelectorAll('text')){
    if(!txt.getAttribute('font-family'))txt.setAttribute('font-family','Helvetica,Arial,sans-serif')
  }
  const vb=(svgEl.getAttribute('viewBox')||'').trim().split(/[\s,]+/).map(Number)
  if(vb.length===4&&vb[2]>0&&vb[3]>0){
    if(caption){
      const t=document.createElementNS('http://www.w3.org/2000/svg','text')
      t.setAttribute('x',String(vb[0]+vb[2]/2))
      t.setAttribute('y',String(vb[1]+vb[3]+16))
      t.setAttribute('text-anchor','middle')
      t.setAttribute('font-size','12')
      t.setAttribute('font-weight','600')
      t.setAttribute('fill','#3a5248')
      t.textContent=caption
      svgEl.appendChild(t)
      svgEl.setAttribute('viewBox',`${vb[0]} ${vb[1]} ${vb[2]} ${vb[3]+24}`)
    }
  }
  svgEl.setAttribute('role','img')
  svgEl.setAttribute('aria-label',caption||'化学分子结构图')
  return svgEl.outerHTML
}

export function renderChemSVG(spec){
  const norm=normalizeChemSpec(spec)
  if(!norm)return ''
  if(typeof document==='undefined')return ''
  try{
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    if(norm.isReaction){
      const rxn=SmilesDrawer.ReactionParser.parse(norm.expr)
      const drawer=new SmilesDrawer.ReactionDrawer({width:520,height:190,bondThickness:1.4,fontSizeLarge:11,fontSizeSmall:8})
      const outSvg=drawer.draw(rxn,svg,'light')||svg
      return normalizeSmilesSvgDom(outSvg,norm.caption)
    }else{
      const tree=SmilesDrawer.Parser.parse(norm.expr,{})
      const drawer=new SmilesDrawer.SvgDrawer({width:300,height:210,bondThickness:1.5,fontSizeLarge:11,fontSizeSmall:8,padding:16})
      const outSvg=drawer.draw(tree,svg,'light')||svg
      return normalizeSmilesSvgDom(outSvg,norm.caption)
    }
  }catch{
    return ''
  }
}

// ============================================================================
// 5. Balanced-Brace Inline Diagram Scanner (`{{tag: ...}}`)
// Correctly matches nested JSON braces `{...}` inside `{{plot: {...}}}` /
// `{{wave: {...}}}` / `{{circuit: {...}}}` / `{{visual: ...}}` without stopping early!
// ============================================================================
// 5. Proportional SVG Gantt / Scheduling / Pipeline Timeline Engine (`gantt`)
// Supports BOTH compact shorthand and JSON:
//   Single-row:  P1[0,20] P2[20,25] P3[25,29]
//   Multi-row:   FCFS: P1[0,20] P2[20,25] P3[25,29]; SJF: P3[0,4] P2[4,9] P1[9,29]
//   JSON:        {"title":"调度甘特图","unit":"ms","rows":[{"label":"FCFS","segs":[{"name":"P1","start":0,"end":20}]}]}
// ============================================================================
const GANTT_PALETTE=[
  {fill:'#dff3ec',stroke:'#2b7a62',ink:'#143e31'},
  {fill:'#e6edfd',stroke:'#3a63b8',ink:'#1c356b'},
  {fill:'#fef1dc',stroke:'#b56d1c',ink:'#5c350a'},
  {fill:'#f9e4ea',stroke:'#b33d5c',ink:'#5c1a2c'},
  {fill:'#ede6fb',stroke:'#6d47b5',ink:'#381f69'},
  {fill:'#dff2f8',stroke:'#1f7894',ink:'#0f4252'},
  {fill:'#edf6dc',stroke:'#558225',ink:'#2b4510'}
]

function parseGanttShorthand(raw=''){
  const text=String(raw||'').trim()
  if(!text)return null
  let unit='', title=''
  let body=text
  const unitHit=body.match(/(?:^|[\s;；])unit\s*[:=]\s*([A-Za-zμµ%]{1,8})(?=$|[\s;；])/i)
  if(unitHit){unit=unitHit[1];body=body.replace(unitHit[0],' ').trim()}
  const titleHit=body.match(/(?:^|[\s;；])title\s*[:=]\s*([^;；\n]+)(?=$|[;；\n])/i)
  if(titleHit){title=titleHit[1].trim();body=body.replace(titleHit[0],' ').trim()}
  const rawRows=body.split(/[;；\n]+/).map(r=>r.trim()).filter(Boolean)
  const rows=[]
  const segRe=/([A-Za-z0-9_\u4e00-\u9fff/+-]+(?:\([^)\[\]]{1,12}\))?)\s*(?:\[\s*(-?\d+(?:\.\d+)?)\s*[,，\-~～]\s*(-?\d+(?:\.\d+)?)\s*\]|\(\s*(-?\d+(?:\.\d+)?)\s*[,，\-~～]\s*(-?\d+(?:\.\d+)?)\s*\)|[:=]\s*(-?\d+(?:\.\d+)?)\s*[\-~～]\s*(-?\d+(?:\.\d+)?))/g
  for(const rowStr of rawRows){
    let label='', rest=rowStr
    // Optional row prefix like `FCFS:` or `SJF（非抢占）：` before the first segment
    const firstSegMatch=segRe.exec(rowStr)
    segRe.lastIndex=0
    if(firstSegMatch&&firstSegMatch.index>0){
      const prefix=rowStr.slice(0,firstSegMatch.index).trim()
      const cleanLbl=prefix.replace(/^(?:甘特图|调度|时序图)\s*[:：]?\s*/,'').replace(/\s*[:：]\s*$/,'').replace(/\s*甘特图\s*$/,'').trim()
      if(cleanLbl&&cleanLbl.length<=28){
        label=cleanLbl
        rest=rowStr.slice(firstSegMatch.index)
      }
    }
    const segs=[]
    let m
    while((m=segRe.exec(rest))){
      const name=m[1].trim()
      const s=Number(m[2]??m[4]??m[6])
      const e=Number(m[3]??m[5]??m[7])
      if(name&&Number.isFinite(s)&&Number.isFinite(e)&&e>s){
        segs.push({name,start:s,end:e})
      }
    }
    if(segs.length)rows.push({label,segs})
  }
  if(!rows.length)return null
  return {title,unit,rows}
}

export function renderGanttSVG(spec){
  let parsed=null
  const trimmed=String(spec||'').trim()
  if(!trimmed)return ''
  if(trimmed.startsWith('{')||trimmed.startsWith('[')){
    const obj=parseRelaxedJson(trimmed)
    if(obj){
      const rawRows=Array.isArray(obj)?[{label:'',segs:obj}]:(Array.isArray(obj.rows)?obj.rows:Array.isArray(obj.segs)?[{label:obj.label||'',segs:obj.segs}]:Array.isArray(obj.segments)?[{label:obj.label||'',segs:obj.segments}]:[])
      const rows=[]
      for(const r of rawRows){
        const rawSegs=Array.isArray(r?.segs)?r.segs:Array.isArray(r?.segments)?r.segments:Array.isArray(r?.items)?r.items:[]
        const segs=[]
        for(const sg of rawSegs){
          if(Array.isArray(sg)&&sg.length>=3){
            const s=Number(sg[1]),e=Number(sg[2])
            if(sg[0]&&Number.isFinite(s)&&Number.isFinite(e)&&e>s)segs.push({name:String(sg[0]),start:s,end:e})
          }else if(sg&&typeof sg==='object'){
            const s=Number(sg.start??sg.s??sg.from),e=Number(sg.end??sg.e??sg.to)
            const nm=String(sg.name??sg.label??sg.id??'').trim()
            if(nm&&Number.isFinite(s)&&Number.isFinite(e)&&e>s)segs.push({name:nm,start:s,end:e})
          }
        }
        if(segs.length)rows.push({label:String(r?.label||r?.name||'').trim(),segs})
      }
      if(rows.length)parsed={title:String(obj.title||'').trim(),unit:String(obj.unit||'').trim(),rows}
    }
  }
  if(!parsed)parsed=parseGanttShorthand(trimmed)
  if(!parsed||!parsed.rows.length)return ''

  const rows=parsed.rows.slice(0,8)
  const hasRowLabel=rows.some(r=>r.label)
  const labelColW=hasRowLabel?Math.min(118,Math.max(58,Math.max(...rows.map(r=>[...r.label].reduce((w,c)=>w+(c.charCodeAt(0)>255?12:7),16))))):0
  const padL=hasRowLabel?(labelColW+14):22
  const padR=parsed.unit?38:24
  const padT=parsed.title?34:14
  const barH=34
  const rowGap=34
  const padB=24
  const allTimes=rows.flatMap(r=>r.segs.flatMap(s=>[s.start,s.end]))
  const minT=Math.min(...allTimes), maxT=Math.max(...allTimes)
  const span=Math.max(1e-6,maxT-minT)
  const maxSegCount=Math.max(...rows.map(r=>r.segs.length))
  const chartW=Math.min(540,Math.max(300,maxSegCount*58))
  const W=padL+chartW+padR
  const H=padT+rows.length*barH+(rows.length-1)*rowGap+padB

  // Deterministic consistent color assignment per process/task base name
  const colorMap=new Map()
  const styleForName=name=>{
    if(/^(?:idle|空闲|空|wait|stall|bubble|nop|-)$/i.test(name.trim())){
      return {fill:'#f1f4f2',stroke:'#9aa8a2',ink:'#5b6963',dashed:true}
    }
    const base=name.replace(/\([^)]*\)$/,'').trim()||name
    if(!colorMap.has(base))colorMap.set(base,GANTT_PALETTE[colorMap.size%GANTT_PALETTE.length])
    return colorMap.get(base)
  }

  // Smooth mild nonlinear compression ONLY when extreme aspect ratios (e.g. [0,1] next to [1,100]) would crush a label < 22px
  const mapX=t=>padL+((t-minT)/span)*chartW
  const fmtT=v=>Number.isInteger(v)?String(v):String(Number(v.toFixed(2)))

  const out=[`<rect x="0" y="0" width="${W}" height="${H}" rx="8" fill="#fbfdfc"/>`]
  if(parsed.title){
    out.push(`<text x="${W/2}" y="21" text-anchor="middle" font-size="13" font-weight="600" fill="#17342b">${escXml(parsed.title)}</text>`)
  }

  rows.forEach((row,ri)=>{
    const y=padT+ri*(barH+rowGap)
    if(hasRowLabel&&row.label){
      out.push(`<text x="${padL-10}" y="${y+barH/2+4}" text-anchor="end" font-size="12" font-weight="600" fill="#1e3b31">${escXml(row.label)}</text>`)
    }
    // Baseline rail
    out.push(`<line x1="${padL}" y1="${y+barH}" x2="${padL+chartW}" y2="${y+barH}" stroke="#b8c9c2" stroke-width="1.2"/>`)
    if(parsed.unit){
      out.push(`<text x="${padL+chartW+6}" y="${y+barH+4}" text-anchor="start" font-size="10.5" fill="#5e726a">${escXml(parsed.unit)}</text>`)
    }
    const ticks=new Set()
    for(const sg of row.segs){
      const x1=mapX(sg.start), x2=mapX(sg.end)
      const bw=Math.max(4,x2-x1)
      const st=styleForName(sg.name)
      const dash=st.dashed?' stroke-dasharray="4,2"':''
      out.push(`<rect x="${fmtNum(x1)}" y="${y}" width="${fmtNum(bw)}" height="${barH}" rx="3" fill="${st.fill}" stroke="${st.stroke}" stroke-width="1.4"${dash}/>`)
      const charW=[...sg.name].reduce((w,c)=>w+(c.charCodeAt(0)>255?11.5:6.8),0)
      const fs=bw>=charW+8?12:(bw>=charW*0.82+4?10.5:9.5)
      if(bw>=16){
        const maxChars=Math.max(2,Math.floor((bw-4)/(fs*0.62)))
        const disp=sg.name.length>maxChars?sg.name.slice(0,maxChars):sg.name
        out.push(`<text x="${fmtNum(x1+bw/2)}" y="${y+barH/2+fs*0.35}" text-anchor="middle" font-size="${fs}" font-weight="600" fill="${st.ink}">${escXml(disp)}</text>`)
      }
      ticks.add(sg.start); ticks.add(sg.end)
    }
    // Draw boundary tick marks & labels with collision avoidance
    const sortedTicks=[...ticks].sort((a,b)=>a-b)
    let lastLabelRight=-999
    sortedTicks.forEach((tv,ti)=>{
      const tx=mapX(tv)
      out.push(`<line x1="${fmtNum(tx)}" y1="${y+barH}" x2="${fmtNum(tx)}" y2="${y+barH+4}" stroke="#6c8078" stroke-width="1.2"/>`)
      const txt=fmtT(tv)
      const tw=txt.length*6.4+4
      const isEdge=ti===0||ti===sortedTicks.length-1
      const leftEdge=tx-tw/2
      if(isEdge||leftEdge>=lastLabelRight+3){
        out.push(`<text x="${fmtNum(tx)}" y="${y+barH+16}" text-anchor="middle" font-size="10.8" fill="#3a4f47">${escXml(txt)}</text>`)
        lastLabelRight=tx+tw/2
      }
    })
  })

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="调度甘特图">${out.join('')}</svg>`
}

// ============================================================================
// 6. Balanced Inline Diagram Tag Scanner (`{{plot:...}}`, `{{gantt:...}}`, `{{webimg:...}}`, etc.)
// ============================================================================
const INLINE_TAG_RE=/^\{\{\s*(bitfield|wave|wavedrom|plot|chart|circuit|chem|smiles|mermaid|visual|refimg|gantt|webimg)\s*[:：]\s*/i

export function replaceInlineDiagramTags(text,onTag){
  const s=String(text||'')
  if(!s.includes('{{'))return s
  let out='', i=0
  while(i<s.length){
    const idx=s.indexOf('{{',i)
    if(idx<0){out+=s.slice(i);break}
    out+=s.slice(i,idx)
    const slice=s.slice(idx)
    const head=slice.match(INLINE_TAG_RE)
    if(!head){out+='{{';i=idx+2;continue}
    const tag=head[1].toLowerCase()
    const bodyStart=idx+head[0].length
    const isJsonTag=['wave','wavedrom','plot','chart','circuit'].includes(tag)
    let p=bodyStart, braceDepth=0, sawRootBrace=false, inStr='', esc=false, closeAt=-1, closeLen=2
    while(p<s.length){
      const ch=s[p]
      if(inStr){
        if(esc){esc=false;p++;continue}
        if(ch==='\\'){esc=true;p++;continue}
        if(ch===inStr){inStr='';p++;continue}
        p++;continue
      }
      if(ch==='"'||ch==="'"){
        // Only treat quotes as JSON strings inside JSON-like tags (not HTML prose with apostrophes)
        if(isJsonTag)inStr=ch
        p++;continue
      }
      if(ch==='{'&&s[p+1]!=='{'){
        if(braceDepth===0&&isJsonTag)sawRootBrace=true
        braceDepth++;p++;continue
      }
      if(ch==='}'){
        if(s[p+1]==='}'&&braceDepth===0){closeAt=p;closeLen=2;break}
        if(braceDepth>0){
          braceDepth--
          // LLMs frequently collapse triple closing braces `}}}` into `}}` after a JSON diagram spec (`{{plot: {...}}`).
          // When `braceDepth` closes the root JSON object (`1 -> 0`) and is immediately followed by `}`, accept both `}}}` and `}}`!
          if(braceDepth===0&&isJsonTag&&sawRootBrace&&s[p+1]==='}'){
            if(s[p+2]==='}'){closeAt=p+1;closeLen=2;break}
            closeAt=p+1;closeLen=1;break
          }
          p++;continue
        }
        if(s[p+1]==='}'){closeAt=p;closeLen=2;break}
      }
      if(ch==='\n'&&braceDepth===0&&(tag==='bitfield'||tag==='chem'||tag==='smiles'))break
      p++
    }
    if(closeAt<0){out+=s.slice(idx,bodyStart);i=bodyStart;continue}
    const body=s.slice(bodyStart,closeAt).trim()
    const full=s.slice(idx,closeAt+closeLen)
    const replacement=onTag(tag,body,full)
    out+=(typeof replacement==='string'?replacement:full)
    i=closeAt+closeLen
  }
  return out
}
