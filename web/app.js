'use strict'
const F=ForkLearn
const $=s=>document.querySelector(s)
const el=(tag,cls='',...children)=>{
  const e=document.createElement(tag)
  e.className=cls
  for(const c of children) if(c!=null&&c!=='') e.append(c instanceof Node?c:String(c))
  return e
}
const paths={
  panel:'M3 4h18v16H3z M9 4v16',archive:'M3 4h18v4H3z M5 8v12h14V8 M10 12h4',tree:'M5 4h5v5H5z M14 15h5v5h-5z M14 4h5v5h-5z M7.5 9v8.5H14 M10 6.5h4',gear:'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',shield:'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',plus:'M12 5v14M5 12h14',search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
  fold:'M7 3l5 5 5-5M7 21l5-5 5 5',next:'M9 6l6 6-6 6',down:'M6 9l6 6 6-6',help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4 3q-1 .5-1 2 M12 17h.01',
  download:'M4 15v5h16v-5 M12 3v12m-5-5 5 5 5-5',more:'M5 12h.1 M12 12h.1 M19 12h.1',close:'M6 6l12 12M6 18 18 6',
  branch:'M6 8v8 M6 16c0-6 12-2 12-8 M8.5 5.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0 M8.5 18.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0 M20.5 5.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',check:'M5 12l5 5L20 6',expand:'M4 10V4h6m4 16h6v-6M4 4l16 16',
  back:'M9 4 3 10l6 6M3 10h12q6 0 6 6v3',up:'M12 20V4M5 11l7-7 7 7',
  spark:'M10 4Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-9M19 2v6m-3-3h6',
  copy:'M9 9h11v12H9zM5 15H3V3h11v2',pen:'M4 16 16 4l4 4L8 20H4z M13 7l4 4',
  trash:'M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7',
  mouse:'M4 3l5 17 3.5-7.5L20 9z M13 13l7 7',
  star:'M12 2.8l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17l-5.6 3 1.1-6.2L3 9.4l6.2-.9z',
  list:'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  tag:'M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z M7.5 7.5h.01',
  merge:'M6 4v10a4 4 0 0 0 4 4h8 M15 15l3 3-3 3 M18 4v6a2 2 0 0 1-2 2h-4',
  compare:'M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5M14 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5M12 3v18',
  note:'M4 4h16v16H4z M8 9h8 M8 13h8 M8 17h5',
  folder:'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  pin:'M12 17v5M9 4h6l-1 6 3 3H7l3-3z',
  refresh:'M21 12a9 9 0 1 1-2.64-6.36L21 8 M21 3v5h-5',
  sun:'M12 4V2m0 20v-2M4.93 4.93 3.51 3.51m16.98 16.98-1.42-1.42M2 12h2m16 0h2M4.93 19.07l-1.42 1.42M20.49 3.51l-1.42 1.42M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  moon:'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z',
  globe:'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M2 12h20 M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z'
}
function icon(name,size=17) {
  const i=el('i')
  i.innerHTML=`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name==='more'?4:1.75}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`
  return i.firstChild
}
document.querySelectorAll('[data-icon]').forEach(e=>e.prepend(icon(e.dataset.icon)))
function button(name,label,click,cls='',title=label) {
  const b=el('button',cls)
  b.type='button'
  b.title=title
  if(name) b.append(icon(name,16))
  if(label) b.append(el('span','ellipsis',label))
  b.onclick=click
  return b
}
const dialog=$('dialog'), ask=$('#ask')
let timer
function notice(text,undo,extraActions=null) {
  clearTimeout(timer)
  const toast=$('#toast')
  toast.replaceChildren(text)
  if(Array.isArray(extraActions)) {
    for(const act of extraActions) {
      if(act?.label&&typeof act.run==='function') toast.append(button(null,act.label,()=>{toast.hidden=true;act.run()},'toastAct'))
    }
  }
  if(undo) toast.append(button(null,'撤销',()=>{toast.hidden=true;undo()},'toastAct'))
  toast.hidden=false
  timer=setTimeout(()=>toast.hidden=true,(undo||extraActions?.length)?6500:3200)
}
let modalSeq=0
function ensureDialogFooter() {
  const form=$('#modal')
  if(!form) return {foot:null,okBtn:null,cancelBtn:null}
  let foot=form.querySelector('footer')
  if(!foot) {
    foot=el('footer')
    form.append(foot)
  }
  let cancelBtn=foot.querySelector('[data-act="cancel"]')
  if(!cancelBtn) {
    cancelBtn=el('button','border','取消')
    cancelBtn.type='button'
    cancelBtn.dataset.act='cancel'
    cancelBtn.onclick=()=>{dialog.close();onDialogClosed()}
    foot.prepend(cancelBtn)
  }
  let okBtn=foot.querySelector('#ok')
  if(!okBtn) {
    okBtn=el('button','primary','确定')
    okBtn.type='submit'
    okBtn.id='ok'
    foot.append(okBtn)
  }
  return {foot,okBtn,cancelBtn}
}
function restoreFooterVisible(foot,okBtn,cancelBtn,showOk=true) {
  if(foot) {
    foot.hidden=!showOk
    if(showOk) foot.removeAttribute('hidden')
    foot.style.display=''
    foot.style.visibility=''
    foot.style.opacity=''
  }
  if(okBtn) {
    okBtn.hidden=!showOk
    if(showOk) okBtn.removeAttribute('hidden')
    okBtn.style.display=''
    okBtn.style.visibility=''
    okBtn.style.opacity=''
    okBtn.type='submit'
    okBtn.onclick=null
    okBtn.disabled=false
  }
  if(cancelBtn) {
    cancelBtn.hidden=false
    cancelBtn.removeAttribute('hidden')
    cancelBtn.disabled=false
    cancelBtn.style.display=''
    cancelBtn.style.visibility=''
    cancelBtn.style.opacity=''
    cancelBtn.textContent='取消'
  }
}
function modal(title,items,ok,submit,danger=false,opts={}) {
  if(mandatoryUpdateActive&&!opts.allowDuringMandatoryUpdate) return
  if(typeof closePopover==='function') closePopover()
  const isMandatory=Boolean(opts.mandatory)
  if(activeUpdateModalKey&&!opts.allowDuringMandatoryUpdate) {activeUpdateModalKey='';activeUpdateModalRecord=null;activeUpdateApplied=false}
  const seq=++modalSeq
  dialog.dataset.seq=String(seq)
  if(isMandatory) dialog.dataset.mandatory='1'
  else delete dialog.dataset.mandatory
  $('dialog h2').textContent=title
  const closeX=$('dialog .dialogTitle [data-act="cancel"]')
  if(closeX) {
    closeX.hidden=isMandatory
    if(!isMandatory) closeX.removeAttribute('hidden')
  }
  const error=el('div','error')
  error.hidden=true
  $('#body').replaceChildren(...items,error)
  const {foot,okBtn,cancelBtn}=ensureDialogFooter()
  restoreFooterVisible(foot,okBtn,cancelBtn,Boolean(ok))
  if(cancelBtn&&isMandatory) {
    cancelBtn.hidden=true
    cancelBtn.style.display='none'
  }
  if(okBtn) {
    okBtn.textContent=ok||''
    okBtn.className='primary'+(danger?' danger':'')
  }
  $('#modal').onsubmit=e=>{
    e.preventDefault()
    if(!ok||typeof submit!=='function') return
    try {
      if(submit()!==false) dialog.close()
    } catch(err){error.textContent=err.message;error.hidden=false}
  }
  if(!dialog.open) dialog.showModal()
  $('#body').scrollTop=0
  const firstInput=$('#body input:not([type=file]),#body textarea')
  if(firstInput) firstInput.focus()
  else if(danger&&cancelBtn&&!isMandatory) cancelBtn.focus()
}
function onDialogClosed() {
  // Guard against queued async 'close' events firing AFTER a new modal has already opened synchronously!
  if(dialog.open) return
  if(mandatoryUpdateActive&&activeUpdateModalData) {
    const reopen=activeUpdateModalData
    setTimeout(()=>{if(mandatoryUpdateActive&&activeUpdateModalData&&!dialog.open) openUpdateModal(reopen)},0)
    return
  }
  if(typeof closePopover==='function') closePopover()
  delete dialog.dataset.mandatory
  const closeX=$('dialog .dialogTitle [data-act="cancel"]')
  if(closeX) {closeX.hidden=false;closeX.removeAttribute('hidden')}
  const {foot,okBtn,cancelBtn}=ensureDialogFooter()
  restoreFooterVisible(foot,okBtn,cancelBtn,true)
  if(activeUpdateModalKey){
    const closedKey=activeUpdateModalKey
    const closedRecord=activeUpdateModalRecord
    const wasApplied=activeUpdateApplied
    activeUpdateModalKey=''
    activeUpdateModalRecord=null
    activeUpdateApplied=false
    if(!wasApplied&&closedRecord&&!mandatoryUpdateActive) deferUpdateReminder(closedKey,closedRecord)
  }
  if(queuedUpdateModal){
    const next=queuedUpdateModal
    queuedUpdateModal=null
    if(!shouldSuppressAutoUpdateModal(next)) {
      setTimeout(()=>{if(!dialog.open&&!shouldSuppressAutoUpdateModal(next)) openUpdateModal(next)},250)
    }
  }
}
dialog?.addEventListener('cancel',e=>{if(mandatoryUpdateActive) e.preventDefault()})
dialog?.addEventListener('close',onDialogClosed)
function copyFallback(text) {
  try {
    const ta=document.createElement('textarea')
    ta.value=String(text??'')
    ta.setAttribute('readonly','')
    ta.style.cssText='position:fixed;left:-9999px;top:0;opacity:0'
    ;(document.querySelector('dialog[open]')||document.body).append(ta)
    ta.select()
    ta.setSelectionRange(0,ta.value.length)
    const ok=document.execCommand('copy')
    ta.remove()
    return ok
  } catch { return false }
}
function copy(text) {
  const s=String(text??'')
  if(!s) return
  if(navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(s).then(()=>notice('已复制')).catch(()=>{
      if(copyFallback(s)) notice('已复制')
      else notice('请按 '+(navigator.platform?.includes('Mac')?'⌘C':'Ctrl+C')+' 复制选中的文本')
    })
  } else if(copyFallback(s)) {
    notice('已复制')
  } else {
    notice('请按 '+(navigator.platform?.includes('Mac')?'⌘C':'Ctrl+C')+' 复制选中的文本')
  }
}
// Example tree: learning self-attention. It shows branches, merged chains (A › A1 › A2),
// tags, learned nodes, several sources and one answer that used tools.
function demo() {
  const lines=(...l)=>l.join('\n')
  const q=F.message('user','Transformer 里的自注意力到底是怎么算的？能从一个句子讲起吗？')
  const a=F.message('assistant',lines(
    '拿「猫 坐在 垫子 上」这句话来看。模型读到「坐在」时，需要知道它和句子里其他词的关系有多紧密，自注意力就是在算这件事。',
    '',
    '**01　每个词生成三个向量**',
    '每个词的表示分别乘以三个可学习的矩阵，得到查询 Q、键 K 和值 V。Q 表示「我在找什么」，K 表示「我能提供什么」，V 是真正被取走的内容。',
    '',
    '**02　缩放点积打分**',
    '用 Q 和每个词的 K 做点积得到相关度，再除以 √d_k，经过 softmax 变成权重：',
    '$$\\mathrm{Attention}(Q,K,V)=\\mathrm{softmax}\\left(\\frac{QK^\\top}{\\sqrt{d_k}}\\right)V$$',
    '',
    '```python',
    'scores = Q @ K.T / math.sqrt(d_k)',
    'weights = softmax(scores, axis=-1)',
    'output = weights @ V',
    '```',
    '**03　多头注意力**',
    '把上面的计算并行做 h 次，每个头关注不同的关系，比如一个头看语法，一个头看指代，最后拼接起来。',
    '',
    '**04　位置信息**',
    '点积本身不分先后，所以还要加位置编码，让模型知道词的顺序。',
    '',
    '**05　推理时的加速**',
    '生成文本时，已经算过的 K 和 V 可以缓存起来复用，这就是 KV Cache。'))
  const r=F.root('Transformer 自注意力','Claude Code',[q,a])
  r.demo=true
  r.preferred='claude'
  r.brief='从一个例句出发，弄清 Q/K/V、缩放点积、多头注意力、位置编码与 KV Cache 的核心机理。'
  const all=[r]
  function sub(parent,key,title,engine,answer,extra={}) {
    const m=[...parent.messages].reverse().find(m=>m.role==='assistant'&&F.visible(m).includes(key))
    const start=F.visible(m).indexOf(key)
    const n=F.child(parent,F.anchor(m,start,start+key.length),title)
    n.source=names[engine]
    n.preferred=engine
    n.messages.push(F.message('assistant',answer,names[engine]))
    Object.assign(n,extra)
    all.push(n)
    return n
  }
  // A › A1 › A2: a chain without forks, merged into one card in the tree view.
  const qkv=sub(r,'查询 Q、键 K 和值 V','Q、K、V 分别从哪来？','claude',lines(
    '三者都来自同一个词向量 x，只是乘了不同的矩阵：Q = xW_Q，K = xW_K，V = xW_V。',
    '',
    '这三个矩阵在训练中学出来。同一个词在「提问」「被匹配」「被取用」时可以呈现不同的侧面。'),{done:true})
  const same=sub(qkv,'不同的侧面','为什么不直接用同一个向量？','claude',lines(
    '如果 Q 和 K 相同，每个词和自己的点积总是最大，注意力会大量落在自己身上。',
    '',
    '分开投影后，「坐在」可以去找「谁在坐」，而「猫」可以表现为「我是动作的主体」，两者不必相同。'))
  sub(same,'「坐在」可以去找「谁在坐」','能用具体数字算一遍吗？','codex',lines(
    '取 d_k = 2，假设「坐在」的 q = [1, 0]，「猫」的 k = [2, 1]，「垫子」的 k = [0, 1]。',
    '',
    '```text',
    'q·k(猫)   = 2      → 2 / √2 ≈ 1.41',
    'q·k(垫子) = 0      → 0',
    'softmax([1.41, 0]) ≈ [0.80, 0.20]',
    '```',
    '所以「坐在」80% 的注意力落在「猫」上。'),{done:true})
  // A branching node with two follow-ups.
  const scale=sub(r,'再除以 √d_k','为什么要除以 √d_k？','claude',lines(
    '向量维度越高，点积的数值越大，方差大约随 d_k 线性增长。',
    '',
    '数值太大时 softmax 会变得非常尖，几乎只给一个词权重，其余的梯度接近 0，训练会变慢甚至停滞。除以 √d_k 把方差拉回到 1 附近。'),{label:'重点',takeaway:'点积方差随 d_k 线性增长，除以 √d_k 可把方差拉回 1 附近，避免 softmax 饱和与梯度消失。'})
  sub(scale,'梯度接近 0','softmax 饱和是什么意思？','dsh',lines(
    'softmax 的输入差距很大时，输出接近 one-hot，比如 [0.999, 0.001]。',
    '',
    '这时把输入稍微改一点，输出几乎不变，导数也就很小，反向传播传不回有效的信号。'))
  const raw=sub(scale,'方差拉回到 1 附近','不缩放会怎样？给个数值例子','codex',lines(
    'd_k = 512 时，随机向量点积的标准差约为 √512 ≈ 22.6。',
    '',
    '两个分数差 40 时，softmax 给较大者的权重约为 1 − 4×10⁻¹⁸，基本等于只看一个词。'),{done:true})
  raw.messages.push(F.message('user','那缩放之后呢？'),F.message('assistant','缩放后差值约为 40 / 22.6 ≈ 1.8，权重大约是 0.86 和 0.14，两个词都能得到梯度。','Codex'))
  // C › C1 › C2: another merged chain.
  const heads=sub(r,'每个头关注不同的关系','多头注意力为什么有效？','claude',
    '单个头只能给出一组权重，是所有关系的平均。拆成多个头后，每个头在更低的维度里各学一种关系，组合起来表达力更强。')
  const many=sub(heads,'各学一种关系','头数越多越好吗？','agy',
    '不是。总维度固定时，头越多每个头的维度越小，单个头能表达的东西就少。研究发现训练好的模型里有不少头可以剪掉而几乎不影响效果。')
  sub(many,'不少头可以剪掉','这和参数量有什么关系？','agy',
    '多头本身不增加参数量：h 个头、每头 d_model / h 维，Q、K、V 的投影矩阵总大小不变，只是切分方式不同。')
  // D: a deeper fork.
  const pos=sub(r,'加位置编码','位置编码为什么用正弦函数？','agy',lines(
    '原始 Transformer 用不同频率的正弦和余弦给每个位置编码。',
    '',
    '好处是任意两个位置的编码之间存在固定的线性关系，模型更容易学到「相对距离」。现在的大模型多改用 RoPE。'),{label:'要复习'})
  const rope=sub(pos,'RoPE','RoPE 又是什么？','agy',lines(
    'RoPE 不把位置加到向量上，而是按位置把 Q 和 K 旋转一个角度。',
    '',
    '两个词旋转后再做点积，结果只取决于它们的距离，相对位置自然就进入了注意力分数。'))
  sub(rope,'只取决于它们的距离','为什么 RoPE 能处理更长的文本？','agy',
    '因为它编码的是相对距离。配合插值或缩放旋转频率等技巧，可以把训练时的长度扩展到更长的上下文。')
  sub(rope,'相对位置','它和 ALiBi 哪个更好？','dsh',
    'ALiBi 直接在注意力分数上按距离加一个线性惩罚，外推更稳定但表达力稍弱；RoPE 用得更广。两者各有取舍，主流模型多选 RoPE。')
  // E: an answer that used tools while reading a project.
  const kv=sub(r,'KV Cache','KV Cache 在代码里长什么样？','claude',lines(
    '在示例项目的 `model/attention.py` 里，每层保存一份 `past_k` 和 `past_v`。',
    '',
    '生成第 t 个词时，只为新词计算 K、V，再拼到缓存后面：',
    '```python',
    'k = torch.cat([past_k, k_new], dim=1)',
    'v = torch.cat([past_v, v_new], dim=1)',
    '```',
    '这样每步只需算一个新词的注意力，代价是缓存随长度线性增长。'))
  kv.messages.at(-1).tools=[{title:'Read model/attention.py',kind:'read',status:'completed'},
    {title:'grep -n past_k model/',kind:'execute',status:'completed',decision:'允许'}]
  kv.messages.at(-1).pinned=true
  return all
}

// The contents panel opens on demand (顶栏「目录」); by default the reading area keeps the width.
let topicTab=false, sideFilter='all', outlineOpen=false, outlineTab='turns'
let nodes=[], center, side, draft, db, selection
const outlinePicked=new Set(), boardPicked=new Set()
const closed=new Set(), closedGroups=new Set(), initializedGroupRoots=new Set(), inputs=new Map(), positions=new Map(), pending=new Map(), activity=new Map(), followUpQueues=new Map()
const workspaceOf=n=>({mode:chain(n)[0]?.workspace?.mode==='all'?'all':'ask'})
const find=id=>nodes.find(n=>n.id===id)
const active=()=>side||center
// Archived branches drop out of highlights, follow-up chips and the tree map; they stay in the data.
// Branches quote their parent (or ask about a single slide via pageAsk); study chapter nodes are listed by chapters() instead.
const children=n=>nodes.filter(t=>t.parent===n.id&&!t.archived&&t.anchor)
const subQuestions=n=>nodes.filter(t=>t.parent===n.id&&!t.archived&&(t.anchor||t.pageAsk)&&!t.chapter&&!t.practice&&!t.grade)
// A study topic's chapter nodes in outline order: the trunk of its conversation tree.
function chapters(root) {
  if(!root?.study) return []
  const order=new Map(root.study.sections.map((c,i)=>[c.id,i]))
  return nodes.filter(t=>t.parent===root.id&&t.chapter&&!t.archived).sort((a,b)=>(order.get(a.chapter)??1e9)-(order.get(b.chapter)??1e9))
}
const shelvedIn=n=>chain(n).find(p=>p.archived)
const chain=n=>F.path(nodes,n)
const local=location.protocol==='file:'
document.querySelectorAll(local?'.online':'.offline').forEach(e=>e.hidden=true)
function status(ok) {
  $('#status').textContent=ok?'已保存到本机':'未保存，请导出'
  $('#status').classList.toggle('bad',!ok)
}
let saving, savingDirtyPages=null
const docPagesSig=new Map()
const docFpCache=new WeakMap()
function markDocPagesDirty(d) {
  if(d&&typeof d==='object') docFpCache.delete(d)
}
function pagesFingerprint(d) {
  const pgs=d?.pages
  if(!Array.isArray(pgs)) return ''
  const hit=docFpCache.get(d)
  if(hit&&hit.pagesRef===pgs&&hit.len===pgs.length) return hit.sig
  let chars=0, stars=0, ocr=0, vTxt=0
  for(let i=0;i<pgs.length;i++) {
    const p=pgs[i]
    chars+=(p?.text?.length||0)
    vTxt+=(p?.visualText?.length||0)
    if(p?.starred) stars++
    if(p?.ocr||p?.edited) ocr++
  }
  const sig=pgs.length+':'+chars+':'+stars+':'+ocr+(vTxt?':v'+vTxt:'')
  docFpCache.set(d,{pagesRef:pgs,len:pgs.length,sig})
  return sig
}
// A reload may abort IndexedDB writes. Cache only the lightweight snapshot
// in this tab on pagehide, then consume it during the next load.
let saveSoonTimer=null
function saveSoon(delayMs=950) {
  if(saveSoonTimer) return
  saveSoonTimer=setTimeout(()=>{saveSoonTimer=null;save()},delayMs)
}
function flushSave() {
  if(saveSoonTimer) {clearTimeout(saveSoonTimer);saveSoonTimer=null}
  save()
}
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='hidden'&&saveSoonTimer) flushSave()
})
window.addEventListener('pagehide',()=>{
  if(saveSoonTimer) {clearTimeout(saveSoonTimer);saveSoonTimer=null;save()}
  if(saving) {
    try {
      const payload=savingDirtyPages&&Object.keys(savingDirtyPages).length?{...saving,_recoveryPages:savingDirtyPages}:saving
      sessionStorage.setItem('forklearn-recovery',JSON.stringify(payload))
    } catch {
      try {sessionStorage.setItem('forklearn-recovery',JSON.stringify(saving))} catch {}
    }
  }
})
function showSyncBanner({text,actionLabel='',onAction=null,kind='warn'}={}) {
  const host=$('#syncBanner')
  if(!host) return
  if(!text) {host.hidden=true;host.replaceChildren();return}
  host.className='syncBanner is-'+kind
  const msg=el('span','syncBannerText',text)
  const acts=el('span','syncBannerActs')
  if(actionLabel&&onAction) acts.append(button(null,actionLabel,onAction,'syncBannerBtn'))
  acts.append(button('close','',()=>{host.hidden=true},'syncBannerClose','关闭提示'))
  host.replaceChildren(msg,acts)
  host.hidden=false
}
function buildFullBackupSnapshot() {
  return {
    format:'forklearn/backup-v1',
    updated:Date.now(),
    center:center?.id||null,
    side:side?.id||null,
    nodes:nodes.map(({thread,link,preferred,error,workspace,...rest})=>rest)
  }
}
function save() {
  if(!db) return status(false)
  if(window.ForkLearnUX?.isStaleTab?.()) {
    showSyncBanner({
      text:'检测到另一个窗口更新了数据，已暂停本窗口写入以防覆盖。',
      actionLabel:'重新加载最新数据',
      onAction:()=>location.reload(),
      kind:'warn'
    })
    return
  }
  try {
    // Split large study doc.pages arrays into dedicated IndexedDB keys written ONLY when dirty,
    // cutting 2,200+ page course save() latency from ~1000ms down to ~15ms!
    const stripDoneStudyPrompts=n=>{
      if(!Array.isArray(n?.messages)||!n.messages.length) return n
      let changed=false
      const lastIdx=n.messages.length-1
      const msgs=n.messages.map((m,idx)=>{
        // Keep `studyPrompt` ONLY on the final unanswered/failed user turn so "重试" works even after app restart;
        // drop completed 40-80 KB material-prefix prompts from IndexedDB (`state` shrinks by >55%!).
        const isCompletedTurn=m?.studyPrompt&&(idx<lastIdx||(n.messages[idx+1]?.role==='assistant'))&&!(idx===lastIdx&&n.error)
        if(!isCompletedTurn) return m
        changed=true
        const {studyPrompt:_drop,...rest}=m
        return rest
      })
      return changed?{...n,messages:msgs}:n
    }
    const dirtyDocs=[]
    const lightNodes=nodes.map(rawN=>{
      const n=stripDoneStudyPrompts(rawN)
      if(!n?.study?.docs?.length) return n
      const lightDocs=n.study.docs.map(d=>{
        if(!Array.isArray(d?.pages)) return d
        const sig=pagesFingerprint(d)
        const key='doc-pages:'+d.id
        if(docPagesSig.get(d.id)!==sig) dirtyDocs.push({id:d.id,key,sig,pages:d.pages})
        const {pages:_omit,...meta}=d
        return {...meta,_pagesKey:key}
      })
      return {...n,study:{...n.study,docs:lightDocs}}
    })
    const snapshot={nodes:lightNodes,center:center?.id,side:side?.id,updated:Date.now()}
    saving=snapshot
    savingDirtyPages=dirtyDocs.length?Object.fromEntries(dirtyDocs.map(item=>[item.key,item.pages])):null
    $('#status').textContent='保存中…'
    const tx=db.transaction('data','readwrite')
    const store=tx.objectStore('data')
    for(const item of dirtyDocs) store.put(item.pages,item.key)
    store.put(snapshot,'state')
    tx.oncomplete=()=>{
      for(const item of dirtyDocs) docPagesSig.set(item.id,item.sig)
      if(saving!==snapshot) return
      saving=null
      savingDirtyPages=null
      status(true)
      window.ForkLearnUX?.announceSaved?.(snapshot.updated)
      if(!local) window.ForkLearnUX?.scheduleAutoBackup?.(buildFullBackupSnapshot)
    }
    const onFail=()=>{
      if(saving===snapshot) status(false)
      const errName=tx.error?.name||''
      if(errName==='QuotaExceededError'||/quota/i.test(String(tx.error?.message||''))) {
        showSyncBanner({
          text:'本地存储空间不足，最新改动可能无法写入。建议先导出 .forklearn 课程包再清理旧课程。',
          actionLabel:'打开数据与备份',
          onAction:()=>settings('data'),
          kind:'danger'
        })
      }
    }
    tx.onabort=onFail
    tx.onerror=onFail
    tx.commit?.()
  } catch(err) {
    status(false)
    if(err?.name==='QuotaExceededError') {
      showSyncBanner({
        text:'本地存储空间不足，建议先导出 .forklearn 课程包再清理旧课程。',
        actionLabel:'打开数据与备份',
        onAction:()=>settings('data'),
        kind:'danger'
      })
    }
  }
}
async function init() {
  let state
  const hydrateDocPages=async(list,recoveryPages=null)=>{
    if(!db||!Array.isArray(list)) return
    const refs=[]
    for(const n of list) for(const d of n?.study?.docs||[]) {
      // Pages still stored inline (older saves) are not in their own entry yet: leave their
      // signature unset so the next save writes them out before the inline copy is dropped.
      if(d?._pagesKey&&!Array.isArray(d.pages)) refs.push(d)
    }
    if(!refs.length) return
    await new Promise(resolve=>{
      const tx=db.transaction('data','readonly')
      const store=tx.objectStore('data')
      for(const d of refs) {
        const req=store.get(d._pagesKey)
        req.onsuccess=()=>{
          if(Array.isArray(req.result)&&req.result.length) {
            d.pages=req.result
            docPagesSig.set(d.id,pagesFingerprint(d))
          } else if(Array.isArray(recoveryPages?.[d._pagesKey])&&recoveryPages[d._pagesKey].length) {
            d.pages=recoveryPages[d._pagesKey]
          } else {
            // The page text is missing: keep the doc and rebuild its pages from the stored original.
            d.pages=[]
            d.pagesLost=true
          }
          delete d._pagesKey
        }
      }
      tx.oncomplete=resolve
      tx.onerror=tx.onabort=resolve
    })
  }
  try {
    state=await new Promise((resolve,reject)=>{
      const open=indexedDB.open('forklearn',1)
      open.onupgradeneeded=()=>open.result.createObjectStore('data')
      open.onerror=()=>reject(open.error)
      open.onsuccess=()=>{
        db=open.result
        const get=db.transaction('data').objectStore('data').get('state')
        get.onsuccess=()=>resolve(get.result)
        get.onerror=()=>reject(get.error)
      }
    })
  } catch {db=null;status(false)}
  try {
    const copy=JSON.parse(sessionStorage.getItem('forklearn-recovery'))
    if(copy && (!state||copy.updated>=state.updated)) state=copy
    sessionStorage.removeItem('forklearn-recovery')
  } catch {}
  if(state?.nodes) await hydrateDocPages(state.nodes,state._recoveryPages)
  window.ForkLearnUX?.noteLoadedTimestamp?.(state?.updated||Date.now())
  window.ForkLearnUX?.onStaleTab?.(()=>{
    showSyncBanner({
      text:'检测到另一个窗口已保存更新，为避免互相覆盖已暂停写入。',
      actionLabel:'重新加载最新数据',
      onAction:()=>location.reload(),
      kind:'warn'
    })
  })
  syncThemeButton()
  window.ForkLearnUX?.onThemeChange?.(()=>{
    syncThemeButton()
    render()
  })
  // Page text of documents that no longer exist (deleted topics or materials) is removed once at start.
  if(db&&state?.nodes) {
    const live=new Set(state.nodes.flatMap(n=>(n?.study?.docs||[]).map(d=>d.id)))
    try {
      const tx=db.transaction('data','readwrite'), store=tx.objectStore('data')
      const req=store.getAllKeys()
      req.onsuccess=()=>{for(const k of req.result) if(String(k).startsWith('doc-pages:')&&!live.has(String(k).slice(10))) store.delete(k)}
    } catch {}
  }
  // Teaching preferences used to be global and leaked one course's request into others; they now live per topic.
  if(prefs.teachPrefs) {delete prefs.teachPrefs;savePrefs()}
  // Migrate legacy unsafe high manual concurrency (e.g. 70 CLI processes) to hardware-adaptive auto mode.
  if(prefs.concurrencyMode!=='manual'||Number(prefs.concurrency)>32) {
    prefs.concurrencyMode='auto'
    delete prefs.concurrency
    savePrefs()
  }
  loadHostSystemInfo()
  nodes=state?.nodes??demo()
  Study.init()
  const savedCenter=find(state?.center)
  if(savedCenter) {
    center=savedCenter
    side=find(state?.side)
    topicTab=!!chain(center)[0]?.study
  } else {
    // Default primary workspace is Study Topics (学习主题); land on the demo's star taught chapter when available.
    const defaultStudy=nodes.find(n=>!n.parent&&!n.archived&&n.study)
    const defaultLanding=defaultStudy?.demoStartNodeId?find(defaultStudy.demoStartNodeId):null
    center=defaultLanding||defaultStudy||nodes.find(n=>!n.parent&&!n.archived&&!n.study)||nodes.find(n=>!n.parent&&!n.archived)
    side=defaultStudy?null:(state?find(state.side):nodes[1])
    topicTab=defaultStudy?true:!!(center&&chain(center)[0]?.study)
  }
  // Collapse non-ancestor study topic & chapter branches by default, while keeping the active study topic's outline directory open.
  const activeAncestors=new Set(center&&active()?chain(active()).slice(0,-1).map(p=>p.id):[])
  if(center&&active()&&chain(active())[0]?.study) activeAncestors.add(chain(active())[0].id)
  for(const n of nodes) {
    const hasStudySub=!!chain(n)[0]?.study&&(nodes.some(c=>c.parent===n.id&&!c.archived)||(!n.parent&&n.study?.sections?.length>0))
    if(hasStudySub&&!activeAncestors.has(n.id)) closed.add(n.id)
  }
  if(topicTab&&center) Study.syncToNode(chain(center)[0],active())
  render()
  if(state && side?.anchor) locate(side.anchor.mid,side.id)
  if(!local&&center&&chain(center)[0].link) sync(chain(center)[0],false)
  save()
  maybeShowOnboarding()
  startAutoUpdatePoller()
}

// Hot updates allow temporary skip within the current session with slower escalating reminders (1h -> 2h -> 4h),
// and are NOT persisted across launches so every app launch prompts immediately.
const UPDATE_REMIND_BACKOFF_MS=[60*60*1000,2*60*60*1000,4*60*60*1000]
const UPDATE_POLL_INTERVAL_MS=60*60*1000
const UPDATE_FOCUS_MIN_GAP_MS=30*60*1000
let mandatoryUpdateActive=false, activeUpdateModalData=null
let activeUpdateModalKey='', activeUpdateModalRecord=null, activeUpdateApplied=false
let queuedUpdateModal=null, autoUpdateStarted=false, lastAutoUpdateCheckAt=0, autoUpdateInFlight=false
let deferredUpdateState=null, deferredUpdateTimer=null
let startupRetryTimer=null, startupRetryAttempt=0
function updateKeyOf(r) {
  return r?.available?`${r.mode}:${r.latestVersion}`:''
}
function shouldSuppressAutoUpdateModal(r,{isStartup=false,manual=false}={}) {
  if(!r?.available||manual||isStartup) return false
  const key=updateKeyOf(r)
  if(!deferredUpdateState||deferredUpdateState.key!==key) return false
  return Date.now()<deferredUpdateState.nextRemindAt
}
function triggerDeferredUpdateReminder() {
  if(deferredUpdateTimer) {clearTimeout(deferredUpdateTimer);deferredUpdateTimer=null}
  if(!deferredUpdateState||local) return
  if(Date.now()<deferredUpdateState.nextRemindAt) {
    scheduleDeferredUpdateTimer()
    return
  }
  if(document.visibilityState!=='visible') return
  if(dialog.open) {
    if(activeUpdateModalKey!==deferredUpdateState.key) queuedUpdateModal=deferredUpdateState.data
    return
  }
  const fallbackData=deferredUpdateState.data
  runAutoUpdateCheck({isReminder:true}).then(ok=>{
    if(!ok&&fallbackData&&!dialog.open&&document.visibilityState==='visible') openUpdateModal(fallbackData)
  })
}
function scheduleDeferredUpdateTimer() {
  if(deferredUpdateTimer) {clearTimeout(deferredUpdateTimer);deferredUpdateTimer=null}
  if(!deferredUpdateState) return
  const remaining=Math.max(1000,deferredUpdateState.nextRemindAt-Date.now())
  deferredUpdateTimer=setTimeout(triggerDeferredUpdateReminder,remaining)
}
function deferUpdateReminder(key,data) {
  if(!key||!data?.available) return
  const count=(deferredUpdateState?.key===key?deferredUpdateState.count:0)+1
  const waitMs=UPDATE_REMIND_BACKOFF_MS[Math.min(count-1,UPDATE_REMIND_BACKOFF_MS.length-1)]
  deferredUpdateState={key,data,count,skippedAt:Date.now(),nextRemindAt:Date.now()+waitMs}
  scheduleDeferredUpdateTimer()
}
function splitUpdateNotes(rawNotes) {
  const lines=String(rawNotes||'').replace(/\r\n/g,'\n').split('\n').map(s=>s.trim()).filter(Boolean)
  let thanks='感谢各位小伙伴的反馈和建议！'
  const rest=[]
  for(const line of lines) {
    if(rest.length===0&&/^感谢.*反馈/.test(line)) {thanks=line;continue}
    rest.push(line)
  }
  return {thanks,body:rest.join('\n')}
}
function openUpdateModal(r,{isStartup=false,manual=false}={}) {
  if(!r?.available) return
  const key=updateKeyOf(r)
  // Hot incremental updates & shell notices always allow temporary skip; only incompatible full-installer updates with mandatory:true block.
  const isMandatory=r.mode==='full'&&r.mandatory===true
  if(!isMandatory&&!manual&&shouldSuppressAutoUpdateModal(r,{isStartup})) return
  if(dialog.open&&activeUpdateModalKey===key) return
  if(!isMandatory&&!manual&&dialog.open) {
    if(activeUpdateModalKey!==key) queuedUpdateModal=r
    return
  }
  if(deferredUpdateTimer) {clearTimeout(deferredUpdateTimer);deferredUpdateTimer=null}
  const isHot=r.mode==='hot'&&r.canHotUpdate
  const isShell=r.mode==='shell'
  const {thanks,body}=splitUpdateNotes(r.notes)
  const verPill=isHot
    ? (r.size?`增量更新 · ${(r.size/1024/1024).toFixed(1)} MB`:'秒级增量更新')
    : (isMandatory
      ? '强制更新 · 完整安装包'
      : (isShell?'新完整安装包':'重要版本更新'))
  const fromVer=isShell?(r.shellVersion||r.currentVersion):r.currentVersion
  const head=el('div','updateModalHead',
    el('span','updateVerBadge',`v${fromVer} → v${r.latestVersion}`),
    el('span','updateTypePill'+(isMandatory?' isMandatory':''),verPill)
  )
  const thanksCard=el('div','updateThanksCard',thanks)
  const items=[head,thanksCard]
  if(body) {
    const noteLines=body.split(/[；;\n]+/).map(s=>s.trim()).filter(Boolean)
    if(noteLines.length>1) {
      const ul=el('ul','updateNotesList')
      for(const line of noteLines) ul.append(el('li','',line))
      items.push(ul)
    } else {
      items.push(el('p','updateNotesText',body))
    }
  }
  const subHint=isHot
    ? '支持秒级增量更新，无需重新下载完整安装包（个人资料与笔记完整保留）；可先点「稍后更新」跳过，稍后及下次打开时将再次提醒。'
    : (isMandatory
      ? '当前安装包版本较旧，请前往官网下载最新版覆盖安装后继续使用（原有课程资料、笔记与密钥完整保留）。'
      : (r.reason||'新版完整安装包已上线，请前往官网下载覆盖安装（个人课程数据与笔记保留不动）。'))
  items.push(el('p','updateSubHint',subHint))
  const progressLine=el('div','updateModalStatus','')
  progressLine.hidden=true
  items.push(progressLine)
  const fallbackWrap=el('div','updateFallbackRow')
  fallbackWrap.hidden=true
  const fallbackLink=el('a','updateFallbackLink','或手动前往官网下载完整安装包 ↗')
  fallbackLink.href=r.fullDownloadUrl||'https://forklearn.ythqwq.xyz/#download'
  fallbackLink.target='_blank'
  fallbackLink.rel='noopener'
  fallbackWrap.append(fallbackLink)
  items.push(fallbackWrap)

  const title=isHot
    ? `发现新版本 v${r.latestVersion}`
    : (isMandatory?`请升级完整安装包 v${r.latestVersion}`:(isShell?`新完整安装包 v${r.latestVersion} 已发布`:`发现重要更新 v${r.latestVersion}`))
  const okLabel=isHot?'立即更新并重启':(isMandatory?'前往官网下载最新版':'前往官网下载')
  const wrap=el('div','updateModalCard',...items)
  let updateSeq=''
  mandatoryUpdateActive=isMandatory
  activeUpdateModalData=isMandatory?r:null
  activeUpdateModalKey=key
  activeUpdateModalRecord=r
  activeUpdateApplied=false
  modal(title,[wrap],okLabel,()=>{
    if(!isHot) {
      window.open(r.fullDownloadUrl||'https://forklearn.ythqwq.xyz/#download','_blank','noopener')
      if(!isMandatory) {
        return true
      }
      progressLine.hidden=false
      progressLine.className='updateModalStatus'
      progressLine.textContent=`已在浏览器打开官网下载页，请下载并覆盖安装 v${r.latestVersion} 后重新打开 ForkLearn。`
      return false
    }
    const okBtn=$('#ok'), cancelBtn=$('dialog footer [data-act="cancel"]')
    if(okBtn) {okBtn.disabled=true;okBtn.textContent='正在下载更新…'}
    if(cancelBtn&&!isMandatory) cancelBtn.disabled=true
    fallbackWrap.hidden=true
    progressLine.hidden=false
    progressLine.className='updateModalStatus'
    progressLine.textContent=`正在下载并校验 v${r.latestVersion} 增量补丁…`
    api('update/apply','api',JSON.stringify({restart:true})).then(done=>{
      if(!dialog.open||dialog.dataset.seq!==updateSeq) return
      activeUpdateApplied=true
      deferredUpdateState=null
      progressLine.textContent=done.restarting
        ? `v${done.version} 已就绪，正在重启生效…`
        : (isMandatory?`v${done.version} 已安装，请重启应用生效。`:`v${done.version} 已安装，下次重启生效。`)
      if(!done.restarting) {
        if(isMandatory) {
          if(okBtn) {okBtn.disabled=true;okBtn.textContent='已安装，请重启生效'}
        } else {
          if(cancelBtn) {cancelBtn.disabled=false;cancelBtn.textContent='关闭'}
          if(okBtn) okBtn.hidden=true
        }
      }
    }).catch(err=>{
      if(!dialog.open||dialog.dataset.seq!==updateSeq) return
      progressLine.className='updateModalStatus isError'
      progressLine.textContent=err?.message||'增量更新失败，请点击重试或前往官网下载。'
      fallbackWrap.hidden=false
      if(okBtn) {okBtn.disabled=false;okBtn.textContent='重试更新'}
      if(cancelBtn&&!isMandatory) cancelBtn.disabled=false
    })
    return false
  },false,{mandatory:isMandatory,allowDuringMandatoryUpdate:true})
  updateSeq=dialog.dataset.seq
  if(!isMandatory) {
    const cancelBtn=$('dialog footer [data-act="cancel"]')
    if(cancelBtn) cancelBtn.textContent='稍后更新'
  }
}
async function runAutoUpdateCheck({isStartup=false,isReminder=false}={}) {
  if(local||autoUpdateInFlight) return false
  autoUpdateInFlight=true
  lastAutoUpdateCheckAt=Date.now()
  try {
    const r=await api('update/check','api',isStartup?'{}':JSON.stringify({force:true}))
    if(startupRetryTimer) {clearTimeout(startupRetryTimer);startupRetryTimer=null}
    startupRetryAttempt=0
    if(r?.available) openUpdateModal(r,{isStartup})
    else if(deferredUpdateState) {
      deferredUpdateState=null
      if(deferredUpdateTimer) {clearTimeout(deferredUpdateTimer);deferredUpdateTimer=null}
    }
    return true
  } catch {
    if(isStartup) {
      const delays=[4000,12000,30000]
      if(startupRetryAttempt<delays.length&&!startupRetryTimer) {
        const wait=delays[startupRetryAttempt++]
        startupRetryTimer=setTimeout(()=>{
          startupRetryTimer=null
          runAutoUpdateCheck({isStartup:true})
        },wait)
      }
    }
    return false
  } finally {
    autoUpdateInFlight=false
    if(isReminder&&deferredUpdateState&&!dialog.open&&Date.now()<deferredUpdateState.nextRemindAt) {
      scheduleDeferredUpdateTimer()
    }
  }
}
function startAutoUpdatePoller() {
  if(local||autoUpdateStarted) return
  autoUpdateStarted=true
  api('update/status','api','{}').then(st=>{
    if(!st?.autoCheck) return
    // Always prompt immediately on every app launch (0ms, reusing backend parallel prefetch).
    runAutoUpdateCheck({isStartup:true})
    // Slower periodic background check (~60 min + 0–3 min jitter) while visible.
    const scheduleNext=()=>{
      const delay=UPDATE_POLL_INTERVAL_MS+Math.floor(Math.random()*180000)
      setTimeout(()=>{
        if(document.visibilityState==='visible') runAutoUpdateCheck()
        scheduleNext()
      },delay)
    }
    scheduleNext()
    document.addEventListener('visibilitychange',()=>{
      if(document.visibilityState!=='visible') return
      if(deferredUpdateState&&Date.now()>=deferredUpdateState.nextRemindAt) {
        triggerDeferredUpdateReminder()
        return
      }
      if(Date.now()-lastAutoUpdateCheckAt>UPDATE_FOCUS_MIN_GAP_MS) {
        runAutoUpdateCheck()
      }
    })
    window.addEventListener('online',()=>{runAutoUpdateCheck()})
  }).catch(()=>{})
}

function highlightTokensFrag(text,tokens) {
  const str=String(text||'')
  const frag=document.createDocumentFragment()
  if(!str||!tokens?.length) {frag.append(str);return frag}
  const cleanTokens=[...new Set(tokens.filter(Boolean))].sort((a,b)=>b.length-a.length)
  if(!cleanTokens.length) {frag.append(str);return frag}
  const esc=cleanTokens.map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')
  const re=new RegExp('('+esc+')','ig')
  let last=0
  for(const m of str.matchAll(re)) {
    if(m.index>last) frag.append(str.slice(last,m.index))
    frag.append(el('mark','searchMark',m[0]))
    last=m.index+m[0].length
  }
  if(last<str.length) frag.append(str.slice(last))
  return frag
}

function tree() {
  if(openPop?.pop.classList.contains('archiveMenu')) closePopover()
  const searchEl=$('#search')
  const term=(searchEl?.value||'').trim()
  if(searchEl) {
    searchEl.placeholder=topicTab?'搜索章节、课件、问答与习题':'搜索会话、分支、标签与结论'
    const clr=$('#clearSearch'), kbd=$('#searchKbd')
    if(clr) clr.hidden=!searchEl.value.length
    if(kbd) kbd.hidden=searchEl.value.length>0
  }
  const list=$('#tree')
  const pos=list.scrollTop
  list.replaceChildren()
  const visible=nodes.filter(n=>!!chain(n)[0]?.study===topicTab)
  $('#chats').classList.toggle('on',!topicTab)
  $('#topics').classList.toggle('on',topicTab)
  $('[data-act=new]').lastChild.textContent=topicTab?'新建学习主题':'新建会话'
  const histBtn=$('[data-act=history]')
  if(histBtn&&!local) {
    histBtn.hidden=topicTab
    if(!topicTab) histBtn.lastChild.textContent='从本地会话导入'
  }
  $('.treeTitle').firstChild.textContent=topicTab?'学习主题 ':'会话树 '
  const groups=new Map()
  for(const n of visible) {
    if(!groups.has(n.parent)) groups.set(n.parent,[])
    groups.get(n.parent).push(n)
  }
  const rootsAll=(groups.get(null)||[]).filter(n=>!n.archived)
  $('#count').textContent=rootsAll.length||''
  function add(n,parent,hitInfo=null,secMeta=null) {
    const isGlobalPrac=p=>p==='__course__'||p==='__exam_bank__'
    const kids=(groups.get(n.id)||[]).filter(c=>!(topicTab&&c.grade)&&!(topicTab&&c.practice&&!isGlobalPrac(c.practice)))
    const outlineReady=!n.study||!Study.isOutlineReady||Study.isOutlineReady(n)
    const secs=(!term&&!hitInfo&&topicTab&&n.study&&outlineReady)?(n.study.sections||[]):[]
    const hasSub=kids.length>0||secs.length>0
    // A topic lists its chapter/practice nodes in outline order; a chapter lists its sub-questions cleanly.
    if(n.study) {
      const order=new Map(n.study.sections.map((c,i)=>[c.id,i]))
      const rank=x=>x.practice==='__course__'?-10:x.practice==='__exam_bank__'?-9:x.chapter?(order.get(x.chapter)??1e6)*2:x.practice?(order.get(x.practice)??1e6)*2+1:2e6
      kids.sort((a,b)=>rank(a)-rank(b))
    }
    const liveKidsAll=kids.filter(c=>!c.archived)
    const isUntaughtChapter=!!(secMeta&&!secMeta.taught&&!pending.has(n))
    const topicRootForSec=secMeta?chain(n)[0]:null
    const row=el('div','row'+(!n.parent?' root':'')+(n===active()?' current':'')+(n.pinned?' pinnedRow':'')+(hitInfo?' hasSnippet':'')+(isUntaughtChapter?' untaughtRow':'')+(secMeta&&Study.isJustMoved?.('sec:'+secMeta.sec.id)?' justMovedRow':''))
    const fold=button(closed.has(n.id)?'next':'down','',()=>{
      if(!closed.delete(n.id)) closed.add(n.id)
      tree()
    },'fold','展开或收起')
    // Top-level root keeps its left chevron; all child rows sit flush against ├── and expand only 1 level on demand!
    if(!term&&!n.parent) row.append(hasSub?fold:el('i','fold'))
    const rowIcon=!n.parent?(n.pinned?'pin':'book'):n.done?'check':n.practice?'spark':n.chapter?'book':null
    const secCode=secMeta?(secMeta.code||(Study.sectionCode?Study.sectionCode(topicRootForSec,secMeta.sec):'§'+(secMeta.idx+1))):''
    const cleanSecTitle=(raw)=>Study.cleanSectionTitle?Study.cleanSectionTitle(raw,secCode):String(raw||'')
    const rowTitle=(topicTab&&n.practice==='__course__')?'综合模拟卷':(topicTab&&n.practice==='__exam_bank__')?'历年真题汇总':secMeta?cleanSecTitle(secMeta.sec.title||n.title):n.title
    const b=button(rowIcon,rowTitle,()=>{
      if(n===active()&&hasSub){if(!closed.delete(n.id))closed.add(n.id);tree();return}
      if(!secMeta&&hasSub) closed.delete(n.id)
      if(secMeta) Study.viewSection(topicRootForSec,secMeta.sec.id)
      else openNode(n)
    },'open',secMeta?(secCode+' '+secMeta.sec.title+(isUntaughtChapter?'（尚未生成讲解）':'')+'（可拖动排序或右键移动）'):rowTitle)
    if(secMeta&&topicRootForSec) {
      row.dataset.topicId=topicRootForSec.id
      row.dataset.dragKind='section'
      row.dataset.secId=secMeta.sec.id
      row.dataset.groupKey=secMeta.groupKey||'all'
      row.dataset.dragTitle=cleanSecTitle(secMeta.sec.title||n.title)
      row.dataset.dragCode=secCode
      row.oncontextmenu=e=>{
        e.preventDefault();e.stopPropagation()
        Study.openSectionMenu?.({x:e.clientX,y:e.clientY},topicRootForSec,secMeta.sec)
      }
      const labelEl=b.querySelector('.ellipsis')
      if(labelEl) b.insertBefore(el('span','secIdx',secCode),labelEl)
      if(secMeta.sec.important) b.append(el('em','secStarDot','★'))
    }
    if(!n.parent&&n.pinned) b.firstChild.classList.add('pinIcon')
    if(!term&&n.parent&&liveKidsAll.length>0&&closed.has(n.id)) {
      b.append(el('em','subFoldMark','▸ '+liveKidsAll.length))
    }
    if(secMeta&&topicRootForSec) {
      const mBtn=button('more','',e=>{e.stopPropagation();Study.openSectionMenu?.(mBtn,topicRootForSec,secMeta.sec)},'rowAct secMenuAct','移动或编辑此节')
      row.append(b,mBtn,archiveButton(n,'rowAct'))
    } else {
      row.append(b,archiveButton(n,'rowAct'))
    }
    if(term&&shelvedIn(n)) row.classList.add('shelved')
    if(pending.has(n)) {
      const isQueued=activity.get(n)?.phase==='queued'
      b.append(el('em','rowLabel '+(isQueued?'tagQueued':'tagBusy'),isQueued?'排队中':'生成中'))
    }
    else if(!topicTab&&n.label) b.append(el('em','rowLabel',n.label))
    if(n.done&&b.firstChild) b.firstChild.classList.add('done')
    else if(n.parent&&!rowIcon) b.prepend(el('i','orb'))
    if(hitInfo) {
      b.onclick=()=>{openNode(n);if(hitInfo.mid) locate(hitInfo.mid,null,term.toLowerCase().split(/\s+/).filter(Boolean))}
      const wrap=el('div','hitWrap')
      const snip=el('div','searchHit')
      snip.append(el('em','hitKind',hitInfo.kind),el('span','',hitInfo.snippet))
      snip.onclick=b.onclick
      wrap.append(row,snip)
      parent.append(wrap)
      return
    }
    parent.append(row)
    if(!term && hasSub&&!closed.has(n.id)) {
      const sub=el('div','children')
      parent.append(sub)
      const shelf=kids.filter(c=>c.archived)
      const liveKids=kids.filter(c=>!shelf.includes(c))
      if(secs.length) {
        const rendered=new Set()
        const renderSecEntry=(sec,idx,host,codeOverride='',groupKey='all')=>{
          const code=codeOverride||(Study.sectionCode?Study.sectionCode(n,sec):'§'+(idx+1))
          const ch=liveKids.find(c=>c.chapter===sec.id)
          if(ch) {
            rendered.add(ch.id)
            const taught=ch.messages.some(m=>m.role==='assistant'&&['teach','teachPart','teachPage'].includes(m.task))
            add(ch,host,null,{sec,idx,code,taught,groupKey})
          } else {
            const vDone=!!Study.isSectionChecked?.(n,sec)
            const vRow=el('div','row untaughtRow'+(Study.isJustMoved?.('sec:'+sec.id)?' justMovedRow':''))
            const disp=Study.cleanSectionTitle?Study.cleanSectionTitle(sec.title||'',code):String(sec.title||'')
            vRow.dataset.topicId=n.id
            vRow.dataset.dragKind='section'
            vRow.dataset.secId=sec.id
            vRow.dataset.groupKey=groupKey
            vRow.dataset.dragTitle=disp
            vRow.dataset.dragCode=code
            vRow.oncontextmenu=e=>{
              e.preventDefault();e.stopPropagation()
              Study.openSectionMenu?.({x:e.clientX,y:e.clientY},n,sec)
            }
            const vb=button(vDone?'check':'book',disp,()=>Study.viewSection(n,sec.id),'open',code+' '+sec.title+'（可拖动排序或右键移动）')
            if(vDone&&vb.firstChild) vb.firstChild.classList.add('done')
            const labelEl=vb.querySelector('.ellipsis')
            if(labelEl) vb.insertBefore(el('span','secIdx',code),labelEl)
            if(sec.important) vb.append(el('em','secStarDot','★'))
            const vm=button('more','',e=>{e.stopPropagation();Study.openSectionMenu?.(vm,n,sec)},'rowAct secMenuAct','移动或编辑此节')
            vRow.append(vb,vm)
            host.append(vRow)
          }
        }
        const gi=Study.groupChapters?Study.groupChapters(n):{grouped:false,groups:[]}
        if(gi.grouped) {
          const actSec=center&&active()&&chain(active())[0]===n?Study.nodeSection(n,active(),nodes):null
          if(!initializedGroupRoots.has(n.id)) {
            initializedGroupRoots.add(n.id)
            // Expand ONLY the immediate next level (the chapter groups) by default; collapse all sub-section lists unless user is inside one!
            const openIdx=actSec?gi.groups.findIndex(g=>g.items.some(it=>it.sec.id===actSec.id)):-1
            gi.groups.forEach((g,giIdx)=>{
              if(giIdx!==openIdx) closedGroups.add(n.id+'::'+g.key)
            })
          }
          for(const grp of gi.groups) {
            const gKey=n.id+'::'+grp.key
            const isClosed=closedGroups.has(gKey)
            const hasCurInGrp=!!(actSec&&grp.items.some(it=>it.sec.id===actSec.id))
            const taughtInGrp=grp.items.filter(({sec})=>{
              const ch=liveKids.find(c=>c.chapter===sec.id)
              return ch?.messages?.some(m=>m.role==='assistant'&&['teach','teachPart','teachPage'].includes(m.task))
            }).length
            const gRow=el('div','row chapGroupRow'+(hasCurInGrp&&isClosed?' hasActiveSec':'')+(Study.isJustMoved?.('grp:'+grp.key)?' justMovedRow':''))
            gRow.dataset.topicId=n.id
            gRow.dataset.dragKind='group'
            gRow.dataset.groupKey=grp.key
            gRow.dataset.groupClosed=isClosed?'1':'0'
            gRow.dataset.dragTitle=grp.title
            gRow.dataset.dragCode='章'
            gRow.oncontextmenu=e=>{
              e.preventDefault();e.stopPropagation()
              Study.openChapterMenu?.({x:e.clientX,y:e.clientY},n,grp,{surface:'sidebar'})
            }
            const gb=button('book',grp.title,()=>{
              if(isClosed) {
                closedGroups.delete(gKey)
                if(!hasCurInGrp&&grp.items[0]) Study.viewSection(n,grp.items[0].sec.id)
                else tree()
              } else {
                closedGroups.add(gKey)
                tree()
              }
            },'open',grp.title+'（共 '+grp.items.length+' 节；可拖动调整章序或右键移动）')
            gb.append(el('em','chapGroupMeta',(isClosed?'▸ ':'▾ ')+(taughtInGrp?taughtInGrp+'/'+grp.items.length:grp.items.length+' 节')))
            const gm=button('more','',e=>{e.stopPropagation();Study.openChapterMenu?.(gm,n,grp,{surface:'sidebar'})},'rowAct secMenuAct','移动或重命名此大章')
            gRow.append(gb,gm)
            sub.append(gRow)
            if(!isClosed) {
              const gSub=el('div','children chapGroupChildren')
              sub.append(gSub)
              for(const {sec,idx,code} of grp.items) renderSecEntry(sec,idx,gSub,code,grp.key)
            } else {
              for(const {sec} of grp.items) {
                const ch=liveKids.find(c=>c.chapter===sec.id)
                if(ch) rendered.add(ch.id)
              }
            }
          }
        } else {
          const flatItems=gi.groups?.[0]?.items
          if(flatItems?.length) for(const {sec,idx,code} of flatItems) renderSecEntry(sec,idx,sub,code,'all')
          else secs.forEach((sec,idx)=>renderSecEntry(sec,idx,sub,'','all'))
        }
        liveKids.filter(c=>!rendered.has(c.id)).forEach(c=>add(c,sub))
      } else {
        liveKids.forEach(c=>add(c,sub))
      }
      // Archived branches fold into one entry under their parent.
      if(shelf.length) {
        const open=openShelves.has(n.id)
        sub.append(button(open?'down':'next','已归档分支 · '+shelf.length,()=>{if(!openShelves.delete(n.id)) openShelves.add(n.id);tree()},'archiveToggle branchShelf'))
        if(open) {const box=el('div','archivedList');sub.append(box);shelf.forEach(c=>add(c,box))}
      }
    }
  }
  if(term) {
    const tokens=term.toLowerCase().split(/\s+/).filter(Boolean)
    if(topicTab&&Study.searchTopics) {
      const topicGroups=Study.searchTopics(term,48)
      for(const grp of topicGroups) {
        if(topicGroups.length>1||rootsAll.length>1) {
          const gh=el('div','searchGroupHead')
          gh.append(icon('book',13),el('span','ellipsis',grp.root.title),el('em','',String(grp.totalHits)))
          list.append(gh)
        }
        for(const it of grp.items) {
          const card=el('button','row searchResultRow')
          card.type='button'
          const top=el('div','searchResTop')
          const ttl=el('span','searchResTitle')
          ttl.append(highlightTokensFrag(it.title,tokens))
          top.append(el('em','hitKind',it.kind),ttl)
          if(it.sub) top.append(el('span','searchResSub',it.sub))
          card.append(top)
          if(it.snippet) {
            const sn=el('div','searchResSnip')
            sn.append(highlightTokensFrag(it.snippet,tokens))
            card.append(sn)
          }
          card.onclick=it.run
          list.append(card)
        }
      }
    } else {
      const hits=F.searchTree(nodes,term,{study:topicTab,includeArchived:true,limit:50})
      const byRoot=new Map()
      for(const h of hits) {
        if(!byRoot.has(h.root)) byRoot.set(h.root,[])
        byRoot.get(h.root).push(h)
      }
      for(const [rNode,rHits] of byRoot) {
        if(byRoot.size>1||rootsAll.length>1) {
          const gh=el('div','searchGroupHead')
          gh.append(icon('book',13),el('span','ellipsis',rNode.title),el('em','',String(rHits.length)))
          list.append(gh)
        }
        for(const h of rHits) {
          const card=el('button','row searchResultRow'+(shelvedIn(h.node)?' shelved':''))
          card.type='button'
          const top=el('div','searchResTop')
          const ttl=el('span','searchResTitle')
          ttl.append(highlightTokensFrag(h.node.title,tokens))
          top.append(el('em','hitKind',h.kind),ttl)
          card.append(top)
          if(h.snippet) {
            const sn=el('div','searchResSnip')
            sn.append(highlightTokensFrag(h.snippet,tokens))
            card.append(sn)
          }
          card.onclick=()=>{openNode(h.node);if(h.mid) locate(h.mid,null,tokens)}
          list.append(card)
        }
      }
    }
  } else {
    const roots=groups.get(null)||[], shelved=roots.filter(n=>n.archived)
    const activeRoots=roots.filter(n=>!n.archived)
    // Only show a clean Pinned toggle on the Chat tab when pinned conversations exist.
    if(!topicTab && activeRoots.some(r=>r.pinned)) {
      const pinN=activeRoots.filter(r=>r.pinned).length
      const bar=el('div','sideFilters')
      for(const [k,label] of [['all','全部'],['pinned','置顶 '+pinN]]) {
        bar.append(button(null,label,()=>{sideFilter=k;tree()},'sfBtn'+(sideFilter===k?' on':'')))
      }
      list.append(bar)
    }
    let shownRoots=activeRoots.slice().sort((a,b)=>(b.pinned?1:0)-(a.pinned?1:0))
    if(!topicTab && sideFilter==='pinned') shownRoots=shownRoots.filter(r=>r.pinned)
    shownRoots.forEach(n=>add(n,list))
    if(shelved.length) {
      list.append(button(showArchived?'down':'next','已归档 · '+shelved.length,()=>{showArchived=!showArchived;tree()},'archiveToggle'))
      if(showArchived) {const box=el('div','archivedList');list.append(box);shelved.forEach(n=>add(n,box))}
    }
  }
  if(!list.querySelector('.row')) list.append(el('p','small',term?'没有找到匹配的内容':sideFilter!=='all'&&!topicTab?'当前筛选下暂无会话':topicTab?'还没有学习主题，点击上方新建':'还没有会话，点「新建会话」开始'))
  list.scrollTop=pos
}
let locatedAskId=null
function openNode(n,focus=false) {
  if(typeof closePopover==='function') closePopover()
  locatedAskId=null
  topicTab=!!chain(n)[0]?.study
  document.body.classList.remove('showNav')
  chain(n).slice(0,-1).forEach(p=>{closed.delete(p.id);if(p.archived&&p.parent) openShelves.add(p.parent)})
  if(!n.parent&&n.study) closed.delete(n.id)
  if(n.archived&&n.parent) openShelves.add(n.parent)
  draft=null
  // In Study Topic mode (where the left pane is already the material reader), open follow-ups directly in the main right pane
  // so single-node 目录 & 书签 and the left material page update cleanly to that follow-up node.
  const useMainPane=focus||topicTab
  side=n.parent&&!useMainPane&&n.anchor?n:null
  center=side?find(n.parent):n
  if(topicTab) {
    const root=chain(n)[0]
    Study.syncToNode(root,n)
    const sec=n!==root?Study.nodeSection(root,n,nodes):null
    if(sec&&Study.groupChapters) {
      const gi=Study.groupChapters(root)
      if(gi.grouped) {
        const hitG=gi.groups.find(g=>g.items.some(it=>it.sec.id===sec.id))
        if(hitG) closedGroups.delete(root.id+'::'+hitG.key)
      }
    }
  }
  if(view==='map') mapSel=lastKey(n)
  render()
  if(side) locate(side.anchor.mid,side.id)
  $('#tree .current')?.scrollIntoView({block:'nearest'})
  save()
}
function clearTempSearchHighlights(scope=document) {
  for(const mk of scope.querySelectorAll('mark.tempSearchHit')) {
    const p=mk.parentNode
    if(!p) continue
    mk.replaceWith(document.createTextNode(mk.textContent||''))
    p.normalize()
  }
}
document.addEventListener('pointerdown',e=>{
  if(!e.target.closest?.('.searchResultRow,.paletteItem')) clearTempSearchHighlights()
},true)

function highlightSearchInElement(rootEl,tokens) {
  if(!rootEl||!Array.isArray(tokens)||!tokens.length) return null
  const cleanTokens=[...new Set(tokens.map(t=>String(t||'').trim()).filter(Boolean))].sort((a,b)=>b.length-a.length)
  if(!cleanTokens.length) return null
  const blockTags=new Set(['P','LI','H1','H2','H3','H4','H5','H6','DIV','TR','TD','TH','PRE','BLOCKQUOTE','ARTICLE','SECTION','SUMMARY'])
  const blockAncestor=nd=>{
    let cur=nd.parentElement
    while(cur&&cur!==rootEl) {
      if(blockTags.has(cur.tagName)) return cur
      cur=cur.parentElement
    }
    return rootEl
  }
  const walker=document.createTreeWalker(rootEl,NodeFilter.SHOW_TEXT,{
    acceptNode:nd=>nd.parentElement?.closest('.codeBar,.katex-mathml,script,style')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT
  })
  const segs=[]
  let full='',prevBlock=null
  while(walker.nextNode()) {
    const nd=walker.currentNode,str=nd.data||''
    if(!str) continue
    const blk=blockAncestor(nd)
    if(prevBlock&&blk!==prevBlock) full+='\n'
    prevBlock=blk
    segs.push({node:nd,start:full.length,end:full.length+str.length})
    full+=str
  }
  if(!full) return null
  const pat=cleanTokens.map(tk=>[...tk].map(ch=>ch.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join(tk.length>=2?'[ \\t\\u00a0]*':'')).join('|')
  const re=new RegExp(pat,'ig')
  const spans=[]
  for(const m of full.matchAll(re)) {
    if(!m[0]) continue
    spans.push([m.index,m.index+m[0].length])
    if(spans.length>=48) break
  }
  if(!spans.length) return null
  const created=[]
  for(let si=segs.length-1;si>=0;si--) {
    const seg=segs[si]
    const hits=[]
    for(const [ms,me] of spans) {
      const hs=Math.max(seg.start,ms),he=Math.min(seg.end,me)
      if(he>hs) hits.push([hs-seg.start,he-seg.start])
    }
    if(!hits.length) continue
    const txt=seg.node.data
    const frag=document.createDocumentFragment()
    let cur=0
    for(const [hs,he] of hits) {
      if(hs>cur) frag.append(document.createTextNode(txt.slice(cur,hs)))
      const mk=el('mark','searchMark tempSearchHit',txt.slice(hs,he))
      created.push({mk,pos:seg.start+hs})
      frag.append(mk)
      cur=he
    }
    if(cur<txt.length) frag.append(document.createTextNode(txt.slice(cur)))
    seg.node.replaceWith(frag)
  }
  if(!created.length) return null
  created.sort((a,b)=>a.pos-b.pos)
  return created[0].mk
}

function scrollTargetIntoPane(target) {
  if(!target) return
  const scroller=target.closest('.scroll')
  if(scroller) {
    const tr=target.getBoundingClientRect(),sr=scroller.getBoundingClientRect()
    const anchorH=Math.min(tr.height||24,48)
    const nextTop=Math.max(0,Math.round(scroller.scrollTop+(tr.top+anchorH/2)-(sr.top+sr.height/2)))
    scroller.scrollTo({top:nextTop,behavior:'smooth'})
    if(scroller.dataset.node) positions.set(scroller.dataset.node,nextTop)
  } else {
    target.scrollIntoView({block:'center',behavior:'smooth'})
  }
}

function locate(mid,branchId=null,searchTokens=null) {
  if(center&&chain(active())[0]?.study) Study.suppressScrollSync?.(chain(active())[0],650)
  clearTempSearchHighlights()
  const body=document.getElementById(mid)
  if(!body) return
  const excerpt=body.closest('.studyExcerpt')
  if(excerpt) excerpt.open=true
  const prevDet=body.closest('details.prevLecture')
  if(prevDet) prevDet.open=true
  const branchMark=branchId?Array.from(body.querySelectorAll('mark')).find(m=>(m.dataset.refs||'').split(' ').includes(branchId)):null
  const hitMark=searchTokens?.length?highlightSearchInElement(branchMark||body,searchTokens):null
  const target=hitMark||branchMark||body
  scrollTargetIntoPane(target)
  target.animate([{backgroundColor:'#ffe27a'},{backgroundColor:hitMark?'#ffea9f':'transparent'}],1200)
}

function locateQuizCard(qid,searchTokens=null) {
  if(center&&chain(active())[0]?.study) Study.suppressScrollSync?.(chain(active())[0],650)
  clearTempSearchHighlights()
  if(!qid) return
  const escId=typeof CSS!=='undefined'&&CSS.escape?CSS.escape(String(qid)):String(qid).replace(/"/g,'\\"')
  const card=document.querySelector(`.pane:not(.side) .quizCard[data-qid="${escId}"]`)
  if(!card) return
  const hitMark=searchTokens?.length?highlightSearchInElement(card,searchTokens):null
  scrollTargetIntoPane(hitMark||card)
  card.animate([{boxShadow:'0 0 0 3px #f0b42980',backgroundColor:'#fffdf0'},{boxShadow:'0 1px 3px #10281e0a',backgroundColor:'white'}],1300)
}
function back(n) {
  const parent=find(n.parent)
  openNode(parent,true)
  if(n.anchor) locate(n.anchor.mid,n.id)
}
function cancelBranchMark(bNode) {
  if(!bNode?.parent) return
  const removed=F.subtree(nodes,bNode)
  if([...removed].some(t=>pending.has(t))) return notice('该追问正在回答中，请先停止后再取消标记')
  const msgCount=[...removed].reduce((sum,t)=>sum+(t.messages?.length||0),0)
  const subCount=removed.size-1
  const performDelete=()=>{
    const snapshots=nodes.map((t,idx)=>({t,idx})).filter(x=>removed.has(x.t))
    const parent=find(bNode.parent)
    nodes=nodes.filter(t=>!removed.has(t))
    if(side&&removed.has(side)) side=null
    if(center&&removed.has(center)) {center=parent||nodes[0]||null;side=null}
    save();render()
    notice('已取消并删除该处追问',()=>{
      for(const {t,idx} of snapshots) nodes.splice(Math.min(idx,nodes.length),0,t)
      save();render()
    })
  }
  modal('确认取消这处追问标记？',[
    el('p','','取消标记将一并删除追问「'+F.cut(bNode.title,34)+'」'+(subCount?'及其下 '+subCount+' 个子追问':'')+'（共 '+msgCount+' 条对话记录）。'),
    ...(bNode.anchor?.quote?[el('div','quote',F.cut(bNode.anchor.quote,140))]:[])
  ],'确认删除追问',performDelete,true)
}
function removeChatHighlight(n,hl) {
  if(!n?.highlights) return
  const idx=n.highlights.indexOf(hl)
  if(idx<0) return
  n.highlights.splice(idx,1)
  save();render()
  notice('已取消重点标记',()=>{n.highlights.splice(Math.min(idx,n.highlights.length),0,hl);save();render()})
}
function toggleChatHighlight(n,a) {
  n.highlights??=[]
  const dup=n.highlights.find(h=>h.mid===a.mid&&h.start===a.start&&h.end===a.end)
  if(dup) return removeChatHighlight(n,dup)
  const item={id:F.message('user','x').id,...a}
  n.highlights.push(item)
  save();render()
  notice('已标为重点（再次点击标记可取消）',()=>removeChatHighlight(n,item))
}
// Single-node bookmarks: strictly scoped to `curNode` in fixed document/page order (never reshuffles on click!).
function collectBookmarks(root,curNode) {
  if(!root||!curNode) return {keyPoints:[],pendingQ:[],askedQ:[],total:0}
  const msgIdx=new Map((curNode.messages||[]).map((m,i)=>[m.id,i]))
  const keyPoints=[]
  if(root.study) {
    // 1. If viewing a chapter node directly, include fixed-order material bookmarks (starred pages / slide highlights) of this chapter
    if(curNode.chapter&&Study.chapterMaterialBookmarks) {
      for(const it of Study.chapterMaterialBookmarks(root,curNode.chapter)) {
        keyPoints.push({studyNote:it.note,secTitle:it.label})
      }
    }
    // 2. Text highlights made on `curNode`'s own messages, strictly ordered by (messageIndex, charStart)
    const msgNotes=(root.study.notes||[])
      .filter(nt=>nt.ref?.mid&&((nt.ref.node&&nt.ref.node===curNode.id)||(!nt.ref.node&&msgIdx.has(nt.ref.mid)))&&msgIdx.has(nt.ref.mid))
      .slice()
      .sort((a,b)=>(msgIdx.get(a.ref.mid)-msgIdx.get(b.ref.mid))||((a.ref.start??0)-(b.ref.start??0)))
    for(const nt of msgNotes) keyPoints.push({studyNote:nt,secTitle:curNode.title})
  } else {
    const hls=(curNode.highlights||[])
      .filter(hl=>msgIdx.has(hl.mid))
      .slice()
      .sort((a,b)=>(msgIdx.get(a.mid)-msgIdx.get(b.mid))||((a.start??0)-(b.start??0)))
    for(const hl of hls) keyPoints.push({chatNode:curNode,chatHl:hl})
  }
  const pendingQ=(curNode.unclear||[])
    .filter(u=>msgIdx.has(u.mid))
    .slice()
    .sort((a,b)=>(msgIdx.get(a.mid)-msgIdx.get(b.mid))||((a.start??0)-(b.start??0)))
    .map(u=>({node:curNode,unclear:u}))
  const askedQ=subQuestions(curNode)
    .slice()
    .sort((a,b)=>{
      const am=a.anchor?.mid?msgIdx.get(a.anchor.mid)??999999:1000000+(a.pageAsk?.i??0)
      const bm=b.anchor?.mid?msgIdx.get(b.anchor.mid)??999999:1000000+(b.pageAsk?.i??0)
      return (am-bm)||((a.anchor?.start??0)-(b.anchor?.start??0))
    })
    .map(t=>({node:t}))
  return {keyPoints,pendingQ,askedQ,total:keyPoints.length+pendingQ.length+askedQ.length}
}
function syncOutlineBtn(root,curNode=active()) {
  const ob=$('#outlineBtn')
  if(!ob) return
  ob.hidden=view==='map'
  ob.classList.toggle('on',outlineOpen&&view!=='map')
  const bm=collectBookmarks(root,curNode)
  const sp=ob.querySelector('span')
  if(sp) sp.textContent=bm.total?'目录 · '+bm.total:'目录'
}
function render() {
  const focused=document.activeElement
  const oldPane=focused?.closest?.('.pane')
  const prior=oldPane && focused.matches('textarea') ? {
    id:oldPane.querySelector('.scroll')?.dataset.node, start:focused.selectionStart,end:focused.selectionEnd,
    engine:oldPane.querySelector('.picker')?.value
  }:null
  $('#highlight').hidden=$('#unclear').hidden=ask.hidden=true
  document.querySelectorAll('.scroll').forEach(e=>positions.set(e.dataset.node,e.scrollTop))
  tree()
  const crumb=$('#crumb'), work=$('#workspace')
  crumb.replaceChildren()
  Study.remember()
  Study.syncGlobalProgress?.()
  for(const b of document.querySelectorAll('header [data-act]:not(#toggle)')) b.hidden=!center
  if(!center) {
    work.replaceChildren()
    if(topicTab) return work.append(Study.welcome())
    if(!local) return work.append(homeView())
    const box=el('div','content')
    box.append(el('h1','','从一段回答开始'),button('plus','导入会话',importDialog,'primary'))
    work.append(box)
    return
  }
  const root=chain(active())[0]
  chain(active()).forEach((n,i)=>{
    if(i) crumb.append(icon('next',14))
    crumb.append(button(i?null:'book',n.title,()=>openNode(n)))
  })
  crumb.scrollLeft=crumb.scrollWidth
  $('[data-act=map]')?.classList.toggle('on',view==='map')
  syncOutlineBtn(root,active())
  if(view==='map') {work.replaceChildren(mapView(root));return}
  const savedDrawerPx=Number(localStorage.getItem('forklearn-drawer-px'))
  if(Number.isFinite(savedDrawerPx)&&savedDrawerPx>=180) work.style.setProperty('--drawer-width',Math.min(420,Math.round(savedDrawerPx))+'px')
  else work.style.removeProperty('--drawer-width')
  const activeDrawerPx=outlineOpen?(Number.isFinite(savedDrawerPx)&&savedDrawerPx>=180?Math.min(420,Math.round(savedDrawerPx)):218):0
  let reusedLearning=false
  let prevLeftScrollTop=null
  if(root.study) {
    // Keep left material reader at a stable pixel width so toggling or dragging right 目录 never rescales PDF canvases!
    const workW=work.clientWidth||Math.max(820,innerWidth-250)
    const rawPx=Number(localStorage.getItem('forklearn-study-px'))
    const legacyPct=Number(localStorage.getItem('forklearn-study-split'))
    const basePx=Number.isFinite(rawPx)&&rawPx>=290
      ?rawPx
      :(Number.isFinite(legacyPct)&&legacyPct>=25?Math.round(workW*(legacyPct/100)):Math.round(Math.min(540,Math.max(360,workW*0.42))))
    const minRight=290+activeDrawerPx
    const appliedPx=Math.round(Math.max(290,Math.min(basePx,Math.max(290,workW-minRight))))
    work.style.setProperty('--study-width',appliedPx+'px')
    const oldLearning=work.querySelector(':scope > .learning')
    const oldResizer=work.querySelector(':scope > .studyResizer')
    // Preserve mounted left PDF/material reader untouched when only the right pane changed — 0px twitch!
    if(oldLearning&&oldResizer&&Study.canReusePanel(root,oldLearning)) {
      reusedLearning=true
      prevLeftScrollTop=oldLearning.querySelector('.studyBody')?.scrollTop??null
      Study.syncNavInPlace(root,oldLearning)
      while(oldResizer.nextSibling) oldResizer.nextSibling.remove()
      work.append(pane(draft?null:active(),!!(side||draft)))
    } else {
      work.replaceChildren()
      const resizer=el('div','colResizer studyResizer')
      resizer.title='拖动调整左右分屏宽度（双击恢复默认）'
      resizer.ondblclick=()=>{
        localStorage.removeItem('forklearn-study-px')
        localStorage.removeItem('forklearn-study-split')
        const w=work.clientWidth||Math.max(820,innerWidth-250)
        work.style.setProperty('--study-width',Math.round(Math.min(540,Math.max(360,w*0.42)))+'px')
      }
      resizer.onpointerdown=e=>{
        e.preventDefault()
        resizer.setPointerCapture(e.pointerId)
        resizer.classList.add('dragging')
        const move=ev=>{
          const rect=work.getBoundingClientRect()
          if(rect.width<400) return
          const dW=outlineOpen?(work.querySelector(':scope > .outlineDrawer')?.offsetWidth||218):0
          const cap=Math.max(290,rect.width-(290+dW))
          const px=Math.round(Math.min(cap,Math.max(290,ev.clientX-rect.left)))
          work.style.setProperty('--study-width',px+'px')
          localStorage.setItem('forklearn-study-px',String(px))
        }
        const stop=()=>{resizer.classList.remove('dragging');resizer.onpointermove=resizer.onpointerup=resizer.onpointercancel=null}
        resizer.onpointermove=move;resizer.onpointerup=stop;resizer.onpointercancel=stop
      }
      work.append(Study.panel(root),resizer,pane(draft?null:active(),!!(side||draft)))
    }
  }
  else {
    work.replaceChildren(pane(center,false))
    if(side||draft) work.append(pane(side,true))
  }
  if(outlineOpen) {
    const dResizer=el('div','colResizer drawerResizer')
    dResizer.title='拖动调整目录栏宽度（双击恢复默认）'
    dResizer.ondblclick=()=>{
      localStorage.removeItem('forklearn-drawer-px')
      work.style.removeProperty('--drawer-width')
    }
    dResizer.onpointerdown=e=>{
      e.preventDefault()
      dResizer.setPointerCapture(e.pointerId)
      dResizer.classList.add('dragging')
      const move=ev=>{
        const rect=work.getBoundingClientRect()
        if(rect.width<420) return
        const leftUsed=root.study?(work.querySelector(':scope > .learning')?.offsetWidth||360):0
        const maxD=Math.min(420,Math.max(180,rect.width-leftUsed-260))
        const px=Math.round(Math.min(maxD,Math.max(180,rect.right-ev.clientX)))
        work.style.setProperty('--drawer-width',px+'px')
        localStorage.setItem('forklearn-drawer-px',String(px))
      }
      const stop=()=>{dResizer.classList.remove('dragging');dResizer.onpointermove=dResizer.onpointerup=dResizer.onpointercancel=null}
      dResizer.onpointermove=move;dResizer.onpointerup=stop;dResizer.onpointercancel=stop
    }
    work.append(dResizer,outlineDrawer(root,active()))
  }
  // Suppress scroll-sync across programmatic scrollTop restoration so async native `scroll` events
  // dispatched on newly mounted `.scroll` containers never yank the left material reader to a wrong slide!
  if(root.study&&view==='read') Study.suppressScrollSync?.(root,reusedLearning?450:320)
  document.querySelectorAll('.scroll').forEach(e=>{
    const savedTop=positions.get(e.dataset.node)||0
    e.scrollTop=savedTop
    if(savedTop>0&&e.scrollTop<savedTop-2) {
      let userMoved=false
      const markUser=()=>{userMoved=true}
      for(const ev of ['wheel','pointerdown','touchstart','keydown']) e.addEventListener(ev,markUser,{passive:true,once:true})
      const restoreLater=()=>{
        if(userMoved||!e.isConnected) return
        if(root.study&&view==='read') Study.suppressScrollSync?.(root,320)
        e.scrollTop=savedTop
      }
      requestAnimationFrame(restoreLater)
      setTimeout(restoreLater,120)
    }
    if(prior?.id===e.dataset.node) {
      const field=e.parentElement.querySelector('textarea')
      const mode=e.parentElement.querySelector('.picker')
      if(mode&&prior.engine) {mode.value=prior.engine;mode.dispatchEvent(new Event('change'))}
      field.focus({preventScroll:true})
      field.setSelectionRange(prior.start,prior.end)
    }
  })
  if(reusedLearning&&prevLeftScrollTop!=null) {
    const leftBody=work.querySelector(':scope > .learning > .studyBody')
    if(leftBody&&Math.abs(leftBody.scrollTop-prevLeftScrollTop)>1) leftBody.scrollTop=prevLeftScrollTop
  }
  if(root.study&&view==='read') Study.bindScrollSync?.(root)
}
// Decorate code blocks with language badge + 1-click copy WITHOUT adding any text nodes inside `.text`,
// so DOM Range UTF-16 offsets and F.visible(m) remain 100% invariant.
function enhanceCodeBlocks(container) {
  for(const pre of container.querySelectorAll('pre')) {
    if(pre.parentElement?.classList.contains('codeWrap')) continue
    const code=pre.querySelector('code')
    const lang=(code?.className.match(/language-([a-z0-9_+#-]+)/i)?.[1]||'code').toLowerCase()
    const wrap=el('div','codeWrap')
    const bar=el('div','codeBar')
    const badge=el('span','codeLang')
    badge.dataset.lang=lang
    badge.setAttribute('aria-hidden','true')
    const btn=el('button','codeCopy')
    btn.type='button'
    btn.title='复制代码'
    btn.setAttribute('aria-label','复制代码')
    btn.append(icon('copy',14))
    btn.onclick=e=>{
      e.preventDefault()
      e.stopPropagation()
      copy((code||pre).textContent)
      btn.classList.add('copied')
      btn.replaceChildren(icon('check',14))
      setTimeout(()=>{btn.classList.remove('copied');btn.replaceChildren(icon('copy',14))},1400)
    }
    bar.append(badge,btn)
    pre.replaceWith(wrap)
    wrap.append(bar,pre)
  }
}
let activeMarkMenu=null
function closeMarkMenu() {
  if(activeMarkMenu) {activeMarkMenu.remove();activeMarkMenu=null}
}
function showMarkMenu(x,y,actions) {
  closeMarkMenu()
  if(!actions.length) return
  const menu=el('div','markCtxMenu')
  for(const act of actions) {
    const item=el('button','markCtxItem'+(act.danger?' danger':''),act.label)
    item.type='button'
    item.onclick=ev=>{ev.stopPropagation();closeMarkMenu();act.onClick()}
    menu.append(item)
  }
  document.body.append(menu)
  const mw=menu.offsetWidth||168, mh=menu.offsetHeight||80
  menu.style.left=Math.max(8,Math.min(x,window.innerWidth-mw-10))+'px'
  menu.style.top=Math.max(8,Math.min(y,window.innerHeight-mh-10))+'px'
  activeMarkMenu=menu
  const dismiss=ev=>{if(!ev||!menu.contains(ev.target)) {closeMarkMenu();cleanup()}}
  const onKey=ev=>{if(ev.key==='Escape') {closeMarkMenu();cleanup()}}
  const cleanup=()=>{
    window.removeEventListener('mousedown',dismiss,true)
    window.removeEventListener('scroll',dismiss,true)
    window.removeEventListener('keydown',onKey,true)
  }
  setTimeout(()=>{
    window.addEventListener('mousedown',dismiss,true)
    window.addEventListener('scroll',dismiss,true)
    window.addEventListener('keydown',onKey,true)
  },0)
}
function textBlock(m,n) {
  const text=el('div','text')
  text.id=m.id
  text.dataset.node=n.id
  const root=chain(n)[0]
  const branchRefs=children(n).filter(t=>t.anchor.mid===m.id)
  const rawRefs=[...branchRefs]
  if(draft?.anchor.mid===m.id) rawRefs.push(draft)
  for(const u of n.unclear||[]) if(u.mid===m.id) rawRefs.push({id:'u-'+u.id,anchor:{...u},title:'不懂（点击取消标记）',unclear:u})
  if(root?.study) {
    for(const hl of root.study.notes||[]) {
      if(hl.ref?.mid===m.id&&hl.ref.quote&&Number.isInteger(hl.ref.start)) {
        rawRefs.push({id:'hl-'+hl.id,anchor:{mid:m.id,start:hl.ref.start,end:hl.ref.start+hl.ref.quote.length,quote:hl.ref.quote},title:'重点（点击取消标记）',studyNote:hl})
      }
    }
  } else {
    for(const hl of n.highlights||[]) {
      if(hl.mid===m.id) rawRefs.push({id:'hl-'+hl.id,anchor:{...hl},title:'重点（点击取消标记）',chatHl:hl})
    }
  }
  const rendered=window.renderStudy(m)
  const useLegacy=branchRefs.some(t=>!F.relocate(m,t.anchor)&&F.legacy(m).slice(t.anchor.start,t.anchor.end)===t.anchor.quote)
  const refs=useLegacy?branchRefs:rawRefs.filter(t=>F.relocate(m,t.anchor))
  if(!useLegacy) {
    text.classList.add('markdown')
    text.append(rendered)
  } else text.textContent=F.legacy(m)
  if(!refs.length) {
    if(text.classList.contains('markdown')) enhanceCodeBlocks(text)
    return text
  }
  const walker=document.createTreeWalker(text,NodeFilter.SHOW_TEXT)
  const leaves=[]
  while(walker.nextNode()) leaves.push(walker.currentNode)
  let pos=0
  for(const node of leaves) {
    const str=node.data, end=pos+str.length
    const inside=refs.filter(t=>t.anchor.start<end&&t.anchor.end>pos)
    if(!inside.length) {pos=end;continue}
    const cuts=[...new Set(inside.flatMap(t=>[t.anchor.start,t.anchor.end]).filter(x=>x>pos&&x<end))].sort((a,b)=>a-b)
    const piece=document.createDocumentFragment()
    let start=pos
    for(const x of [...cuts,end]) {
      const hits=inside.filter(t=>t.anchor.start<=start && t.anchor.end>=x)
      const value=str.slice(start-pos,x-pos)
      if(hits.length) {
        const hasKey=hits.some(t=>t.studyNote||t.chatHl)
        const hasUnclear=hits.some(t=>t.unclear)
        const hasAsked=hits.some(t=>!t.studyNote&&!t.chatHl&&!t.unclear)
        const cls=[
          hits.includes(side||draft)?'active':'',
          hasKey?'keyNote':'',
          hasUnclear?'unclear':'',
          hasAsked?'asked':''
        ].filter(Boolean).join(' ')
        const mark=el('mark',cls,value)
        mark.dataset.refs=hits.map(t=>t.id||'draft').join(' ')
        const asked=hits.filter(t=>t!==draft&&!t.unclear&&!t.studyNote&&!t.chatHl)
        mark.title=hasAsked?'点击进入追问（右键可删除标记）':hasKey?'重点（点击或右键取消标记）':'不懂（点击或右键取消标记）'
        mark.onclick=event=>{
          event.preventDefault()
          closeMarkMenu()
          if(!getSelection().isCollapsed) return
          if(asked.length===1) {openNode(asked[0]);return}
          if(asked.length>1) {
            modal('选择要进入的追问',asked.map(t=>button('next','进入：'+t.title,()=>{dialog.close();openNode(t)},'border')))
            return
          }
          if(hits.includes(draft)) {
            const box=document.querySelector('.pane.side textarea')
            if(box) box.focus()
            return
          }
          const sn=hits.find(t=>t.studyNote)
          if(sn) return Study.removeNote(root,sn.studyNote)
          const ch=hits.find(t=>t.chatHl)
          if(ch) return removeChatHighlight(n,ch.chatHl)
          const uc=hits.find(t=>t.unclear)
          if(uc) {
            const item=uc.unclear
            n.unclear=(n.unclear||[]).filter(u=>u!==item)
            save();render()
            notice('已取消「不懂」标记',()=>{n.unclear??=[];n.unclear.push(item);save();render()})
            return
          }
        }
        mark.oncontextmenu=event=>{
          event.preventDefault()
          event.stopPropagation()
          const selTxt=String(window.getSelection?.()?.toString()||'').trim()
          const actions=[
            {label:selTxt?'复制选中文本':'复制高亮文字',onClick:()=>copy(selTxt||mark.textContent||'')}
          ]
          for(const t of asked) {
            actions.push({label:'进入追问：'+F.cut(t.title,16),onClick:()=>openNode(t)})
            actions.push({label:'删除追问标记'+(asked.length>1?'：'+F.cut(t.title,12):''),danger:true,onClick:()=>cancelBranchMark(t)})
          }
          if(hits.includes(draft)) actions.push({label:'删除草稿追问标记',danger:true,onClick:()=>{draft=null;render();notice('已取消追问标记')}})
          const sn=hits.find(t=>t.studyNote)
          if(sn) actions.push({label:'取消重点标记',danger:true,onClick:()=>Study.removeNote(root,sn.studyNote)})
          const ch=hits.find(t=>t.chatHl)
          if(ch) actions.push({label:'取消重点标记',danger:true,onClick:()=>removeChatHighlight(n,ch.chatHl)})
          const uc=hits.find(t=>t.unclear)
          if(uc) actions.push({label:'取消「不懂」标记',danger:true,onClick:()=>{
            const item=uc.unclear
            n.unclear=(n.unclear||[]).filter(u=>u!==item)
            save();render()
            notice('已取消「不懂」标记',()=>{n.unclear??=[];n.unclear.push(item);save();render()})
          }})
          showMarkMenu(event.clientX,event.clientY,actions)
        }
        piece.append(mark)
      } else piece.append(value)
      start=x
    }
    node.replaceWith(piece)
    pos=end
  }
  if(text.classList.contains('markdown')) enhanceCodeBlocks(text)
  return text
}
function editBrief(root) {
  const ta=el('textarea')
  ta.value=root.brief||''
  ta.maxLength=1500
  ta.placeholder='例如：目标是什么？有哪些约束（技术栈、预算、受众、风格）？\n开启「附带会话背景」后，新起分支或换助手也能直接对齐这些前提。'
  modal('会话背景与目标',[ta,el('p','small','保存在本机，不会静默写入原会话；在发送框点字数预览可随时勾选是否附带。留空则清除。')],'保存',()=>{
    const v=ta.value.trim()
    if(v) root.brief=v
    else delete root.brief
    save()
    render()
  })
}
function editTakeaway(n,seed='',after) {
  const ta=el('textarea')
  ta.value=n.takeaway||seed||''
  ta.maxLength=1500
  ta.placeholder='用 1–3 句话写下这个分支得出的核心结论、决策或要点…'
  const markDone=el('input')
  markDone.type='checkbox'
  markDone.checked=!!n.done||!n.takeaway
  const row=el('label','checkRow')
  row.append(markDone,el('span','','同时标记此分支为「已学会」'))
  modal('分支结论 · '+F.cut(n.title,24),[ta,...(n.parent?[row]:[]),el('p','small','结论会显示在对话树、脉络抽屉与结论看板中，也可一键汇入父节点继续推进主线。留空则清除。')],'保存结论',()=>{
    const v=ta.value.trim()
    if(v) {
      n.takeaway=v
      if(n.parent&&markDone.checked) n.done=true
    } else delete n.takeaway
    save()
    render()
    after?.()
  })
}
function aiDraftTakeaway(n) {
  const prompt='请把我们在「'+F.cut(n.title,40)+'」这个分支里的讨论提炼成 2–3 句精炼结论（直接给核心答案、关键依据与边界条件，便于汇入主线，不要展开长篇细节，不调用工具）。'
  inputs.set(n.id,prompt)
  openNode(n,center===n)
  requestAnimationFrame(()=>(side===n?$('.side textarea'):$('.pane:not(.side) textarea'))?.focus())
  notice('已填入结论提炼草稿，确认后发送即可（未自动消耗额度）')
}
function carryToParent(n) {
  const parent=find(n.parent)
  if(!parent) return
  const text=F.composeCarry([n])
  if(!text) return notice('这个分支还没有可汇入的结论或回答')
  const prev=(inputs.get(parent.id)||'').trim()
  inputs.set(parent.id,prev?prev+'\n\n'+text:text)
  openNode(parent,true)
  requestAnimationFrame(()=>{
    const f=$('.pane:not(.side) textarea')
    if(f) {f.focus();f.setSelectionRange(f.value.length,f.value.length)}
  })
  notice('已将「'+F.cut(n.title,16)+'」的结论带入父节点输入框',!n.done?()=>{n.done=true;save();render()}:null)
  if(!n.done) {
    const act=$('#toast .toastAct')
    if(act) act.textContent='标此分支已学会'
  }
}
function takeawayBar(n) {
  if(!n?.parent) return null
  const text=(n.takeaway||'').trim()
  const hasReply=n.messages.some(m=>m.role==='assistant')
  if(!text&&!hasReply) return null
  const box=el('div','takeawayBox'+(text?'':' empty'))
  if(text) {
    const head=el('div','takeawayHead')
    const acts=el('div','takeawayActs')
    acts.append(
      button('pen','编辑',()=>editTakeaway(n),'linkBtn'),
      button('merge','汇入父节点',()=>carryToParent(n),'linkBtn primaryLink','把结论带入父节点输入框继续推进主线')
    )
    head.append(el('span','takeawayLabel','分支结论'),acts)
    box.append(head,el('div','takeawayBody',text))
  } else {
    box.append(
      button('note','记录本分支结论（便于汇回主线与复盘）',()=>editTakeaway(n),'linkBtn'),
      button('spark','AI 提炼草稿',()=>aiDraftTakeaway(n),'linkBtn','生成提炼提示词到输入框，确认后再发送')
    )
  }
  return box
}
function forkFromUser(n,m,compare=false) {
  const a=F.anchor(m,0,F.visible(m).length)
  center=n
  side=null
  draft={
    parent:n.id,anchor:a,
    title:compare?'换模型对照':'改写分叉',
    kind:compare?'compare':'fork',
    prefill:m.text,
    minimalDefault:true
  }
  const key=[a.mid,a.start,a.end].join('/')
  inputs.set(key,m.text)
  render()
  locate(a.mid,'draft')
  const f=$('.side textarea')
  if(f) {
    f.focus()
    if(!compare) f.select()
  }
  if(compare) notice('请在右侧选择另一位助手或模型，发送即可左右并排对比')
}
function visibleElementText(elNode) {
  if(!elNode) return ''
  const walker=document.createTreeWalker(elNode,NodeFilter.SHOW_TEXT,{
    acceptNode:nd=>nd.parentElement?.closest('.katex-mathml,.codeBar')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT
  })
  let out=''
  while(walker.nextNode()) out+=walker.currentNode.data||''
  return out.replace(/\s+/g,' ').trim()
}
function scrollToHeading(mid,heading) {
  if(center&&chain(active())[0]?.study) Study.suppressScrollSync?.(chain(active())[0],650)
  const body=document.getElementById(mid)
  if(!body) return
  const norm=s=>String(s||'').replace(/\s+/g,' ').trim()
  const probe=norm(heading)
  const stripNonWord=s=>norm(s).replace(/[^\p{L}\p{N}]+/gu,'')
  const candidates=[...body.querySelectorAll('h1,h2,h3,h4,strong')]
  const target=candidates.find(x=>visibleElementText(x).includes(probe))||
    (stripNonWord(probe).length>=3?candidates.find(x=>stripNonWord(visibleElementText(x)).includes(stripNonWord(probe))):null)||
    body
  scrollTargetIntoPane(target)
  target.animate([{backgroundColor:'#ffedb5'},{backgroundColor:'transparent'}],950)
}
function cleanBookmarkPreview(raw='') {
  return String(raw||'')
    .replace(/\\text\s*\{([^}]*)\}/g,'$1')
    .replace(/\\(?:,|;|!|:|quad|qquad)\b|\\ /g,' ')
    .replace(/\\text\s*\{([^}]*)\}/g,'$1')
    .replace(/_\{([^}]{1,12})\}/g,'($1)')
    .replace(/\^\{([^}]{1,12})\}/g,'^$1')
    .replace(/\\langle\b/g,'⟨').replace(/\\rangle\b/g,'⟩')
    .replace(/\\(?:forall|exists|in|notin|to|rightarrow|Rightarrow|supset|subset|times|cdot|pm|le|leq|ge|geq|neq|approx)\b/g,m=>({
      '\\forall':'∀','\\exists':'∃','\\in':'∈','\\notin':'∉','\\to':'→','\\rightarrow':'→','\\Rightarrow':'⇒','\\supset':'⊃','\\subset':'⊂',
      '\\times':'×','\\cdot':'·','\\pm':'±','\\le':'≤','\\leq':'≤','\\ge':'≥','\\geq':'≥','\\neq':'≠','\\approx':'≈'
    })[m]||m)
    .replace(/\$+/g,'')
    .replace(/\s+/g,' ')
    .trim()
}
function cleanHeadingLabel(raw='') {
  return cleanBookmarkPreview(
    String(raw||'')
      .replace(/\[([^\]]+)\]\([^)]*\)/g,'$1')
      .replace(/[*`~]/g,'')
      .replace(/\s+#+\s*$/,'')
  )
}
function extractDocHeadings(mdText='') {
  const out=[]
  let inFence=false
  for(const rawLine of String(mdText||'').split('\n')) {
    const trimmed=rawLine.trim()
    if(/^(`{3,}|~{3,})/.test(trimmed)) {inFence=!inFence;continue}
    if(inFence||!trimmed) continue
    const m=trimmed.match(/^(#{1,4})\s+(.+)$/)
    if(m) {
      const clean=cleanHeadingLabel(m[2])
      if(clean) out.push({level:Math.min(3,m[1].length),text:clean})
      continue
    }
    const boldNum=trimmed.match(/^\*\*((?:第?[一二三四五六七八九十\d]+[章节部分条、.．)\）]|\([一二三四五六七八九十\d]+\)|（[一二三四五六七八九十\d]+）)\s*[^*]{1,72})\*\*$/)
    if(boldNum) {
      const clean=cleanHeadingLabel(boldNum[1])
      if(clean) out.push({level:2,text:clean})
    }
  }
  return out
}
function activeLectureMessages(root,node) {
  const msgs=node?.messages||[]
  const lastIdx=msgs.findLastIndex(m=>m.role==='assistant'&&['teach','teachPart','teachPage'].includes(m.task)&&m.text)
  if(lastIdx<0) return []
  const last=msgs[lastIdx]
  if(last.task!=='teachPart') return [last]
  const secStart=root?.study?.sections?.find(x=>x.id===node.chapter)?.start??0
  if((last.refs?.[0]?.i??0)<=secStart) return [last]
  const parts=[last]
  for(let k=lastIdx-1;k>=0;k--) {
    const m=msgs[k]
    if(m.role!=='assistant'||!['teach','teachPart','teachPage'].includes(m.task)||!m.text) continue
    if(m.task!=='teachPart') break
    parts.unshift(m)
    if((m.refs?.[0]?.i??0)<=secStart) break
  }
  return parts
}
function outlineDrawer(root,node) {
  const drawer=el('aside','outlineDrawer')
  const head=el('div','drawerHead')
  head.append(icon('list',15),el('strong','','目录'),button('close','',()=>{outlineOpen=false;render()},'','收起目录'))
  if(outlineTab!=='turns'&&outlineTab!=='bookmarks') outlineTab='turns'
  const bm=collectBookmarks(root,node)
  const tabs=el('div','drawerTabs')
  const defs=[['turns','讲解目录'],['bookmarks','书签'+(bm.total?' · '+bm.total:'')]]
  for(const [k,label] of defs) tabs.append(button(null,label,()=>{outlineTab=k;render()},'dTab'+(outlineTab===k?' on':'')))
  const body=el('div','drawerBody')
  if(outlineTab==='turns') {
    const teachMsgs=activeLectureMessages(root,node)
    if(teachMsgs.length) {
      let topIdx=0
      for(const tm of teachMsgs) {
        const headings=extractDocHeadings(tm.text)
        for(const h of headings) {
          if(h.level<=2) {
            topIdx++
            const row=button(null,'',()=>scrollToHeading(tm.id,h.text),'tocItem')
            row.append(el('span','tocNum',String(topIdx).padStart(2,'0')),el('span','tocTitle',h.text))
            body.append(row)
          } else {
            body.append(button(null,h.text,()=>scrollToHeading(tm.id,h.text),'tocSub'))
          }
        }
      }
      if(!body.children.length) body.append(el('p','small','当前讲解未包含小标题分段。'))
    } else if(root?.study&&node?.chapter) {
      body.append(el('p','small','生成本节讲解后，这里会自动提取讲解的小标题目录，点击即可直达对应段落。'))
    } else {
      body.append(el('p','small','「讲解目录」仅对系统生成的章节讲解生效。'))
    }
  } else {
    if(!bm.total) {
      body.append(el('p','small','显示当前节点的重点、待提问与已提问书签（全课汇总见左侧「笔记本」）。在正文中划选文字即可添加，再次点击正文标记可取消。'))
    } else {
      // Group 1: 重点 (strictly current node, fixed order)
      if(bm.keyPoints.length) {
        const grp=el('details','bmGroup')
        grp.open=true
        grp.append(el('summary','','重点 · '+bm.keyPoints.length))
        for(const kp of bm.keyPoints) {
          const card=el('div','drawerCard bmCard bmKey')
          const meta=el('div','drawerMeta')
          if(kp.studyNote) {
            const nt=kp.studyNote
            const badgeText=nt.pageStarRef?'重点页':nt.ref?.doc?'课件重点':'划线重点'
            const subLabel=nt.pageStarRef?Study.shortCaptionOf(root,nt.pageStarRef):nt.ref?.doc?Study.shortCaptionOf(root,nt.ref):'本页正文'
            meta.append(el('span','bmBadge key',badgeText),el('strong','',F.cut(subLabel,16)),button('close','',e=>{
              e.stopPropagation();Study.removeNote(root,nt)
            },'miniBtn','取消重点标记'))
            const preview=nt.pageStarRef?(nt.text||'已标记为重点页'):nt.text
            card.append(meta,el('div','drawerText',F.cut(cleanBookmarkPreview(preview),90)))
            card.onclick=()=>{
              if(nt.ref?.mid) {
                locate(nt.ref.mid,'hl-'+nt.id)
              } else if(nt.ref?.doc) {
                Study.goRef(root,nt.ref)
              } else if(nt.pageStarRef) {
                Study.goRef(root,nt.pageStarRef)
              }
            }
          } else if(kp.chatHl) {
            meta.append(el('span','bmBadge key','重点'),el('strong','','本页正文'),button('close','',e=>{
              e.stopPropagation();removeChatHighlight(kp.chatNode,kp.chatHl)
            },'miniBtn','取消重点标记'))
            card.append(meta,el('div','drawerText',F.cut(cleanBookmarkPreview(kp.chatHl.quote),90)))
            card.onclick=()=>locate(kp.chatHl.mid,'hl-'+kp.chatHl.id)
          }
          grp.append(card)
        }
        body.append(grp)
      }
      // Group 2: 待提问（不懂）(strictly current node, fixed order)
      if(bm.pendingQ.length) {
        const grp=el('details','bmGroup')
        grp.open=true
        grp.append(el('summary','','待提问 · '+bm.pendingQ.length))
        for(const pq of bm.pendingQ) {
          const card=el('div','drawerCard bmCard bmUnclear')
          const meta=el('div','drawerMeta')
          meta.append(el('span','bmBadge unclear','不懂'),el('strong','','本页待问'),button('close','',e=>{
            e.stopPropagation()
            pq.node.unclear=(pq.node.unclear||[]).filter(u=>u!==pq.unclear)
            save();render()
            notice('已取消「不懂」标记',()=>{pq.node.unclear??=[];pq.node.unclear.push(pq.unclear);save();render()})
          },'miniBtn','取消标记'))
          const acts=el('div','bmActs')
          acts.append(
            button('branch','去提问',e=>{e.stopPropagation();askUnclear(pq.node,pq.unclear)},'linkBtn primaryLink'),
            button('spark','直接解释',e=>{e.stopPropagation();explainUnclear(pq.node,pq.unclear)},'linkBtn')
          )
          card.append(meta,el('div','drawerText',F.cut(cleanBookmarkPreview(pq.unclear.quote),90)),acts)
          card.onclick=()=>locate(pq.unclear.mid,'u-'+pq.unclear.id)
          grp.append(card)
        }
        body.append(grp)
      }
      // Group 3: 已提问（追问分支）— 1st click locates position on current page (+ syncs left slide!), 2nd click enters follow-up node!
      if(bm.askedQ.length) {
        const grp=el('details','bmGroup')
        grp.open=true
        grp.append(el('summary','','已提问 · '+bm.askedQ.length))
        for(const aq of bm.askedQ) {
          const bNode=aq.node
          const isLoc=locatedAskId===bNode.id
          const card=el('div','drawerCard bmCard bmAsked'+(isLoc?' isLocated':''))
          card.dataset.askId=bNode.id
          const meta=el('div','drawerMeta')
          const badgeTxt=pending.has(bNode)?'回答中':bNode.pageAsk?'单页提问':'已提问'
          meta.append(el('span','bmBadge asked',badgeTxt),el('strong','',F.cut(bNode.title,16)),button('close','',e=>{
            e.stopPropagation();cancelBranchMark(bNode)
          },'miniBtn','取消追问标记'))
          const rawQ=bNode.anchor?.quote||(bNode.pageAsk&&bNode.messages?.[0]?.text)||''
          const qText=rawQ?F.cut(rawQ.replace(/\s+/g,' '),80):''
          const acts=el('div','bmActs')
          const enterHint=button('next',isLoc?'再点进入追问':'进入追问',e=>{
            e.stopPropagation()
            locatedAskId=null
            openNode(bNode,true)
          },'linkBtn primaryLink bmEnterBtn')
          acts.append(enterHint)
          card.append(meta,...(qText?[el('div','drawerText','「'+qText+'」')]:[]),acts)
          card.onclick=()=>{
            if(locatedAskId===bNode.id) {
              locatedAskId=null
              openNode(bNode,true)
              return
            }
            locatedAskId=bNode.id
            for(const cEl of body.querySelectorAll('.bmCard.bmAsked')) {
              const on=cEl===card
              cEl.classList.toggle('isLocated',on)
              const btnSpan=cEl.querySelector('.bmEnterBtn span')
              if(btnSpan) btnSpan.textContent=on?'再点进入追问':'进入追问'
            }
            if(bNode.anchor?.mid) locate(bNode.anchor.mid,bNode.id)
            if(root.study) Study.syncBranchPage?.(root,bNode)
          }
          grp.append(card)
        }
        body.append(grp)
      }
    }
  }
  drawer.append(head,tabs,body)
  return drawer
}
function openPalette() {
  const input=el('input','paletteInput')
  input.placeholder='搜索所有会话、分支、标签、结论、收藏，或执行快捷命令…'
  const list=el('div','paletteList')
  let idx=0, entries=[]
  const root=center?chain(active())[0]:null
  const commands=[
    {kind:'命令',title:'新建会话',sub:'回到起始页开启新对话',run:()=>newChat()},
    ...(root?[
      {kind:'命令',title:outlineOpen?'关闭本页脉络抽屉':'打开本页脉络 / 收藏 / 结论',sub:'快速跳转轮次、收藏与汇入结论',run:()=>{view='read';outlineOpen=!outlineOpen;render()}},
      {kind:'命令',title:view==='map'?'返回阅读模式':'打开对话树',sub:'全局思维导图查看所有分支',run:()=>{view=view==='map'?'read':'map';if(view==='map')mapSel=lastKey(active());render()}},
      ...(!root.study?[{kind:'命令',title:'打开结论看板（Board 视图）',sub:'按核心结论、收藏与待探索分支集中收敛',run:()=>{view='map';mapMode='board';mapSel=lastKey(active());render()}}]:[]),
      {kind:'命令',title:'导出结构化 Markdown 纪要',sub:'含背景、核心结论、收藏要点与待办清单',run:()=>exportMapModal(root,'digest',active()?.id)},
      {kind:'命令',title:root.brief?'编辑会话背景与目标':'添加会话背景与目标',sub:'给整棵会话树设定共同前提',run:()=>editBrief(root)}
    ]:[])
  ]
  function build() {
    const q=input.value.trim().toLowerCase()
    entries=[]
    if(!q) {
      for(const c of commands) entries.push(c)
      if(root) {
        for(const t of F.takeaways(nodes,root).slice(0,4)) entries.push({kind:'结论',title:t.node.title,sub:F.cut(t.takeaway,64),run:()=>{view='read';openNode(t.node)}})
        for(const p of F.pins(nodes,root).slice(0,4)) entries.push({kind:'收藏',title:p.path+' · 第 '+(p.turnIndex+1)+' 轮',sub:p.preview,run:()=>{view='read';openNode(p.node,p.node===root);locate(p.mid)}})
      }
      const roots=nodes.filter(n=>!n.parent&&!n.archived).sort((a,b)=>(b.pinned?1:0)-(a.pinned?1:0)).slice(0,6)
      for(const r of roots) entries.push({kind:r.study?'主题':(r.pinned?'置顶':'会话'),title:r.title,sub:(r.brief||r.source)+' · '+F.branchStats(nodes,r).total+' 分支',run:()=>{view='read';openNode(r,true)}})
    } else {
      const qTokens=q.split(/\s+/).filter(Boolean)
      for(const c of commands) if((c.title+c.sub).toLowerCase().includes(q)) entries.push(c)
      for(const h of F.searchTree(nodes,q,{study:null,includeArchived:true,limit:24})) {
        entries.push({kind:h.kind,title:h.node.title,sub:(h.root!==h.node?F.cut(h.root.title,16)+' › ':'')+h.snippet,run:()=>{view='read';openNode(h.node);if(h.mid) locate(h.mid,null,qTokens)}})
      }
    }
    idx=Math.min(idx,Math.max(0,entries.length-1))
    draw()
  }
  function draw() {
    list.replaceChildren()
    if(!entries.length) {list.append(el('p','small','没有匹配的会话或命令'));return}
    entries.forEach((e,i)=>{
      const b=el('button','paletteItem'+(i===idx?' on':''))
      b.type='button'
      b.append(el('span','hitKind',e.kind),el('span','paletteText',e.title),el('span','paletteSub',e.sub))
      b.onmouseenter=()=>{idx=i;for(let j=0;j<list.children.length;j++) list.children[j].classList.toggle('on',j===idx)}
      b.onclick=()=>{dialog.close();e.run()}
      list.append(b)
    })
    list.children[idx]?.scrollIntoView({block:'nearest'})
  }
  input.oninput=()=>{idx=0;build()}
  input.onkeydown=e=>{
    if(e.key==='ArrowDown') {e.preventDefault();if(entries.length){idx=(idx+1)%entries.length;draw()}}
    else if(e.key==='ArrowUp') {e.preventDefault();if(entries.length){idx=(idx-1+entries.length)%entries.length;draw()}}
    else if(e.key==='Enter') {e.preventDefault();if(entries[idx]){dialog.close();entries[idx].run()}}
  }
  modal('快速跳转与命令（⌘K）',[input,list])
  $('dialog footer').hidden=true
  build()
  requestAnimationFrame(()=>input.focus())
}
function codexLink(n) {
  const id=n?.thread?.codexId||n?.link?.codexId
  if(!/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id)) return ''
  const link=el('a','deep','在 Codex 打开 ↗')
  link.href='codex://threads/'+id
  link.title=id
  return link
}
function renderSubPagesFooter(n) {
  if(!n) return null
  const root=chain(n)[0]
  let kids=nodes.filter(c=>c.parent===n.id&&!c.archived&&!c.grade)
  if(root?.study&&n===root) kids=kids.filter(c=>!c.chapter)
  if(!kids.length) return null
  if(n.chapter) {
    kids=kids.slice().sort((a,b)=>(b.practice?1:0)-(a.practice?1:0))
  }
  const wrap=el('section','subPagesFooter')
  const head=el('div','subPagesHead')
  head.append(icon('branch',14),el('strong','','包含的子页面'),el('span','subPagesCount',String(kids.length)))
  const grid=el('div','subPagesList')
  for(const c of kids) {
    const item=el('button','subPageCard')
    item.type='button'
    let kindTxt='追问',kindCls='kindAsk'
    if(c.practice) {kindTxt='习题';kindCls='kindPractice'}
    else if(c.pageAsk) {kindTxt='单页提问';kindCls='kindPage'}
    else if(/^对照\s*·/.test(c.title||'')) {kindTxt='对照';kindCls='kindCompare'}
    const dispTitle=(root?.study&&c.practice&&n.chapter)?'本节练习':c.title
    const topRow=el('div','subPageTop')
    topRow.append(el('span','subPageKind '+kindCls,kindTxt),el('span','subPageTitle',dispTitle))
    if(c.practice&&root?.study) {
      const tags=Study.nodeTags?.(root,c,{compact:true})||[]
      for(const [txt,cls] of tags) topRow.append(el('em','rowLabel '+(cls||''),txt))
    } else if(pending.has(c)) {
      topRow.append(el('em','rowLabel tagBusy','回答中'))
    } else if(c.done) {
      topRow.append(el('em','rowLabel tagDone','已学会'))
    }
    topRow.append(el('span','subPageArrow','→'))
    item.append(topRow)
    const preview=c.takeaway
      ?'结论：'+c.takeaway
      :c.pageAsk&&c.messages?.[0]?.text
        ?c.messages[0].text
        :c.anchor?.quote
          ?'「'+c.anchor.quote+'」'
          :''
    const cleanPrev=cleanBookmarkPreview(preview)
    if(cleanPrev&&cleanPrev!==dispTitle) {
      item.append(el('div','subPageSnip',F.cut(cleanPrev,74)))
    }
    item.onclick=()=>openNode(c,true)
    grid.append(item)
  }
  wrap.append(head,grid)
  return wrap
}

function pane(n,right) {
  const p=el('section','pane'+(right?' side':''))
  const scroll=el('div','scroll'), box=el('div','content')
  scroll.dataset.node=n?.id||'draft'
  const root=chain(n||center)[0]
  if(right) {
    const bar=el('div','bar'), tools=el('div','tools')
    const kind=draft&&!n?draft.kind:null
    bar.append(icon(kind==='compare'?'compare':'branch'),kind==='compare'?'换模型对照':kind==='fork'?'改写分叉':'侧边追问',codexLink(n),tools)
    if(n) tools.append(archiveButton(n))
    if(n) tools.append(
      button('note','',()=>editTakeaway(n),n.takeaway?'done tag':'',n.takeaway?'修改分支结论':'记录分支结论'),
      button('check','',()=>{
        if(root.study&&n.chapter) Study.toggleSectionChecked?.(root,n.chapter,!n.done)
        else {n.done=!n.done;render();save()}
      },n.done?'done tag':'',n.done?'标为待学习':'标为已学会'),
      button('expand','',()=>openNode(n,true),'','在主栏阅读')
    )
    tools.append(button('close','',()=>openNode(center,true),'','关闭侧栏'))
    p.append(bar)
  } else {
    if(root.study&&n===root) {
      scroll.append(box)
      p.append(scroll)
      Study.renderTopicRootPane(root,box,p)
      const subPages=renderSubPagesFooter(n)
      if(subPages) box.append(subPages)
      return p
    }
    if(root.study&&n.practice) {
      const isCoursePrac=n.practice==='__course__'||n.practice==='__exam_bank__'
      const sec=isCoursePrac?null:root.study.sections?.find(x=>x.id===n.practice)
      const parentCh=n.parent?find(n.parent):null
      const topBar=el('div','paneTopBar')
      const topLeft=el('div','paneTopLeft')
      const tag=el('span','tag',isCoursePrac?'综合模拟':'本节练习')
      tag.prepend(icon('spark',13))
      topLeft.append(tag,el('h1','paneTopTitle',n.title.replace(/^(?:练习|综合练习)\s*·\s*/,'')))
      const topActs=el('div','chapterHeadActions')
      const shelved=shelvedIn(n)
      if(shelved) topActs.append(button('archive','已归档 · 恢复',()=>archive(shelved,false),'sync'))
      if(isCoursePrac) topActs.append(button('back','返回课程总览',()=>openNode(root,true),'border'))
      else if(sec) topActs.append(button('back',(parentCh&&Study.isTaughtNode(parentCh))?'回到本节讲解':'返回本节概览',()=>Study.viewSection(root,sec.id),'border'))
      topBar.append(topLeft,topActs)
      scroll.append(box)
      p.append(topBar,scroll)
      Study.renderPracticeNode(root,n,box,p)
      return p
    }
    if(root.study&&n.chapter) {
      const topBar=el('div','paneTopBar')
      topBar.append(el('h1','paneTopTitle',n.title))
      const topActs=el('div','paneTopRight')
      const shelved=shelvedIn(n)
      if(shelved) topActs.append(button('archive','已归档 · 恢复',()=>archive(shelved,false),'sync'))
      topActs.append(Study.chapterHead(root,n))
      topBar.append(topActs)
      p.append(topBar)
      const generatingTeach=pending.has(n)&&['teach','teachPart','teachPage'].includes(n.messages.at(-1)?.task)
      if(!Study.isTaughtNode(n)&&!generatingTeach) {
        box.append(Study.chapterEmptyCard(root,n))
      }
    } else if(root.study&&n.pageAsk) {
      const parentCh=find(n.parent)
      const topBar=el('div','paneTopBar')
      const topLeft=el('div','paneTopLeft')
      const tag=el('span','tag','单页提问')
      tag.prepend(icon('branch',13))
      topLeft.append(tag,el('h1','paneTopTitle',n.title))
      const topActs=el('div','chapterHeadActions')
      topActs.append(Study.link(root,n.pageAsk))
      if(parentCh) topActs.append(button('back','返回章节',()=>openNode(parentCh,true),'border','返回：'+parentCh.title))
      const shelved=shelvedIn(n)
      if(shelved) topActs.append(button('archive','已归档 · 恢复',()=>archive(shelved,false),'sync'))
      topBar.append(topLeft,topActs)
      p.append(topBar)
    } else if(root.study) {
      const parentNd=n.parent?find(n.parent):null
      const topBar=el('div','paneTopBar')
      const topLeft=el('div','paneTopLeft')
      const tag=el('span','tag',n.parent?'追问':'课程对话')
      tag.prepend(icon(n.parent?'branch':'book',13))
      topLeft.append(tag,el('h1','paneTopTitle',n.title))
      const topActs=el('div','chapterHeadActions')
      if(parentNd) topActs.append(button('back','返回上级',()=>back(n),'border','返回：'+parentNd.title))
      const shelved=shelvedIn(n)
      if(shelved) topActs.append(button('archive','已归档 · 恢复',()=>archive(shelved,false),'sync'))
      topBar.append(topLeft,topActs)
      p.append(topBar)
    } else {
      const row=el('div','headRow')
      const tag=el('span','tag',n.parent?'分支':'主会话')
      tag.prepend(icon(n.parent?'branch':'book',13))
      row.append(tag,el('span','',n.source+' · '+n.messages.length+' 条消息'))
      const shelved=shelvedIn(n)
      if(shelved) row.append(button('archive',(shelved.parent?'分支已归档':'已归档')+' · 恢复',()=>archive(shelved,false),'sync',
        shelved===n?'':'归档的是「'+F.cut(shelved.title,20)+'」'))
      row.append(codexLink(n))
      if(n.link&&!n.localOnly) row.append(button(null,n.link.error?'同步暂停 · 重试':'跟随原会话 ↻',()=>sync(n,true),'sync',n.link.error||'点此刷新原会话'))
      if(n.demo) row.append(el('span','tag','示例'))
      row.append(button('tag',n.label||'+ 标签',()=>labelNode(n,render),'metaChip'+(n.label?' hasVal':''),n.label?'修改标签':'给节点加标签'))
      if(!n.parent) {
        row.append(
          button('pin',n.pinned?'已置顶':'置顶',()=>{n.pinned=!n.pinned;save();render()},'metaChip'+(n.pinned?' pinned':''),n.pinned?'取消置顶':'置顶此会话'),
          ...(!n.brief?[button('note','+ 背景',()=>editBrief(n),'metaChip','设置会话背景与目标')]:[])
        )
      }
      box.append(row,el('h1','',n.title))
      const tip=el('div','tip','选中任意一段文字即可划词追问、标为重点或标为不懂')
      tip.prepend(icon('mouse',16))
      if(!n.parent&&n.brief?.trim()) {
        const briefCard=el('div','briefCard')
        briefCard.append(el('span','briefLabel','会话背景'),el('span','briefText',n.brief.trim()),button('pen','编辑',()=>editBrief(n),'linkBtn'))
        box.append(briefCard)
      }
      box.append(tip)
    }
  }
  const ref=n||draft
  if(ref.anchor) {
    const quote=el('div','context')
    const backItems=ref.refs?.[0]?.doc&&root.study
      ?[button('back','返回上级',()=>back(ref)),Study.link(root,ref.refs[0])]
      :[button('back','回到原文',()=>back(ref))]
    quote.append(...backItems,el('div','quote',ref.anchor.quote))
    box.append(quote)
  }
  if(!n&&draft?.kind==='compare') box.append(el('div','compareHint','在下方切换不同助手或模型后发送，即可与左侧原回答并排对照。'))
  const msgs=n?.messages||[]
  const latestTeachAssistant=n?.chapter?msgs.findLast(x=>x.role==='assistant'&&['teach','teachPart','teachPage'].includes(x.task)):null
  const activeTeachSet=n?.chapter?new Set(activeLectureMessages(root,n)):new Set()
  const lectureEls=[],otherEls=[]
  for(let mi=0;mi<msgs.length;mi++) {
    const m=msgs[mi]
    // Hide synthetic "讲解本节" trigger bubble once answered or while actively generating so the lecture reads cleanly
    if(n?.chapter&&m.role==='user'&&['teach','teachPart','teachPage'].includes(m.task)) {
      const answeredNext=msgs[mi+1]?.role==='assistant'
      const generatingNow=mi===msgs.length-1&&pending.has(n)
      if(answeredNext||generatingNow) continue
    }
    const msg=el('article','msg '+m.role)
    if(m.role==='assistant') {
      const head=el('div','msgHead')
      const avatar=el('i','avatar')
      avatar.append(icon('spark',16))
      const tools=el('div','tools')
      tools.append(button('copy','',()=>copy(m.text),'','复制回答'))
      head.append(avatar,m.author||((n.source==='文本')?'原回答':n.source),tools)
      msg.append(head)
    }
    msg.append(textBlock(m,n))
    if(m.role==='user') {
      const ut=el('div','userTools')
      ut.append(
        button('copy','复制',()=>copy(m.text),'','复制问题'),
        button('branch','改写分叉',()=>forkFromUser(n,m,false),'','保留原主线，在右侧修改此问开启新分支'),
        button('compare','换模型对照',()=>forkFromUser(n,m,true),'','用其他模型重答此问并左右对比')
      )
      msg.append(ut)
    }
    if(root.study) Study.message(msg,n,m)
    if(m.sources?.length) msg.append(webSourcesStrip(m.sources))
    if(m.tools?.length) msg.append(toolsUsed(m.tools))
    const links=el('div','links')
    for(const t of children(n).filter(t=>t.anchor.mid===m.id)) {
      const chip=button(t.done?'check':'branch',F.cut(t.title,22),()=>openNode(t),(side===t?'selected ':'')+(t.takeaway?'hasTakeaway':''))
      if(t.takeaway) {
        chip.title=t.title+'\n结论：'+t.takeaway
        chip.append(el('em','chipTake','结'))
      }
      links.append(chip)
    }
    if(links.children.length) msg.append(links)
    if(n?.chapter&&m.role==='assistant'&&['teach','teachPart','teachPage'].includes(m.task)&&latestTeachAssistant) {
      if(!activeTeachSet.has(m)) {
        const older=el('details','prevLecture')
        older.append(el('summary','','历史版本讲解（点击展开）'),msg)
        lectureEls.push(older)
      } else {
        lectureEls.push(msg)
      }
    } else {
      otherEls.push(msg)
    }
  }
  if(n && pending.has(n)) {
    const live=el('div','activity')
    live.id='activity-'+n.id
    const isTeachNow=n?.chapter&&['teach','teachPart','teachPage'].includes(n.messages.at(-1)?.task)
    if(isTeachNow) box.append(...lectureEls,live,...otherEls)
    else box.append(...lectureEls,...otherEls,live)
    drawActivity(n,live)
  } else {
    box.append(...lectureEls,...otherEls)
    if((!n?.link||n?.error||n?.localOnly) && n?.messages.at(-1)?.role==='user') {
      if(n.error) box.append(el('p','error',n.error))
      if(!local) box.append(button('spark',n.error?'重试 / 换助手':'请求回答',()=>retry(n),'border'),button(null,'设置',()=>settings()))
      box.append(button('pen','复制问题 / 粘贴回答',()=>manual(n),'border'))
    }
  }
  const subPages=renderSubPagesFooter(n)
  if(subPages) box.append(subPages)
  scroll.append(box)
  p.append(scroll)
  if(n?.unclear?.length) p.append(unclearQueue(n))
  if(n&&followUpQueueOf(n).length) p.append(followUpQueueBar(n))
  p.append(composer(n))
  return p
}
// "先标后问": mark the unclear spots while reading, then ask about them one by one.
function markUnclear(n,a) {
  n.unclear??=[]
  const dup=n.unclear.find(u=>u.mid===a.mid&&u.start===a.start&&u.end===a.end)
  if(dup) {
    n.unclear=n.unclear.filter(u=>u!==dup)
    save();render()
    return notice('已取消「不懂」标记',()=>{n.unclear.push(dup);save();render()})
  }
  const item={id:F.message('user','x').id,...a}
  n.unclear.push(item)
  save()
  render()
  notice('已标为不懂（再次点击标记可取消）',()=>{n.unclear=n.unclear.filter(u=>u!==item);render();save()})
}
// Open a branch draft on the marked text; the student writes the question (or keeps it short).
function askUnclear(n,u) {
  begin(n,{mid:u.mid,start:u.start,end:u.end,quote:u.quote})
  if(draft) {draft.unclear=u.id;draft.prefill='这里没看懂，请换个说法解释，并举一个例子。'}
  const field=$('.side textarea')
  if(field&&!field.value) {field.value=draft.prefill;field.dispatchEvent(new Event('input'));field.select()}
}
// Ask without typing: each marked spot becomes its own branch, answered in the background.
async function explainUnclear(n,u) {
  if(local) return askUnclear(n,u)
  const engine=prefs.engine||preferred(n)
  if(engine==='manual') return askUnclear(n,u)
  if(engine==='api'&&!apiConfig) return settings('keys')
  const m=n.messages.find(x=>x.id===u.mid)
  if(!m) {n.unclear=n.unclear.filter(x=>x!==u);return render()}
  const q='这里没看懂，请换个说法解释，并举一个例子。'
  const target=F.child(n,{mid:u.mid,start:u.start,end:u.end,quote:u.quote},q)
  target.title='没看懂：'+F.cut(u.quote.replace(/\s+/g,' '),24)
  const root=chain(n)[0]
  const plan=F.route(target,engine,q,{workspace:workspaceOf(target),...((root.study||authOf(engine)==='key')?{tools:false}:{})})
  if(root.study) {
    Study.prepare(root,target,q,plan,false)
    if(Study.stageContextImages) await Study.stageContextImages(root,target,q,plan).catch(()=>{})
    Object.assign(target.messages.at(-1),{studyPrompt:plan.prompt,refs:plan.refs,...(plan.images?.length?{images:plan.images}:{}),...(plan.visualTargets?.length?{visualTargets:plan.visualTargets}:{})})
  }
  if(plan.kind==='blocked') return notice(plan.reason)
  n.unclear=n.unclear.filter(x=>x!==u)
  target.preferred=engine
  nodes.push(target)
  save()
  render()
  await run(target,plan,engine)
}
function unclearQueue(n) {
  const box=el('div','unclearQueue'), list=el('div','unclearList')
  const head=el('div','unclearHead')
  head.append(el('strong','','待问 '+n.unclear.length+' 处'),el('span','small','按顺序问完，问过的会自动移出'))
  const all=button(null,'全部直接解释',async()=>{
    all.disabled=true
    // One after another, so the local service never runs too many at once.
    for(const u of [...n.unclear]) await explainUnclear(n,u)
  },'border')
  head.append(all)
  n.unclear.forEach((u,i)=>{
    const item=el('div','unclearItem')
    const quote=button(null,(i+1)+'. 「'+F.cut(u.quote.replace(/\s+/g,' '),40)+'」',()=>locate(u.mid,'u-'+u.id),'linkBtn','跳到原文')
    item.append(quote,
      button('branch','问',()=>askUnclear(n,u),'border','带着这段原文提问'),
      button('spark','直接解释',()=>explainUnclear(n,u),'border','不用打字，自动建一个分支请助手解释'),
      button('close','',()=>{n.unclear=n.unclear.filter(x=>x!==u);render();save()},'','移出待问'))
    list.append(item)
  })
  box.append(head,list)
  return box
}

function begin(n,a) {
  if(a.quote.length>12000) return notice('引用过长，请划选 12000 字以内的片段')
  center=n
  side=null
  draft={parent:n.id,anchor:a,title:'新追问'}
  render()
  locate(a.mid,'draft')
  $('.side textarea').focus()
}
document.addEventListener('selectionchange',()=>{
  const s=getSelection()
  $('#highlight').hidden=$('#unclear').hidden=ask.hidden=true
  if(!s.rangeCount||s.isCollapsed||dialog.open) return
  const range=s.getRangeAt(0)
  const e=range.commonAncestorContainer
  const elNode=e.nodeType===1?e:e.parentElement
  if(elNode?.closest('.codeBar')) return
  const body=elNode?.closest('.text')
  if(!body) return
  const n=find(body.dataset.node), m=n.messages.find(m=>m.id===body.id)
  const before=range.cloneRange()
  before.selectNodeContents(body)
  before.setEnd(range.startContainer,range.startOffset)
  const raw=range.toString(), value=raw.trim()
  if(!value) return
  const start=before.toString().length+raw.indexOf(value)
  selection={n,a:{mid:m.id,start,end:start+value.length,quote:value}}
  const rect=range.getBoundingClientRect()
  ask.style.top=Math.max(5,rect.top>52?rect.top-48:rect.bottom+4)+'px'
  ask.style.left=Math.max(6,Math.min(innerWidth-130,rect.left+rect.width/2-57))+'px'
  ask.hidden=false
  if(chain(n)[0].study) Study.highlight(rect)
  else {
    const hb=$('#highlight')
    hb.style.top=ask.style.top
    const left=Math.max(4,Math.min(innerWidth-212,rect.left))
    ask.style.left=left+'px';hb.style.left=(left+116)+'px'
    hb.hidden=false;hb.onmousedown=ev=>ev.preventDefault()
    hb.onclick=()=>{
      const {n:sn,a:sa}=selection
      $('#highlight').hidden=$('#unclear').hidden=ask.hidden=true
      getSelection()?.removeAllRanges()
      toggleChatHighlight(sn,sa)
    }
  }
  // "标为不懂" sits right of the other selection buttons.
  const later=$('#unclear'), last=$('#highlight')
  later.style.top=ask.style.top
  later.style.left=Math.min(innerWidth-96,parseFloat(last.style.left)+last.offsetWidth+6)+'px'
  later.hidden=false
})
ask.onmousedown=e=>e.preventDefault()
$('#unclear').onmousedown=e=>e.preventDefault()
$('#unclear').onclick=()=>{
  const {n,a}=selection
  $('#highlight').hidden=$('#unclear').hidden=ask.hidden=true
  getSelection().removeAllRanges()
  markUnclear(n,a)
}
document.addEventListener('scroll',()=>$('#highlight').hidden=$('#unclear').hidden=ask.hidden=true,true)
function bottom(n) {
  if(n!==active()) return
  const scroll=[...document.querySelectorAll('.scroll')].find(s=>s.dataset.node===n.id)
  if(scroll) scroll.scrollTop=scroll.scrollHeight
}
const names={codex:'Codex 订阅',claude:'Claude 订阅',agy:'Antigravity 订阅',workbuddy:'WorkBuddy 本地额度',dsh:'DeepSeek API',api:'API Key',manual:'手动记录'}
const detected={}
let apiConfig, harnessInfo=null
function syncSavedKeyModels() {
  let dirty=false
  for(const [eng,plat] of Object.entries(keyed)) {
    const st=keyStatus?.[plat]
    if(!st?.set||!Array.isArray(st.models)||!st.models.length) continue
    const slot=eng+'@key'
    const t=prefs.models[slot]||={}
    if(t.model&&!st.models.includes(t.model)) {
      if(st.models.length===1) {t.model=st.models[0];t.name=st.models[0]}
      else {delete t.model;delete t.name}
      dirty=true
    } else if(!t.model&&st.models.length===1) {
      t.model=st.models[0];t.name=st.models[0]
      dirty=true
    }
  }
  if(dirty) savePrefs()
}
async function loadConfig() {
  if(local) return
  const notifyOnboard=()=>{document.querySelector('.onboardModal')?.dispatchEvent(new CustomEvent('configloaded'))}
  try {
    for(const e of tooled) api('status',e).then(r=>{detected[e]=r.status;notifyOnboard()}).catch(()=>{})
    harnessInfo=await api('harness','api','').catch(()=>null)
    apiConfig=(await api('status','api')).config
    keyStatus=(await api('keys','api')).keys
    searchStatus=(await api('search-config','api').catch(()=>null))?.config||searchStatus
    syncSavedKeyModels()
    // Migrate legacy direct API or removed DSH selection cleanly to bundled Codex CLI / Claude CLI
    if(prefs.engine==='api'||prefs.engine==='dsh') {
      if(keyStatus.openai?.set) {prefs.engine='codex';prefs.auth.codex='key';prefs.keyAgent='codex'}
      else if(keyStatus.anthropic?.set) {prefs.engine='claude';prefs.auth.claude='key';prefs.keyAgent='claude'}
      else {prefs.engine='codex'}
      savePrefs()
    } else if(!prefs.engine) {
      prefs.engine='codex'
      savePrefs()
    }
    if(tooled.includes(prefs.engine)) loadModels(prefs.engine).catch(()=>{})
    for(const b of document.querySelectorAll('.picker')) b.value=b.value
    notifyOnboard()
  } catch {}
}
function configureAPI(){settings('keys')}

const bySource=n=>Object.keys(names).find(k=>names[k]===n?.source)
const preferred=n=>local?'manual':n?.preferred||n?.thread?.engine||bySource(n)||prefs.engine||'codex'

// Distinguish genuine local-server disconnect errors from client-side fetch TypeErrors (e.g. non-ISO-8859-1 headers).
async function call(path,init) {
  try {return await fetch(path,init)}
  catch(err) {
    if(init?.signal?.aborted) throw err
    const msg=String(err?.message||'')
    if(!msg||/failed to fetch|load failed|networkerror|network request failed|fetch failed|err_connection|econnrefused/i.test(msg)) {
      throw Error('连不上本机的 ForkLearn 服务，请确认它仍在运行，然后刷新页面')
    }
    throw Error('本机请求参数异常：'+msg)
  }
}
async function failure(response) {
  const result=await response.json().catch(()=>({}))
  if(response.status===404&&!result.error) return Error('本机服务是旧版本，请重启 ForkLearn 后刷新页面')
  return Error(result.error||'本机请求失败')
}
async function api(route,engine,body='',thread,signal,source,extra={}) {
  const headers={'Content-Type':'text/plain;charset=UTF-8','X-ForkLearn-Agent':engine,...extra}
  if(source) headers['X-ForkLearn-Source']=source
  if(thread) headers['X-ForkLearn-Thread']=thread
  const response=await call('/api/'+route,{method:'POST',headers,body,signal})
  if(!response.ok) throw await failure(response)
  return response.json()
}
// Preferences kept in this browser: last assistant, model and thinking level per
// assistant, and recently used working directories.
const prefs=(()=>{try{return JSON.parse(localStorage.getItem('forklearn-prefs'))||{}}catch{return {}}})()
prefs.models||={}
const savePrefs=()=>{try{localStorage.setItem('forklearn-prefs',JSON.stringify(prefs))}catch{}}
const tooled=['codex','claude','agy','workbuddy']
const subscriptionEngines=['claude','codex','agy','workbuddy']
// Platforms whose own agent can run on an API key instead of the user's sign-in.
const keyed={codex:'openai',claude:'anthropic'}
let keyStatus={}
let searchStatus={provider:'auto',hasKey:false,base:'',maxResults:5,remembered:false}
function webSourcesStrip(sources) {
  const wrap=el('div','webSourcesBox')
  const head=el('div','webSourcesHead',icon('globe',13),el('span','','联网参考来源（'+sources.length+'）'))
  const list=el('div','webSourcesList')
  for(const src of sources.slice(0,8)) {
    const url=String(src?.url||'').trim()
    if(!/^https?:\/\//i.test(url)) continue
    const a=el('a','webSourceChip')
    a.href=url
    a.target='_blank'
    a.rel='noopener noreferrer'
    a.title=(src.title||url)+(src.snippet?'\n'+src.snippet:'')
    a.append(
      el('span','webSourceTitle',F.cut(src.title||src.domain||url,32)),
      ...(src.domain?[el('span','webSourceDomain',src.domain)]:[])
    )
    list.append(a)
  }
  wrap.append(head,list)
  return wrap
}
prefs.auth||={}
// An engine runs on an API key only when chosen through the picker's API Key source.
const authOf=engine=>keyed[engine]&&prefs.auth[engine]==='key'?'key':'account'
const authHeader=engine=>authOf(engine)==='key'?{'X-ForkLearn-Auth':'key'}:{}
const effortNames={none:'不思考',off:'关闭',low:'低',medium:'中',high:'高',xhigh:'很高',max:'最高'}
const modelLists={}
const vendorOf=m=>m.vendor||(/^claude|^(opus|sonnet|haiku)$/i.test(m.id)?'Claude':/^gemini-pro-orchestrator/i.test(m.id)?'Orchestrator':/^gemini/i.test(m.id)?'Gemini':/^(gpt|o\d|codex)/i.test(m.id)?'OpenAI':/^(hy\d|hunyuan)/i.test(m.id)?'混元':/^deepseek/i.test(m.id)?'DeepSeek':/^glm/i.test(m.id)?'智谱 GLM':/^kimi/i.test(m.id)?'Kimi':'其他')
function parseModelIds(raw) {
  const arr=Array.isArray(raw)?raw:String(raw||'').split(/[\s,，]+/)
  const out=[], seen=new Set()
  for(const item of arr) {
    const id=String(item||'').trim()
    if(!id||seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}
function matchModelTokens(text,tokens) {
  if(!tokens.length) return true
  const hay=String(text||'').toLowerCase()
  return tokens.every(tok=>hay.includes(tok))
}
function filterModelItems(items,query) {
  const tokens=String(query||'').trim().toLowerCase().split(/\s+/).filter(Boolean)
  if(!tokens.length) return items
  return items.filter(item=>{
    if(typeof item==='string') return matchModelTokens(item,tokens)
    return matchModelTokens([item.id,item.name,item.vendor||''].join(' '),tokens)
  })
}
function loadModels(engine,refresh=false) {
  if(!tooled.includes(engine)) return Promise.resolve([])
  const slot=engine+'@'+authOf(engine)
  if(!modelLists[slot]||refresh) modelLists[slot]=api('models',engine,refresh?'refresh':'',undefined,undefined,undefined,authHeader(engine))
    .then(r=>r.models,err=>{delete modelLists[slot];throw err})
  return modelLists[slot]
}

// Small menus anchored to a button, like the model menu in chat apps.
let openPop
function closePopover() {
  if(!openPop) return
  openPop.pop.remove()
  document.removeEventListener('pointerdown',openPop.outside,true)
  document.removeEventListener('keydown',openPop.key,true)
  openPop.anchor?.setAttribute?.('aria-expanded','false')
  openPop=null
}
function popoverAt(x,y,items,cls='') {
  closePopover()
  const pop=el('div','popover '+cls)
  pop.setAttribute('role','menu')
  pop.append(...items)
  ;(document.querySelector('dialog[open]')||document.body).append(pop)
  const place=()=>{
    const w=pop.offsetWidth, h=pop.offsetHeight
    pop.style.left=Math.max(8,Math.min(Math.round(x),innerWidth-w-8))+'px'
    pop.style.top=Math.max(8,Math.min(Math.round(y),innerHeight-h-8))+'px'
  }
  place()
  const outside=e=>{if(!pop.contains(e.target)) closePopover()}
  const key=e=>{if(e.key==='Escape'){e.stopPropagation();e.preventDefault();closePopover()}}
  document.addEventListener('pointerdown',outside,true)
  document.addEventListener('keydown',key,true)
  openPop={pop,anchor:null,outside,key,place}
  pop.querySelector('.option.on,.option,input')?.focus({preventScroll:true})
  return pop
}
function popover(anchor,items,cls='') {
  const again=openPop?.anchor===anchor
  closePopover()
  if(again) return
  const pop=el('div','popover '+cls)
  pop.setAttribute('role','menu')
  pop.append(...items)
  ;(anchor.closest('dialog')||document.body).append(pop)
  const place=()=>{
    const r=anchor.getBoundingClientRect(), w=pop.offsetWidth, h=pop.offsetHeight
    pop.style.left=Math.max(8,Math.min(r.left,innerWidth-w-8))+'px'
    pop.style.top=(r.top-h-8>8?r.top-h-8:Math.min(r.bottom+8,innerHeight-h-8))+'px'
  }
  place()
  const outside=e=>{if(!pop.contains(e.target)&&!anchor.contains(e.target)) closePopover()}
  const key=e=>{
    if(e.key==='Escape') {
      const ae=e.target?.matches?.('.menuSearchInput')?e.target:document.activeElement
      if(ae&&pop.contains(ae)&&ae.matches?.('.menuSearchInput')&&ae.value) {
        e.stopPropagation();e.preventDefault()
        ae.value=''
        ae.dispatchEvent(new Event('input'))
        return
      }
      e.stopPropagation();e.preventDefault();closePopover();anchor.focus()
    }
  }
  document.addEventListener('pointerdown',outside,true)
  document.addEventListener('keydown',key,true)
  anchor.setAttribute('aria-expanded','true')
  openPop={pop,anchor,outside,key,place}
  pop.querySelector('.option.on,.option,input')?.focus({preventScroll:true})
  return pop
}
function option(title,sub,on,pick,cls='') {
  const b=el('button','option'+(on?' on':'')+(cls?' '+cls:''))
  b.type='button'
  b.setAttribute('role','menuitemradio')
  b.setAttribute('aria-checked',on?'true':'false')
  const text=el('span','optionText')
  text.append(el('span','optionTitle',title))
  if(sub) text.append(el('span','optionSub',sub))
  b.append(text,el('span','check',on?'✓':''))
  b.onclick=pick
  return b
}
const menuTitle=text=>el('div','menuTitle',text)
// Sources come first, models second. "API Key" is a source of its own: the user picks
// which agent runs it, the API format, enters the key, then picks a model.
const sources=['codex','claude','agy','workbuddy','apikey','manual'].map(key=>({key,engine:key,name:key==='apikey'?'API Key':names[key]}))
const engineShort={codex:'Codex',claude:'Claude',agy:'Antigravity',workbuddy:'WorkBuddy',manual:'手动'}
const keyAgents={codex:'Codex CLI（默认）',claude:'Claude Code CLI'}
const API_WIRE_FORMATS=[
  ['anthropic','Anthropic Messages (/v1/messages)'],
  ['chat','Chat Completions (/chat/completions)'],
  ['responses','Responses (/responses)']
]
const API_WIRE_LABEL=Object.fromEntries(API_WIRE_FORMATS)
function getVisionCapability(engine,explicitModel='') {
  if(!engine||engine==='manual') return {ok:false,verified:false,model:'',reason:'手动模式不发送图片'}
  const auth=authOf(engine)
  const slotModel=explicitModel||prefs.models[modelSlot(engine)]?.model||''
  if(auth==='key') {
    const platform=keyed[engine], st=keyStatus[platform]||{}
    if(!st.set) return {ok:false,verified:false,model:slotModel,reason:'请先在「设置 → API Key」配置密钥'}
    return {ok:true,verified:true,model:slotModel||st.models?.[0]||''}
  }
  return {ok:true,verified:true,model:slotModel}
}
function resolveActiveEngine() {
  if(prefs.engine&&prefs.engine!=='manual') return prefs.engine
  if(keyStatus.openai?.set) return 'codex'
  if(keyStatus.anthropic?.set) return 'claude'
  for(const e of ['codex','claude','agy','workbuddy']) if(detected[e]==='ready') return e
  throw Error('请先配置 API Key 或登录助手')
}
const keychainNote='记住密钥（系统加密保存）'
const sourceOf=engine=>(keyed[engine]&&authOf(engine)==='key')?'apikey':engine
const modelSlot=engine=>engine+(authOf(engine)==='key'?'@key':'')
function engineLabel(engine) {
  const t=prefs.models[modelSlot(engine)]||{}
  return [authOf(engine)==='key'?'API':engineShort[engine]||names[engine]+'',t.name||'',t.effort?effortNames[t.effort]:''].filter(Boolean).join(' · ')
}
function activeKeyAgent() {
  if(prefs.keyAgent&&keyed[prefs.keyAgent]&&keyStatus[keyed[prefs.keyAgent]]?.set) return prefs.keyAgent
  if(keyStatus.openai?.set) return 'codex'
  if(keyStatus.anthropic?.set) return 'claude'
  return (prefs.keyAgent==='claude')?'claude':'codex'
}
// A button that behaves like a <select>: it has .value (the engine) and fires change.
function enginePicker(initial) {
  const b=el('button','chip picker')
  b.type='button'
  b.title='来源、模型与思考强度'
  b.setAttribute('aria-haspopup','menu')
  let value=local?'manual':initial
  const label=()=>{b.replaceChildren(el('span','ellipsis',engineLabel(value)),icon('down',13))}
  Object.defineProperty(b,'value',{get:()=>value,set:v=>{value=v;label()}})
  const changed=()=>{prefs.engine=value;savePrefs();label();b.dispatchEvent(new Event('change'))}
  b.onclick=()=>{
    const left=el('div','sourceList'), right=el('div','modelPane')
    let current=sourceOf(value), drawing=0
    const status=e=>({ready:'已登录',login:'未登录',missing:'未安装'})[detected[e]]
    for(const src of local?sources.filter(x=>x.key==='manual'):sources) {
      const row=option(src.name,tooled.includes(src.engine)&&status(src.engine)==='未安装'?'未安装':'',src.key===current,()=>pick(src))
      row.dataset.key=src.key
      left.append(row)
    }
    const pop=popover(b,[left,right],'engineMenu')
    if(!pop) return
    function pick(src) {
      current=src.key
      if(src.key==='apikey') {
        const agent=activeKeyAgent()
        for(const e of Object.keys(keyed)) prefs.auth[e]=(e===agent?'key':'account')
        prefs.keyAgent=agent
        value=agent
      } else {
        for(const e of Object.keys(keyed)) prefs.auth[e]='account'
        value=src.engine
      }
      changed()
      draw()
    }
    // Compact API Key panel inside composer menu: shows active CLI/endpoint & quick settings trigger.
    function keySteps(agent) {
      const agentsRow=el('div','segmentRow')
      for(const [e,name] of Object.entries(keyAgents)) {
        agentsRow.append(button(null,name,()=>{
          if(e===agent) return
          for(const k of Object.keys(keyed)) prefs.auth[k]=(k===e?'key':'account')
          prefs.keyAgent=e
          value=e
          changed()
          draw()
        },'segment'+(e===agent?' on':'')))
      }
      right.append(menuTitle('运行 CLI'),agentsRow)
      const platform=keyed[agent], st=keyStatus[platform]||{}
      if(st.set) {
        let hostTxt=''
        try { if(st.base) hostTxt=new URL(st.base).host } catch {}
        const fmtTag=agent==='claude'?'Messages':({chat:'Chat',anthropic:'Messages',responses:'Responses'})[st.wireFormat||'responses']||'Responses'
        const line=el('div','keyLine')
        line.append(
          el('span','',[hostTxt||'官方接口',fmtTag].join(' · ')),
          button(null,'拉取模型',async e=>{
            e.target.disabled=true;e.target.textContent='拉取中…'
            try {
              const r=await api('keys','api',JSON.stringify({action:'refresh',platform}))
              keyStatus=r.keys;syncSavedKeyModels()
              for(const k of Object.keys(modelLists)) delete modelLists[k]
              notice('已拉取 '+r.models.length+' 个模型')
              draw()
            } catch(err) {notice(err.message);e.target.disabled=false;e.target.textContent='拉取模型'}
          },'link'),
          button(null,'设置',()=>{closePopover();settings('keys')},'link')
        )
        right.append(line)
        return true
      }
      const emptyBox=el('div','menuGuideBox')
      emptyBox.append(
        el('p','menuGuideDesc','尚未配置 API Key'),
        el('div','menuGuideActs',button(null,'配置 API Key',()=>{closePopover();settings('keys')},'primary miniGuideBtn'))
      )
      right.append(emptyBox)
      return false
    }
    async function draw() {
      const turn=++drawing, src=sources.find(x=>x.key===current)
      for(const o of left.children) {const on=o.dataset.key===current;o.classList.toggle('on',on);o.querySelector('.check').textContent=on?'✓':''}
      right.replaceChildren(menuTitle(src.name))
      if(src.engine==='manual') {right.append(el('p','menuText','手动复制问题并粘贴回答。'));return openPop?.place()}
      const engine=src.key==='apikey'?value:src.engine
      if(src.key==='apikey'&&!keySteps(engine)) return openPop?.place()
      const showMenuLoginGuide=(errMsg='')=>{
        const g=LOGIN_GUIDES[engine]
        if(!g||src.key==='apikey') return
        const box=el('div','menuGuideBox')
        const st=detected[engine]
        const isAuthErr=st!=='ready'||!errMsg||/未登录|登录|授权|auth|login|credential|401/i.test(errMsg)
        box.append(el('div','menuGuideTitle',st==='missing'?names[engine]+' 未安装':isAuthErr?names[engine]+' 未登录':names[engine]+' 暂时无法加载模型'))
        if(errMsg) box.append(el('div','menuGuideErr',errMsg))
        const actRow=el('div','menuGuideActs')
        const refreshAction=button(null,'刷新',async ev=>{
          ev.currentTarget.disabled=true
          try {
            const r=await api('status',engine)
            detected[engine]=r.status
            await loadModels(engine,true).catch(()=>{})
          } catch {}
          draw()
        },(st==='ready'&&!isAuthErr?'primary':'border')+' miniGuideBtn')
        if(st==='missing'&&(engine==='claude'||engine==='codex'||engine==='agy'||engine==='workbuddy')) {
          const instBtn=button(null,'安装 CLI',async()=>{
            instBtn.disabled=true;instBtn.textContent='安装中…'
            try {
              const r=await api('install-cli','api',JSON.stringify({target:engine}))
              detected[engine]=r.status||'login'
              draw()
            } catch(err) {notice(err.message);instBtn.disabled=false;instBtn.textContent='安装 CLI'}
          },'primary miniGuideBtn')
          actRow.append(instBtn,refreshAction)
        } else if(st==='ready'&&!isAuthErr) {
          const relogBtn=button(null,'重登',()=>triggerBrowserLogin(engine,relogBtn,()=>draw(),engine==='workbuddy'?{method:'internal'}:{}),'border miniGuideBtn')
          actRow.append(refreshAction,relogBtn)
        } else {
          const webLoginBtn=button(null,engine==='workbuddy'?'微信登录':'浏览器登录',()=>triggerBrowserLogin(engine,webLoginBtn,()=>draw(),engine==='workbuddy'?{method:'internal'}:{}),'primary miniGuideBtn')
          actRow.append(webLoginBtn,refreshAction)
        }
        actRow.append(
          button(null,'设置',()=>{closePopover();settings('agents',engine)},'border miniGuideBtn')
        )
        box.append(actRow)
        right.append(box)
        openPop?.place()
      }
      if(src.key!=='apikey'&&(detected[engine]==='login'||detected[engine]==='missing')) {
        showMenuLoginGuide()
      }
      const t=prefs.models[modelSlot(engine)]||={}
      const titleRow=el('div','menuTitleRow',menuTitle('模型'))
      if(src.key!=='apikey') {
        const refreshBtn=button('refresh','刷新列表',async ev=>{
          ev.stopPropagation()
          refreshBtn.disabled=true
          refreshBtn.classList.add('spinning')
          const span=refreshBtn.querySelector('span')
          if(span) span.textContent='刷新中…'
          try {
            const st=await api('status',engine).catch(()=>null)
            if(st?.status) {
              detected[engine]=st.status
              const leftRow=left.querySelector(`[data-key="${engine}"] .optionText`)
              if(leftRow) {
                const subTxt=status(engine)==='未安装'?'未安装':''
                const oldSub=leftRow.querySelector('.optionSub')
                if(subTxt) {
                  if(oldSub) oldSub.textContent=subTxt
                  else leftRow.append(el('span','optionSub',subTxt))
                } else oldSub?.remove()
              }
            }
            const fresh=await loadModels(engine,true)
            notice('已刷新 '+names[engine]+' 模型列表（共 '+fresh.length+' 个）')
            if(pop.isConnected&&turn===drawing) draw()
          } catch(err) {
            notice(err.message||'刷新模型列表失败')
            if(refreshBtn.isConnected) {
              refreshBtn.disabled=false
              refreshBtn.classList.remove('spinning')
              if(span) span.textContent='刷新列表'
            }
          }
        },'menuRefreshBtn','重新获取最新模型列表')
        refreshBtn.dataset.act='refresh-models'
        titleRow.append(refreshBtn)
      }
      const loadingEl=el('div','optionSub loading','正在读取模型…')
      right.append(titleRow,loadingEl)
      openPop?.place()
      let found
      try {found=await loadModels(engine)}
      catch(err) {
        if(turn===drawing) {
          loadingEl.textContent=err.message
          if(src.key!=='apikey'&&detected[engine]!=='login'&&detected[engine]!=='missing') showMenuLoginGuide(err.message)
        }
        return
      }
      if(!pop.isConnected||turn!==drawing) return
      loadingEl.remove()
      // A saved choice can vanish (renamed alias, model withdrawn): fall back cleanly (or auto-select the sole configured API-key model).
      const unblocked=found.filter(m=>!m.blocked)
      if(t.model&&!unblocked.some(m=>m.id===t.model)) {
        if(authOf(engine)==='key'&&unblocked.length===1) {t.model=unblocked[0].id;t.name=unblocked[0].name}
        else {delete t.model;delete t.name}
        savePrefs();label()
      } else if(!t.model&&authOf(engine)==='key'&&unblocked.length===1) {
        t.model=unblocked[0].id;t.name=unblocked[0].name
        savePrefs();label()
      }
      const pickModel=m=>{
        if(m) {t.model=m.id;t.name=m.name} else {delete t.model;delete t.name}
        if(t.effort&&m?.efforts&&!m.efforts.includes(t.effort)) delete t.effort
        savePrefs();label();draw()
      }
      const MENU_PAGE_SIZE=120
      let menuQuery='', menuLimit=MENU_PAGE_SIZE
      const list=el('div','menuList scrollList')
      const renderMenuList=()=>{
        list.replaceChildren()
        const trimmed=menuQuery.trim()
        const filtered=filterModelItems(found,trimmed)
        if(!trimmed) list.append(option('默认','由助手决定',!t.model,()=>pickModel(null)))
        if(!filtered.length) {
          list.append(el('div','menuModelEmpty','未找到匹配的模型'))
          return
        }
        const visible=filtered.slice(0,menuLimit)
        const multiVendor=new Set(visible.map(vendorOf)).size>1
        let group
        for(const m of visible) {
          const g=vendorOf(m)
          if(multiVendor&&g!==group) {group=g;list.append(el('div','groupTitle',g))}
          const row=option(m.name,m.blocked||'',t.model===m.id,()=>pickModel(m))
          row.title=m.id
          row.disabled=!!m.blocked
          list.append(row)
        }
        if(filtered.length>visible.length) {
          const remain=filtered.length-visible.length
          const moreBtn=button(null,'显示更多（还有 '+remain+' 个模型）',ev=>{
            ev.stopPropagation()
            menuLimit+=MENU_PAGE_SIZE
            renderMenuList()
          },'menuModelMore')
          moreBtn.dataset.act='menu-model-more'
          list.append(moreBtn)
        }
      }
      if(found.length>12) {
        const searchWrap=el('div','menuSearchWrap')
        const searchIn=el('input','menuSearchInput')
        searchIn.type='search'
        searchIn.placeholder='搜索模型（共 '+found.length+' 个）…'
        searchIn.dataset.act='menu-model-search'
        searchIn.oninput=()=>{
          menuQuery=searchIn.value
          menuLimit=MENU_PAGE_SIZE
          renderMenuList()
        }
        searchWrap.append(searchIn)
        right.append(searchWrap)
      }
      renderMenuList()
      right.append(list)
      const chosen=found.find(m=>m.id===t.model)
      const levels=chosen?chosen.efforts:['off','low','medium','high','xhigh','max'].filter(e=>found.some(m=>m.efforts.includes(e)))
      if(levels.length) {
        const row=el('div','segmentRow')
        for(const e of [null,...levels])
          row.append(button(null,e?effortNames[e]:'默认',()=>{if(e)t.effort=e;else delete t.effort;savePrefs();label();draw()},'segment'+((t.effort||null)===e?' on':'')))
        right.append(menuTitle('思考强度'),row)
      }
      openPop?.place()
      list.querySelector('.option.on')?.scrollIntoView({block:'nearest'})
    }
    draw()
  }
  label()
  return b
}

// Approval: ask each time (default) or allow everything. Shared by the whole tree.
function approvalChip(root,after) {
  const mode=workspaceOf(root).mode
  const b=button('shield',F.modes[mode].label,null,'chip modeChip'+(mode==='all'?' warn':''),'审批方式')
  b.setAttribute('aria-haspopup','menu')
  b.onclick=()=>{
    const list=el('div','menuList')
    for(const [key,m] of Object.entries(F.modes))
      list.append(option(m.label,m.note,key===mode,()=>{
        const apply=()=>{root.workspace={mode:key};save();after()}
        closePopover()
        // The desktop WebView has no window.confirm (it always answers no), so ask in-app.
        if(key==='all'&&mode!=='all') modal('切换到全部放行？',[el('p','','助手会直接修改文件、运行命令和联网，不再逐项询问。每一步仍会记在回答下方的工具记录里。')],'全部放行',apply,true)
        else apply()
      },key==='all'?'risky':''))
    popover(b,[menuTitle('审批方式 · 整个会话共用'),list],'modeMenu')
  }
  return b
}

const isWinClient=/Win/i.test(navigator.platform||navigator.userAgent||'')
const LOGIN_GUIDES={
  codex:{cmd:'codex login',installCmd:'npm i -g @openai/codex'},
  claude:{cmd:'claude auth login',installCmd:'npm i -g @anthropic-ai/claude-code'},
  agy:{cmd:'agy login',installCmd:isWinClient?'irm https://antigravity.google/cli/install.ps1 | iex':'curl -fsSL https://antigravity.google/cli/install.sh | bash'},
  workbuddy:{cmd:'codebuddy',installCmd:'npm i -g @tencent-ai/codebuddy-code'}
}

function settings(tab='agents',focusEngine='') {
  const tabs=el('div','tabs'), body=el('div','settingsBody')
  const pages={
    agents:['助手订阅',()=>agentsPage(tab==='agents'?focusEngine:'')],
    keys:['API Key',keysPage],
    teach:['讲解要求',()=>Study.teachSettingsPage()],
    data:['外观与数据',usageDataPage],
    about:['关于',aboutPage]
  }
  const activeTab=pages[tab]?tab:'agents'
  for(const [key,[label]] of Object.entries(pages)) {
    const b=button(null,label,()=>{focusEngine='';show(key)},key===activeTab?'selected':'')
    b.dataset.tab=key
    tabs.append(b)
  }
  function show(key) {
    for(const b of tabs.children) b.classList.toggle('selected',b.dataset.tab===key)
    body.replaceChildren(...pages[key][1]())
  }
  modal('设置',[tabs,body])
  $('dialog footer').hidden=true
  show(activeTab)
}
async function triggerBrowserLogin(engine,btnEl,onReady,opts={}) {
  const isRelogin=Boolean(opts?.relogin||detected[engine]==='ready')
  const origLabel=btnEl?.textContent||(isRelogin?'重登':'浏览器登录')
  const restore=()=>{if(btnEl&&btnEl.isConnected){btnEl.disabled=false;btnEl.textContent=origLabel}}
  delete modelLists[engine+'@account']
  if(btnEl) {btnEl.disabled=true;btnEl.textContent='正在打开…'}
  try {
    const loginPayload=opts?.method?JSON.stringify({method:opts.method}):''
    const res=await api('login',engine,loginPayload)
    const loginId=res?.loginId||''
    if(res?.url) window.open(res.url,'_blank','noopener,noreferrer')
    if(btnEl) btnEl.textContent='等待授权…'
    notice('请在浏览器完成授权')
    for(let tries=0;tries<90;tries++) {
      await new Promise(r=>setTimeout(r,2000))
      if(btnEl&&!btnEl.isConnected) return
      try {
        const st=await api('status',engine)
        detected[engine]=st.status
        const ls=st.login
        if(loginId&&ls?.id===loginId) {
          if(ls.active===true) continue
          if(ls.ok===false) {
            notice(names[engine]+(isRelogin?' 未完成重新登录':' 未完成登录'))
            restore()
            onReady?.()
            return
          }
          if(st.status==='ready') {
            delete modelLists[engine+'@account']
            await loadModels(engine,true).catch(()=>{})
            notice(names[engine]+(isRelogin?' 已重新登录，已刷新模型列表':' 已登录'))
            restore()
            onReady?.()
            return
          }
          notice(names[engine]+' 尚未检测到有效登录状态')
          restore()
          onReady?.()
          return
        }
        if(!isRelogin&&!ls&&st.status==='ready') {
          delete modelLists[engine+'@account']
          await loadModels(engine,true).catch(()=>{})
          notice(names[engine]+' 已登录')
          restore()
          onReady?.()
          return
        }
      } catch {}
    }
    restore()
  } catch(err) {
    notice(err.message)
    restore()
  }
}

// Browser-first subscription login cards shared by Settings and Onboarding.
function buildSubscriptionRows({onPickEngine=null,focusEngine=''}={}) {
  const rows=[]
  for(const engine of subscriptionEngines) {
    const g=LOGIN_GUIDES[engine]
    const wrap=el('div','agentBlock')
    const topRow=el('div','agentRow')
    const state=el('span','small agentStatusTag','检查中…')
    const actionHost=el('div','agentActs')
    const cliDet=el('details','cliFallbackDetails')
    if(focusEngine===engine) cliDet.open=true
    const cliSum=el('summary','','命令行方式')
    const cmdCode=el('code','cmdCode',g.cmd)
    const cmdRow=el('div','cmdCopyRow')
    cmdRow.append(
      cmdCode,
      button('copy','复制',async ev=>{
        const btnEl=ev.currentTarget
        const text=cmdCode.textContent||g.cmd
        try {
          await navigator.clipboard.writeText(text)
          btnEl.lastChild.textContent='已复制'
          setTimeout(()=>{if(btnEl.isConnected) btnEl.lastChild.textContent='复制'},1500)
        } catch {notice(text)}
      },'border miniCopyBtn')
    )
    cliDet.append(cliSum,cmdRow)

    let curStatus=detected[engine]||'unknown'
    const drawActions=()=>{
      actionHost.replaceChildren()
      cmdCode.textContent=(curStatus==='missing'&&g.installCmd)?g.installCmd:g.cmd
      if(curStatus==='missing'&&(engine==='claude'||engine==='codex'||engine==='agy'||engine==='workbuddy')) {
        const instBtn=button(null,'安装 CLI',async()=>{
          instBtn.disabled=true;instBtn.textContent='安装中…'
          try {
            const res=await api('install-cli','api',JSON.stringify({target:engine}))
            detected[engine]=res.status||'login'
            await refresh()
          } catch(err) {notice(err.message);instBtn.disabled=false;instBtn.textContent='安装 CLI'}
        },'primary')
        actionHost.append(instBtn)
      } else if(curStatus==='ready') {
        if(onPickEngine) {
          actionHost.append(button(null,'使用',()=>onPickEngine(engine),'primary'))
        }
        const reBtn=button(null,'重登',()=>triggerBrowserLogin(engine,reBtn,()=>refresh(),{relogin:true}),'border')
        actionHost.append(reBtn)
        if(engine==='workbuddy') {
          const intlBtn=button(null,'国际站',()=>triggerBrowserLogin(engine,intlBtn,()=>refresh(),{relogin:true,method:'external'}),'border')
          actionHost.append(intlBtn)
        }
      } else if(curStatus!=='missing') {
        const webBtn=button(null,engine==='workbuddy'?'微信登录':'浏览器登录',()=>triggerBrowserLogin(engine,webBtn,()=>refresh(),engine==='workbuddy'?{method:'internal'}:{}),'primary')
        actionHost.append(webBtn)
        if(engine==='workbuddy') {
          const intlBtn=button(null,'国际站',()=>triggerBrowserLogin(engine,intlBtn,()=>refresh(),{method:'external'}),'border')
          actionHost.append(intlBtn)
        }
      }
      const refBtn=button(null,'刷新',async()=>{
        refBtn.disabled=true
        try {
          await Promise.allSettled([refresh(),loadModels(engine,true)])
          notice('已刷新状态与模型列表')
        } finally {
          if(refBtn.isConnected) refBtn.disabled=false
        }
      },'border')
      actionHost.append(refBtn)
    }
    const refresh=async()=>{
      state.textContent='检测中…'
      state.className='small agentStatusTag'
      try {
        const {status}=await api('status',engine)
        detected[engine]=status
        curStatus=status
        state.textContent=({ready:'已登录',login:'未登录',missing:'未安装',unknown:'未检测'})[status]||'未检测'
        state.classList.toggle('isReady',status==='ready')
        state.classList.toggle('isLogin',status==='login'||status==='missing')
        drawActions()
      } catch {state.textContent='未连接';drawActions()}
    }
    const name=el('div','agentName')
    name.append(el('strong','',names[engine]),state)
    topRow.append(name,actionHost)
    wrap.append(topRow,cliDet)
    rows.push(wrap)
    drawActions()
    refresh()
  }
  return rows
}

function agentsPage(focusEngine='') {
  return buildSubscriptionRows({focusEngine})
}

// Unified clean single-card API Key form: Base URL + 3 standard wire formats + API Key + Model (runs directly in-process, zero CLI required).
function buildUnifiedApiKeyForm({submitLabel='保存',backLabel='',onBack=null,onSaved=null,onGuide=null,prefill=true}={}) {
  const initAgent=prefill?activeKeyAgent():'codex'
  const initPlatform=keyed[initAgent]||'openai'
  const initSt=prefill?(keyStatus[initPlatform]||{}):{}
  const selectedAgent='codex'
  let selectedWire=prefill?(initSt.wireFormat||(initAgent==='claude'?'anthropic':(initSt.preset==='deepseek'?'chat':'responses'))):'chat'

  const card=el('div','keyCard unifiedKeyCard'), form=el('div','apiForm')
  const baseIn=el('input'), wireSel=el('select'), keyIn=el('input'), modelIn=el('input')
  baseIn.placeholder='https://api.example.com/v1（留空则走官方地址）'
  baseIn.value=prefill?(initSt.base||''):''

  for(const [val,txt] of API_WIRE_FORMATS) wireSel.append(new Option(txt,val))
  wireSel.value=selectedWire
  wireSel.onchange=()=>{selectedWire=wireSel.value}

  const quickRow=el('span','baseQuickChips')
  for(const [lbl,url,wf] of [
    ['DeepSeek','https://api.deepseek.com/v1','chat'],
    ['OpenAI','https://api.openai.com/v1','responses'],
    ['Anthropic','https://api.anthropic.com','anthropic']
  ]) {
    quickRow.append(button(null,lbl,()=>{
      baseIn.value=url
      wireSel.value=wf
      selectedWire=wf
    },'chipBtn'))
  }
  const baseHead=el('div','apiFieldHead',el('span','','Base URL'),quickRow)

  keyIn.type='password';keyIn.autocomplete='new-password'
  keyIn.placeholder=prefill&&initSt.set?'已保存，如需更换请重新输入':'sk-...'

  modelIn.value=prefill?(initSt.models||[]).join(', '):''
  modelIn.placeholder='模型 ID，多个用逗号分隔，可点右侧拉取'
  const PICKER_PAGE_SIZE=120
  let discoveredModels=prefill&&Array.isArray(initSt.models)&&initSt.models.length>1?[...initSt.models]:[]
  let modelSearchQuery=''
  let pickerRenderLimit=PICKER_PAGE_SIZE

  const pickerBox=el('div','apiModelPicker');pickerBox.hidden=true
  const pickerBar=el('div','apiModelPickerBar')
  const modelSearchIn=el('input','apiModelSearch')
  modelSearchIn.type='search'
  modelSearchIn.placeholder='搜索模型（支持多关键词，如 deepseek flash）'
  modelSearchIn.dataset.act='api-model-search'
  modelSearchIn.onkeydown=e=>{
    if(e.key==='Enter') {e.preventDefault();e.stopPropagation()}
    else if(e.key==='Escape'&&modelSearchIn.value) {
      e.preventDefault();e.stopPropagation()
      modelSearchIn.value=''
      modelSearchQuery=''
      pickerRenderLimit=PICKER_PAGE_SIZE
      renderModelPicker()
    }
  }
  const pickerMeta=el('div','apiModelMeta')
  const pickerCount=el('span','apiModelCount')
  const pickerActs=el('span','apiModelActs')
  const selectAllBtn=button(null,'全选',()=>{
    const filtered=filterModelItems(discoveredModels,modelSearchQuery)
    if(!filtered.length) return
    const next=parseModelIds([...parseModelIds(modelIn.value),...filtered])
    modelIn.value=next.join(', ')
    renderModelPicker()
  },'link')
  selectAllBtn.dataset.act='api-model-select-all'
  const clearSelBtn=button(null,'清空',()=>{
    modelIn.value=''
    renderModelPicker()
  },'link')
  clearSelBtn.dataset.act='api-model-clear'
  pickerActs.append(selectAllBtn,clearSelBtn)
  pickerMeta.append(pickerCount,pickerActs)
  pickerBar.append(modelSearchIn,pickerMeta)
  const chips=el('div','onboardModelChips apiModelList')
  pickerBox.append(pickerBar,chips)

  const renderModelPicker=()=>{
    const total=discoveredModels.length
    pickerBox.hidden=!total
    if(!total) return
    modelSearchIn.hidden=total<=8
    const selectedArr=parseModelIds(modelIn.value)
    const selectedSet=new Set(selectedArr)
    const filtered=filterModelItems(discoveredModels,modelSearchQuery)
    const q=modelSearchQuery.trim()
    pickerCount.textContent=q
      ?`已选 ${selectedArr.length} · 匹配 ${filtered.length} / ${total}`
      :`已选 ${selectedArr.length} / ${total} 个模型`
    selectAllBtn.textContent=q?'全选匹配':'全选'
    selectAllBtn.disabled=!filtered.length
    clearSelBtn.disabled=!selectedArr.length

    chips.replaceChildren()
    if(!filtered.length) {
      chips.append(el('div','apiModelEmpty','没有匹配的模型，试试换个关键词'))
      return
    }
    const visible=filtered.slice(0,pickerRenderLimit)
    const frag=document.createDocumentFragment()
    for(const mid of visible) {
      const isOn=selectedSet.has(mid)
      const item=button(null,mid,()=>{
        const cur=parseModelIds(modelIn.value)
        const idx=cur.indexOf(mid)
        if(idx>=0) cur.splice(idx,1)
        else cur.push(mid)
        modelIn.value=cur.join(', ')
        renderModelPicker()
      },'chipBtn apiModelItem'+(isOn?' on':''))
      item.title=mid
      item.dataset.modelId=mid
      frag.append(item)
    }
    if(filtered.length>visible.length) {
      const remain=filtered.length-visible.length
      const moreBtn=button(null,'显示更多（还有 '+remain+' 个）',()=>{
        pickerRenderLimit+=PICKER_PAGE_SIZE
        renderModelPicker()
      },'chipBtn apiModelMore')
      moreBtn.dataset.act='api-model-more'
      frag.append(moreBtn)
    }
    chips.append(frag)
  }
  modelSearchIn.oninput=()=>{
    modelSearchQuery=modelSearchIn.value
    pickerRenderLimit=PICKER_PAGE_SIZE
    renderModelPicker()
  }
  modelIn.oninput=()=>{if(discoveredModels.length) renderModelPicker()}
  if(discoveredModels.length) renderModelPicker()

  const hint=el('p','small')
  hint.hidden=true
  const setHint=(msg,isErr=false)=>{hint.textContent=msg;hint.hidden=!msg;hint.classList.toggle('error',isErr)}

  const pullBtn=button(null,'拉取',async()=>{
    setHint('')
    const platform=keyed[selectedAgent]
    const kVal=keyIn.value.trim()
    const st=keyStatus[platform]||initSt
    if(!kVal&&!st.set) return setHint('请先填写 API Key',true)
    pullBtn.disabled=true;pullBtn.textContent='拉取中…'
    try {
      const bVal=baseIn.value.trim()
      const wire=wireSel.value
      const preset=bVal?(/deepseek\.com/i.test(bVal)?'deepseek':'custom'):(wire==='anthropic'?'anthropic':'openai')
      const pullPlatform=kVal?platform:(keyStatus[platform]?.set?platform:initPlatform)
      const payload={action:'discover',platform:pullPlatform,config:{key:kVal,preset,base:bVal,wireFormat:wire}}
      const r=await api('keys','api',JSON.stringify(payload))
      if(r.models?.length) {
        discoveredModels=[...r.models]
        modelSearchQuery=''
        modelSearchIn.value=''
        pickerRenderLimit=PICKER_PAGE_SIZE
        if(!modelIn.value.trim()&&r.models.length===1) modelIn.value=r.models[0]
        renderModelPicker()
        setHint(r.models.length>1
          ?'已拉取 '+r.models.length+' 个模型（可搜索并点选常用模型，或直接点保存导入全部）'
          :'已拉取 1 个模型')
        if(r.models.length>8) requestAnimationFrame(()=>modelSearchIn.focus())
      }
    } catch(err) {setHint(err.message,true)}
    finally {pullBtn.disabled=false;pullBtn.textContent='拉取'}
  },'border')

  const mRow=el('div','pathRow onboardInputRow');mRow.append(modelIn,pullBtn)
  const remember=el('input'), keep=el('label','checkRow')
  remember.type='checkbox';remember.checked=initSt.remembered??true
  keep.append(remember,el('span','',keychainNote))

  const mkField=(lblNode,ctrl)=>{
    const w=el('label','apiField')
    if(typeof lblNode==='string') w.append(el('span','',lblNode),ctrl)
    else w.append(lblNode,ctrl)
    form.append(w)
    return w
  }
  const baseWrap=el('div','apiField')
  baseWrap.append(baseHead,baseIn)
  const keyHead=el('div','apiFieldHead',
    el('span','','API Key'),
    button(null,'DeepSeek 教程',()=>{
      if(onGuide) onGuide()
      else if(typeof openDeepSeekGuideModal==='function') openDeepSeekGuideModal(()=>settings('keys'))
    },'chipBtn dsGuideTriggerBtn')
  )
  const keyWrap=el('div','apiField')
  keyWrap.append(keyHead,keyIn)
  form.append(baseWrap)
  mkField('API 格式',wireSel)
  form.append(keyWrap)
  mkField('模型',mRow)
  form.append(pickerBox)
  form.append(keep)

  const doSave=async()=>{
    setHint('')
    const platform=keyed[selectedAgent]
    const st=keyStatus[platform]||{}
    const kVal=keyIn.value.trim()
    const canReuse=prefill&&!kVal&&(st.set||initSt.set)
    if(!kVal&&!canReuse) return setHint('请填写 API Key',true)
    saveBtn.disabled=true
    try {
      const bVal=baseIn.value.trim()
      const wire=wireSel.value
      const isDeepSeek=/deepseek\.com/i.test(bVal)
      const preset=isDeepSeek?'deepseek':bVal?'custom':(wire==='anthropic'?'anthropic':'openai')
      let modelText=modelIn.value.trim()
      if(!modelText&&discoveredModels.length) {
        modelText=discoveredModels.join(', ')
        modelIn.value=modelText
      }
      if(bVal&&!modelText&&kVal) {
        const disc=await api('keys','api',JSON.stringify({action:'discover',platform,config:{key:kVal,preset,base:bVal,wireFormat:wire}})).catch(()=>null)
        if(disc?.models?.length) {modelText=disc.models.join(', ');modelIn.value=modelText}
        else if(isDeepSeek) {modelText='deepseek-chat';modelIn.value=modelText}
      }
      const config={key:kVal,reuseSaved:canReuse,fromPlatform:initPlatform,remember:remember.checked,preset,base:bVal,wireFormat:wire,models:modelText,visionVerified:true}
      keyStatus=(await api('keys','api',JSON.stringify({platform,config}))).keys
      syncSavedKeyModels()
      for(const k of Object.keys(modelLists)) delete modelLists[k]
      for(const e of Object.keys(keyed)) prefs.auth[e]=(e===selectedAgent?'key':'account')
      prefs.keyAgent=selectedAgent;prefs.engine=selectedAgent
      const parsedModels=modelText.split(/[\s,，]+/).filter(Boolean)
      const firstM=parsedModels.includes('deepseek-chat')?'deepseek-chat':(parsedModels.includes('deepseek-flash')?'deepseek-flash':parsedModels[0])
      if(firstM) prefs.models[selectedAgent+'@key']={model:firstM,name:firstM}
      savePrefs();render()
      notice('API Key 已保存')
      if(onSaved) onSaved()
      else settings('keys')
    } catch(err) {setHint(err.message,true)}
    finally {saveBtn.disabled=false}
  }
  for(const inp of [baseIn,keyIn,modelIn]) inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();doSave()}}

  const actions=el('div','actions')
  const saveBtn=button(null,submitLabel,doSave,'primary')
  if(backLabel&&onBack) {
    actions.append(button(null,backLabel,onBack,'border'))
  } else {
    const anySaved=!!(keyStatus.openai?.set||keyStatus.anthropic?.set)
    const clearBtn=button(null,'清除',async()=>{
      try {
        if(keyStatus.openai?.set) keyStatus=(await api('keys','api',JSON.stringify({platform:'openai',config:null}))).keys
        if(keyStatus.anthropic?.set) keyStatus=(await api('keys','api',JSON.stringify({platform:'anthropic',config:null}))).keys
        for(const k of Object.keys(modelLists)) delete modelLists[k]
        notice('已清除')
        settings('keys')
      } catch(err) {setHint(err.message,true)}
    },'border error')
    clearBtn.hidden=!anySaved
    actions.append(clearBtn)
  }
  actions.append(saveBtn)
  card.append(form,hint,actions)
  return card
}

function buildWebSearchSettingsCard() {
  const card=el('div','keyCard webSearchSettingsCard')
  card.id='web-search-settings'
  const st=searchStatus||{provider:'auto',hasKey:false,base:'',maxResults:5,remembered:false}
  const provSel=el('select')
  const provDefs=[
    ['auto','自动（免配置）'],
    ['native','服务商原生联网'],
    ['bocha','博查 Bocha'],
    ['tavily','Tavily'],
    ['serper','Serper (Google)'],
    ['brave','Brave'],
    ['searxng','自定义 SearXNG']
  ]
  for(const [val,lbl] of provDefs) {
    const o=el('option','',lbl)
    o.value=val
    o.selected=(st.provider||'auto')===val
    provSel.append(o)
  }
  const keyIn=el('input')
  keyIn.type='password'
  keyIn.autocomplete='off'
  keyIn.placeholder=st.hasKey?'已保存，留空沿用':'API Key'
  const baseIn=el('input')
  baseIn.placeholder='https://searx.example.com'
  baseIn.value=st.base||''
  const remember=el('input')
  remember.type='checkbox'
  remember.checked=st.remembered!==false
  const keep=el('label','remember',remember,keychainNote)
  const hint=el('p','small')
  const setHint=(text,bad=false)=>{hint.textContent=text;hint.className=bad?'error':'small';hint.hidden=!text}

  const form=el('div','apiForm')
  const mkField=(labelText,inputEl)=>{
    const w=el('label','apiField',el('span','',labelText),inputEl)
    form.append(w)
    return w
  }
  mkField('搜索引擎',provSel)
  const keyWrap=mkField('搜索 API Key',keyIn)
  const baseWrap=mkField('接口地址',baseIn)
  form.append(keep)

  const syncFields=()=>{
    const p=provSel.value
    const needsKey=['bocha','tavily','serper','brave'].includes(p)
    const needsBase=p==='searxng'
    keyWrap.hidden=!needsKey&&!needsBase
    keyWrap.querySelector('span').textContent=needsBase?'Token（可选）':'搜索 API Key'
    baseWrap.hidden=!needsBase
    keep.hidden=!needsKey&&!needsBase
    setHint('')
  }
  provSel.onchange=syncFields
  syncFields()

  const buildPayload=()=>({
    provider:provSel.value,
    key:keyIn.value.trim(),
    reuseSaved:!!st.hasKey&&!keyIn.value.trim(),
    base:baseIn.value.trim(),
    maxResults:5,
    remember:remember.checked
  })
  const testBtn=button(null,'测试搜索',async()=>{
    testBtn.disabled=true
    setHint('测试中…')
    try {
      const res=await api('search-config','api',JSON.stringify({action:'test',config:buildPayload()}))
      if(res.note) setHint(res.note)
      else if(res.ok) setHint(`测试成功：命中 ${res.count} 条结果`)
      else setHint(res.error||'未检索到结果',true)
    } catch(err) { setHint(err.message,true) }
    finally { testBtn.disabled=false }
  },'border')
  const saveBtn=button(null,'保存',async()=>{
    saveBtn.disabled=true
    try {
      const res=await api('search-config','api',JSON.stringify({config:buildPayload()}))
      searchStatus=res.config||searchStatus
      notice('已保存搜索设置')
      setHint('')
    } catch(err) { setHint(err.message,true) }
    finally { saveBtn.disabled=false }
  },'border')
  const actions=el('div','actions',testBtn,saveBtn)
  card.append(el('div','settingsCardTitle',el('strong','','联网搜索')),form,hint,actions)
  return card
}

function keysPage() {
  const card=buildUnifiedApiKeyForm({submitLabel:'保存'})
  const searchCard=buildWebSearchSettingsCard()
  dialog.addEventListener('close',()=>{for(const i of document.querySelectorAll('.keyCard input[type=password]')) i.value=''},{once:true})
  return [card,searchCard]
}

async function exportDiagnosticsFile() {
  if(local) return notice('离线模式无法收集本机诊断日志')
  try {
    const ux=window.ForkLearnUX
    const est=await ux?.getStorageEstimate?.()
    const stats=ux?.getUsageStats?.()
    const renderDiag=Study.getRenderDiagnostics?.()||null
    const clientInfo={
      theme:ux?.getThemeMode?.()||'system',
      topicCount:nodes.filter(n=>!n.parent&&n.study&&!n.archived).length,
      nodeCount:nodes.length,
      storageUsageMB:est?.usageMB??null,
      storageQuotaMB:est?.quotaMB??null,
      usageSummary:stats?.total||null,
      ...(renderDiag?.renderStats?{renderStats:renderDiag.renderStats}:{}),
      ...(renderDiag?.recentRenderErrors?.length?{recentRenderErrors:renderDiag.recentRenderErrors}:{})
    }
    const res=await api('diagnostics','api',JSON.stringify(clientInfo))
    const stamp=new Date().toISOString().slice(0,10).replace(/-/g,'')
    const url=URL.createObjectURL(new Blob([res.text||JSON.stringify(res.report,null,2)],{type:'text/plain;charset=utf-8'}))
    const link=el('a')
    link.href=url
    link.download='ForkLearn-diagnostics-'+stamp+'.txt'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(url),10000)
    notice('已导出脱敏诊断日志（不含密钥、对话内容与本机路径）')
  } catch(err) {
    notice('导出诊断日志失败：'+err.message)
  }
}

function usageDataPage() {
  const ux=window.ForkLearnUX
  const wrap=el('div','dataSettingsWrap')

  // 1. Appearance / Dark Mode
  const themeCard=el('div','keyCard')
  const themeSeg=el('div','segmentRow')
  const curTheme=ux?.getThemeMode?.()||'system'
  for(const [val,lbl] of [['system','跟随系统'],['light','浅色'],['dark','深色']]) {
    const b=button(null,lbl,()=>{
      ux?.setThemeMode?.(val)
      for(const x of themeSeg.children) x.classList.toggle('on',x.dataset.val===val)
    },'segment'+(curTheme===val?' on':''))
    b.dataset.val=val
    themeSeg.append(b)
  }
  themeCard.append(el('div','settingsCardTitle',el('strong','','外观主题')),themeSeg)

  // 2. Token Usage Dashboard (Tokens ONLY — NO price/RMB estimate)
  const usageCard=el('div','keyCard')
  const stats=ux?.getUsageStats?.()||{total:{calls:0,input:0,output:0,cached:0},today:{calls:0,input:0,output:0,cached:0},byTopic:[]}
  const fmt=n=>ux?.formatTokens?ux.formatTokens(n):String(n||0)
  const hitRate=b=>ux?.cacheHitRate?ux.cacheHitRate(b):0
  const uHead=el('div','settingsCardTitle',
    el('strong','','Token 用量统计'),
    button(null,'清零',()=>{ux?.resetUsage?.();settings('data');notice('已清零本地用量统计')},'border miniBtn')
  )
  const grid=el('div','usageStatGrid')
  const mkStat=(title,b)=>{
    const c=el('div','usageStatBox')
    c.append(
      el('div','usageStatLabel',title),
      el('div','usageStatMain',fmt((b.input||0)+(b.output||0))+' tokens'),
      el('div','small',`${b.calls||0} 次调用 · 输入 ${fmt(b.input)} · 输出 ${fmt(b.output)}`),
      el('div','small',`缓存命中 ${fmt(b.cached)}（${hitRate(b)}%）`)
    )
    return c
  }
  grid.append(mkStat('今日累计',stats.today),mkStat('历史总计',stats.total))
  usageCard.append(uHead,grid)
  if(stats.byTopic.length) {
    const list=el('div','usageTopicList')
    for(const t of stats.byTopic.slice(0,8)) {
      const rowEl=el('div','usageTopicRow')
      rowEl.append(
        el('span','ellipsis',t.title),
        el('span','small',`${t.calls} 次 · 入 ${fmt(t.input)} / 出 ${fmt(t.output)} · 缓存 ${hitRate(t)}%`)
      )
      list.append(rowEl)
    }
    usageCard.append(list)
  }

  // 3. Storage, .forklearn Archive Import, Auto-Snapshot Backup & Restore
  const dataCard=el('div','keyCard')
  const storageLine=el('p','small','正在检测本地存储空间…')
  ux?.getStorageEstimate?.().then(est=>{
    if(!storageLine.isConnected) return
    storageLine.textContent=est
      ?`本机已占用约 ${est.usageMB} MB / 配额 ${est.quotaMB} MB（${est.pct}%）`
      :'本机存储正常，所有资料与记录仅存于本地。'
  })
  const backupActs=el('div','actions')
  const impBtn=button('plus','导入课程包 (.forklearn)',()=>{dialog.close();importDialog()},'border')
  const snapBtn=button('archive','立即备份快照',async()=>{
    if(local) return notice('离线模式暂不支持服务端自动快照')
    snapBtn.disabled=true
    try {
      await ux?.scheduleAutoBackup?.(buildFullBackupSnapshot,{immediate:true})
      notice('已保存本地自动快照')
      loadSnapshots()
    } catch(e) {notice('备份失败：'+e.message)}
    finally {snapBtn.disabled=false}
  },'border')
  backupActs.append(impBtn,...(!local?[snapBtn]:[]))

  const snapList=el('div','snapshotList')
  const loadSnapshots=async()=>{
    if(local) return
    try {
      const {backups}=await api('backup/list','api','')
      if(!snapList.isConnected) return
      snapList.replaceChildren()
      const items=(backups||[]).filter(b=>!b.latest).slice(0,5)
      if(!items.length) {snapList.append(el('p','small','暂无自动快照（数据改动后将自动保存）'));return}
      for(const b of items) {
        const dt=new Date(b.updatedAt).toLocaleString()
        const sz=b.size>=1048576?(b.size/1048576).toFixed(1)+' MB':Math.max(1,Math.round(b.size/1024))+' KB'
        const rEl=el('div','snapshotRow')
        rEl.append(
          el('span','small',`${dt} · ${b.topics} 门课 · ${b.nodeCount} 节点 · ${sz}`),
          button(null,'恢复',async()=>{
            try {
              const {snapshot}=await api('backup/restore','api',JSON.stringify({id:b.id}))
              if(!Array.isArray(snapshot?.nodes)||!snapshot.nodes.length) throw Error('快照为空')
              Study.validate(snapshot.nodes)
              nodes=snapshot.nodes
              center=find(snapshot.center)||nodes.find(n=>!n.parent&&!n.archived)||nodes[0]
              side=find(snapshot.side)||null
              topicTab=!!(center&&chain(center)[0]?.study)
              save();dialog.close();render()
              notice('已从自动快照恢复本地数据')
            } catch(err) {notice('恢复失败：'+err.message)}
          },'border miniBtn')
        )
        snapList.append(rEl)
      }
    } catch {}
  }
  dataCard.append(el('div','settingsCardTitle',el('strong','','课程包与本地快照')),storageLine,backupActs,snapList)
  loadSnapshots()

  // 4. Diagnostics
  const diagCard=el('div','keyCard')
  diagCard.append(
    el('div','settingsCardTitle',
      el('strong','','脱敏诊断日志'),
      button('download','导出诊断日志',exportDiagnosticsFile,'border miniBtn')
    ),
    el('p','small','仅包含版本号、运行环境、并发能力与脱敏请求轨迹，绝不包含 API Key、提问内容或个人路径。')
  )

  wrap.append(themeCard,usageCard,dataCard,diagCard)
  return [wrap]
}

function aboutPage() {
  const FEEDBACK_QQ='69923396'
  const REPO_URL='https://github.com/Ytha2005/ForkLearn'
  const copyQqBtn=button('copy','复制 QQ',async()=>{
    try {
      await navigator.clipboard.writeText(FEEDBACK_QQ)
      copyQqBtn.lastChild.textContent='已复制 ✓'
      notice(`已复制反馈 QQ：${FEEDBACK_QQ}`)
      setTimeout(()=>{copyQqBtn.lastChild.textContent='复制 QQ'},1800)
    } catch { notice(`反馈 QQ：${FEEDBACK_QQ}`) }
  },'border')
  const ghLink=el('a','aboutLink','GitHub 仓库 / 提交 Issue')
  ghLink.href=REPO_URL
  ghLink.target='_blank'
  ghLink.rel='noopener'

  const verText=el('strong','','v1.0.0')
  const updateMsg=el('div','aboutHint','')
  updateMsg.hidden=true
  const applyWrap=el('div','aboutValue')
  const checkBtn=button('spark','检查更新',async()=>{
    checkBtn.disabled=true
    updateMsg.hidden=false
    updateMsg.textContent='正在检查新版本…'
    applyWrap.replaceChildren()
    try {
      const r=await api('update/check','api',JSON.stringify({force:true}))
      if(!r.available) {
        updateMsg.textContent=`当前已是最新版本（v${r.currentVersion}）`
      } else {
        openUpdateModal(r,{manual:true})
      }
    } catch(e) {
      updateMsg.textContent=e.message||'检查更新失败，请稍后重试'
    } finally {
      checkBtn.disabled=false
    }
  },'border')

  if(!local) {
    api('update/status','api','{}').then(st=>{
      if(st?.version) verText.textContent=`v${st.version}`+(st.isHotPatched?'（增量已生效）':'')
    }).catch(()=>{})
  }

  const fbBox=el('div','aboutCard',
    ...(!local?[
      el('div','aboutRow',
        el('div','aboutLabel','当前版本与更新'),
        el('div','aboutValue',verText,checkBtn)
      ),
      updateMsg,
      applyWrap
    ]:[]),
    el('div','aboutRow',
      el('div','aboutLabel','问题反馈与建议'),
      el('div','aboutValue',el('strong','',`QQ：${FEEDBACK_QQ}`),copyQqBtn)
    ),
    el('div','aboutRow',
      el('div','aboutLabel','开源主页'),
      el('div','aboutValue',ghLink)
    ),
    el('p','aboutHint','遇到报错或显示异常时，可点下方「导出脱敏诊断日志」一并发送（不含密钥与本机路径）。')
  )
  return [
    el('p','','ForkLearn 在本机运行，学习资料、笔记与密钥均保存在本地。'),
    fbBox,
    el('div','actions',
      button('download','导出课程包 / 备份',()=>{dialog.close();const r=active()&&chain(active())[0];if(r?.study)exportCourseArchive(r);else exportTree()},'border'),
      ...(!local?[button('shield','导出脱敏诊断日志',exportDiagnosticsFile,'border')]:[]),
      button('help','使用指南',()=>{dialog.close();actions.help?.()},'border')
    )
  ]
}
// New chat is a page, not a dialog: an empty start screen with the composer in the middle.
function newChat() {
  topicTab=false
  center=side=draft=null
  view='read'
  render()
  requestAnimationFrame(()=>$('.home textarea')?.focus())
}
const builtinTemplates=[
  {id:'breakdown',name:'深度拆解',body:'请按「核心本质 → 关键机制 → 典型例子 → 常见误区」四步拆解：\n'},
  {id:'compare',name:'方案对比',body:'请从核心思路、适用场景、优缺点与风险四个维度对比以下方案，最后给出选型建议：\n'},
  {id:'critique',name:'批判审视',body:'请作为严苛评审人，指出下面思路里的隐含假设、逻辑漏洞、边界失效情况与改进方向：\n'},
  {id:'plan',name:'步骤落地',body:'请把下面目标拆解为可执行的阶段步骤、每步验收标准与最容易踩的坑：\n'},
  {id:'recap',name:'阶段收拢',body:'请把我们目前的讨论收拢为一页清晰纪要：1) 已达成结论；2) 关键依据；3) 尚未解决的问题与建议下一步。'}
]
const quickAngles=[
  ['举个例子','请结合一个具体的例子说明这段内容，最好给出一步步的推演。'],
  ['深究原理','为什么会这样设计？背后的底层原理或权衡是什么？'],
  ['边界与反例','这个结论在什么边界条件或场景下会失效？请举一个反例。'],
  ['通俗类比','请用更直观的类比重新解释一遍，避免堆砌术语。']
]
const allTemplates=()=>[...builtinTemplates,...(Array.isArray(prefs.templates)?prefs.templates:[])]
function addTemplateModal(onSaved) {
  const name=el('input'), body=el('textarea')
  name.placeholder='模板名称（例如：代码评审、论文精读）'
  name.maxLength=24
  body.placeholder='输入可复用的结构化提问开头或提示词…'
  body.maxLength=1500
  modal('新建提问模板',[name,body,el('p','small','保存在本机浏览器偏好中，所有会话共用。')],'保存模板',()=>{
    const n=name.value.trim(), b=body.value.trim()
    if(!n||!b) throw Error('请填写模板名称和内容')
    prefs.templates=[...(Array.isArray(prefs.templates)?prefs.templates:[]),{id:'u-'+Date.now().toString(36),name:n,body:b,custom:true}]
    savePrefs()
    notice('已保存模板「'+n+'」')
    onSaved?.()
  })
}
function templateChip(field,onChange) {
  const btn=button('note','模板',()=>{
    const items=[menuTitle('结构化提问模板')]
    const list=el('div','menuList scrollList')
    for(const t of allTemplates()) {
      const row=el('div','tplRow')
      const pick=option(t.name,F.cut(t.body.replace(/\s+/g,' '),42),false,()=>{
        const cur=field.value.trim()
        field.value=cur?(t.body.endsWith('\n')||t.body.endsWith('：')?t.body+cur:cur+'\n\n'+t.body):t.body
        closePopover()
        onChange()
        field.focus()
        field.setSelectionRange(field.value.length,field.value.length)
      })
      row.append(pick)
      if(t.custom) {
        row.append(button('trash','',e=>{
          e.stopPropagation()
          prefs.templates=(prefs.templates||[]).filter(x=>x.id!==t.id)
          savePrefs()
          closePopover()
          notice('已删除模板「'+t.name+'」')
        },'miniBtn','删除模板'))
      }
      list.append(row)
    }
    items.push(list,button('plus','新建自定义模板',()=>{closePopover();addTemplateModal()},'option'))
    popover(btn,items,'tplMenu')
  },'chip tplChip','插入结构化提问模板')
  return btn
}
const starters=[
  '用生活中的例子解释傅里叶变换',
  '请从适用场景、一致性和运维成本对比 Redis 与 PostgreSQL 做任务队列',
  '帮我拆解一下 Transformer 注意力机制与 KV Cache 的设计权衡',
  '把一份复杂技术方案做成结构化决策清单，应该按哪几个维度提问？'
]
function homeView() {
  const wrap=el('div','home'), box=el('div','homeBox')
  const form=el('form','composer homeComposer'), field=el('textarea')
  field.placeholder='输入你想理清的问题…'
  field.maxLength=10000
  field.rows=3
  field.value=inputs.get('home')||''
  const mode=enginePicker(preferred(null))
  const pick={workspace:{mode:prefs.mode==='all'?'all':'ask'}}
  const approval=approvalChip(pick,()=>{prefs.mode=pick.workspace.mode;savePrefs();render()})
  let webSearchOn=false
  const webSearchBtn=button('globe','联网',()=>{
    webSearchOn=!webSearchOn
    webSearchBtn.classList.toggle('on',webSearchOn)
    webSearchBtn.setAttribute('aria-pressed',webSearchOn?'true':'false')
  },'chip webSearchBtn','开启联网搜索（默认关闭；右键配置搜索引擎）')
  webSearchBtn.setAttribute('aria-pressed','false')
  webSearchBtn.oncontextmenu=e=>{e.preventDefault();settings('keys')}
  const send=button('up','',null,'sendBtn')
  send.type='submit'
  send.title='开始'
  const refresh=()=>{
    send.disabled=!field.value.trim()
    approval.hidden=!tooled.includes(mode.value)||authOf(mode.value)==='key'
    webSearchBtn.hidden=local||mode.value==='manual'
    field.style.height='auto'
    field.style.height=Math.min(Math.max(field.scrollHeight,84),280)+'px'
  }
  field.oninput=()=>{inputs.set('home',field.value);refresh()}
  mode.onchange=refresh
  field.onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229) {e.preventDefault();if(!send.disabled) form.requestSubmit()}
  }
  form.onsubmit=e=>{
    e.preventDefault()
    const q=field.value.trim(), engine=mode.value
    if(!q) return
    const root=F.root(F.cut(q.split('\n')[0],48),names[engine],[F.message('user',q)])
    root.preferred=engine
    root.workspace={mode:pick.workspace.mode}
    nodes.unshift(root)
    inputs.delete('home')
    if($('#search')) $('#search').value=''
    openNode(root)
    if(engine==='manual') return manual(root)
    const homePlan=F.route({...root,messages:[]},engine,q,{workspace:root.workspace,...(authOf(engine)==='key'?{tools:false}:{})})
    if(webSearchOn) {homePlan.webSearch=true;homePlan.searchQuery=q}
    run(root,homePlan,engine)
  }
  const bar=el('div','toolbar'), left=el('div','left'), right=el('div','right')
  left.append(approval,webSearchBtn)
  right.append(mode,send)
  bar.append(left,right)
  form.append(field,bar)
  const ideas=el('div','starters')
  for(const t of starters) ideas.append(button(null,t,()=>{field.value=t;inputs.set('home',t);refresh();field.focus()},'starter'))
  box.append(el('h1','homeTitle','今天想理清什么问题？'),el('p','homeSub','主线推进、划词分支、收藏要点、结论汇回主线——让每次深度对话都井井有条。'),form,ideas)
  wrap.append(box)
  refresh()
  requestAnimationFrame(refresh)
  return wrap
}
function historyPicker(initial='codex') {
  const tabs=el('div','tabs'), list=el('div','sessions'), info=el('p')
  let generation=0
  async function show(engine,offset=0) {
    const current=++generation
    if(!offset) list.replaceChildren()
    info.textContent='正在读取本地记录…'
    for(const b of tabs.children) b.classList.toggle('selected',b.dataset.engine===engine)
    try {
      const {items,total}=await api('list',engine,String(offset))
      if(generation!==current) return
      info.textContent=total?'共 '+total+' 个本地记录 · 点击打开并跟随原会话':'未找到本地会话，可以新建会话或导入文件。'
      for(const t of items) {
        const row=button(null,t.title,async()=>{
          row.disabled=true
          try {
            const old=nodes.find(n=>n.link?.key===t.key&&!n.localOnly)
            const data=await api('read',engine,t.key)
            if(generation!==current||!dialog.open) return
            let n=old
            if(n) {
              try {reconcile(n,data)}
              catch {
                n.localOnly=true
                n=null
                notice('保留旧版本与原有引用，重新读取最新正文')
              }
            }
            if(!n) {
              n=F.root(F.cut(t.title,50),names[engine],data.messages.map(m=>F.message(m.role,m.text)))
              // Keep imported local conversations strictly read-only inside ForkLearn (never write ForkLearn content back into external GUI agents!)
              n.link={engine,key:t.key,version:data.version,native:false}
              n.localOnly=true
              nodes.unshift(n)
            }
            dialog.close()
            if($('#search')) $('#search').value=''
            openNode(n)
            bottom(n)
          } catch(err){info.textContent=err.message}
          finally{row.disabled=false}
        },'session')
        row.append(el('small','',new Date(t.modified).toLocaleString('zh-CN')+'  '+t.project))
        list.append(row)
      }
      if(offset+items.length<total) {
        const more=button(null,'更多会话',()=>{more.remove();show(engine,offset+items.length)},'border')
        list.append(more)
      }
    } catch(err){info.textContent=err.message}
  }
  for(const e of ['codex','claude','agy']) {
    const b=button(null,names[e],()=>show(e))
    b.dataset.engine=e
    tabs.append(b)
  }
  modal('从本地会话导入',[tabs,info,list,button('download','从文件或剪贴板导入',importDialog,'border')])
  show(initial)
}
function reconcile(n,data) {
  try {
    n.messages=F.mergeHistory(n.messages,data.messages)
  } catch(err) {
    // Older builds retained injected metadata and commentary. Keep the original
    // message IDs for matching text so highlights survive a reader upgrade.
    if(n.link.native!==undefined) throw err
    const referenced=new Set(nodes.filter(c=>c.parent===n.id&&c.anchor).map(c=>c.anchor.mid))
    const next=data.messages.map(m=>F.message(m.role,m.text))
    const used=new Set()
    for(const m of n.messages) {
      if(!referenced.has(m.id)) continue
      const matches=next.filter(t=>t.role===m.role&&t.text===m.text&&!used.has(t))
      if(matches.length!==1) throw err
      matches[0].id=m.id
      used.add(matches[0])
    }
    if(n.error||n.messages.at(-1)?.role==='user'||next.length===0) throw err
    n.messages=next
  }
  n.link.version=data.version
  n.link.native=data.native
  n.link.codexId=data.codexId
  delete n.link.error
}
let refreshing=false
async function sync(n,force=false) {
  if(!n?.link || n.error||pending.has(n)||n.localOnly||refreshing || (n.link.error&&!force)) return
  const link=n.link
  refreshing=true
  try {
    const last=n.messages.at(-1)
    const data=await api('read',link.engine,link.key+'\n'+(link.native===undefined?'':link.version))
    if(!nodes.includes(n)||link!==n.link||pending.has(n)||n.localOnly||last!==n.messages.at(-1)) return
    if(data.unchanged) {
      if(force) notice('已是最新会话')
      return
    }
    const old=n.messages.length
    // Native storage may briefly contain only the user half of a completed turn.
    if(link.native && data.messages.length<old &&
       data.messages.every((m,i)=>n.messages[i].role===m.role && n.messages[i].text===m.text)) {
      if(force) notice('原会话仍在保存，稍后自动重试')
      return
    }
    reconcile(n,data)
    save()
    if(n.messages.length===old) {if(n===center&&!document.activeElement.matches('textarea')) render();return}
    if(n===center) {
      const scroll=$('.scroll')
      const follow=scroll.scrollTop+scroll.clientHeight>=scroll.scrollHeight-80 && !side && !draft
      render()
      if(follow) bottom(n)
    } else tree()
    notice(n.messages.length>old?'原会话新增 '+(n.messages.length-old)+' 条消息':'已刷新原会话正文')
  } catch(err) {
    if(n.link===link) {
      link.error=err.message
      if(center===n) render()
      notice('同步暂停 · '+err.message)
    }
  } finally {refreshing=false}
}
if(!local) setInterval(()=>{
  if(center&&!document.hidden&&!dialog.open&&getSelection().isCollapsed&&!document.activeElement.matches('textarea,input'))
    sync(chain(center)[0])
},5000)

// Shown only when the destination needs attention: a record that is still followed,
// or a send that would be refused.
function destination(box,plan,following,standalone,toggle) {
  box.hidden=!following&&plan.kind!=='blocked'
  box.classList.toggle('blocked',plan.kind==='blocked')
  const text=plan.kind==='blocked'?plan.reason:plan.kind==='origin'?'写入原会话 · 只发新问题':'独立提问 · 不写入原会话'
  box.replaceChildren(el('span','',text))
  if(following&&toggle) box.append(button(null,standalone?'改回原会话':'改为独立提问',toggle,'link'))
}
function followUpQueueOf(n) {
  return n&&followUpQueues.has(n.id)?followUpQueues.get(n.id):[]
}
function enqueueFollowUp(n,item) {
  if(!n?.id||!item?.text) return false
  let list=followUpQueues.get(n.id)
  if(!list) {list=[];followUpQueues.set(n.id,list)}
  if(list.length>=10) {notice('当前节点最多排队 10 条追问，请稍后再添加');return false}
  list.push(item)
  return true
}
function removeFollowUp(n,itemId) {
  if(!n?.id) return null
  const list=followUpQueues.get(n.id)
  if(!list?.length) return null
  const idx=list.findIndex(x=>x.id===itemId)
  if(idx<0) return null
  const [removed]=list.splice(idx,1)
  if(!list.length) followUpQueues.delete(n.id)
  return removed
}
function clearFollowUpQueue(n) {
  if(n?.id) followUpQueues.delete(n.id)
}
function stopNodeGeneration(n) {
  if(!n) return
  if(typeof n._stopOwn==='function') {n._stopOwn();return}
  pending.get(n)?.abort()
}
function followUpStudyRouteOpts(root,targetNode,engine,isFresh) {
  if(authOf(engine)==='key') return {tools:false}
  if(!root?.study) return {}
  if(!isFresh&&targetNode?.thread?.engine===engine) return {tools:!!targetNode.thread.cwd}
  return {tools:false}
}
async function dispatchFollowUpItem(n,item) {
  if(!n||!item||!nodes.includes(n)||pending.has(n)) return false
  const root=chain(n)[0]
  const ws=workspaceOf(n)
  const engine=item.engine||preferred(n)
  if(engine==='api'&&!apiConfig) {
    inputs.set(n.id,item.text)
    notice('请先在设置里配置 API Key，已保留排队问题到输入框')
    settings('keys')
    render()
    return false
  }
  const extras=(!root?.study&&!item.minimal)?(()=>{
    const brief=item.useBrief&&root?.brief?.trim()?root.brief.trim():''
    const pins=item.usePins?F.pins(nodes,root).map(p=>({title:p.node.title,text:p.text})):[]
    return (brief||pins.length)?{brief,pins}:null
  })():null
  const plan=F.route(n,engine,item.text,{
    standalone:!!item.standalone,
    minimal:!!item.minimal,
    fresh:!!item.fresh,
    workspace:ws,
    extras,
    ...followUpStudyRouteOpts(root,n,engine,!!item.fresh)
  })
  if(root?.study) Study.prepare(root,n,item.text,plan,!!item.minimal)
  if(item.webSearch) {
    plan.webSearch=true
    plan.searchQuery=item.searchQuery||item.text
  }
  if(plan.kind==='blocked') {
    inputs.set(n.id,item.text)
    notice('排队追问无法自动发送：'+(plan.reason||'原会话不可接续')+'，已放回输入框')
    render()
    return false
  }
  n.messages.push(F.message('user',item.text))
  if(plan.detach) n.localOnly=true
  if(root?.study) {
    if(engine!=='manual'&&Study.stageContextImages) {
      await Study.stageContextImages(root,n,item.text,plan).catch(()=>{})
    }
    Object.assign(n.messages.at(-1),{refs:plan.refs,task:plan.task,studyPrompt:plan.prompt,...(plan.images?.length?{images:plan.images}:{}),...(plan.visualTargets?.length?{visualTargets:plan.visualTargets}:{})})
    if(n.chapter) Study.clearFocusAsk?.(root)
  }
  n.preferred=engine
  if(active()===n) bottom(n)
  if(engine==='manual') {render();manual(n,plan.prompt)}
  else run(n,plan,engine)
  return true
}
function drainFollowUpQueue(n) {
  if(!n||!nodes.includes(n)||pending.has(n)||n.error||n._stitching) return false
  const list=followUpQueues.get(n.id)
  if(!list?.length) return false
  const next=list.shift()
  if(!list.length) followUpQueues.delete(n.id)
  dispatchFollowUpItem(n,next)
  return true
}
function interruptAndSendFollowUp(n,itemId) {
  const item=removeFollowUp(n,itemId)
  if(!item) return
  if(!pending.has(n)) {
    delete n.error
    render()
    dispatchFollowUpItem(n,item)
    return
  }
  if(typeof n._stopOwn==='function') {
    n._stopOwn({forInterrupt:true})
    render()
    dispatchFollowUpItem(n,item)
    return
  }
  n._interruptFollowUp=item
  pending.get(n)?.abort()
}
function followUpQueueBar(n) {
  const list=followUpQueueOf(n)
  const isBusy=pending.has(n)
  const box=el('div','followUpQueue')
  const head=el('div','followUpHead')
  head.append(
    el('strong','','排队待发 '+list.length+' 条'),
    el('span','small',isBusy?'本轮回答结束后按顺序自动发送':'当前已暂停自动发送，可手动发送或编辑')
  )
  if(list.length>1) {
    head.append(button(null,'清空',()=>{clearFollowUpQueue(n);render()},'linkBtn'))
  }
  const rows=el('div','followUpList')
  list.forEach((item,idx)=>{
    const row=el('div','followUpItem')
    row.append(el('span','followUpIdx','#'+(idx+1)))
    const txt=el('span','followUpText',F.cut(item.text.replace(/\s+/g,' '),90))
    txt.title=item.text
    row.append(txt)
    const acts=el('span','followUpActs')
    if(idx===0) {
      acts.append(button(null,isBusy?'立即插队':'立即发送',()=>interruptAndSendFollowUp(n,item.id),'linkBtn primaryLink'))
    }
    acts.append(
      button(null,'编辑',()=>{
        const popped=removeFollowUp(n,item.id)
        if(!popped) return
        const cur=(inputs.get(n.id)||'').trim()
        const merged=cur?(popped.text+'\n'+cur):popped.text
        inputs.set(n.id,merged)
        render()
        const ta=document.querySelector(`.pane:has(.scroll[data-node="${n.id}"]) .composer textarea`)||$('.composer textarea')
        if(ta) {ta.focus();ta.setSelectionRange(ta.value.length,ta.value.length)}
      },'linkBtn'),
      button('close','',()=>{removeFollowUp(n,item.id);render()},'miniBtn','移出排队')
    )
    row.append(acts)
    rows.append(row)
  })
  box.append(head,rows)
  return box
}
function composer(n) {
  const outer=el('div','bottom'), form=el('form','composer')
  const field=el('textarea')
  const following=!!n?.link&&!n.localOnly
  let standalone=false
  const where=el('div','destination')
  const isNodeBusy=!!n&&pending.has(n)
  field.placeholder=n
    ?(isNodeBusy?'正在回答中，可继续输入下一条追问（回车自动排队）…':'继续提问…')
    :draft?.kind==='compare'?'确认或微调问题后，选另一模型发送…'
    :draft?.kind==='fork'?'修改问题，从这里开启新分支…'
    :'针对这段原文提问…'
  const key=n?.id??[draft.anchor.mid,draft.anchor.start,draft.anchor.end].join('/')
  field.value=inputs.get(key)??(!n&&draft?.prefill?draft.prefill:'')
  field.maxLength=10000
  field.rows=1
  const mode=enginePicker(preferred(n||center))
  const root=chain(n||center)[0], ws=workspaceOf(n||center)
  const approval=approvalChip(root,()=>render())
  let webSearchOn=false
  const webSearchBtn=button('globe','联网',()=>{
    webSearchOn=!webSearchOn
    webSearchBtn.classList.toggle('on',webSearchOn)
    webSearchBtn.setAttribute('aria-pressed',webSearchOn?'true':'false')
    refresh()
  },'chip webSearchBtn','开启联网搜索：提问时自动检索外部资料并附来源链接（默认关闭；右键配置搜索引擎）')
  webSearchBtn.setAttribute('aria-pressed','false')
  webSearchBtn.oncontextmenu=e=>{e.preventDefault();settings('keys')}
  let minimal=!n&&!!draft?.minimalDefault, fresh=false
  let useBrief=!root.study&&!!root.brief?.trim()&&!n?.thread&&!following
  let usePins=false
  const extrasOf=()=>{
    if(root.study||minimal) return null
    const brief=useBrief&&root.brief?.trim()?root.brief.trim():''
    const pins=usePins?F.pins(nodes,root).map(p=>({title:p.node.title,text:p.text})):[]
    return (brief||pins.length)?{brief,pins}:null
  }
  const send=button('up','',null,'sendBtn')
  send.type='submit'
  send.title=n?(isNodeBusy?'加入排队（本轮回答结束后自动发送）':'发送'):'追问'
  function studyRouteOpts(targetNode,engine,isFresh){
    if(authOf(engine)==='key') return {tools:false}
    if(!root.study) return {}
    if(!targetNode&&draft?.task==='figure'&&draft?.images?.length) return {tools:false}
    if(!isFresh&&targetNode?.thread?.engine===engine) {
      return {tools:!!targetNode.thread.cwd}
    }
    return {tools:false}
  }
  function prepare() {
    const q=field.value.trim()
    const plan=F.route(n||{anchor:draft.anchor,messages:[]},mode.value,q,{standalone,minimal,fresh,workspace:ws,extras:extrasOf(),...studyRouteOpts(n,mode.value,fresh)})
    if(root.study) Study.prepare(root,n,q,plan,minimal)
    return plan
  }
  function refresh() {
    const plan=prepare()
    const busyNow=!!n&&pending.has(n)
    destination(where,plan,following,standalone,()=>{standalone=!standalone;refresh()})
    approval.hidden=!tooled.includes(mode.value)||authOf(mode.value)==='key'||plan.kind==='blocked'
    webSearchBtn.hidden=local||mode.value==='manual'||plan.kind==='blocked'||(following&&!standalone)
    send.classList.toggle('isQueueSend',busyNow)
    send.title=n?(busyNow?'加入排队（本轮回答结束后自动发送）':'发送'):'追问'
    send.disabled=!field.value.trim()||plan.kind==='blocked'
    field.style.height='auto'
    field.style.height=Math.min(field.scrollHeight,240)+'px'
  }
  field.oninput=()=>{inputs.set(key,field.value);refresh()}
  mode.onchange=()=>{minimal=!n&&!!draft?.minimalDefault;fresh=false;refresh()}
  field.onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229) {
      e.preventDefault()
      if(!send.disabled) form.requestSubmit()
    }
  }
  const bar=el('div','toolbar'), left=el('div','left'), right=el('div','right')
  left.append(approval,webSearchBtn)
  right.append(mode,send)
  bar.append(left,right)
  if(root.study&&n?.chapter) {
    const focusStrip=Study.composerFocusBar(root,n,()=>refresh())
    if(focusStrip) form.append(focusStrip)
  }
  if(!n&&!draft?.kind) {
    const angles=el('div','angleBar')
    for(const [label,body] of quickAngles) {
      angles.append(button(null,label,()=>{
        field.value=body
        inputs.set(key,body)
        refresh()
        field.focus()
        field.setSelectionRange(field.value.length,field.value.length)
      },'angleChip'))
    }
    form.append(where,angles,field,bar)
  } else form.append(where,field,bar)
  form.onsubmit=async e=>{
    e.preventDefault()
    const q=field.value.trim()
    const plan=prepare()
    if(send.disabled||!q||plan.kind==='blocked') return
    const engine=mode.value
    if(engine==='api'&&!apiConfig) return settings('keys')
    // Single-slide question ("问这一页" active on a chapter): file uniformly as a child sub-question under this chapter!
    if(root.study&&n?.chapter) {
      const fa=Study.activeFocusAsk?.(root,n)
      if(fa) {
        inputs.delete(key)
        Study.submitSingleSlideQuestion(root,{docObj:fa.docObj,pageIdx:fa.i,question:q,engine})
        return
      }
    }
    // Message queueing: if this node is actively streaming or queued, enqueue the follow-up instead of blocking the user!
    if(n&&pending.has(n)) {
      if(enqueueFollowUp(n,{
        id:F.message('user','q').id,
        text:q,
        engine,
        standalone,
        minimal,
        fresh,
        useBrief,
        usePins,
        webSearch:webSearchOn,
        searchQuery:q,
        createdAt:Date.now()
      })) {
        field.value=''
        inputs.delete(key)
        render()
        const ta=document.querySelector(`.pane:has(.scroll[data-node="${n.id}"]) .composer textarea`)||$('.composer textarea')
        if(ta) ta.focus()
      }
      return
    }
    send.disabled=true
    let target=n
    if(!n) {
      if(draft.excerpt)center.messages.push(draft.excerpt)
      target=F.child(center,draft.anchor,q)
      if(draft.kind==='compare') target.title='对照 · '+(engineShort[engine]||names[engine])+'：'+F.cut(q.split('\n')[0],36)
      if(draft.refs)target.refs=draft.refs
      if(draft.unclear) {
        center.unclear=(center.unclear||[]).filter(u=>u.id!==draft.unclear)
        if(q===draft.prefill) target.title='没看懂：'+F.cut(draft.anchor.quote.replace(/\s+/g,' '),24)
      }
      nodes.push(target)
    } else {
      n.messages.push(F.message('user',q))
      if(plan.detach) n.localOnly=true
    }
    if(root.study) {
      if(engine!=='manual'&&Study.stageContextImages) {
        await Study.stageContextImages(root,target,q,plan).catch(()=>{})
      }
      Object.assign(target.messages.at(-1),{refs:plan.refs,task:plan.task,studyPrompt:plan.prompt,...(plan.images?.length?{images:plan.images}:{}),...(plan.visualTargets?.length?{visualTargets:plan.visualTargets}:{})})
      if(n?.chapter) Study.clearFocusAsk?.(root)
    }
    target.preferred=engine
    if(webSearchOn&&engine!=='manual') {
      plan.webSearch=true
      const secCtx=root?.study?(Study.nodeSection?.(root,target,nodes)?.title||root.title||''):''
      plan.searchQuery=(secCtx&&q.length<28&&!q.includes(secCtx))?(secCtx+' '+q):q
    }
    inputs.delete(key)
    openNode(target,n===center)
    bottom(target)
    if(engine==='manual') manual(target,plan.prompt)
    else run(target,plan,engine)
  }
  refresh()
  requestAnimationFrame(refresh)
  outer.append(form)
  return outer
}
function retry(n) {
  const mode=enginePicker(preferred(n)), preview=el('div','quote promptPreview'), where=el('div','destination')
  const following=!!n.link&&!n.localOnly
  const fresh=el('input')
  fresh.type='checkbox'
  const row=el('label','retry')
  row.append(fresh,following?'改为独立提问（不写入原会话，停止跟随）':'用新会话重新提问')
  const plan=()=>{
    const q=n.messages.at(-1)
    const root=chain(n)[0]
    const hasNativeImgs=Array.isArray(q?.images)&&q.images.length>0
    const needTools=authOf(mode.value)==='key'?false:(root.study?(hasNativeImgs?false:(q?.task==='figure'||(!fresh.checked&&n.thread?.engine===mode.value?!!n.thread.cwd:undefined))):undefined)
    const p=F.route(n,mode.value,q.text,{standalone:fresh.checked,fresh:fresh.checked,workspace:workspaceOf(n),...(needTools!==undefined?{tools:needTools}:{})})
    if(root.study&&q.studyPrompt) p.prompt=q.studyPrompt
    if(hasNativeImgs) p.images=q.images.slice()
    return p
  }
  const status=el('p','small')
  modal('回答这条问题',[mode,where,status,row,preview],'发送',()=>{
    if(mode.value==='manual') {manual(n);return false}
    const retryPlan=plan()
    if(retryPlan.kind==='blocked') throw Error(retryPlan.reason)
    if(mode.value==='api'&&!apiConfig) throw Error('请先在设置里配置 API Key')
    if(retryPlan.detach) n.localOnly=true
    n.preferred=mode.value
    run(n,retryPlan,mode.value)
  })
  const retrySeq=dialog.dataset.seq
  fresh.onchange=mode.onchange=()=>{
    if(!dialog.open||dialog.dataset.seq!==retrySeq) return
    const p=plan()
    where.hidden=p.kind!=='blocked'
    where.classList.add('blocked')
    where.textContent=p.reason||''
    status.textContent=p.kind==='blocked'?'':p.target+' · '+p.context+' · '+p.toolsText
    preview.textContent=p.kind==='blocked'?'可回原 App 继续，或勾选下方「改为独立提问」。':p.prompt
    $('#ok').disabled=p.kind==='blocked'
  }
  mode.onchange()
}
function manual(n,prompt=n.messages.at(-1).studyPrompt||F.prompt(nodes,n)) {
  const field=el('textarea')
  field.placeholder='把模型回答粘贴到这里，或写下自己的理解…'
  const preview=el('textarea')
  preview.value=prompt
  preview.readOnly=true
  const details=el('details')
  details.append(el('summary','','预览问题与上下文'),preview)
  modal('手动接续',[
    el('p','','问题已保存。复制到你常用的模型中，再把回答贴回来。关闭后也可从问题下方继续。'),
    button('copy','复制问题与上下文',async()=>{
      try {await navigator.clipboard.writeText(prompt);field.focus();field.placeholder='已复制，请将模型回答粘贴到这里…'}
      catch{details.open=true;preview.select()}
    },'border'),details,field
  ],'保存回答',()=>{
    if(!field.value.trim()) throw Error('请先粘贴回答')
    if(n.link) n.localOnly=true
    delete n.thread
    delete n.error
    answer(n,field.value,'手动回答')
  })
  field.focus()
}
function isNodeShownInWorkspace(n) {
  if(!n||!center) return false
  const root=chain(n)[0]
  if(view==='map') return root===chain(active())[0]
  if(n===center||n===side||n===active()) return true
  // Topic root overview pane lists every chapter's live taught/quiz state
  if(center.study&&root===center) return true
  // Practice / exam-bank pane reflects background quiz/exam additions for the same topic
  if(center.practice&&root===chain(center)[0]&&(n.practice||n.chapter)) return true
  return false
}
function refreshNodeView(n,{scrollToBottom=false}={}) {
  if(isNodeShownInWorkspace(n)) {
    render()
    if(scrollToBottom) bottom(n)
    return true
  }
  tree()
  const root=n?chain(n)[0]:null
  if(root?.study) {
    Study.syncGlobalProgress?.(root)
    Study.syncChapterHeaderInPlace?.(root)
    Study.refreshOutlineIfOpen?.(root)
  }
  return false
}
function answer(n,text,author,tools,sources) {
  const m=F.message('assistant',text.trim().replace(/\r\n?/g,'\n'),author)
  const prevUser=n.messages.at(-1)
  if(chain(n)[0].study) Object.assign(m,{refs:prevUser?.refs,task:prevUser?.task,...(prevUser?.targetCount?{targetCount:prevUser.targetCount}:{})})
  if(tools?.length) m.tools=tools.slice(-50).map(({title,kind,status,decision})=>({title,kind,status,decision}))
  if(Array.isArray(sources)&&sources.length) {
    m.sources=sources.slice(0,8).map(s=>({title:String(s.title||''),url:String(s.url||''),domain:String(s.domain||''),...(s.snippet?{snippet:String(s.snippet).slice(0,200)}:{})})).filter(s=>/^https?:\/\//i.test(s.url))
  }
  n.messages.push(m)
  if(chain(n)[0].study) Study.answered(n,m)
  save()
  refreshNodeView(n,{scrollToBottom:true})
  setTimeout(()=>{if(nodes.includes(n)&&!pending.has(n)&&!n.error&&!n._stitching) drainFollowUpQueue(n)},0)
}
let progressTicker=0
function ensureProgressTicker() {
  if(progressTicker) return
  progressTicker=setInterval(()=>{
    if(!pending.size) {
      clearInterval(progressTicker)
      progressTicker=0
      return
    }
    const now=Date.now()
    for(const [nd,ctl] of pending) {
      if(!ctl||!activity.has(nd)) continue
      const st=activity.get(nd)
      const box=document.getElementById('activity-'+nd.id)
      if(!box) continue
      const timerEl=box.querySelector('.progTimer')
      if(timerEl&&st.startedAt) timerEl.textContent=((now-st.startedAt)/1000).toFixed(1)+'s'
      if(st.phase==='connecting'&&now-(st.startedAt||now)>=1300) {
        st.phase='thinking'
        drawActivity(nd,box)
      }
    }
  },250)
}

const NON_RETRYABLE_UI_ERR=/(?:401|403|invalid[_\s-]?api[_\s-]?key|API Key 无效|没有权限|没有访问权限|未配置|还没有为 .* 配置|未登录|登录授权失效|登录已失效|订阅额度已用尽|拒绝了当前模型|超出 Codex|安全策略拦截|没有找到对应的本机助手|需要授权|未获授权|无法识别原始会话|已存在)/i
async function run(n,plan,engine) {
  const controller=new AbortController()
  pending.set(n,controller)
  delete n.error
  const initAct=()=>({tools:new Map(),asks:new Map(),engine,startedAt:Date.now(),phase:'connecting',tokens:0,thinkTokens:0,chars:0,thinkChars:0,quizLines:0,text:'',retryAttempt:0})
  activity.set(n,initAct())
  ensureProgressTicker()
  refreshNodeView(n,{scrollToBottom:true})
  const maxRetries=2
  let lastErr=null
  let bestQuizData=null, bestQuizCount=0
  for(let attempt=0;attempt<=maxRetries;attempt++) {
    try {
      const data=await stream(n,engine,plan,controller.signal)
      if(!data.answer) throw Error('未收到有效回答')
      const lastUser=n.messages.at(-1)
      if(lastUser?.task==='quiz'&&window.StudyLib?.parseQuizDetailed) {
        const parsed=window.StudyLib.parseQuizDetailed(data.answer,lastUser.refs||[])
        if(parsed.items.length>bestQuizCount) {
          bestQuizCount=parsed.items.length
          bestQuizData=data
        }
        const totalRows=parsed.items.length+parsed.skipped.length
        const targetNeed=Number(lastUser.targetCount)||0
        const shortOfTarget=targetNeed>0&&parsed.items.length<targetNeed&&parsed.skipped.length>0
        const heavySkip=attempt===0&&parsed.skipped.length>=2&&totalRows>0&&(parsed.skipped.length/totalRows)>=0.35&&(!targetNeed||parsed.items.length<targetNeed)
        if(!parsed.items.length||shortOfTarget||heavySkip) {
          if(!controller.signal.aborted&&attempt<maxRetries) {
            plan={
              ...plan,
              fresh:true,
              prompt:'【格式修正要求】请将下方你刚生成的全部练习题逐题完整改写为严格 `<<<Q ... Q>>>` 块格式（不要遗漏任何一题，不要输出开场白或多余解释）：\n<<<Q\nkind: 题型（单选/多选/判断/填空/名词解释/简答/计算/证明/论述/案例分析/辨析/画图/设计）\nq: 题干全文\nopt: 仅单选/多选用 ¦ 分隔（非选择题填 无）\na: 正确答案全文（多选用 ¦ 分隔）\nwhy: 简明分步解析\nsrc: 来源序号数字\nQ>>>\n\n【待转换题目内容】\n'+String(data.answer).slice(0,18000)
            }
            throw Error(!parsed.items.length?'出题格式解析为 0 题，正在自动修正格式':'部分题目格式偏移，正在自动补齐全部题目')
          }
          if(!bestQuizCount) throw Error('出题格式解析未通过，请点击重试重新生成')
        }
      }
      const finalData=(lastUser?.task==='quiz'&&bestQuizData&&bestQuizCount>0)?bestQuizData:data
      pending.delete(n)
      n.thread=finalData.thread
      n.preferred=engine
      answer(n,finalData.answer,finalData.thread?.model||(plan.source?names[engine]:engineLabel(engine)),used(activity.get(n)),finalData.sources)
      activity.delete(n)
      if(!finalData.thread&&!finalData.native) notice('回答已保存，未取得原生会话编号。')
      return
    } catch(err) {
      lastErr=err
      const act=activity.get(n)
      const ranWriteTool=act&&[...act.tools.values()].some(t=>t.kind!=='read'&&t.kind!=='search')
      const canRetry=!controller.signal.aborted&&attempt<maxRetries&&!ranWriteTool&&!NON_RETRYABLE_UI_ERR.test(String(err?.message||''))
      if(!canRetry) break
      if(act) {
        act.retryAttempt=attempt+1
        act.phase='retrying'
        act.text=''
        act.tokens=0;act.thinkTokens=0;act.chars=0;act.thinkChars=0;act.quizLines=0
        drawActivity(n)
      }
      await new Promise(ok=>setTimeout(ok,1200*(attempt+1)))
      if(controller.signal.aborted) break
      if(act) {act.phase='connecting';drawActivity(n)}
    }
  }
  if(!controller.signal.aborted&&bestQuizData&&bestQuizCount>0) {
    pending.delete(n)
    n.thread=bestQuizData.thread
    n.preferred=engine
    answer(n,bestQuizData.answer,bestQuizData.thread?.model||(plan.source?names[engine]:engineLabel(engine)),used(activity.get(n)))
    activity.delete(n)
    return
  }
  const interruptItem=controller.signal.aborted?n._interruptFollowUp:null
  if(interruptItem) {
    delete n._interruptFollowUp
    const partial=(activity.get(n)?.text||'').trim()
    activity.delete(n)
    pending.delete(n)
    delete n.error
    const note=partial?(partial+'\n\n*（已中断，转而回答后续追问）*'):'*（已中断，转而回答后续追问）*'
    n.messages.push(F.message('assistant',note,engineLabel(engine)))
    save()
    refreshNodeView(n)
    dispatchFollowUpItem(n,interruptItem)
    return
  }
  activity.delete(n)
  pending.delete(n)
  n.error=controller.signal.aborted?'已停止请求':(lastErr?.message||'生成失败')
  refreshNodeView(n,{scrollToBottom:true})
  save()
}
// Study actions ("讲这一节" and the like) send at once: the short line shows in the node,
// the full prompt with source excerpts goes to the assistant the student picked last.
function generate(target,{display,prompt,refs=[],images=[],visualTargets=[],task='',open=true,useTools=false,fresh=false,defaultEffort='',targetCount=0}) {
  if(pending.has(target)) {notice('请等本轮回答结束');return false}
  // The source picked last in any composer, so a click uses what the student just chose.
  const engine=local?'manual':prefs.engine||preferred(target)
  if(engine==='api'&&!apiConfig) {settings('keys');return false}
  if(!nodes.includes(target)) nodes.push(target)
  const imgList=Array.isArray(images)&&images.length?images.slice():[]
  const vTargets=Array.isArray(visualTargets)&&visualTargets.length?visualTargets.slice():[]
  target.messages.push(Object.assign(F.message('user',display),{refs,task,studyPrompt:prompt,...(imgList.length?{images:imgList}:{}),...(vTargets.length?{visualTargets:vTargets}:{}),...(targetCount>0?{targetCount}:{})}))
  const root=chain(target)[0]
  const plan=F.route(target,engine,display,{workspace:workspaceOf(target),fresh,...(root?.study?{tools:!!useTools,readOnly:!!useTools}:{})})
  if(plan.kind==='blocked') {target.error=plan.reason;if(open) openNode(target,true);else refreshNodeView(target);save();return false}
  plan.prompt=prompt
  if(defaultEffort) plan.defaultEffort=defaultEffort
  if(imgList.length) plan.images=imgList
  target.preferred=engine
  // A background action (grading one answer, pre-generating another section) runs without disturbing the page the student is reading.
  if(open) {openNode(target,true);bottom(target)}
  else {refreshNodeView(target);save()}
  let done=Promise.resolve()
  if(engine==='manual') manual(target,prompt)
  else done=run(target,plan,engine)
  return {ok:true,done}
}
let hostSys={cpus:8,totalMemGB:16,freeMemGB:4,load1:0,cliRecommended:11,cliHardCap:16,apiRecommended:16,apiHardCap:32}
function getHostSystemInfo() {return hostSys}
async function loadHostSystemInfo() {
  if(local) return hostSys
  try {
    const r=await call('/api/system',{method:'POST',headers:{'X-ForkLearn-Agent':'api'}})
    if(r.ok) {
      const data=await r.json()
      if(data&&Number.isFinite(data.cpus)) hostSys=data
    }
  } catch {}
  return hostSys
}
function getConcurrencyMode() {
  if(prefs.concurrencyMode==='manual') return 'manual'
  return 'auto'
}
function setConcurrencyMode(mode) {
  prefs.concurrencyMode=mode==='manual'?'manual':'auto'
  savePrefs()
  return prefs.concurrencyMode
}
function getConcurrency(engineHint=null) {
  const eng=engineHint||prefs.engine||'claude'
  const isApiDirect=eng==='api'
  const hardCap=isApiDirect?(hostSys.apiHardCap||32):(hostSys.cliHardCap||16)
  const rec=isApiDirect?(hostSys.apiRecommended||16):(hostSys.cliRecommended||11)
  if(getConcurrencyMode()==='auto') return Math.max(1,Math.min(hardCap,rec))
  return Math.max(1,Math.min(hardCap,Math.round(Number(prefs.concurrency)||rec)))
}
function setConcurrency(v) {
  if(v==='auto'||v===0||v===null||v===undefined) {
    prefs.concurrencyMode='auto'
    delete prefs.concurrency
    savePrefs()
    return getConcurrency()
  }
  const hardCap=hostSys.cliHardCap||24
  prefs.concurrencyMode='manual'
  prefs.concurrency=Math.max(1,Math.min(hardCap,Math.round(Number(v)||hostSys.cliRecommended||11)))
  savePrefs()
  return prefs.concurrency
}
function getLookahead() {
  if(prefs.lookahead===undefined||prefs.lookahead===null) return 3
  return Math.max(0,Math.min(5,Math.round(Number(prefs.lookahead)||0)))
}
function setLookahead(v) {
  prefs.lookahead=Math.max(0,Math.min(5,Math.round(Number(v)||0)))
  savePrefs()
  return prefs.lookahead
}
function getDefaultStudyPrefs() {
  const p=prefs.defaultStudyPrefs
  return {depth:(p?.depth&&['pass','score','deep'].includes(p.depth))?p.depth:'score',style:typeof p?.style==='string'?p.style:''}
}
function setDefaultStudyPrefs({depth,style}) {
  prefs.defaultStudyPrefs={
    depth:['pass','score','deep'].includes(depth)?depth:'score',
    style:String(style||'').trim()
  }
  savePrefs()
  return prefs.defaultStudyPrefs
}
function recordResponseUsage(usage,treeId='') {
  if(!usage||!window.ForkLearnUX?.recordUsage) return
  const r=treeId?find(treeId):null
  window.ForkLearnUX.recordUsage(usage,{topicId:r?.id||treeId||'',topicTitle:r?.title||''})
}
async function controlQueue(body) {
  if(local||!body||typeof body!=='object') return null
  try {
    const r=await call('/api/queue/control',{
      method:'POST',
      headers:{'Content-Type':'application/json;charset=UTF-8','X-ForkLearn-Agent':'api'},
      body:JSON.stringify(body)
    })
    if(!r.ok) return null
    return await r.json()
  } catch {return null}
}
async function fetchQueueStatus() {
  if(local) return null
  try {
    const r=await call('/api/queue/status',{method:'POST',headers:{'X-ForkLearn-Agent':'api'}})
    if(!r.ok) return null
    return await r.json()
  } catch {return null}
}
// Multiplexed batch execution over ONE HTTP NDJSON connection with server-side priority & hardware/rate governor.
// Supports adaptive AIMD auto-throttling notifications via onThrottle, plus per-item promote/cancel events.
async function runBatchAPI(items,{concurrency=null,auto=null,priority=null,batchId='',signal,onBatch,onStart,onProgress,onDone,onError,onThrottle,onPromoted,onCancelled}={}) {
  if(local) throw Error('离线界面不能批量生成，请用 ForkLearn 打开')
  if(!Array.isArray(items)||!items.length) return
  const treeById=new Map(items.map(it=>[it.id,it.tree||'']))
  const useAuto=auto!==null?!!auto:(concurrency===null||concurrency===0||getConcurrencyMode()==='auto')
  const limit=Math.max(1,Math.min(24,Math.round(Number(concurrency)||getConcurrency())))
  const WAVE_MAX=250
  for(let offset=0;offset<items.length;offset+=WAVE_MAX) {
    if(signal?.aborted) break
    const wave=items.slice(offset,offset+WAVE_MAX)
    const reqBody={
      auto:useAuto,
      concurrency:useAuto?'auto':Math.min(limit,wave.length),
      ...(priority!==null&&priority!==undefined?{priority}:{}),
      ...(batchId&&offset===0?{batchId}:{}),
      items:wave
    }
    const response=await call('/api/batch',{
      method:'POST',
      headers:{'Content-Type':'application/json;charset=UTF-8','X-ForkLearn-Agent':'api'},
      body:JSON.stringify(reqBody),
      signal
    })
    if(!response.ok) throw await failure(response)
    const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
    let buf=''
    for(;;) {
      const {value,done}=await reader.read()
      if(done) break
      buf+=value
      let i
      while((i=buf.indexOf('\n'))>=0) {
        const line=buf.slice(0,i);buf=buf.slice(i+1)
        if(!line.trim()) continue
        let e
        try {e=JSON.parse(line)} catch {continue}
        if(e.type==='batch') onBatch?.(e.batchId,e)
        else if(e.type==='start') onStart?.(e.id,e)
        else if(e.type==='progress') onProgress?.(e.id,e)
        else if(e.type==='throttle') onThrottle?.(e)
        else if(e.type==='promoted') onPromoted?.(e.id,e)
        else if(e.type==='cancelled') onCancelled?.(e.id,e)
        else if(e.type==='done') {
          if(e.usage) recordResponseUsage(e.usage,treeById.get(e.id)||'')
          onDone?.(e.id,e)
        }
        else if(e.type==='error') onError?.(e.id,e.error||'生成失败')
      }
    }
  }
}
async function generateTextBatch(entries,signal,{tree='',effort='',concurrency=null,auto=null,priority=null,batchId='',onBatch,onStart,onEachDone,onThrottle,onPromoted,onCancelled}={}) {
  if(local) throw Error('离线界面不能直接生成，请用 ForkLearn 打开')
  const engine=resolveActiveEngine()
  if(engine==='api'&&!apiConfig) throw Error('请先在设置里配置多模态 API Key')
  const t=tooled.includes(engine)?(prefs.models[modelSlot(engine)]||{}):{}
  const auth=authOf(engine)
  const items=entries.map((ent,idx)=>({
    id:ent.id||('b'+idx),
    ...(ent.taskKey?{taskKey:ent.taskKey}:{}),
    ...(ent.priority!==undefined?{priority:ent.priority}:{}),
    agent:engine,
    auth,
    ...(t.model?{model:t.model}:{}),
    ...((ent.effort||effort||t.effort)&&tooled.includes(engine)?{effort:ent.effort||effort||t.effort}:{}),
    ...(tree?{tree}:{}),
    ...(Array.isArray(ent.images)&&ent.images.length?{images:ent.images}:{}),
    mode:ent.tools?'read':'chat',
    studyTools:!!ent.tools,
    ...(Number.isFinite(Number(ent.timeoutMs))&&Number(ent.timeoutMs)>=30000?{timeoutMs:Math.round(Number(ent.timeoutMs))}:{}),
    prompt:ent.prompt
  }))
  const results=new Map()
  await runBatchAPI(items,{
    concurrency,auto,priority,batchId,signal,onBatch,onStart,onThrottle,onPromoted,onCancelled,
    onDone:(id,data)=>{results.set(id,{ok:true,answer:data.answer||''});onEachDone?.(id,true,data.answer||'')},
    onCancelled:(id,ev)=>{results.set(id,{ok:false,cancelled:true,reason:ev?.reason||'cancelled'});onCancelled?.(id,ev)},
    onError:(id,err)=>{results.set(id,{ok:false,error:err});onEachDone?.(id,false,err)}
  })
  return results
}
// Background calls (outline planning, continuations); supports native multimodal images directly in chat mode without escalating to tools.
async function generateText(prompt,signal,{tree='',tools=false,mode='read',effort='',images=[],priority=''}={}) {
  if(local) throw Error('离线界面不能直接生成，请用 ForkLearn 打开')
  const engine=resolveActiveEngine()
  if(engine==='api'&&!apiConfig) throw Error('请先在设置里配置多模态 API Key')
  const tuneHdrs={...tuning(engine,{}),...(effort&&tooled.includes(engine)?{'X-ForkLearn-Effort':effort}:{}),...(priority?{'X-ForkLearn-Priority':String(priority)}:{})}
  const imgHdrs=Array.isArray(images)&&images.length&&tree?{'X-ForkLearn-Images':JSON.stringify(images),'X-ForkLearn-Tree':tree}:{}
  if(tools&&tree&&tooled.includes(engine)) {
    const safeMode=mode==='all'?'read':mode
    const headers={'Content-Type':'text/plain;charset=UTF-8','X-ForkLearn-Agent':engine,'X-ForkLearn-Mode':safeMode,
      'X-ForkLearn-Tree':tree,'X-ForkLearn-Scope':tree,'X-ForkLearn-Study-Tools':'1',...imgHdrs,...tuneHdrs}
    const response=await call('/api/ask',{method:'POST',headers,body:prompt,signal})
    if(!response.ok) throw await failure(response)
    const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
    let buf='',result
    for(;;) {
      const {value,done}=await reader.read()
      if(done) break
      buf+=value
      let i
      while((i=buf.indexOf('\n'))>=0) {
        const line=buf.slice(0,i);buf=buf.slice(i+1)
        if(!line.trim()) continue
        const e=JSON.parse(line)
        if(e.type==='done') result=e
        else if(e.type==='error') throw Error(e.error)
        else if(e.type==='permission'&&e.id) {
          call('/api/permission',{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8','X-ForkLearn-Agent':'api'},body:e.id+'\ndeny'}).catch(()=>{})
        }
      }
    }
    if(!result?.answer) throw Error('助手未返回有效回答')
    return result.answer
  }
  let lastAskErr=null
  for(let attempt=0;attempt<=2;attempt++) {
    try {
      return await watchedAsk(engine,prompt,signal,{'X-ForkLearn-Ephemeral':'1',...((attempt===0||imgHdrs['X-ForkLearn-Tree'])&&tree?{'X-ForkLearn-Tree':tree}:{}),...imgHdrs,...tuneHdrs})
    } catch(err) {
      lastAskErr=err
      if(signal?.aborted||NON_RETRYABLE_UI_ERR.test(String(err?.message||''))||attempt>=2) break
      await new Promise(ok=>setTimeout(ok,1100*(attempt+1)))
    }
  }
  throw lastAskErr?.stalled?Error(lastAskErr.message+'，请重启 ForkLearn 后重试'):(lastAskErr||Error('生成失败'))
}
// One generation over the streaming route, watched step by step: the server answers headers as soon
// as it has the request, and sends a first event once the assistant has started. A request that does
// not reach either step in time is reported as stalled instead of waiting out the five-minute timeout.
async function watchedAsk(engine,prompt,signal,extra,{reachMs=20000,startMs=45000,idleMs=180000}={}) {
  const ctl=new AbortController(), stop=()=>ctl.abort()
  signal?.addEventListener('abort',stop,{once:true})
  let why='',timer
  const arm=(ms,reason)=>{clearTimeout(timer);timer=setTimeout(()=>{why=reason;ctl.abort()},ms)}
  try {
    arm(reachMs,'本机服务没有收到请求')
    const headers={'Content-Type':'text/plain;charset=UTF-8','X-ForkLearn-Agent':engine,'X-ForkLearn-Mode':'chat','X-ForkLearn-Stream':'1',...extra}
    const response=await call('/api/ask',{method:'POST',headers,body:prompt,signal:ctl.signal})
    if(!response.ok) throw await failure(response)
    // Claude Code, Codex and the direct API report as soon as they start; agy and dsh only once they write.
    if(['claude','codex','workbuddy','api'].includes(engine)) arm(startMs,'助手没有启动')
    else arm(idleMs,'模型服务长时间没有输出')
    const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
    let buf='',result
    for(;;) {
      const {value,done}=await reader.read()
      if(done) break
      arm(idleMs,'模型服务长时间没有输出')
      buf+=value
      let i
      while((i=buf.indexOf('\n'))>=0) {
        const line=buf.slice(0,i);buf=buf.slice(i+1)
        if(!line.trim()) continue
        const e=JSON.parse(line)
        if(e.type==='done') {
          if(e.usage) recordResponseUsage(e.usage,extra?.['X-ForkLearn-Tree']||'')
          result=e
        }
        else if(e.type==='error') throw Error(e.error)
      }
    }
    if(!result?.answer) throw Error('助手未返回有效回答')
    return result.answer
  } catch(err) {
    if(why&&!signal?.aborted) throw Object.assign(Error(why),{stalled:why!=='模型服务长时间没有输出'})
    throw err
  } finally {clearTimeout(timer);signal?.removeEventListener('abort',stop)}
}
const kinds={read:'读取',edit:'修改文件',delete:'删除',move:'移动',search:'搜索',execute:'运行命令',fetch:'联网',think:'思考',other:'工具操作'}
// Model and thinking level apply to ForkLearn's own sessions, never to a followed native one.
// HTTP Fetch headers only accept ISO-8859-1 byte strings; URI-encode non-ASCII relay model IDs (e.g. "[渠道]Gemini②").
function encodeModelHeader(model) {
  const s=String(model||'')
  if(!s) return {}
  if(/[^\x20-\x7e]/.test(s)) return {'X-ForkLearn-Model':encodeURIComponent(s),'X-ForkLearn-Model-Enc':'uri'}
  return {'X-ForkLearn-Model':s}
}
function tuning(engine,plan) {
  if(plan.source||!tooled.includes(engine)) return {}
  const t=prefs.models[modelSlot(engine)]||{}
  return {...authHeader(engine),...encodeModelHeader(t.model),...(t.effort?{'X-ForkLearn-Effort':t.effort}:{})}
}
async function stream(n,engine,plan,signal) {
  const sendMode=plan.tools?plan.mode:'chat'
  const root=chain(n)[0]
  const headers={'Content-Type':'text/plain;charset=UTF-8','X-ForkLearn-Agent':engine,'X-ForkLearn-Mode':sendMode,
    'X-ForkLearn-Stream':'1','X-ForkLearn-Tree':root.id,'X-ForkLearn-Scope':n.id,
    ...(root?.study&&plan.tools?{'X-ForkLearn-Study-Tools':'1'}:{}),
    ...(plan.webSearch?{'X-ForkLearn-Web-Search':'1',...(plan.searchQuery?{'X-ForkLearn-Search-Query':encodeURIComponent(String(plan.searchQuery).slice(0,180))}:{})}:{}),
    ...(Array.isArray(plan.images)&&plan.images.length?{'X-ForkLearn-Images':JSON.stringify(plan.images)}:{}),
    ...tuning(engine,plan)}
  if(plan.effort&&tooled.includes(engine)) headers['X-ForkLearn-Effort']=plan.effort
  else if(!headers['X-ForkLearn-Effort']&&plan.defaultEffort&&tooled.includes(engine)) headers['X-ForkLearn-Effort']=plan.defaultEffort
  if(plan.thread) headers['X-ForkLearn-Thread']=plan.thread
  if(plan.source) headers['X-ForkLearn-Source']=plan.source
  const idleCtl=new AbortController()
  const onAbort=()=>idleCtl.abort()
  signal?.addEventListener('abort',onAbort,{once:true})
  if(signal?.aborted) idleCtl.abort()
  let idleTimedOut=false, idleTimer=null
  const idleWatchMs=!plan.tools?105000:0
  const armIdle=()=>{
    if(!(idleWatchMs>0)) return
    clearTimeout(idleTimer)
    idleTimer=setTimeout(()=>{idleTimedOut=true;idleCtl.abort()},idleWatchMs)
  }
  try {
    armIdle()
    const response=await call('/api/ask',{method:'POST',headers,body:plan.prompt,signal:idleCtl.signal})
    if(!response.ok) throw await failure(response)
    // An older service ignores the approval headers and answers with plain JSON.
    if(!response.headers.get('content-type')?.includes('ndjson')) {
      if(!plan.tools) return response.json()
      throw Error('本机服务是旧版本，不支持审批模式。请重启 ForkLearn 后刷新页面')
    }
    const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
    const state=activity.get(n)
    let buf='',result
    for(;;) {
      armIdle()
      const {value,done}=await reader.read()
      if(done) break
      armIdle()
      buf+=value
      let i
      while((i=buf.indexOf('\n'))>=0) {
        const line=buf.slice(0,i)
        buf=buf.slice(i+1)
        if(!line.trim()) continue
        const e=JSON.parse(line)
        if(e.type==='done') {
          if(e.usage) recordResponseUsage(e.usage,root?.id||'')
          result=e
        }
        else if(e.type==='error') throw Error(e.error)
        else if(e.type==='progress'&&state) {
          if(e.phase) state.phase=e.phase
          if(Number.isFinite(e.tokens)) state.tokens=e.tokens
          if(Number.isFinite(e.thinkTokens)) state.thinkTokens=e.thinkTokens
          if(Number.isFinite(e.chars)) state.chars=e.chars
          if(Number.isFinite(e.thinkChars)) state.thinkChars=e.thinkChars
          if(Number.isFinite(e.quizLines)) state.quizLines=e.quizLines
          if(e.reset) state.text=''
          if(typeof e.delta==='string'&&e.delta) state.text+=e.delta
        } else if(e.type==='search'&&state) {
          state.search=e
          if(e.status==='searching'||e.status==='native') state.phase='searching'
          else if(state.phase==='searching') state.phase='thinking'
        } else if(e.type==='tool') state.tools.set(e.id,{...state.tools.get(e.id),...e})
        else if(e.type==='permission') {
          state.asks.set(e.id,e)
          notice('需要你的审批：'+(kinds[e.kind]||'工具操作'))
        } else if(e.type==='resolved'&&state.asks.has(e.id)) mark(state,state.asks.get(e.id),e.decision)
        else if(e.type==='auto') mark(state,state.asks.set('auto-'+state.asks.size,{...e,auto:true}).get('auto-'+(state.asks.size-1)),e.decision,true)
        drawActivity(n)
      }
    }
    if(!result) throw Error('连接中断，未收到回答')
    return result
  } catch(err) {
    if(idleTimedOut&&!signal?.aborted) throw Error('模型服务长时间没有输出，正在自动重试')
    throw err
  } finally {
    clearTimeout(idleTimer)
    signal?.removeEventListener('abort',onAbort)
  }
}
async function decide(n,ask,decision) {
  ask.sending=true
  drawActivity(n)
  try {
    const response=await call('/api/permission',{method:'POST',body:ask.id+'\n'+decision,
      headers:{'Content-Type':'text/plain;charset=UTF-8','X-ForkLearn-Agent':activity.get(n)?.engine||'agy'}})
    if(!response.ok) throw await failure(response)
    mark(activity.get(n)||{tools:new Map()},ask,decision)
  } catch(err) {notice(err.message)}
  ask.sending=false
  drawActivity(n)
}
const verdicts={allow:'已允许',allow_session:'已允许（本会话同类操作不再询问）',deny:'已拒绝'}
// Copies a decision onto the tool line with the same title, so saved answers show why a tool failed.
function mark(state,ask,decision,auto=false) {
  ask.decision=decision
  const tool=[...state.tools.values()].reverse().find(t=>t.title===ask.title&&!t.decision)
  if(tool) tool.decision=(auto?'按模式自动':'')+(decision==='deny'?'拒绝':'允许')
}
const toolText=t=>({completed:'✓',failed:'✗'}[t.status]||'·')+' '+(kinds[t.kind]||'工具')+' · '+t.title+(t.decision?'（'+t.decision+'）':'')
// Assistants without tool events (Claude, some Codex turns) still leave their approvals on record.
function used(state) {
  const list=[...state.tools.values()], titles=new Set(list.map(t=>t.title))
  for(const a of state.asks.values()) if(a.decision&&!titles.has(a.title))
    list.push({title:a.title,kind:a.kind,status:a.decision==='deny'?'failed':'completed',decision:(a.auto?'按模式自动':'')+(a.decision==='deny'?'拒绝':'允许')})
  return list
}
function formatTokenCount(n) {
  const v=Math.max(0,Math.round(Number(n)||0))
  if(!v) return ''
  return v>=1000?(v/1000).toFixed(1)+'k tokens':v+' tokens'
}
function appendStreamCursor(container) {
  const last=container.lastElementChild
  if(!last) return
  if(/^(P|H[1-6]|BLOCKQUOTE)$/.test(last.tagName)) last.append(el('span','streamCursor'))
  else if((last.tagName==='UL'||last.tagName==='OL')&&last.lastElementChild) last.lastElementChild.append(el('span','streamCursor'))
}
function drawActivity(n,box=document.getElementById('activity-'+n.id)) {
  const state=activity.get(n)
  if(!box||!state) return
  const lastTask=n.messages?.at(-1)?.task||''
  const isQuizTask=lastTask==='quiz'||!!n.practice
  const shouldStreamProse=!isQuizTask
  const scrollEl=box.closest('.scroll')
  const nearBottom=scrollEl?(scrollEl.scrollHeight-scrollEl.scrollTop-scrollEl.clientHeight<160):false

  if(!box._liveUI) {
    box.replaceChildren()
    const streamSlot=el('div','streamMsgSlot')
    streamSlot.hidden=true
    const streamArticle=el('article','msg assistant streamingMsg')
    const sHead=el('div','msgHead')
    const sAvatar=el('i','avatar')
    sAvatar.append(icon('spark',16))
    const sAuthor=el('span','streamAuthor',engineLabel(state.engine)||names[state.engine]||'助手')
    sHead.append(sAvatar,sAuthor)
    const sBody=el('div','text markdown streamingBody')
    streamArticle.append(sHead,sBody)
    streamSlot.append(streamArticle)

    const streamQuizSlot=el('div','quizList streamQuizList')
    streamQuizSlot.hidden=true

    const card=el('div','liveProgressCard')
    const head=el('div','progHead')
    const left=el('div','progHeadLeft')
    const pulse=el('i','progPulse')
    const phaseEl=el('span','progPhaseText')
    left.append(pulse,phaseEl)
    const right=el('div','progHeadRight')
    const timerEl=el('span','progTimer')
    const stopBtn=button(null,'停止',()=>stopNodeGeneration(n),'border progStopBtn')
    right.append(timerEl,stopBtn)
    head.append(left,right)
    const track=el('div','progBarTrack')
    const fill=el('div','progBarFill')
    track.append(fill)
    const toolsSlot=el('div','liveToolsSlot')
    toolsSlot.hidden=true
    card.append(head,track,toolsSlot)
    box.append(streamSlot,streamQuizSlot,card)
    box._liveUI={streamSlot,streamQuizSlot,sBody,card,phaseEl,timerEl,track,fill,toolsSlot,renderedText:'',toolsSig:'',lastRenderAt:0,renderTimer:0,streamedQuizCount:0,lastQuizParseLen:0}
  }
  const ui=box._liveUI

  // 1a. Live streaming quiz cards: mount each completed question card one-by-one as soon as its `<<<Q ... Q>>>` block closes!
  if(isQuizTask&&window.StudyLib?.parseStreamingQuizBlocks&&typeof Study?.renderLiveQuizCard==='function') {
    const rawQ=state.text||''
    if(!rawQ&&ui.streamedQuizCount>0) {
      ui.streamedQuizCount=0
      ui.lastQuizParseLen=0
      ui.streamQuizSlot.replaceChildren()
      ui.streamQuizSlot.hidden=true
    } else if(rawQ.length>ui.lastQuizParseLen&&(rawQ.length-ui.lastQuizParseLen>=48||rawQ.includes('Q>>>'))) {
      ui.lastQuizParseLen=rawQ.length
      const lastUser=n.messages?.at(-1)
      const allRefs=lastUser?.refs||[]
      const targetCap=Number(lastUser?.targetCount)||0
      const parsedLive=window.StudyLib.parseStreamingQuizBlocks(rawQ,allRefs)
      const items=targetCap>0?parsedLive.items.slice(0,targetCap):parsedLive.items
      if(items.length>ui.streamedQuizCount) {
        for(let qi=ui.streamedQuizCount;qi<items.length;qi++) {
          const liveCard=Study.renderLiveQuizCard(n,items[qi],qi,allRefs)
          if(liveCard) ui.streamQuizSlot.append(liveCard)
        }
        ui.streamedQuizCount=items.length
        ui.streamQuizSlot.hidden=false
        if(nearBottom&&scrollEl) scrollEl.scrollTop=scrollEl.scrollHeight
      }
      state.quizLines=Math.max(state.quizLines||0,items.length+(parsedLive.hasOpen?1:0))
    }
  }

  // 1b. Live streaming Markdown output (all non-quiz tasks)
  const hasStreamText=shouldStreamProse&&!!state.text.trim()
  ui.streamSlot.hidden=!hasStreamText
  if(hasStreamText) {
    const flushBody=()=>{
      ui.renderTimer=0
      if(!box.isConnected||!activity.has(n)) return
      const st=activity.get(n)
      if(!st||st.text===ui.renderedText) return
      const sc=box.closest('.scroll')
      const stick=sc?(sc.scrollHeight-sc.scrollTop-sc.clientHeight<160):false
      ui.renderedText=st.text
      ui.lastRenderAt=Date.now()
      const visibleStreamText=window.StudyLib?.stripVisualCacheForStream?window.StudyLib.stripVisualCacheForStream(st.text):st.text
      ui.sBody.replaceChildren(window.renderStudy({text:visibleStreamText}))
      appendStreamCursor(ui.sBody)
      if(stick&&sc) sc.scrollTop=sc.scrollHeight
    }
    if(state.text!==ui.renderedText) {
      const now=Date.now()
      if(!ui.renderedText||now-ui.lastRenderAt>=75) {
        if(ui.renderTimer) {clearTimeout(ui.renderTimer);ui.renderTimer=0}
        flushBody()
      } else if(!ui.renderTimer) {
        ui.renderTimer=setTimeout(flushBody,75-(now-ui.lastRenderAt))
      }
    }
  } else if(ui.renderedText) {
    ui.renderedText=''
    ui.sBody.replaceChildren()
  }

  // 2. Compact Claude-style status strip (tokens, not chars; strictly constrained width)
  const waitingPermit=[...state.asks.values()].find(a=>!a.auto&&!a.decision)
  const runningTool=[...state.tools.values()].findLast(t=>t.status==='in_progress')
  const isQueued=state.phase==='queued'
  const elapsedMs=isQueued?0:(Date.now()-(state.startedAt||Date.now()))
  const elapsedSec=isQueued?'排队中':(elapsedMs/1000).toFixed(1)+'s'
  let phaseText='',pct=18
  if(isQueued) {
    phaseText=state.promoted?'已提权为优先任务，正在启动…':'排队中，等待空闲并发槽位…'
    pct=state.promoted?20:10
  } else if(state.phase==='retrying') {
    phaseText='连接波动，正在自动重试（第 '+(state.retryAttempt||1)+' 次）…'
    pct=22
  } else if(state.phase==='searching') {
    phaseText=state.search?.status==='native'?'已启用服务商原生联网搜索，正在检索…':'正在联网搜索「'+F.cut(state.search?.query||'',24)+'」…'
    pct=26
  } else if(waitingPermit) {
    phaseText='等待权限确认 · '+(kinds[waitingPermit.kind]||'工具操作')
    pct=48
  } else if(runningTool) {
    phaseText='正在'+(kinds[runningTool.kind]||'调用工具')+' · '+F.cut(runningTool.title,28)
    pct=46
  } else if(isQuizTask) {
    if(state.phase==='writing'&&(ui.streamedQuizCount>0||state.quizLines>0||state.chars>0)) {
      const doneCnt=ui.streamedQuizCount||0
      const qNo=Math.max(doneCnt+1,state.quizLines||1)
      const tok=formatTokenCount(state.tokens)
      phaseText=(doneCnt>0?'已出 '+doneCnt+' 题 · 正在生成第 '+qNo+' 题':'出题中 · 第 '+qNo+' 题')+(tok?' · '+tok:'')
      pct=Math.min(94,48+Math.round(46*(1-Math.exp(-(state.tokens||state.chars/2||80)/900))))
    } else if(state.phase==='thinking'||elapsedMs>=1200) {
      const tok=formatTokenCount(state.thinkTokens||state.tokens)
      phaseText='思考中'+(tok?' · '+tok:'…')
      pct=34
    } else {
      phaseText='连接中…'
      pct=16
    }
  } else if(hasStreamText) {
    const tok=formatTokenCount(state.tokens)
    phaseText='输出中'+(tok?' · '+tok:'…')
    pct=88
  } else if(state.phase==='thinking'||elapsedMs>=1200) {
    const tok=formatTokenCount(state.thinkTokens||state.tokens)
    phaseText='思考中'+(tok?' · '+tok:'…')
    pct=34
  } else {
    phaseText='连接中…'
    pct=16
  }
  ui.phaseEl.textContent=phaseText
  ui.phaseEl.title=phaseText
  ui.timerEl.textContent=elapsedSec
  ui.card.classList.toggle('isWaitingPermit',!!waitingPermit)
  ui.card.classList.toggle('isStreaming',hasStreamText&&!waitingPermit)
  ui.track.hidden=hasStreamText&&!waitingPermit
  ui.fill.style.width=pct+'%'

  // 3. Tools & approval cards (rebuilt only when tools/approvals state changes so buttons stay clickable)
  const toolsSig=[
    ...[...state.tools.values()].map(t=>t.id+':'+t.status+':'+(t.decision||'')),
    ...[...state.asks.values()].map(a=>a.id+':'+(a.decision||'')+':'+(a.sending?1:0)+':'+(a.auto?1:0))
  ].join('|')
  if(toolsSig!==ui.toolsSig) {
    ui.toolsSig=toolsSig
    ui.toolsSlot.replaceChildren()
    for(const t of state.tools.values()) {
      ui.toolsSlot.append(el('div','toolLine '+(t.status||''),toolText(t).replace(/^·/,'…')))
    }
    const lines=new Set([...state.tools.values()].map(t=>t.title))
    for(const a of state.asks.values()) {
      if(a.auto) {
        if(!lines.has(a.title)) ui.toolsSlot.append(el('div','toolLine','· '+(kinds[a.kind]||'工具')+' · '+a.title+'（按模式自动'+(a.decision==='deny'?'拒绝':'允许')+'）'))
        continue
      }
      const permitCard=el('div','approval'+(a.decision?' done':''))
      permitCard.append(el('strong','','请求'+(kinds[a.kind]||'工具操作')),el('code','',a.title))
      if(a.detail&&a.detail!==a.title) permitCard.append(el('div','small',a.detail))
      if(a.decision) permitCard.append(el('div','verdict',verdicts[a.decision]))
      else {
        const row=el('div','choices')
        const remember=a.kind==='execute'?'本会话允许「'+a.remember+'」命令':'本会话允许此类操作'
        row.append(button(null,'允许一次',()=>decide(n,a,'allow'),'primary'),button(null,remember,()=>decide(n,a,'allow_session'),'border'),
          button(null,'拒绝',()=>decide(n,a,'deny'),'border'))
        for(const b of row.children) b.disabled=!!a.sending
        permitCard.append(row)
        if(!a.shown) {a.shown=true;requestAnimationFrame(()=>permitCard.scrollIntoView({block:'nearest',behavior:'smooth'}))}
      }
      ui.toolsSlot.append(permitCard)
    }
    ui.toolsSlot.hidden=!ui.toolsSlot.children.length
    if(nearBottom&&scrollEl) scrollEl.scrollTop=scrollEl.scrollHeight
  }
}
function toolsUsed(tools) {
  const d=el('details','toolsUsed')
  d.append(el('summary','','使用了 '+tools.length+' 个工具'))
  for(const t of tools) d.append(el('div','toolLine '+(t.status||''),toolText(t)))
  return d
}
async function importArchiveBytes(bytes) {
  if(!window.StudyLib?.unpackCourseArchive) throw Error('当前页面不支持解析 .forklearn 课程包')
  const {nodes:rawNodes,files}=window.StudyLib.unpackCourseArchive(new Uint8Array(bytes))
  const hasCollision=rawNodes.some(t=>find(t.id))
  const imported=hasCollision?window.StudyLib.remapArchiveNodes(rawNodes):rawNodes
  for(const n of imported){delete n.link;delete n.thread;delete n.preferred;delete n.workspace}
  Study.validate(imported)
  const r=imported.find(t=>!t.parent)
  if(r?.study&&files.size&&db) {
    let restoredFiles=0
    for(const d of (r.study.docs||[])) {
      const hit=files.get(d.id)
      if(!hit) continue
      const mime=hit.ext==='pdf'?'application/pdf':hit.ext==='png'?'image/png':/^jpe?g$/.test(hit.ext)?'image/jpeg':'application/octet-stream'
      const blob=new Blob([hit.bytes],{type:mime})
      await new Promise((resolve,reject)=>{
        const tx=db.transaction('data','readwrite')
        tx.objectStore('data').put(blob,'file/'+r.id+'/'+d.id)
        tx.oncomplete=resolve
        tx.onabort=()=>reject(Error('写入课程原文件失败，请检查本地存储空间'))
      })
      delete d.missing
      restoredFiles++
    }
    nodes.unshift(...imported)
    if($('#search')) $('#search').value=''
    topicTab=true
    openNode(r)
    notice(`已导入课程包「${F.cut(r.title,24)}」（含 ${restoredFiles} 份原始资料）`)
    return r
  }
  nodes.unshift(...imported)
  if($('#search')) $('#search').value=''
  topicTab=!!r?.study
  openNode(r)
  notice(`已导入「${F.cut(r.title,24)}」`)
  return r
}
function importDialog() {
  const title=el('input'), source=el('select'), file=el('input'), field=el('textarea')
  title.placeholder='会话标题（可选）'
  title.maxLength=100
  for(const s of ['自动识别','Codex','Claude Code','Antigravity','其他']) source.append(new Option(s))
  field.placeholder='粘贴模型的一段回答、Markdown 或对话 JSON…'
  file.type='file'
  file.accept='.forklearn,.zip,.txt,.md,.jsonl,.json'
  let name='', pendingArchive=null, importSeq=''
  field.oninput=()=>{name='';pendingArchive=null;file.value=''}
  file.onchange=async()=>{
    const f=file.files[0]
    if(!f) return
    const mySeq=importSeq
    const setBusy=busy=>{if(dialog.open&&dialog.dataset.seq===mySeq)$('#ok').disabled=busy}
    name=f.name
    pendingArchive=null
    field.value=''
    if(/\.(?:forklearn|zip)$/i.test(f.name)) {
      if(f.size>512*1024*1024){field.placeholder='课程包超过 512 MB 上限';return}
      setBusy(true)
      try {
        pendingArchive=await f.arrayBuffer()
        field.placeholder='已加载课程包：'+f.name+'（点击下方「导入」立即恢复含原文件）'
      } catch {field.placeholder='读取课程包失败'}
      finally {setBusy(false)}
      return
    }
    if(f.size>32*1024*1024){field.placeholder='文件超过 32 MB，请选择较小文件';return}
    setBusy(true)
    try {field.value=await f.text()}
    catch{field.placeholder='读取失败，请粘贴原文'}
    finally{setBusy(false)}
  }
  modal('导入课程包或会话',[el('p','','支持 .forklearn 完整课程包（含原始课件）、ForkLearn JSON 备份、助手 JSONL 或直接粘贴文本。'),file,field,title,source],'导入',()=>{
    if(pendingArchive) {
      const buf=pendingArchive
      pendingArchive=null
      importArchiveBytes(buf).catch(err=>notice('导入课程包失败：'+err.message))
      return
    }
    const data=F.parse(field.value,name)
    let r
    if(data.nodes) {
      if(data.nodes.some(t=>find(t.id))) throw Error('这棵树已存在。如需恢复，请先导出并移除旧树。')
      for(const n of data.nodes){delete n.link;delete n.thread;delete n.preferred;delete n.workspace}
      Study.validate(data.nodes)
      nodes.unshift(...data.nodes)
      r=data.nodes.find(t=>!t.parent)
    } else {
      const label=title.value.trim()||F.cut(F.visible(data.messages[0]).trim().split('\n')[0],36)||'新会话'
      r=F.root(label,source.selectedIndex?source.value:data.source,data.messages)
      nodes.unshift(r)
    }
    if($('#search')) $('#search').value=''
    openNode(r)
    if(!data.nodes) bottom(r)
  })
  importSeq=dialog.dataset.seq
}
async function exportCourseArchive(r) {
  r=r||chain(active())[0]
  if(!r) return
  if(!window.StudyLib?.packCourseArchive) return exportTree()
  notice('正在打包完整课程包…')
  try {
    const group=nodes.filter(n=>chain(n)[0]===r)
    const docFiles=[]
    if(r.study&&db) {
      for(const d of (r.study.docs||[])) {
        try {
          const blob=await new Promise((resolve,reject)=>{
            const tx=db.transaction('data','readonly')
            const req=tx.objectStore('data').get('file/'+r.id+'/'+d.id)
            req.onsuccess=()=>resolve(req.result)
            req.onerror=()=>reject(req.error)
          })
          if(blob) {
            const bytes=new Uint8Array(await blob.arrayBuffer())
            docFiles.push({docId:d.id,ext:d.ext||'bin',bytes})
          }
        } catch {}
      }
    }
    const packed=window.StudyLib.packCourseArchive({root:r,groupNodes:group,docFiles})
    const url=URL.createObjectURL(new Blob([packed],{type:'application/octet-stream'}))
    const link=el('a')
    link.href=url
    link.download='ForkLearn-'+F.cut(r.title,40).replace(/[\\/:*?"<>|]/g,'_')+'.forklearn'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(url),15000)
    notice(`已导出完整课程包（含 ${docFiles.length} 份原始资料）`)
  } catch(err) {
    notice('导出课程包失败：'+err.message)
  }
}
function exportTree() {
  const r=chain(active())[0]
  const group=nodes.filter(n=>chain(n)[0]===r).map(({thread,link,preferred,error,workspace,...node})=>node)
  const url=URL.createObjectURL(new Blob([JSON.stringify({format:'forklearn/v1',nodes:group},null,2)],{type:'application/json'}))
  const link=el('a')
  link.href=url
  link.download='ForkLearn-'+F.cut(r.title,40)+'.json'
  if(r.study)notice('已导出轻量 JSON（不含原文件）；如需发给同学或换设备建议使用 .forklearn 课程包。')
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),10000)
}
function exportMenu(anchor) {
  const r=chain(active())[0]
  if(!r) return
  const todoCount=nodes.filter(t=>chain(t)[0]===r&&!t.archived&&t.parent&&!t.done).length
  const items=[
    ...(r.study?[
      option('导出完整课程包（.forklearn）','含大纲、精讲、题库、笔记与全部原始课件，一键发给同学或换电脑恢复',false,()=>{closePopover();exportCourseArchive(r)}),
      option('导出当前章节 / 课程 Markdown','完整导出精讲原文、公式与追问，不截断字数，适合平板或阅读器离线查看',false,()=>{closePopover();exportMapModal(r,active()?.chapter?'branch':'all',active()?.id)})
    ]:[]),
    option('导出结构化 Markdown 纪要','含会话背景、核心结论、收藏要点与待探索清单',false,()=>{closePopover();exportMapModal(r,'digest',active()?.id)}),
    option('导出对话树 / 路径 Markdown','按树结构、当前路径或待复习分支导出 .md',false,()=>{closePopover();exportMapModal(r,todoCount?'review':'all',active()?.id)}),
    option('导出轻量 JSON 备份','仅含文本与学习记录，不含原始 PDF/PPT 文件',false,()=>{closePopover();exportTree()}),
    option('导入课程包 / 备份','从 .forklearn 课程包或 JSON 恢复',false,()=>{closePopover();importDialog()})
  ]
  popover(anchor,[menuTitle('导出与迁移'),...items],'textMenu')
}
let showArchived=false
const openShelves=new Set()
function archiveButton(n,cls='') {
  const label=n.archived?'恢复':'归档'
  const trigger=button('archive','',()=>{
    const items=[]
    if(!n.parent&&!n.archived) items.push(button('pin',n.pinned?'取消置顶':'置顶会话',()=>{closePopover();n.pinned=!n.pinned;save();render()},'option'))
    items.push(button('tag',n.label?'修改标签':'加标签',()=>{closePopover();labelNode(n,render)},'option'))
    if(n.parent&&!n.archived) items.push(button('note',n.takeaway?'修改结论':'记录结论',()=>{closePopover();editTakeaway(n)},'option'))
    const keep=button('archive',label,()=>{closePopover();archive(n,!n.archived)},'option')
    const del=button('trash','删除',()=>{closePopover();confirmDelete(n)},'option remove')
    items.push(keep,del)
    for(const item of items) item.setAttribute('role','menuitem')
    const pop=popover(trigger,items,'archiveMenu')
    if(!pop) return
    pop.setAttribute('aria-label',n.title)
    pop.onkeydown=e=>{
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault()
        const cur=items.indexOf(e.target)
        const next=(cur+(e.key==='ArrowDown'?1:-1)+items.length)%items.length
        items[next].focus()
      }
      if(e.key==='Tab') {closePopover();trigger.focus()}
    }
  },cls,'管理'+(n.parent?'分支':n.study?'学习主题':'会话'))
  trigger.setAttribute('aria-haspopup','menu')
  trigger.setAttribute('aria-expanded','false')
  return trigger
}
// Archiving hides without deleting: a root takes its whole conversation tree out of the sidebar,
// a branch (say, a follow-up asked by mistake) leaves its parent's highlights, chips and tree map.
function archive(n,on) {
  if(!n.parent) return archiveTree(n,on)
  const parent=find(n.parent)
  if(on) n.archived=true
  else delete n.archived
  if(on&&active()&&chain(active()).includes(n)) openNode(parent,true)
  else render()
  save()
  if(on) notice('已归档分支「'+F.cut(n.title,20)+'」，可在「'+F.cut(parent.title,12)+'」下的「已归档分支」找回',()=>archive(n,false))
  else notice('已恢复分支「'+F.cut(n.title,20)+'」')
}
function archiveTree(root,on) {
  root=chain(root)[0]
  if(on) root.archived=true
  else delete root.archived
  if(on&&chain(active()||root)[0]===root) {
    const next=nodes.find(n=>!n.parent&&!n.archived&&!!n.study===topicTab)
    if(next) openNode(next,true)
    else Study.switchTo(topicTab)
  } else render()
  save()
  if(on) notice('已归档「'+F.cut(root.title,20)+'」，可在侧栏底部找回',()=>archiveTree(root,false))
  else notice('已恢复「'+F.cut(root.title,20)+'」')
}
function confirmDelete(n) {
  const removed=F.subtree(nodes,n)
  const kind=n.parent?'分支':n.study?'学习主题':'会话'
  const scope=removed.size>1?'及其全部 '+(removed.size-1)+' 个子分支（含已归档分支）':''
  modal('删除'+kind+'「'+F.cut(n.title,24)+'」？',[
    el('p','','将从 ForkLearn 删除此'+kind+scope+(n.study?'，包括资料副本、笔记、练习与卡片':'')+'，无法撤销。原助手的会话记录和项目文件不受影响。')
  ],'确认删除',()=>{
    if([...removed].some(t=>pending.has(t))) throw Error('请先停止正在进行的回答，或等回答结束后再删除。')
    if(removed.has(parseKey(mapSel)?.n)) mapSel=null
    nodes=nodes.filter(t=>!removed.has(t))
    if(n.study) Study.cleanup(n)
    for(const t of removed) {
      closed.delete(t.id)
      openShelves.delete(t.id)
      inputs.delete(t.id)
      followUpQueues.delete(t.id)
      activity.delete(t)
    }
    if(removed.has(active())) {
      const next=find(n.parent)||nodes.find(t=>!t.parent&&!t.archived&&!!t.study===topicTab)
      if(next) openNode(next,true)
      else Study.switchTo(topicTab)
    } else render()
    save()
    notice('已删除'+kind+'「'+F.cut(n.title,20)+'」')
  },true)
  $('footer [data-act=cancel]').focus()
}
function menu(n=active()) {
  const input=el('input')
  input.value=n.title
  input.maxLength=100
  const kind=n.parent?'分支':n.study?'学习主题':'会话'
  const quick=el('div','studyRow')
  quick.append(
    button('tag',n.label?'标签：'+n.label:'加标签',()=>{dialog.close();labelNode(n,render)},'border'),
    ...(n.parent
      ?[button('note',n.takeaway?'改分支结论':'记分支结论',()=>{dialog.close();editTakeaway(n)},'border')]
      :[button('pin',n.pinned?'取消置顶':'置顶会话',()=>{n.pinned=!n.pinned;save();dialog.close();render()},'border'),
        button('note',n.brief?'编辑背景':'设会话背景',()=>{dialog.close();editBrief(n)},'border')])
  )
  const del=button('trash','删除'+kind,()=>confirmDelete(n),'border error')
  const shelf=button('archive',(n.archived?'恢复':'归档')+kind,()=>{dialog.close();archive(n,!n.archived)},'border')
  modal('管理当前节点',[input,quick,shelf,del],'保存标题',()=>{
    if(!input.value.trim()) throw Error('请填写标题')
    n.title=input.value.trim()
    render()
    save()
  })
}
// Tree map: the whole conversation tree laid out left to right, like a mind map.
// Ideas from pi's /tree: the active path is marked, branches fold with a count,
// filters narrow the view, and labels act as bookmarks.
let view='read', mapSel=null, mapFilter='all', mapTerm='', mapZoom=1, mapMerge=true, mapMode='tree'
const mapFilters={all:'全部',todo:'待学习',done:'已学会',label:'有标签'}
const mapClosed=new Set()
const W=248,H=92,GX=64,GY=16
function ordered(n) {
  const index=new Map(n.messages.map((m,i)=>[m.id,i]))
  return children(n).sort((a,b)=>(index.get(a.anchor.mid)??1e9)-(index.get(b.anchor.mid)??1e9)||a.anchor.start-b.anchor.start)
}
// The tree map works in turns (one question and its answers), like pi's message tree:
// turns of one conversation follow each other, a branch hangs off the turn it quotes.
function turnsOf(n) {
  const turns=[]
  for(const m of n.messages) {
    if(m.role==='user'||!turns.length) turns.push({n,i:turns.length,msgs:[]})
    turns.at(-1).msgs.push(m)
  }
  for(const t of turns) {
    t.key=n.id+':'+t.i
    t.q=t.msgs.find(m=>m.role==='user')
    t.a=[...t.msgs].reverse().find(m=>m.role==='assistant')
  }
  return turns
}
const turnOfMessage=(n,mid)=>Math.max(0,turnsOf(n).findIndex(t=>t.msgs.some(m=>m.id===mid)))
const itemKey=(n,i)=>n.id+':'+i
function parseKey(key) {
  const k=String(key||''), at=k.lastIndexOf(':')
  const n=find(at>0?k.slice(0,at):k)
  return n?{n,i:Math.min(Math.max(0,parseInt(k.slice(at+1))||0),turnsOf(n).length-1)}:null
}
const lastKey=n=>itemKey(n,turnsOf(n).length-1)
function matches(n) {
  if(mapFilter==='todo'&&(n.done||!n.parent)) return false
  if(mapFilter==='done'&&!n.done) return false
  if(mapFilter==='label'&&!n.label) return false
  return true
}
function hits(t) {
  if(!mapTerm) return false
  const q=mapTerm.toLowerCase(), n=t.n
  return t.msgs.some(m=>m.text.toLowerCase().includes(q))||t.i===0&&(n.title.toLowerCase().includes(q)||
    (n.label||'').toLowerCase().includes(q)||(n.takeaway||'').toLowerCase().includes(q)||!!n.anchor?.quote.toLowerCase().includes(q))
}
const turnLabel=t=>t.i===0?t.n.title:F.cut((t.q||t.a)?.text.replace(/\s+/g,' ')||t.n.title,40)
// Tidy layout: leaves take consecutive rows, a parent sits at the middle of its children.
function layout(root) {
  const placed=[], memo=new Map()
  let row=0
  const turns=n=>{if(!memo.has(n.id)) memo.set(n.id,turnsOf(n));return memo.get(n.id)}
  const branches=t=>ordered(t.n).filter(c=>turnOfMessage(t.n,c.anchor.mid)===t.i).map(c=>turns(c)[0])
  const practiceKids=t=>root.study&&t.i===turns(t.n).length-1?nodes.filter(c=>c.parent===t.n.id&&c.practice&&!c.archived).map(c=>turns(c)[0]):[]
  // In a study topic the last turn of the root and of each chapter leads on to the next chapter.
  const trunk=t=>{
    if(!root.study||t.i!==turns(t.n).length-1||(t.n!==root&&!t.n.chapter)) return []
    const nx=trunkNext(t.n)
    return nx?[turns(nx)[0]]:[]
  }
  const kids=t=>[...(turns(t.n)[t.i+1]?[turns(t.n)[t.i+1]]:[]),...trunk(t),...practiceKids(t),...branches(t)]
  const keep=t=>matches(t.n)||kids(t).some(keep)
  const next=t=>mapClosed.has(t.key)?[]:kids(t).filter(keep)
  const startsChapter=t=>t.i===0&&!!t.n.chapter
  function visit(t,depth) {
    // A run without forks becomes one card; only fork points stand alone. Chapters keep their own cards.
    const run=[t]
    // In a study topic a card holds one node's turns only, so chapter, grading and Q&A cards keep their tags.
    const joins=x=>!startsChapter(x)&&(!root.study||x.n===run.at(-1).n)
    while(mapMerge&&next(run.at(-1)).length===1&&joins(next(run.at(-1))[0])) run.push(next(run.at(-1))[0])
    const tail=run.at(-1)
    const spots=next(tail).map(c=>visit(c,depth+1))
    // A study trunk stays on one line; its branches open below it.
    const y=spots.length?(root.study?spots[0].y:(spots[0].y+spots.at(-1).y)/2):(row++)*(H+GY)
    const spot={t,run,tail,x:depth*(W+GX),y,kids:spots,count:kids(tail).length}
    placed.push(spot)
    return spot
  }
  visit(turns(root)[0],0)
  return placed
}
// The chapter after n (the topic root or a chapter node) on a study topic's trunk, and the turn before it.
function trunkNext(n) {
  const root=chain(n)[0], list=chapters(root), i=list.indexOf(n)
  return (n===root?list[0]:i<0?null:list[i+1])||null
}
function trunkPrev(n) {
  const root=chain(n)[0], list=chapters(root), i=list.indexOf(n)
  return lastKey(i>0?list[i-1]:root)
}
// Turns on the way from the root to the open node.
function pathKeys() {
  const line=chain(active()), keys=new Set()
  line.forEach((n,idx)=>{
    const upto=idx<line.length-1&&line[idx+1].anchor?turnOfMessage(n,line[idx+1].anchor.mid):turnsOf(n).length-1
    for(let i=0;i<=upto;i++) keys.add(itemKey(n,i))
  })
  // On a study trunk the path also runs through the chapters before the open one.
  if(line[1]?.chapter) for(const c of chapters(line[0])) {
    if(c===line[1]) break
    turnsOf(c).forEach((_,i)=>keys.add(itemKey(c,i)))
  }
  return keys
}
function openMap(filter='all') {
  view='map'; mapFilter=filter; mapClosed.clear()
  if(active()) mapSel=lastKey(active())
  render()
}
function exportMapModal(root, initialMode='review', targetId=null, turnIndex=null) {
  const mode=el('select')
  const opts=root.study?[
    ['branch','当前章节精讲与追问（完整原文）'],
    ['all','整门课全部精讲与追问（完整原文）'],
    ['digest','结构化对话纪要（背景/结论/收藏/待办）'],
    ['review','全部待学习与标签（盲区清单）'],
    ['path','当前选中路径（根 → 此轮）']
  ]:[
    ['digest','结构化对话纪要（背景/结论/收藏/待办）'],
    ['review','全部待学习与标签（盲区清单）'],
    ['path','当前选中路径（根 → 此轮）'],
    ['branch','当前分支子树'],
    ['all','整棵对话树']
  ]
  for(const [k,v] of opts) mode.append(new Option(v,k))
  mode.value=initialMode
  const ta=el('textarea')
  ta.rows=14; ta.style.width='100%'; ta.style.fontFamily='ui-monospace,monospace'; ta.style.fontSize='12px'
  const hint=el('p','small','')
  const captionFn=root.study?(ref=>Study.captionOf(root,ref)):null
  const updateHint=()=>{hint.textContent='纯本地即时生成完整 Markdown（共 '+ta.value.length.toLocaleString('en-US')+' 字），不截断原文，不调用模型。可修改后复制或下载保存。'}
  const refreshText=()=>{ta.value=F.exportTreeMarkdown(nodes,root,{mode:mode.value,targetId,turnIndex,caption:captionFn});updateHint()}
  mode.onchange=refreshText
  ta.oninput=updateHint
  refreshText()
  const dl=button('download','下载 .md',()=>{
    const a=el('a'),blob=new Blob([ta.value],{type:'text/markdown;charset=utf-8'})
    const targetNode=targetId?nodes.find(n=>n.id===targetId):null
    const safe=s=>String(s||'').replace(/[\\/:*?"<>|]/g,'_').trim()
    a.download=mode.value==='branch'&&targetNode&&targetNode!==root
      ?safe(root.title)+'-'+safe(F.cut(targetNode.title,32))+'.md'
      :safe(root.title)+'-'+(mode.value==='digest'?'结构化纪要':mode.value==='review'?'盲区清单':mode.value==='path'?'学习路径':mode.value==='branch'?'分支总结':'对话树')+'.md'
    a.href=URL.createObjectURL(blob);a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),10000)
  },'border')
  const row=el('div','studyRow')
  row.append(mode,dl)
  modal('导出对话树 Markdown',[row,ta,hint],'复制 Markdown',()=>{copy(ta.value)})
}
function summarizeTree(root, mode, targetNode) {
  const captionFn=root.study?(ref=>Study.captionOf(root,ref)):null
  const md=F.exportTreeMarkdown(nodes,root,{mode,targetId:targetNode?.id||root.id,caption:captionFn,maxAnswerChars:1200})
  if(!md.trim()) return notice('当前范围内没有可总结的问答')
  const lead=mode==='review'
    ?'下面是我在这棵学习树中尚未标记「已学会」的待复习追问与重点分支，请帮我提炼成一份考前冲刺盲区总结（1. 核心混淆点与正确结论；2. 易错对比清单；3. 建议优先复习的先后顺序，不调用工具）：\n\n'
    :'下面是「'+(targetNode?.title||root.title)+'」分支及其子追问的完整脉络，请帮我合并总结成精炼的学习笔记，并附 2 个闭卷自测问题检验是否真正掌握（不调用工具）：\n\n'
  const dest=targetNode||root
  inputs.set(dest.id,lead+F.cut(md,18000))
  view='read'
  openNode(dest,true)
  requestAnimationFrame(()=>$('.pane textarea')?.focus())
  notice('已生成总结草稿，核对后直接发送即可（未自动消耗额度）')
}
function studyMapView(root) {
  const wrap=el('div','map studyMap'), bar=el('div','mapBar'), canvas=el('div','mapCanvas'), detail=el('div','mapDetail')
  const s=root.study, secs=s.sections||[]
  const allNodes=nodes.filter(t=>chain(t)[0]===root&&!t.archived&&!t.grade)
  const actNode=active()
  const gi=Study.groupChapters?Study.groupChapters(root):{grouped:false,groups:[]}

  const search=el('input')
  search.placeholder='搜索章节、练习或追问…'
  search.value=mapTerm
  const zoom=el('span','zoomLabel')
  let stageW=600, stageH=400

  function buildHierarchy() {
    const claimed=new Set([root.id])
    const buildBranchItem=b=>{
      claimed.add(b.id)
      const subKids=allNodes.filter(k=>k.parent===b.id&&!claimed.has(k.id)).map(buildBranchItem)
      if(b.practice) {
        const isCourseP=b.practice==='__course__'||b.practice==='__exam_bank__'
        const qs=s.quizzes.filter(a=>a.node===b.id||(!isCourseP&&a.chapter===b.practice)).flatMap(a=>a.items)
        return {
          key:'node:'+b.id,kind:'practice',iconName:'spark',
          title:isCourseP?'综合练习 / 模拟卷':'本节练习',
          sub:qs.length?'共 '+qs.length+' 道题':'点击配置范围并出题',
          tag:qs.length?qs.length+' 题':'待出题',tagCls:'tagPractice',
          node:b,section:isCourseP?null:(secs.find(x=>x.id===b.practice)||null),children:subKids
        }
      }
      const lastA=b.messages.findLast(m=>m.role==='assistant')
      const firstQ=b.messages.find(m=>m.role==='user')
      const quote=b.anchor?.quote
        ?F.cut(b.anchor.quote.replace(/\s+/g,' '),40)
        :(b.pageAsk&&firstQ?F.cut(firstQ.text.replace(/\s+/g,' '),40):F.cut((lastA?.text||'').replace(/[#*`>\s]+/g,' '),42))
      const isPageAsk=!!b.pageAsk
      return {
        key:'node:'+b.id,kind:'branch',iconName:b.done?'check':'branch',
        title:b.title,sub:quote?(b.anchor?.quote?'「'+quote+'」':quote):(isPageAsk?'单页提问':'追问分支'),
        tag:pending.has(b)?'回答中':b.done?'已懂':isPageAsk?'单页提问':'追问',
        tagCls:pending.has(b)?'tagBusy':b.done?'tagDone':'',
        node:b,section:Study.nodeSection(root,b,allNodes),children:subKids
      }
    }

    const buildSectionItem=(c,idx,codeOverride='')=>{
      const secCode=codeOverride||(Study.sectionCode?Study.sectionCode(root,c):'§'+(idx+1))
      const chNode=allNodes.find(n=>n.parent===root.id&&n.chapter===c.id)||null
      if(chNode) claimed.add(chNode.id)
      const pracNode=allNodes.find(n=>n.practice===c.id)||null
      if(pracNode) claimed.add(pracNode.id)
      const directBranches=allNodes.filter(b=>!claimed.has(b.id)&&!b.chapter&&!b.practice&&(
        (chNode&&b.parent===chNode.id)||(b.parent===root.id&&Study.nodeSection(root,b,allNodes)?.id===c.id)
      ))
      const kids=[...(pracNode?[buildBranchItem(pracNode)]:[]),...directBranches.map(buildBranchItem)]
      const taught=!!chNode?.messages?.some(m=>m.role==='assistant'&&['teach','teachPart'].includes(m.task)&&m.text)
      const busy=chNode&&pending.has(chNode)
      const dispTitle=Study.cleanSectionTitle?Study.cleanSectionTitle(c.title,secCode):c.title
      return {
        key:'sec:'+c.id,kind:'chapter',iconName:chNode?.done?'check':'book',
        title:secCode+'  '+dispTitle,
        sub:c.concepts?F.cut(c.concepts,40):c.goal?F.cut(c.goal,40):(c.doc?'第 '+(c.start+1)+'–'+(c.end+1)+' 页':'章节'),
        tag:busy?'生成中':chNode?.done?'已学会':taught?'已讲':'未讲',
        tagCls:busy?'tagBusy':chNode?.done?'tagDone':taught?'tagTaught':'',
        node:chNode,section:c,children:kids
      }
    }

    let topChildren=[]
    if(gi.grouped) {
      topChildren=gi.groups.map(grp=>{
        const secKids=grp.items.map(({sec,idx,code})=>buildSectionItem(sec,idx,code))
        const taughtN=secKids.filter(x=>x.tag==='已讲'||x.tag==='已学会').length
        return {
          key:'grp:'+grp.key,kind:'group',iconName:'book',
          title:grp.title,
          sub:'共 '+secKids.length+' 节'+(taughtN?' · 已讲 '+taughtN+' 节':''),
          tag:taughtN===secKids.length&&secKids.length?'本章已讲':taughtN+'/'+secKids.length+' 已讲',
          tagCls:taughtN?'tagTaught':'',
          group:grp,node:null,section:grp.items[0]?.sec||null,children:secKids
        }
      })
    } else {
      const flatItems=gi.groups?.[0]?.items
      topChildren=flatItems?.length?flatItems.map(({sec,idx,code})=>buildSectionItem(sec,idx,code)):secs.map((c,idx)=>buildSectionItem(c,idx))
    }

    const coursePracs=allNodes.filter(b=>!claimed.has(b.id)&&(b.practice==='__course__'||b.practice==='__exam_bank__')).map(buildBranchItem)
    const looseBranches=allNodes.filter(b=>!claimed.has(b.id)&&b.parent===root.id&&!b.chapter&&!b.practice).map(buildBranchItem)
    return {
      key:'root:'+root.id,kind:'root',iconName:'book',
      title:root.title,
      sub:(s.docs?.length||0)+' 份资料 · '+(gi.grouped?gi.groups.length+' 章 · ':'')+secs.length+' 节大纲',
      tag:'课程主线',tagCls:'tagTaught',
      node:root,section:null,
      children:[...coursePracs,...topChildren,...looseBranches]
    }
  }

  let selectedKey=actNode===root?'root:'+root.id:actNode?.chapter?'sec:'+actNode.chapter:actNode?'node:'+actNode.id:'root:'+root.id
  let placed=[]
  const CW=256,CH=88,CGX=66,CGY=14

  function placeTree(treeRoot) {
    const out=[], q=mapTerm.toLowerCase()
    const matchItem=it=>!q||it.title.toLowerCase().includes(q)||(it.sub||'').toLowerCase().includes(q)||
      (it.node?.messages||[]).some(m=>m.text.toLowerCase().includes(q))
    const keepItem=it=>it.kind==='root'||matchItem(it)||it.children.some(keepItem)
    let leafRow=0
    function visit(it,depth) {
      const visKids=mapClosed.has(it.key)?[]:it.children.filter(keepItem)
      const childSpots=visKids.map(k=>visit(k,depth+1))
      const y=childSpots.length?(childSpots[0].y+childSpots.at(-1).y)/2:(leafRow++)*(CH+CGY)
      const spot={item:it,x:depth*(CW+CGX),y,kids:childSpots,totalKids:it.children.length,hit:!!q&&matchItem(it)}
      out.push(spot)
      return spot
    }
    visit(treeRoot,0)
    return out
  }

  const sizer=el('div','mapSizer'), stage=el('div','mapStage')
  sizer.append(stage)
  canvas.append(sizer)
  canvas.tabIndex=0
  const setZoom=z=>{mapZoom=Math.min(1.6,Math.max(.4,Math.round(z*10)/10));draw()}
  // Original clean native scrolling: normal wheel/trackpad scrolls smoothly; Ctrl/Cmd + wheel zooms.
  canvas.onwheel=e=>{if(e.ctrlKey||e.metaKey){e.preventDefault();setZoom(mapZoom-e.deltaY/400)}}

  const openItem=it=>{
    view='read'
    if(it.kind==='group'&&it.section) return Study.openSection(root,it.section.id,'learn')
    if(it.kind==='chapter'&&it.section) return Study.openSection(root,it.section.id,'learn')
    if(it.kind==='practice'&&it.section) return Study.openSection(root,it.section.id,'practice')
    if(it.node) return openNode(it.node,true)
    openNode(root,true)
  }

  const fit=()=>{
    if(!placed.length) return
    const width=Math.max(...placed.map(s=>s.x))+CW+48, height=Math.max(...placed.map(s=>s.y))+CH+48
    const z=Math.min(1,(canvas.clientWidth-56)/Math.max(1,width),(canvas.clientHeight-56)/Math.max(1,height))
    setZoom(Math.max(.28,Math.round(z*100)/100))
    canvas.scrollTo({left:0,top:0,behavior:'smooth'})
  }

  const taughtCount=secs.filter(c=>{const ch=allNodes.find(n=>n.parent===root.id&&n.chapter===c.id);return ch?.messages?.some(m=>m.role==='assistant'&&['teach','teachPart'].includes(m.task)&&m.text)}).length
  const doubtCount=allNodes.filter(n=>n.parent&&!n.chapter&&!n.practice).length
  bar.append(
    el('strong','',root.title),
    el('span','small',(gi.grouped?gi.groups.length+' 章 · ':'')+secs.length+' 节 · '+taughtCount+' 节已讲'+(doubtCount?' · '+doubtCount+' 条提问':'')),
    search,
    button(null,'折叠',()=>{for(const sp of placed) if(sp.item.kind==='group'||sp.item.kind==='chapter') if(sp.totalKids) mapClosed.add(sp.item.key);draw()},'border'),
    button(null,'展开',()=>{mapClosed.clear();draw()},'border'),
    button(null,'适配',fit,'border'),
    button(null,'−',()=>setZoom(mapZoom-.1),'border'),zoom,button(null,'+',()=>setZoom(mapZoom+.1),'border'),
    button(null,'返回学习',()=>{view='read';render()},'primary')
  )
  search.oninput=()=>{mapTerm=search.value.trim();draw()}

  function showStudyDetail() {
    detail.replaceChildren()
    const spot=placed.find(p=>p.item.key===selectedKey)||placed[0]
    if(!spot) return
    const it=spot.item
    detail.append(el('h3','',it.title))
    if(it.tag) { const metaRow=el('div','mapMeta'); metaRow.append(el('span','secTag '+(it.tagCls||''),it.tag)); detail.append(metaRow) }
    if(it.kind==='group'&&it.group) {
      detail.append(el('p','mapExcerpt',it.sub))
      const list=el('div','chainList')
      for(const {sec,idx} of it.group.items) {
        list.append(button('book',String(idx+1).padStart(2,'0')+' '+sec.title,()=>Study.openSection(root,sec.id,'learn')))
      }
      detail.append(el('div','menuTitle','本章小节'),list)
      detail.append(el('p','small','提示：直接滚轮或触控板滑动浏览，按住 Ctrl/⌘ + 滚轮或点击上方按钮缩放。'))
      return
    }
    if(it.kind==='chapter'&&it.section) {
      const c=it.section
      if(c.group) detail.append(el('div','small',c.group))
      if(c.goal) detail.append(el('div','menuTitle','学习目标'),el('p','mapExcerpt',c.goal))
      if(c.concepts) detail.append(el('div','menuTitle','核心知识点'),el('p','mapExcerpt',c.concepts))
      if(c.focus) detail.append(el('div','menuTitle','重点考点'),el('p','mapExcerpt',c.focus))
      const acts=el('div','mapActions')
      acts.append(
        button('book',it.tag==='已讲'||it.tag==='已学会'?'查看讲解':'进入本节',()=>Study.openSection(root,c.id,'learn'),'primary'),
        button('spark','本节练习',()=>Study.openSection(root,c.id,'practice'),'border')
      )
      detail.append(acts,el('p','small','提示：直接滚轮或触控板滑动浏览，按住 Ctrl/⌘ + 滚轮或点击上方按钮缩放。'))
      return
    }
    if(it.kind==='practice'&&it.section) {
      detail.append(el('p','mapExcerpt',it.sub))
      const acts=el('div','mapActions')
      acts.append(button('spark','打开本节练习',()=>Study.openSection(root,it.section.id,'practice'),'primary'))
      detail.append(acts)
      return
    }
    if(it.node) {
      if(it.node.pageAsk) detail.append(Study.link(root,it.node.pageAsk))
      if(it.node.anchor?.quote) detail.append(el('div','quote mapExcerpt','「'+F.cut(it.node.anchor.quote,180)+'」'))
      const qMsg=it.node.messages.find(m=>m.role==='user')
      const aMsg=it.node.messages.findLast(m=>m.role==='assistant')
      if(qMsg) detail.append(el('div','menuTitle','问题'),el('p','mapExcerpt',F.cut(qMsg.text,160)))
      if(aMsg) detail.append(el('div','menuTitle','回答摘要'),el('p','mapExcerpt',F.cut(aMsg.text.replace(/[#*`>]/g,''),240)))
      const acts=el('div','mapActions')
      acts.append(button('expand','打开阅读',()=>openItem(it),'primary'))
      detail.append(acts,el('p','small','提示：直接滚轮或触控板滑动浏览，按住 Ctrl/⌘ + 滚轮或点击上方按钮缩放。'))
    }
  }

  function draw() {
    const hierarchy=buildHierarchy()
    placed=placeTree(hierarchy)
    if(!placed.some(p=>p.item.key===selectedKey)&&placed[0]) selectedKey=placed[0].item.key
    const width=Math.max(...placed.map(s=>s.x))+CW+48, height=Math.max(...placed.map(s=>s.y))+CH+48
    stageW=width; stageH=height
    sizer.style.width=Math.round(width*mapZoom)+'px'; sizer.style.height=Math.round(height*mapZoom)+'px'
    stage.style.width=width+'px'; stage.style.height=height+'px'
    stage.style.transform='scale('+mapZoom+')'
    zoom.textContent=Math.round(mapZoom*100)+'%'

    // Compute active path keys for highlighted connector lines
    const activeKeys=new Set(['root:'+root.id])
    const curSec=actNode&&actNode!==root?Study.nodeSection(root,actNode,allNodes):null
    if(curSec) {
      activeKeys.add('sec:'+curSec.id)
      if(gi.grouped) {
        const hitG=gi.groups.find(g=>g.items.some(x=>x.sec.id===curSec.id))
        if(hitG) activeKeys.add('grp:'+hitG.key)
      }
    }
    if(actNode) for(const anc of chain(actNode)) activeKeys.add(anc===root?'root:'+root.id:anc.chapter?'sec:'+anc.chapter:'node:'+anc.id)

    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    svg.setAttribute('width',width); svg.setAttribute('height',height)
    svg.classList.add('mapEdges')
    for(const sp of placed) for(const kd of sp.kids) {
      const p=document.createElementNS('http://www.w3.org/2000/svg','path')
      const x1=sp.x+CW, y1=sp.y+CH/2, x2=kd.x, y2=kd.y+CH/2, mid=(x1+x2)/2
      p.setAttribute('d',`M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`)
      if(activeKeys.has(kd.item.key)) p.classList.add('on')
      if(kd.item.kind==='branch') p.classList.add('fork')
      svg.append(p)
    }

    const cards=placed.map(sp=>{
      const it=sp.item
      const isCur=(it.node&&it.node===actNode)||(it.kind==='chapter'&&actNode?.chapter===it.section?.id)
      const c=el('div','mapNode studyMapCard kind-'+it.kind+(it.key===selectedKey?' selected':'')+(activeKeys.has(it.key)?' path':'')+(isCur?' current':'')+(sp.hit?' hit':''))
      c.style.left=sp.x+'px'; c.style.top=sp.y+'px'; c.style.width=CW+'px'; c.style.height=CH+'px'
      const head=el('div','mapTitle')
      head.append(icon(it.iconName||'book',14),el('span','',it.title))
      c.append(head,el('div','mapQuote',it.sub||''))
      const meta=el('div','mapMeta')
      if(it.tag) meta.append(el('span','secTag '+(it.tagCls||''),it.tag))
      if(sp.totalKids>0) {
        meta.append(button(null,(mapClosed.has(it.key)?'+':'−')+' '+sp.totalKids,e=>{
          e.stopPropagation()
          if(!mapClosed.delete(it.key))mapClosed.add(it.key)
          draw()
        },'foldBtn'))
      }
      c.append(meta)
      c.onclick=()=>{selectedKey=it.key;draw();canvas.focus({preventScroll:true})}
      c.ondblclick=()=>openItem(it)
      return c
    })
    stage.replaceChildren(svg,...cards)
    showStudyDetail()
  }

  wrap.append(bar,canvas,detail)
  draw()
  requestAnimationFrame(()=>{stage.querySelector('.mapNode.selected')?.scrollIntoView({block:'center',inline:'nearest'})})
  return wrap
}
function mapView(root) {
  if(root?.study) return studyMapView(root)
  const wrap=el('div','map'), bar=el('div','mapBar'), canvas=el('div','mapCanvas'), detail=el('div','mapDetail')
  if(!parseKey(mapSel)||chain(parseKey(mapSel).n)[0]!==root) mapSel=lastKey(active())
  const hasChapters=!!(root.study?.sections?.length)
  const altMode=hasChapters?'chapter':'board'
  if(mapMode!=='tree'&&mapMode!==altMode) mapMode='tree'
  let boardLabel=''
  const search=el('input')
  search.placeholder='在这棵树里搜索'
  search.value=mapTerm
  search.oninput=()=>{mapTerm=search.value.trim();draw();if(mapMode==='tree'){const first=placed.flatMap(s=>s.run).find(hits);if(first){mapSel=first.key;draw();reveal()}}}
  const filters=el('div','segmentRow')
  for(const [k,v] of Object.entries(mapFilters)) filters.append(button(null,v,()=>{mapFilter=k;mapClosed.clear();draw()},'segment'+(k===mapFilter?' on':'')))
  const modes=el('div','segmentRow')
  modes.append(
    button(null,'脉络树',()=>{mapMode='tree';draw();reveal()},'segment'+(mapMode==='tree'?' on':'')),
    button(null,hasChapters?'按章节':'结论看板',()=>{mapMode=altMode;draw()},'segment'+(mapMode===altMode?' on':''))
  )
  const zoom=el('span','zoomLabel')
  let chatStageW=600, chatStageH=400
  let setZoom=z=>{mapZoom=Math.min(2.4,Math.max(.25,Math.round(z*100)/100));draw()}
  const total=nodes.filter(t=>chain(t)[0]===root&&!t.archived)
  const todoCount=total.filter(t=>t.parent&&!t.done).length
  const sumStats=F.treeSummary(nodes,root)
  const merge=button(null,'合并单链',()=>{mapMerge=!mapMerge;draw()},'border toggle')
  const foldDone=()=>{
    for(const n of total) {
      const byTurn=new Map()
      for(const c of children(n)) {
        const ti=turnOfMessage(n,c.anchor.mid)
        if(!byTurn.has(ti)) byTurn.set(ti,[])
        byTurn.get(ti).push(c)
      }
      for(const [ti,list] of byTurn) {
        if(list.every(c=>c.done&&F.branchStats(nodes,c).todo===0)) mapClosed.add(itemKey(n,ti))
      }
    }
    draw()
  }
  const fit=()=>{
    if(mapMode!=='tree'||!placed.length) return
    const width=Math.max(...placed.map(s=>s.x))+W+40, height=Math.max(...placed.map(s=>s.y))+H+40
    const z=Math.min(1,(canvas.clientWidth-56)/Math.max(1,width),(canvas.clientHeight-56)/Math.max(1,height))
    setZoom(Math.max(.28,Math.round(z*100)/100))
    canvas.scrollTo({left:0,top:0,behavior:'smooth'})
  }
  const treeOnly=[
    merge,
    button(null,'收起已学会',foldDone,'border'),
    button(null,'折叠',()=>{for(const n of total) for(const c of children(n)) mapClosed.add(itemKey(n,turnOfMessage(n,c.anchor.mid)));draw()},'border'),
    button(null,'展开',()=>{mapClosed.clear();draw()},'border'),
    button(null,'当前',()=>{mapSel=lastKey(active());for(const k of pathKeys()) mapClosed.delete(k);draw();reveal()},'border'),
    button(null,'适配',fit,'border'),
    button(null,'−',()=>setZoom(mapZoom/1.18),'border'),zoom,button(null,'+',()=>setZoom(mapZoom*1.18),'border')
  ]
  const statText=[
    total.length+' 节点',
    sumStats.takeawayCount?sumStats.takeawayCount+' 结论':'',
    sumStats.pinnedCount?sumStats.pinnedCount+' 收藏':'',
    todoCount?todoCount+' 待消化':total.filter(t=>t.done).length+' 已学会'
  ].filter(Boolean).join(' · ')
  bar.append(el('strong','',root.title),el('span','small',statText),
    modes,search,filters,...treeOnly,
    button('download',root.study?'导出提纲':'导出纪要',()=>{const sel=parseKey(mapSel);exportMapModal(root,root.study?(todoCount?'review':'all'):'digest',sel?.n.id,sel?.i)},'border'),
    ...(todoCount?[button('branch','总结盲区',()=>summarizeTree(root,'review',root),'border')]:[]))
  const sizer=el('div','mapSizer'), stage=el('div','mapStage'), chapterBoard=el('div','chapterBoard')
  sizer.append(stage)
  canvas.append(sizer,chapterBoard)
  canvas.tabIndex=0
  setZoom=z=>{mapZoom=Math.min(1.6,Math.max(.4,Math.round(z*10)/10));draw()}
  canvas.onwheel=e=>{if(mapMode==='tree'&&(e.ctrlKey||e.metaKey)){e.preventDefault();setZoom(mapZoom-e.deltaY/400)}}

  let placed=[]
  const onPath=pathKeys()
  function drawBoard() {
    chapterBoard.replaceChildren()
    const sum=F.treeSummary(nodes,root)
    const q=mapTerm.toLowerCase()
    const matchNode=n=>{
      if(!matches(n)) return false
      if(boardLabel&&n.label!==boardLabel) return false
      if(!q) return true
      return n.title.toLowerCase().includes(q)||(n.label||'').toLowerCase().includes(q)||(n.takeaway||'').toLowerCase().includes(q)||
        (n.anchor?.quote||'').toLowerCase().includes(q)||n.messages.some(m=>m.text.toLowerCase().includes(q))
    }
    const pickedNodes=total.filter(n=>boardPicked.has(n.id))
    const top=el('div','boardBar')
    const left=el('div','boardBarLeft')
    if(root.brief?.trim()) left.append(el('span','boardBrief','背景：'+F.cut(root.brief.trim(),72)))
    if(sum.byLabel.length) {
      const tags=el('div','boardTags')
      tags.append(button(null,'全部标签',()=>{boardLabel='';draw()},'sfBtn'+(!boardLabel?' on':'')))
      for(const g of sum.byLabel) tags.append(button(null,g.label+' · '+g.items.length,()=>{boardLabel=boardLabel===g.label?'':g.label;draw()},'sfBtn'+(boardLabel===g.label?' on':'')))
      left.append(tags)
    }
    const right=el('div','boardBarRight')
    const carrySelected=(goal)=>{
      const src=pickedNodes.length?pickedNodes:sum.takeaways.map(x=>x.node)
      const text=F.composeCarry(src,{goal})
      if(!text) return notice('请先勾选至少一个分支，或先记录分支结论')
      const prev=(inputs.get(root.id)||'').trim()
      inputs.set(root.id,prev?prev+'\n\n'+text:text)
      boardPicked.clear()
      view='read'
      openNode(root,true)
      requestAnimationFrame(()=>$('.pane:not(.side) textarea')?.focus())
      notice(goal==='synthesize'?'已生成多分支综合总结草稿，确认后发送即可':'已将 '+src.length+' 个分支结论汇入主线输入框')
    }
    right.append(
      button('merge','汇入主线'+(pickedNodes.length?'（'+pickedNodes.length+'）':''),()=>carrySelected('continue'),'primary'),
      button('spark','综合总结草稿'+(pickedNodes.length?'（'+pickedNodes.length+'）':''),()=>carrySelected('synthesize'),'border'),
      ...(pickedNodes.length?[button(null,'清空勾选',()=>{boardPicked.clear();draw()},'border')]:[])
    )
    top.append(left,right)
    chapterBoard.append(top)

    const branchCard=(n,showTake=true)=>{
      const turns=turnsOf(n), lastT=turns.at(-1), bs=F.branchStats(nodes,n)
      const k=itemKey(n,0)
      const c=el('div','chapterCard'+(parseKey(mapSel)?.n===n?' selected':'')+(n.done?' done':'')+(boardPicked.has(n.id)?' picked':''))
      const ch=el('div','mapTitle')
      const chk=el('input')
      chk.type='checkbox'
      chk.checked=boardPicked.has(n.id)
      chk.title='勾选用于汇入主线或综合总结'
      chk.onclick=e=>{e.stopPropagation();if(chk.checked) boardPicked.add(n.id);else boardPicked.delete(n.id);draw()}
      ch.append(chk,icon(n.done?'check':'branch',14),el('span','',n.title))
      c.append(ch)
      if(showTake&&n.takeaway?.trim()) c.append(el('div','boardTake',n.takeaway.trim()))
      else if(n.anchor?.quote) c.append(el('div','mapQuote','「'+F.cut(n.anchor.quote.replace(/\s+/g,' '),56)+'」'))
      else if(lastT?.a) c.append(el('div','mapQuote',F.cut(lastT.a.text.replace(/\s+/g,' '),64)))
      const cm=el('div','mapMeta')
      cm.append(el('span','',turns.length+' 轮'+(bs.total?' · 子分支 '+bs.done+'/'+bs.total:'')))
      if(n.label) cm.append(el('span','label',n.label))
      const qa=el('div','boardCardActs')
      qa.append(
        button(null,n.takeaway?'改结论':'记结论',e=>{e.stopPropagation();editTakeaway(n,'',draw)},'linkBtn'),
        ...(n.parent?[button(null,'汇入父节点',e=>{e.stopPropagation();view='read';carryToParent(n)},'linkBtn')]:[])
      )
      c.append(cm,qa)
      c.onclick=()=>{mapSel=k;draw()}
      c.ondblclick=()=>openTurn(turns[0])
      return c
    }

    // 1. Core takeaways
    const takeVis=sum.takeaways.filter(x=>matchNode(x.node))
    const takeLane=el('div','chapterLane boardLane')
    const th=el('div','chapterHead'), tt=el('div','chapterTitle')
    tt.append(icon('note',15),el('strong','','核心结论 · '+takeVis.length))
    th.append(tt)
    takeLane.append(th)
    if(takeVis.length) {
      const grid=el('div','chapterCards')
      for(const x of takeVis) grid.append(branchCard(x.node,true))
      takeLane.append(grid)
    } else takeLane.append(el('div','small chapterEmpty','在分支里点击「记录本分支结论」或回答右上角「记结论」，发散探索的成果会集中沉淀在这里。'))
    chapterBoard.append(takeLane)

    // 2. Pinned highlights
    const pinVis=sum.pins.filter(p=>matchNode(p.node)&&(!q||(p.text+p.path).toLowerCase().includes(q)))
    if(pinVis.length||(!q&&!boardLabel&&mapFilter==='all')) {
      const pinLane=el('div','chapterLane boardLane')
      const ph=el('div','chapterHead'), pt=el('div','chapterTitle')
      pt.append(icon('star',15),el('strong','','收藏要点 · '+pinVis.length))
      ph.append(pt)
      if(pinVis.length) ph.append(button('copy','复制全部收藏',()=>copy(pinVis.map((p,i)=>(i+1)+'. ['+p.path+']\n'+p.text.trim()).join('\n\n---\n\n')),'border'))
      pinLane.append(ph)
      if(pinVis.length) {
        const grid=el('div','chapterCards')
        for(const p of pinVis) {
          const c=el('div','chapterCard pinCard')
          c.append(el('div','mapMeta',p.path+' · 第 '+(p.turnIndex+1)+' 轮 · '+(p.role==='user'?'提问':'回答')),el('div','boardPinText',p.preview))
          c.onclick=()=>{view='read';openNode(p.node,p.node===root);locate(p.mid)}
          grid.append(c)
        }
        pinLane.append(grid)
      } else pinLane.append(el('div','small chapterEmpty','点消息右上角的星标即可收藏关键回答或约束，方便跨分支复盘。'))
      chapterBoard.append(pinLane)
    }

    // 3. Unresolved branches without a distilled takeaway yet (zero card duplication across lanes)
    const openVis=sum.todoList.filter(n=>matchNode(n)&&!n.takeaway?.trim())
    if(openVis.length) {
      const openLane=el('div','chapterLane attention')
      const oh=el('div','chapterHead'), ot=el('div','chapterTitle')
      ot.append(icon('branch',15),el('strong','','待探索 / 待消化分支 · '+openVis.length))
      oh.append(ot)
      openLane.append(oh)
      const grid=el('div','chapterCards')
      for(const n of openVis) grid.append(branchCard(n,true))
      openLane.append(grid)
      chapterBoard.append(openLane)
    }

    // 4. Resolved branches
    const doneVis=sum.doneList.filter(n=>matchNode(n)&&!n.takeaway?.trim())
    if(doneVis.length) {
      const det=el('details','chapterLane doneLane')
      det.append(el('summary','','已学会的其他分支 · '+doneVis.length))
      const grid=el('div','chapterCards')
      for(const n of doneVis) grid.append(branchCard(n,false))
      det.append(grid)
      chapterBoard.append(det)
    }
  }
  function drawChapters() {
    chapterBoard.replaceChildren()
    const lanes=Study.mapBySection(root,total)
    const stateNames=['未开始','学习中','已完成','需复习']
    const q=mapTerm.toLowerCase()
    const matchBranch=n=>{
      if(!matches(n)) return false
      if(!q) return true
      return n.title.toLowerCase().includes(q)||(n.label||'').toLowerCase().includes(q)||
        (n.anchor?.quote||'').toLowerCase().includes(q)||n.messages.some(m=>m.text.toLowerCase().includes(q))
    }
    let shownLanes=0
    lanes.forEach((lane,idx)=>{
      const vis=lane.branches.filter(matchBranch)
      if((mapFilter!=='all'||q)&&!vis.length) return
      shownLanes++
      const secTodo=lane.branches.filter(b=>!b.done).length
      const box=el('div','chapterLane'+(lane.state===3||secTodo>0?' attention':''))
      const head=el('div','chapterHead')
      const titleWrap=el('div','chapterTitle')
      titleWrap.append(
        el('strong','',lane.section?String(idx+1).padStart(2,'0')+'  '+lane.title:lane.title),
        ...(lane.section?[el('span','chapterState st-'+lane.state,stateNames[lane.state]||'未开始')]:[])
      )
      const metaParts=[
        '追问 '+lane.branches.length+(secTodo?'（待消化 '+secTodo+'）':''),
        lane.notesCount?'笔记 '+lane.notesCount:'',
        lane.cardsCount?'卡片 '+lane.cardsCount:'',
        lane.accuracy!=null?'正确率 '+lane.accuracy+'%':''
      ].filter(Boolean).join(' · ')
      const acts=el('div','chapterActs')
      if(lane.section) {
        acts.append(
          button(null,'去学',()=>Study.openSection(root,lane.section.id,'learn'),'border'),
          button(null,'练习',()=>Study.openSection(root,lane.section.id,'practice'),'border'),
          ...(lane.notesCount?[button(null,'笔记',()=>Study.openSection(root,lane.section.id,'notes'),'border')]:[])
        )
      }
      head.append(titleWrap,el('span','small',metaParts),acts)
      box.append(head)
      if(vis.length) {
        const grid=el('div','chapterCards')
        for(const n of vis) {
          const turns=turnsOf(n), lastT=turns.at(-1), bs=F.branchStats(nodes,n)
          const k=itemKey(n,0)
          const c=el('div','chapterCard'+(parseKey(mapSel)?.n===n?' selected':'')+(n.done?' done':''))
          const ch=el('div','mapTitle')
          ch.append(icon(n.done?'check':'branch',14),el('span','',n.title))
          c.append(ch)
          if(n.takeaway?.trim()) c.append(el('div','boardTake',F.cut(n.takeaway.trim(),64)))
          else if(n.anchor?.quote) c.append(el('div','mapQuote','「'+F.cut(n.anchor.quote.replace(/\s+/g,' '),48)+'」'))
          else if(lastT?.a) c.append(el('div','mapQuote',F.cut(lastT.a.text.replace(/\s+/g,' '),52)))
          const cm=el('div','mapMeta')
          cm.append(el('span','',turns.length+' 轮'+(bs.total?' · 子分支 '+bs.done+'/'+bs.total+' 已学会':'')))
          if(n.label) cm.append(el('span','label',n.label))
          c.append(cm)
          c.onclick=()=>{mapSel=k;draw()}
          c.ondblclick=()=>openTurn(turns[0])
          grid.append(c)
        }
        box.append(grid)
      } else {
        box.append(el('div','small chapterEmpty','本节暂无追问分支——可点右上角「去学」或「自述」直接检验理解。'))
      }
      chapterBoard.append(box)
    })
    if(!shownLanes) chapterBoard.append(el('p','small','当前筛选条件下没有匹配的章节追问分支。'))
  }
  function draw() {
    for(const b of filters.children) b.classList.toggle('on',b.textContent===mapFilters[mapFilter])
    modes.children[0].classList.toggle('on',mapMode==='tree')
    modes.children[1].classList.toggle('on',mapMode===altMode)
    treeOnly.forEach(x=>x.hidden=mapMode!=='tree')
    sizer.hidden=mapMode!=='tree'
    chapterBoard.hidden=mapMode==='tree'
    if(mapMode==='chapter') {
      placed=[]
      drawChapters()
      showDetail()
      return
    }
    if(mapMode==='board') {
      placed=[]
      drawBoard()
      showDetail()
      return
    }
    placed=layout(root)
    const width=Math.max(...placed.map(s=>s.x))+W+40, height=Math.max(...placed.map(s=>s.y))+H+40
    chatStageW=width; chatStageH=height
    sizer.style.width=Math.round(width*mapZoom)+'px'
    sizer.style.height=Math.round(height*mapZoom)+'px'
    stage.style.width=width+'px'
    stage.style.height=height+'px'
    stage.style.transform='scale('+mapZoom+')'
    zoom.textContent=Math.round(mapZoom*100)+'%'
    merge.classList.toggle('on',mapMerge)
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
    svg.setAttribute('width',width)
    svg.setAttribute('height',height)
    svg.classList.add('mapEdges')
    for(const s of placed) for(const k of s.kids) {
      const p=document.createElementNS('http://www.w3.org/2000/svg','path')
      const x1=s.x+W, y1=s.y+H/2, x2=k.x, y2=k.y+H/2, mid=(x1+x2)/2
      p.setAttribute('d',`M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`)
      if(onPath.has(k.t.key)) p.classList.add('on')
      // A dashed line marks a branch; a solid one the same conversation or the chapter trunk going on.
      if(k.t.n!==s.tail.n&&!k.t.n.chapter) p.classList.add('fork')
      svg.append(p)
    }
    stage.replaceChildren(svg,...placed.map(card))
    showDetail()
  }
  function card(s) {
    const run=s.run, t=s.t, n=t.n, tail=s.tail
    const owners=[...new Set(run.map(x=>x.n))]
    const any=f=>run.some(f)
    const hasPin=any(x=>x.msgs.some(m=>m.pinned))
    const c=el('div','mapNode'+(run.length>1?' chain':'')+(any(x=>x.key===mapSel)?' selected':'')+(any(x=>onPath.has(x.key))?' path':'')+
      (any(x=>x.n===active())?' current':'')+(owners.some(matches)?'':' faded')+(mapTerm&&!any(hits)?' faded':'')+(any(hits)?' hit':'')+(owners.every(x=>x.done)?' done':''))
    c.style.left=s.x+'px'
    c.style.top=s.y+'px'
    c.dataset.key=t.key
    const head=el('div','mapTitle')
    head.append(icon(t.i===0&&!n.parent?'book':t.i===0?(n.done?'check':'branch'):'next',14),el('span','',turnLabel(t)))
    c.append(head)
    const qText=run.length>1?'› '+run.slice(1).map(x=>F.cut(turnLabel(x),16)).join(' › '):
      t.i===0&&n.takeaway?.trim()?'结论：'+F.cut(n.takeaway.trim().replace(/\s+/g,' '),42):
      t.i===0&&n.anchor?'「'+F.cut(n.anchor.quote.replace(/\s+/g,' '),42)+'」':F.cut((t.a||t.q)?.text.replace(/\s+/g,' ')||'',44)
    c.append(el('div','mapQuote'+(t.i===0&&run.length===1&&n.takeaway?.trim()?' hasTake':''),qText))
    const meta=el('div','mapMeta')
    const totalTurns=turnsOf(n).length
    meta.append(el('span','',run.length>1?run.length+' 轮'+(owners.length>1?' · '+owners.length+' 个节点':''):
      (engineShort[preferred(n)]||n.source)+(totalTurns>1?' · 第 '+(t.i+1)+'/'+totalTurns+' 轮':' · 1 轮')))
    if(hasPin) meta.append(el('span','pinBadge','★'))
    const bs=t.i===0?F.branchStats(nodes,n):{total:0,done:0,todo:0}
    if(bs.total>0) meta.append(el('span',bs.todo?'todoProg':'doneProg',bs.done+'/'+bs.total+' 已学会'))
    const secTag=hasChapters&&t.i===0&&n.parent?Study.nodeSection(root,n,total):null
    if(secTag) meta.append(el('span','secTag',F.cut(secTag.title,10)))
    if(root.study&&n.parent&&t.i===0) for(const [text,cls] of Study.nodeTags(root,n)) meta.append(el('span','secTag '+cls,text))
    if(owners.some(x=>pending.has(x))) meta.append(el('span','live','回答中'))
    else if(owners.some(x=>x.error)) meta.append(el('span','bad','出错'))
    for(const x of owners) if(x.label) meta.append(el('span','label',x.label))
    if(s.count) meta.append(button(null,(mapClosed.has(tail.key)?'+':'−')+' '+s.count,e=>{e.stopPropagation();if(!mapClosed.delete(tail.key))mapClosed.add(tail.key);draw()},'foldBtn',mapClosed.has(tail.key)?'展开':'折叠'))
    c.append(meta)
    c.onclick=()=>{if(!any(x=>x.key===mapSel)) mapSel=t.key;draw();canvas.focus({preventScroll:true})}
    c.ondblclick=()=>openTurn(run.find(x=>x.key===mapSel)||t)
    return c
  }
  function openTurn(t) {
    view='read'
    openNode(t.n,true)
    if(t.i>0||!t.n.parent) locate(t.msgs[0].id)
  }
  function reveal() {
    requestAnimationFrame(()=>stage.querySelector('.mapNode.selected')?.scrollIntoView({block:'center',inline:'nearest',behavior:'smooth'}))
  }
  function showDetail() {
    const sel=parseKey(mapSel)
    detail.replaceChildren()
    if(!sel) return
    const n=sel.n, t=turnsOf(n)[sel.i], count=turnsOf(n).length
    detail.append(el('div','small mapPath',chain(n).map(x=>F.cut(x.title,14)).join(' › ')),el('h3','',n.title))
    const status=el('div','mapMeta')
    status.append(el('span','',n.done?'✓ 已学会':'待学习'),el('span','',count>1?'第 '+(sel.i+1)+'/'+count+' 轮':'1 轮'),el('span','',ordered(n).length+' 个分支'))
    if(t.msgs.some(m=>m.pinned)) status.append(el('span','pinBadge','★ 含收藏'))
    if(n.label) status.append(el('span','label',n.label))
    detail.append(status)
    if(n.takeaway?.trim()) {
      detail.append(el('div','menuTitle','分支结论'),el('div','boardTake',n.takeaway.trim()))
    }
    if(t.i===0&&n.anchor) detail.append(el('div','quote mapExcerpt','「'+F.cut(n.anchor.quote,160)+'」'))
    if(t.q) detail.append(el('div','menuTitle','这一轮的问题'),el('p','mapExcerpt',F.cut(t.q.text,160)))
    if(t.a) detail.append(el('div','menuTitle','这一轮的回答'),el('p','mapExcerpt',F.cut(t.a.text.replace(/[#*`>]/g,''),240)))
    const turnRefs=root.study?[...new Map(t.msgs.flatMap(m=>m.refs||[]).filter(r=>r?.doc).map(r=>[r.doc+':'+r.i,r])).values()]:[]
    if(turnRefs.length) {
      const refBox=el('div','mapRefs')
      for(const ref of turnRefs.slice(0,4)) refBox.append(button(null,Study.captionOf(root,ref),()=>Study.goRef(root,ref),'sourceLink'))
      detail.append(el('div','menuTitle','关联资料出处'),refBox)
    }
    const spot=placed.find(x=>x.run.some(y=>y.key===mapSel))
    if(spot?.run.length>1) {
      const list=el('div','chainList')
      for(const x of spot.run) list.append(button(x.i===0?(x.n.done?'check':'branch'):'next',turnLabel(x),()=>{mapSel=x.key;draw()},x.key===mapSel?'on':''))
      detail.append(el('div','menuTitle','这张卡片里的 '+spot.run.length+' 轮'),list)
    }
    const acts=el('div','mapActions')
    acts.append(button('expand',count>1?'阅读这一轮':'阅读这个节点',()=>openTurn(t),'primary'))
    if(n.parent&&t.i===0) acts.append(button('back','回到原文',()=>{view='read';back(n)},'border'))
    if(n.parent) {
      acts.append(
        button('note',n.takeaway?'修改分支结论':'记录分支结论',()=>editTakeaway(n,'',draw),'border'),
        button('merge','将结论汇入父节点',()=>{view='read';carryToParent(n)},'border')
      )
    }
    if(root.study&&(t.q||t.a)) {
      const qaText=(t.q?'问：'+t.q.text.trim()+'\n':'')+(t.a?'答：'+F.cut(t.a.text.trim(),800):'')
      const ref=turnRefs[0]||(t.a?{node:n.id,mid:t.a.id}:undefined)
      acts.append(
        button(null,'存为重点',()=>Study.addNote(root,t.a?F.cut(t.a.text.trim(),900):qaText,ref,{title:t.q?F.cut(t.q.text.trim(),48):n.title,kind:n.done?'概念':'易错',comment:t.q&&t.a?'追问：'+F.cut(t.q.text.trim(),160):''}),'border'),
      )
    }
    if(ordered(n).length||count>1) acts.append(button('branch','总结此分支',()=>summarizeTree(root,'branch',n),'border'))
    acts.append(button('download','导出本路径',()=>exportMapModal(root,'path',n.id,sel.i),'border'))
    acts.append(button('check',n.done?'标为待学习':'标为已学会',()=>{
      if(root?.study&&n.chapter) {Study.toggleSectionChecked?.(root,n.chapter,!n.done);draw()}
      else {n.done=!n.done;save();tree();draw()}
    },'border'),
      button(null,n.label?'修改标签':'加标签',()=>labelNode(n,draw),'border'),
      button(null,'管理当前节点',()=>menu(n),'border'))
    detail.append(acts,el('p','small','单击选中，双击打开，拖动画布平移。方向键移动，空格折叠，D 标记已学会，F 适配，L 加标签，V 切视图。'))
  }
  // Up/down follow the visual rows, left/right walk back and forward along turns and branches.
  canvas.onkeydown=e=>{
    const sel=parseKey(mapSel)
    const kLow=e.key.toLowerCase()
    if(kLow==='v') {e.preventDefault();mapMode=mapMode==='tree'?altMode:'tree';draw();return}
    if(kLow==='f'&&mapMode==='tree') {e.preventDefault();fit();return}
    if(!sel) return
    if(kLow==='d') {
      e.preventDefault()
      if(root?.study&&sel.n.chapter) {Study.toggleSectionChecked?.(root,sel.n.chapter,!sel.n.done);draw()}
      else {sel.n.done=!sel.n.done;save();tree();draw()}
      return
    }
    if(kLow==='l') {e.preventDefault();return labelNode(sel.n,draw)}
    if(e.key==='Enter') return openTurn(turnsOf(sel.n)[sel.i])
    if(mapMode!=='tree') return
    const me=placed.find(s=>s.run.some(x=>x.key===mapSel))
    if(!me) return
    const at=me.run.findIndex(x=>x.key===mapSel)
    let next
    if(e.key==='ArrowLeft') {
      if(at>0) next=me.run[at-1].key
      else if(sel.i>0) next=itemKey(sel.n,sel.i-1)
      else if(sel.n.parent) {const p=find(sel.n.parent);next=sel.n.anchor?itemKey(p,turnOfMessage(p,sel.n.anchor.mid)):trunkPrev(sel.n)}
    } else if(e.key==='ArrowRight') {
      if(at<me.run.length-1) next=me.run[at+1].key
      else {
        mapClosed.delete(me.tail.key)
        draw()
        next=placed.find(s=>s.run.some(x=>x.key===me.tail.key))?.kids[0]?.t.key
      }
    } else if(e.key==='ArrowUp'||e.key==='ArrowDown') {
      const same=[...placed].filter(s=>s.x===me.x).sort((a,b)=>a.y-b.y)
      next=same[same.indexOf(me)+(e.key==='ArrowUp'?-1:1)]?.t.key
    } else if(e.key===' ') {if(!mapClosed.delete(me.tail.key))mapClosed.add(me.tail.key)}
    else return
    e.preventDefault()
    if(next) mapSel=next
    draw()
    reveal()
  }
  wrap.append(bar,canvas,detail)
  draw()
  reveal()
  requestAnimationFrame(()=>canvas.focus({preventScroll:true}))
  return wrap
}
function labelNode(n,after) {
  const input=el('input')
  input.value=n.label||''
  input.maxLength=24
  input.placeholder='例如：重点、要复习、面试'
  modal('节点标签',[input,el('p','small','标签像书签一样显示在树上，可以用「有标签」筛选。留空会清除标签。')],'保存',()=>{
    const v=input.value.trim()
    if(v) n.label=v
    else delete n.label
    save()
    tree()
    after?.()
  })
}

function maybeShowOnboarding() {
  if(local||prefs.onboarded||dialog.open||location.port==='14818') return
  openOnboardingModal(1)
}

const DEEPSEEK_CONSOLE_URL='https://platform.deepseek.com/api_keys'
const SITE_GUIDE_URL='https://forklearn.ythqwq.xyz/#guide'

function buildDeepSeekGuideView({onBack=null,backLabel='← 返回粘贴 Key'}={}) {
  const wrap=el('div','dsGuideWrap')
  const lead=el('p','dsGuideLead','无需科学上网、无需买会员。首次充 5–10 元即可用很久，按实际用量扣费。')
  const steps=el('ol','dsGuideSteps')
  const items=[
    ['打开 DeepSeek 开放平台','点击下方按钮打开官网，用手机号或微信登录。'],
    ['充值少量余额','在页面左侧点「充值」，微信 / 支付宝先充 5–10 元即可。'],
    ['创建并复制 API Key','点左侧「API keys」→「创建 API key」，随便命名（如 ForkLearn），创建后立刻点复制（sk- 开头）。'],
    ['粘贴回 ForkLearn','欢迎页直接粘贴密钥点「继续」；若在「设置 → API Key」绑定，请先在 Base URL 处点选「DeepSeek」，再粘贴密钥并保存。']
  ]
  items.forEach(([title,desc],idx)=>{
    const li=el('li','dsGuideStep')
    const num=el('span','dsGuideNum',String(idx+1))
    const body=el('div','dsGuideStepBody',el('strong','',title),el('span','',desc))
    li.append(num,body)
    steps.append(li)
  })
  const actions=el('div','dsGuideActions')
  const openConsole=el('a','primary dsGuideOpenBtn','打开 DeepSeek 开放平台 ↗')
  openConsole.href=DEEPSEEK_CONSOLE_URL;openConsole.target='_blank';openConsole.rel='noopener'
  const openWebGuide=el('a','border dsGuideWebBtn','网页版教程 ↗')
  openWebGuide.href=SITE_GUIDE_URL;openWebGuide.target='_blank';openWebGuide.rel='noopener'
  actions.append(openConsole,openWebGuide)

  const tip=el('p','dsGuideTip','提示：API Key 仅在创建时显示一次，如果忘记复制，删掉旧的重新创建一个即可。')
  wrap.append(lead,steps,actions,tip)

  if(onBack) {
    const foot=el('div','onboardFoot')
    foot.append(button(null,backLabel,onBack,'primary'))
    wrap.append(foot)
  }
  return wrap
}

function openDeepSeekGuideModal(onReturn=null) {
  const view=buildDeepSeekGuideView({
    onBack:onReturn?()=>{dialog.close();onReturn()}:()=>dialog.close(),
    backLabel:onReturn?'← 返回绑定':'我知道了'
  })
  modal('如何获取 DeepSeek API Key',[view])
  $('dialog footer').hidden=true
}

function openOnboardingModal(initialStep=1) {
  let step=initialStep===2?2:1
  let mode='deepseek' // 'deepseek' | 'guide' | 'subs' | 'custom'
  let guideReturnMode='deepseek'
  const rootWrap=el('div','onboardModal')
  const markDone=()=>{if(!prefs.onboarded){prefs.onboarded=true;savePrefs()}}

  const renderStep=()=>{
    rootWrap.replaceChildren()
    rootWrap.classList.toggle('isCompact',step===1&&mode==='deepseek')

    if(step===1) {
      if(mode==='deepseek') {
        $('dialog h2').textContent='欢迎使用 ForkLearn'
        const form=el('div','apiForm onboardSimpleForm')
        const keyIn=el('input')
        keyIn.type='password';keyIn.autocomplete='new-password'
        keyIn.placeholder='sk-...'
        const field=el('div','apiField')
        const fieldHead=el('div','apiFieldHead',
          el('span','','DeepSeek API Key'),
          button(null,'使用教程',()=>{guideReturnMode='deepseek';mode='guide';renderStep()},'chipBtn dsGuideTriggerBtn')
        )
        field.append(fieldHead,keyIn)
        const errLine=el('p','error');errLine.hidden=true
        const showErr=msg=>{errLine.textContent=msg;errLine.hidden=!msg}

        const nextBtn=button(null,'继续',async()=>{
          showErr('')
          const kVal=keyIn.value.trim()
          if(!kVal) {markDone();step=2;renderStep();return}
          nextBtn.disabled=true;nextBtn.textContent='配置中…'
          try {
            const base='https://api.deepseek.com/v1'
            let modelId='deepseek-chat'
            let modelsList=[modelId]
            const disc=await api('keys','api',JSON.stringify({action:'discover',platform:'openai',config:{key:kVal,preset:'deepseek',base,wireFormat:'chat'}})).catch(()=>null)
            if(disc?.models?.length) {
              modelsList=disc.models
              modelId=disc.models.includes('deepseek-chat')?'deepseek-chat':(disc.models.includes('deepseek-flash')?'deepseek-flash':disc.models[0])
            }
            keyStatus=(await api('keys','api',JSON.stringify({
              platform:'openai',
              config:{key:kVal,remember:true,preset:'deepseek',base,wireFormat:'chat',models:modelsList,visionVerified:true}
            }))).keys
            syncSavedKeyModels()
            for(const k of Object.keys(modelLists)) delete modelLists[k]
            for(const e of Object.keys(keyed)) prefs.auth[e]=(e==='codex'?'key':'account')
            prefs.keyAgent='codex';prefs.engine='codex'
            prefs.models['codex@key']={model:modelId,name:modelId}
            markDone();savePrefs();render()
            step=2;renderStep()
          } catch(err) {
            showErr(err.message)
          } finally {
            nextBtn.disabled=false;nextBtn.textContent='继续'
          }
        },'primary onboardPrimaryBtn')
        keyIn.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();nextBtn.click()}}

        const divider=el('div','onboardDivider',el('span','','或'))
        const altRow=el('div','onboardAltRow')
        altRow.append(
          button(null,'使用已有订阅',()=>{mode='subs';renderStep()},'border onboardAltBtn'),
          button(null,'使用自定义 API Key',()=>{mode='custom';renderStep()},'border onboardAltBtn')
        )
        form.append(field,errLine,nextBtn,divider,altRow)
        rootWrap.append(form)
        requestAnimationFrame(()=>keyIn.focus())
      } else if(mode==='guide') {
        $('dialog h2').textContent='如何获取 DeepSeek API Key'
        rootWrap.append(buildDeepSeekGuideView({
          onBack:()=>{mode=guideReturnMode;renderStep()},
          backLabel:guideReturnMode==='custom'?'← 返回填写':'← 返回粘贴 Key'
        }))
      } else if(mode==='subs') {
        $('dialog h2').textContent='使用已有订阅'
        const listWrap=el('div','onboardSubsList')
        listWrap.append(...buildSubscriptionRows({
          onPickEngine:engine=>{
            for(const e of Object.keys(keyed)) prefs.auth[e]='account'
            prefs.engine=engine
            markDone();savePrefs();render()
            step=2;renderStep()
          }
        }))
        const foot=el('div','onboardFoot')
        foot.append(
          button(null,'← 返回',()=>{mode='deepseek';renderStep()},'border'),
          button(null,'继续',()=>{markDone();step=2;renderStep()},'primary')
        )
        rootWrap.append(listWrap,foot)
      } else {
        $('dialog h2').textContent='自定义 API Key'
        const card=buildUnifiedApiKeyForm({
          submitLabel:'继续',
          backLabel:'← 返回',
          prefill:false,
          onBack:()=>{mode='deepseek';renderStep()},
          onGuide:()=>{guideReturnMode='custom';mode='guide';renderStep()},
          onSaved:()=>{markDone();step=2;renderStep()}
        })
        rootWrap.append(card)
        requestAnimationFrame(()=>card.querySelector('input')?.focus())
      }
    } else {
      $('dialog h2').textContent='快速了解 ForkLearn'
      const grid=el('div','onboardFeatureGrid')
      const features=[
        ['book','整课大纲','导入课件、笔记与真题，自动生成统一大纲与分节精讲。'],
        ['branch','同步精读','左右同步滚动，左侧框选原图或右侧划词可开独立追问分支。'],
        ['spark','三类题库','真题自动整理，AI 逐题流式出题并支持甘特图与矢量图解。'],
        ['shield','本机运行','资料、错题与密钥均保存在本地，开箱即用。']
      ]
      for(const [ic,ttl,desc] of features) {
        const fc=el('div','onboardFeatCard')
        const fHead=el('div','onboardFeatHead')
        fHead.append(icon(ic,16),el('strong','',ttl))
        fc.append(fHead,el('p','',desc))
        grid.append(fc)
      }
      const foot=el('div','onboardFoot')
      foot.append(
        button(null,'返回绑定',()=>{step=1;renderStep()},'border'),
        button(null,'开始使用',()=>{markDone();dialog.close()},'primary')
      )
      rootWrap.append(grid,foot)
    }
  }

  modal('欢迎使用 ForkLearn',[rootWrap])
  $('dialog footer').hidden=true
  dialog.addEventListener('close',()=>{if(!mandatoryUpdateActive) markDone()},{once:true})
  renderStep()
}

function help() {
  const quickBtns=el('div','helpQuickRow')
  if(!local) {
    quickBtns.append(
      button('spark','打开绑定引导',()=>{dialog.close();openOnboardingModal(1)},'border'),
      button(null,'DeepSeek 接入教程',()=>{dialog.close();openDeepSeekGuideModal(()=>help())},'border')
    )
  }
  modal('使用指南',[
    ...(!local?[quickBtns]:[]),
    el('strong','','学习主题'),
    el('p','','导入 PDF / PPT / Word / Markdown 生成大纲与分节精讲；看讲解时左右平滑同步，选判题即点即判。'),
    el('strong','','框选与分叉追问'),
    el('p','','左侧直接左键拖拽框选区域截图问 AI；右侧划词建子分支追问，不打断主线。'),
    el('strong','','快捷键'),
    el('p','','Enter 发送，Shift + Enter 换行，/ 全局搜索，Esc 返回。')
  ])
}
function syncThemeButton() {
  const b=$('#themeToggle')
  if(!b) return
  const dark=window.ForkLearnUX?.isDark?.()
  b.replaceChildren(icon(dark?'sun':'moon',15))
  b.title=dark?'切换到浅色模式':'切换到深色模式'
}
function syncFontSizeButtons() {
  const dec=$('#fontDecBtn'), inc=$('#fontIncBtn'), ux=window.ForkLearnUX
  if(!ux?.getReadingFontSize) return
  const sz=ux.getReadingFontSize(), min=ux.MIN_FONT_SIZE||12, max=ux.MAX_FONT_SIZE||24
  if(dec) {dec.disabled=sz<=min;dec.title=`缩小字号（当前 ${sz}px）`}
  if(inc) {inc.disabled=sz>=max;inc.title=`放大字号（当前 ${sz}px）`}
}
window.ForkLearnUX?.onFontSizeChange?.(syncFontSizeButtons)
syncFontSizeButtons()
const actions={
  new:()=>topicTab?Study.create():newChat(),history:()=>historyPicker(),assistants:()=>settings(),
  import:importDialog,export:()=>exportMenu($('[data-act=export]')),menu:()=>menu(),help,
  theme:()=>{window.ForkLearnUX?.toggleThemeQuick?.();syncThemeButton()},
  fontDec:()=>{const sz=window.ForkLearnUX?.stepReadingFontSize?.(-1);if(sz)notice('字号 '+sz+'px')},
  fontInc:()=>{const sz=window.ForkLearnUX?.stepReadingFontSize?.(1);if(sz)notice('字号 '+sz+'px')},
  outline:()=>{if(!center)return;outlineOpen=!outlineOpen;render()},
  map:()=>{view=view==='map'?'read':'map';if(view==='map'&&active())mapSel=lastKey(active());render()},
  cancel:()=>{if(mandatoryUpdateActive) return;dialog.close();onDialogClosed()},
  nav:()=>document.body.classList.toggle(matchMedia('(max-width:1080px)').matches?'showNav':'collapsed'),
  branch:()=>begin(selection.n,selection.a),
  fold:()=>{
    const tabParents=nodes.filter(n=>!n.archived&&!!chain(n)[0]?.study===topicTab&&(nodes.some(c=>c.parent===n.id&&!c.archived&&!(topicTab&&c.grade))||(topicTab&&n.study?.sections?.length>0)))
    const groupKeys=[]
    if(topicTab&&Study.groupChapters) {
      for(const r of nodes.filter(n=>!n.parent&&!n.archived&&n.study)) {
        const gi=Study.groupChapters(r)
        if(gi.grouped) for(const g of gi.groups) groupKeys.push(r.id+'::'+g.key)
      }
    }
    const hasOpenGroup=groupKeys.some(k=>!closedGroups.has(k))
    const hasOpenSub=tabParents.some(n=>(n.parent||!groupKeys.length)&&!closed.has(n.id))
    if(hasOpenGroup||hasOpenSub) {
      groupKeys.forEach(k=>closedGroups.add(k))
      tabParents.forEach(n=>{if(n.parent||!groupKeys.length) closed.add(n.id)})
    } else {
      tabParents.forEach(n=>closed.delete(n.id))
      groupKeys.forEach(k=>closedGroups.delete(k))
    }
    tree()
  }
}
document.querySelectorAll('[data-act]').forEach(b=>b.onclick=actions[b.dataset.act])
if($('#search')) {
  const sIn=$('#search'), sClr=$('#clearSearch')
  let searchDebounce=0
  const triggerSearch=()=>{
    clearTimeout(searchDebounce)
    searchDebounce=setTimeout(tree,90)
  }
  sIn.addEventListener('input',e=>{
    if(sClr) sClr.hidden=!sIn.value.length
    if($('#searchKbd')) $('#searchKbd').hidden=sIn.value.length>0
    if(e.isComposing) return
    triggerSearch()
  })
  sIn.addEventListener('compositionend',triggerSearch)
  sIn.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&sIn.value) {
      e.stopPropagation()
      sIn.value=''
      clearTimeout(searchDebounce)
      tree()
    }
  })
  if(sClr) sClr.onclick=()=>{
    sIn.value=''
    clearTimeout(searchDebounce)
    tree()
    sIn.focus()
  }
}
document.onkeydown=e=>{
  if(e.isComposing) return
  if(dialog.open) return
  if(e.key==='Escape') {
    if(view==='map'&&!e.target.matches?.('input')) {view='read';render()}
    else if(document.body.classList.contains('showNav')) document.body.classList.remove('showNav')
    else if(side||draft) openNode(center,true)
    else if(outlineOpen) {outlineOpen=false;render()}
  }
  if(e.key==='/'&&$('#search')&&!e.target.matches('input,textarea,select')) {
    e.preventDefault()
    document.body.classList.remove('collapsed')
    if(matchMedia('(max-width:1080px)').matches) document.body.classList.add('showNav')
    $('#search').focus()
  }
  if((e.metaKey||e.ctrlKey)&&!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==='z'&&!e.target.matches?.('input,textarea,select,[contenteditable]')&&topicTab) {
    const cur=active()
    const root=cur?chain(cur)[0]:null
    if(root?.study&&Study.undoOutlineMove?.(root)) {
      e.preventDefault()
    }
  }
  if(e.altKey&&!e.metaKey&&!e.ctrlKey&&!e.target.matches?.('input,textarea,select,[contenteditable]')) {
    const ux=window.ForkLearnUX
    if(ux?.stepReadingFontSize&&(e.code==='Equal'||e.key==='='||e.key==='+')) {
      e.preventDefault()
      notice('讲解与阅读字号：'+ux.stepReadingFontSize(1)+'px')
    } else if(ux?.stepReadingFontSize&&(e.code==='Minus'||e.key==='-')) {
      e.preventDefault()
      notice('讲解与阅读字号：'+ux.stepReadingFontSize(-1)+'px')
    } else if(ux?.resetReadingFontSize&&(e.code==='Digit0'||e.key==='0')) {
      e.preventDefault()
      notice('讲解与阅读字号已恢复默认（'+ux.resetReadingFontSize()+'px）')
    }
  }
}
;(function setupNavResizer(){
  const savedNav=Number(localStorage.getItem('forklearn-nav-px'))
  if(Number.isFinite(savedNav)&&savedNav>=196) {
    document.documentElement.style.setProperty('--nav-width',Math.min(460,Math.round(savedNav))+'px')
  }
  const navRes=document.getElementById('navResizer')
  if(!navRes) return
  navRes.ondblclick=()=>{
    localStorage.removeItem('forklearn-nav-px')
    document.documentElement.style.removeProperty('--nav-width')
  }
  navRes.onpointerdown=e=>{
    e.preventDefault()
    navRes.setPointerCapture(e.pointerId)
    navRes.classList.add('dragging')
    const move=ev=>{
      const maxNav=Math.min(460,Math.max(200,innerWidth-480))
      const px=Math.round(Math.min(maxNav,Math.max(196,ev.clientX)))
      document.documentElement.style.setProperty('--nav-width',px+'px')
      localStorage.setItem('forklearn-nav-px',String(px))
    }
    const stop=()=>{navRes.classList.remove('dragging');navRes.onpointermove=navRes.onpointerup=navRes.onpointercancel=null}
    navRes.onpointermove=move;navRes.onpointerup=stop;navRes.onpointercancel=stop
  }
})()
init()
loadConfig()
if($('#tree')&&Study.bindOutlineDrag) {
  Study.bindOutlineDrag($('#tree'),{
    getScrollEl:el0=>el0,
    expandGroup:(topicId,groupKey)=>{
      const k=topicId+'::'+groupKey
      if(!closedGroups.has(k)) return false
      closedGroups.delete(k)
      tree()
      return true
    },
    onAfterMove:(topicId,targetGroupKey)=>{
      if(targetGroupKey) closedGroups.delete(topicId+'::'+targetGroupKey)
    }
  })
}
;(function setupUniversalCopyContextMenu(){
  const isMac=/Mac|iPhone|iPad/i.test(navigator.platform||navigator.userAgent||'')
  const isEditableInput=el0=>{
    if(!el0) return false
    if(el0.isContentEditable) return true
    if(el0.tagName==='TEXTAREA') return true
    if(el0.tagName==='INPUT') {
      const t=(el0.type||'text').toLowerCase()
      return !['button','submit','reset','checkbox','radio','file','range','color','image','hidden'].includes(t)
    }
    return false
  }
  const pasteIntoEditable=async target=>{
    try {
      const txt=await navigator.clipboard?.readText?.()
      if(typeof txt==='string') {
        target.focus()
        if(typeof target.setRangeText==='function') {
          const st=target.selectionStart??target.value.length
          const en=target.selectionEnd??st
          target.setRangeText(txt,st,en,'end')
          target.dispatchEvent(new Event('input',{bubbles:true}))
          return
        }
        document.execCommand('insertText',false,txt)
        return
      }
    } catch {}
    try {
      target.focus()
      if(document.execCommand('paste')) return
    } catch {}
    notice('请按 '+(isMac?'⌘V':'Ctrl+V')+' 粘贴')
  }
  document.addEventListener('contextmenu',e=>{
    if(e.defaultPrevented) return
    const target=e.target instanceof Element?e.target:null
    if(!target) return
    const selNow=String(window.getSelection?.()?.toString()||'').trim()

    // 1. Right-click on a PDF/PPT slide (.sectionPage .paper where left-drag is box-select) -> offer Copy Page Text everywhere!
    const paperEl=target.closest?.('.learning .paper, .sectionPage .paperFrame')
    if(paperEl&&!selNow) {
      const info=Study.pageTextForElement?.(paperEl)
      if(info?.text) {
        e.preventDefault()
        popoverAt(e.clientX,e.clientY,[
          option('复制第 '+info.pageNum+' 页文字',F.cut(info.text.replace(/\s+/g,' '),34),false,()=>{closePopover();copy(info.text)})
        ],'textMenu')
        return
      }
    }

    // 2. For Electron desktop shells without native context-menu (e.g. v1.0.0-v1.0.7 upgraded via .flpatch),
    //    provide a complete right-click Copy / Cut / Paste / Select All / Copy Code / Copy Link menu everywhere!
    const isElectron=/Electron/i.test(navigator.userAgent||'')
    if(!isElectron||window.__forklearnNativeContextMenu) return

    const items=[]
    const editEl=isEditableInput(target)?target:target.closest?.('textarea,input,[contenteditable="true"]')
    if(editEl&&isEditableInput(editEl)) {
      const editable=!editEl.readOnly&&!editEl.disabled
      const cutStart=typeof editEl.selectionStart==='number'?editEl.selectionStart:null
      const cutEnd=typeof editEl.selectionEnd==='number'?editEl.selectionEnd:null
      let editSel=selNow
      if(!editSel&&cutStart!==null&&cutEnd!==null&&cutEnd>cutStart) {
        editSel=String(editEl.value||'').slice(cutStart,cutEnd)
      }
      if(editSel&&editable) {
        items.push(option('剪切','',false,()=>{
          closePopover()
          copy(editSel)
          editEl.focus()
          if(typeof editEl.setRangeText==='function'&&cutStart!==null&&cutEnd!==null&&cutEnd>cutStart) {
            editEl.setRangeText('',cutStart,cutEnd,'end')
            editEl.dispatchEvent(new Event('input',{bubbles:true}))
          } else {
            document.execCommand('delete')
          }
        }))
      }
      if(editSel) items.push(option('复制','',false,()=>{closePopover();copy(editSel)}))
      if(editable) items.push(option('粘贴','',false,()=>{closePopover();pasteIntoEditable(editEl)}))
      items.push(option('全选','',false,()=>{
        closePopover()
        editEl.focus()
        if(typeof editEl.select==='function') editEl.select()
        else document.execCommand('selectAll')
      }))
    } else {
      if(selNow) {
        items.push(option('复制','',false,()=>{closePopover();copy(selNow)}))
      }
      const linkEl=target.closest?.('a[href]')
      if(linkEl&&/^https?:\/\//i.test(linkEl.href||'')) {
        items.push(option('复制链接地址',F.cut(linkEl.href,38),false,()=>{closePopover();copy(linkEl.href)}))
      }
      const preEl=target.closest?.('pre')
      if(preEl) {
        const codeTxt=(preEl.querySelector('code')||preEl).textContent||''
        if(codeTxt.trim()) items.push(option('复制代码块','',false,()=>{closePopover();copy(codeTxt)}))
      }
      const cardEl=target.closest?.('.msg .text, .quizCard, .noteCard, .briefCard, .cramSheetBody, .mapExcerpt, dialog[open] #body')
      if(cardEl) {
        const cardTxt=String(cardEl.innerText||cardEl.textContent||'').trim()
        if(!selNow&&cardTxt) {
          items.push(option('复制本段内容','',false,()=>{closePopover();copy(cardTxt)}))
        }
        items.push(option('全选本段','',false,()=>{
          closePopover()
          const range=document.createRange()
          range.selectNodeContents(cardEl)
          const sel=window.getSelection()
          sel?.removeAllRanges()
          sel?.addRange(range)
        }))
      }
    }
    if(items.length) {
      e.preventDefault()
      popoverAt(e.clientX,e.clientY,items,'textMenu')
    }
  })
})()
;(function setupDeepLinkImport(){
  let lastHandled={url:'',at:0}
  function handleIncomingDeepLink(rawUrl){
    const url=String(rawUrl||'').trim()
    if(!url||local||mandatoryUpdateActive) return
    const now=Date.now()
    if(url===lastHandled.url&&now-lastHandled.at<1500) return
    lastHandled={url,at:now}
    if(window.__forklearnPendingDeepLink===url) delete window.__forklearnPendingDeepLink
    if(dialog?.open) dialog.close()
    topicTab=true
    if(typeof Study?.importFromLink==='function') Study.importFromLink(url)
  }
  window.addEventListener('forklearn-deeplink',e=>handleIncomingDeepLink(e?.detail?.url))
  const queryImport=(()=>{
    try{
      const params=new URLSearchParams(location.search)
      const val=params.get('import')
      if(val){
        params.delete('import')
        const qs=params.toString()
        history.replaceState(null,'',location.pathname+(qs?'?'+qs:''))
      }
      return val||''
    }catch{return ''}
  })()
  const bootUrl=window.__forklearnPendingDeepLink||queryImport
  if(bootUrl) setTimeout(()=>handleIncomingDeepLink(bootUrl),120)
})()
