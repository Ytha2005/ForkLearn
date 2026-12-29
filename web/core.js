// No DOM dependencies. Anchors count UTF-16 units in the displayed text, like a DOM Range.
const ForkLearn = (() => {
  const id = () => crypto.randomUUID()
  const message = (role, text, author) => ({id:id(), role, text, author})
  const root = (title, source, messages) => ({id:id(), title, source, messages, parent:null})
  const cut = (text, n) => text.length > n ? text.slice(0,n) + '…' : text

  function tokens(raw) {
    const parts = []
    const re = /^```[^\n]*\n([\s\S]*?)^```[ \t]*$|^#{1,6} (.+)$|\*\*([^\n]+?)\*\*|`([^`\n]+)`/gm
    let cursor = 0
    for (const hit of raw.matchAll(re)) {
      if (hit.index > cursor) parts.push(['span',raw.slice(cursor,hit.index)])
      const type = hit.slice(1).findIndex(x=>x!==undefined)
      parts.push([['pre','strong','strong','code'][type],hit[type+1]])
      cursor = hit.index + hit[0].length
    }
    if (cursor<raw.length) parts.push(['span',raw.slice(cursor)])
    return parts
  }
  const legacy = m => tokens(m.text).map(p=>p[1]).join('')
  const visible = m => globalThis.renderStudy ? globalThis.renderStudy(m).textContent : legacy(m)
  function relocate(m,a) {
    const text=visible(m)
    if(text.slice(a.start,a.end)===a.quote) return true
    if(!a.quote) return false
    const old=legacy(m)
    if(old.slice(a.start,a.end)!==a.quote) return false
    const index=old.slice(0,a.start).split(a.quote).length-1
    let pos=-1
    for(let i=0;i<=index;i++) {
      pos=text.indexOf(a.quote,pos+1)
      if(pos<0) return false
    }
    a.start=pos
    a.end=pos+a.quote.length
    return true
  }
  function anchor(m, start, end) {
    const quote = visible(m).slice(start,end)
    if (!Number.isInteger(start) || !Number.isInteger(end) || start<0 ||
        end-start!==quote.length || !quote.trim()) throw Error('请选择一段有效原文')
    return {mid:m.id, start, end, quote}
  }
  function child(parent, a, question) {
    return {...root(cut(question.trim().split('\n')[0],60),parent.source,[message('user',question)]),
      parent:parent.id, anchor:a}
  }
  // Deletion includes archived descendants even when the visible tree hides them.
  function subtree(nodes, root) {
    const children=new Map()
    for(const node of nodes) {
      if(!children.has(node.parent)) children.set(node.parent,[])
      children.get(node.parent).push(node)
    }
    const result=new Set([root])
    for(const node of result) {
      for(const child of children.get(node.id)||[]) result.add(child)
    }
    return result
  }
  function path(nodes, node) {
    const chain = []
    const seen = new Set()
    while(node) {
      if (seen.has(node)) throw Error('循环引用')
      seen.add(node)
      chain.push(node)
      node = nodes.find(n=>n.id===node.parent)
    }
    return chain.reverse()
  }

  // The reference lives in ForkLearn. Never serialize the tree into the user's prompt.
  // Tool sessions run in the tree's own folder; an older chat-only thread is not continued.
  function prepare(node, engine, question, minimal=false, tools=false) {
    const thread=node.thread?.engine===engine && !!node.thread.cwd===!!tools ? node.thread.key : undefined
    const last=node.messages.findLast(m=>m.role==='assistant')
    const quote=node.anchor?.quote
    let context='', label='仅问题'
    if(thread) label='续聊'
    else if(!minimal && last) {
      context=cut(last.text,640)
      label='上条摘录'
    } else if(!minimal && quote) {
      context=quote
      label='选段'
    }
    const prompt=context ? '「'+context+'」\n'+question : question
    return {thread,prompt,label}
  }
  // Decides where one question goes before anything is sent. A node that still
  // follows a local record may only write to that record's native session. Any
  // other destination needs an explicit standalone choice, so an unresumable
  // App or IDE log never turns into a fresh thread behind the user's back.
  const engineNames={codex:'Codex',claude:'Claude Code',agy:'Antigravity',dsh:'DeepSeek',api:'API Key',manual:'手动记录'}
  // Two approval modes. Every ForkLearn session can use tools inside its tree's own
  // folder; "all" approves every request but still records each one on the answer.
  const modes={
    ask:{label:'每次询问',note:'助手要修改文件、运行命令或联网时先问你，读取资料直接放行。'},
    all:{label:'全部放行',note:'所有操作直接执行，不再询问，每一步仍记在工具记录里。'}
  }
  const tooled=new Set(['codex','claude','agy','dsh'])
  function route(node, engine, question, {standalone=false, minimal=false, fresh=false, workspace, extras=null, tools:toolsOpt, readOnly=false}={}) {
    const link=node.link, following=!!link && !node.localOnly
    const name=engineNames[engine]||engine
    if(following && !standalone && engine!=='manual') {
      const origin=engineNames[link.engine]||link.engine
      let reason
      if(engine!==link.engine) reason='原会话来自 '+origin+'，改用 '+name+' 只能另起会话。'
      else if(link.error) reason='原会话同步已暂停：'+link.error
      else if(link.native===undefined) reason='尚未确认原记录能否接续，请先刷新原会话。'
      else if(!link.native) reason='这条记录来自 '+origin+' 的 App 或 IDE 日志，没有可恢复的会话编号，无法写入原会话。'
      if(reason) return {kind:'blocked',engine,prompt:'',label:'未发送',reason,
        target:'原会话不可接续',context:'不会发送',tools:false,mode:'chat',toolsText:'不会发送',detach:false}
      // The original session can use tools too: Claude in its own project folder, Codex and
      // Antigravity on the resumed thread. Approval follows the tree's mode.
      const tools=tooled.has(engine), mode=workspace?.mode==='all'?'all':'ask'
      return {kind:'origin',engine,source:link.key,prompt:question,label:'原会话',
        target:'原会话 · '+name,context:'只发新问题，沿用原会话历史',tools,mode:tools?mode:'chat',
        toolsText:tools?modes[mode].label:'不运行工具',detach:false}
    }
    const kind=engine==='api'?'api':engine==='manual'?'manual':'study'
    const canTools=kind==='study'&&tooled.has(engine)
    const tools=canTools&&(toolsOpt===undefined?true:!!toolsOpt)
    const mode=!tools?'chat':(readOnly&&workspace?.mode!=='all'?'read':workspace?.mode==='all'?'all':'ask')
    const p=prepare(fresh?{...node,thread:null}:node,engine,question,minimal,tools)
    let {prompt,label}=p
    let context=p.thread?(kind==='api'?'新问题 + 最近两轮，至多 6000 字':'只发新问题，沿用本页学习会话')
      :{上条摘录:'新问题 + 上条回答开头摘录',选段:'新问题 + 选段',仅问题:'只发新问题'}[p.label]
    if(!minimal && extras) {
      const blocks=[], tags=[]
      const brief=typeof extras.brief==='string'?extras.brief.trim():''
      if(brief) {
        blocks.push('【会话背景】\n'+cut(brief,800))
        tags.push('背景')
      }
      const pinList=Array.isArray(extras.pins)?extras.pins.filter(x=>x&&typeof x.text==='string'&&x.text.trim()).slice(0,6):[]
      if(pinList.length) {
        blocks.push('【参考收藏】\n'+pinList.map((x,i)=>(i+1)+'. '+(x.title?'['+cut(x.title,28)+'] ':'')+cut(x.text.trim(),420)).join('\n'))
        tags.push(pinList.length+' 条收藏')
      }
      if(blocks.length) {
        prompt=blocks.join('\n\n')+'\n\n'+prompt
        label=label==='仅问题'?'带'+tags.join('+'):label+'+'+tags.join('+')
        context+=' + 显式附带的'+tags.join('与')
      }
    }
    const target=kind==='api'?'API 独立请求':kind==='manual'?'手动记录 · 不发送请求':(p.thread?'本页学习会话':'新学习会话')+' · '+name
    const toolsText=tools?(mode==='read'?'只读看图/读资料':modes[mode].label):kind==='manual'?'不发送请求':'不运行工具'
    return {kind,engine,thread:p.thread,prompt,label,target,context,tools,mode:tools?mode:'chat',toolsText,detach:following}
  }
  function prompt(nodes,node) {
    const question=node.messages.at(-1)
    if(question?.role!=='user') throw Error('当前没有待回答的问题')
    return prepare(node,'manual',question.text).prompt
  }
  function mergeHistory(previous,update) {
    if(previous.some((m,i)=>update[i]?.role!==m.role || update[i].text!==m.text))
      throw Error('原会话有改写，保留旧引用。可从文件另行导入。')
    return previous.concat(update.slice(previous.length).map(m=>message(m.role,m.text)))
  }

  function validate(nodes) {
    const fail = () => { throw Error('备份格式错误，或引用原文已改变') }
    if(!Array.isArray(nodes) || !nodes.length || nodes.length>3000 ||
       nodes.filter(n=>n.parent===null).length!==1) fail()
    const ids = new Set()
    function checkId(key) {
      if(typeof key!=='string' || !/^[a-zA-Z0-9-]{1,80}$/.test(key) || ids.has(key)) fail()
      ids.add(key)
    }
    for(const n of nodes) {
      checkId(n.id)
      if(!Array.isArray(n.messages) || (!n.messages.length && n.parent!==null && !n.practice && !n.chapter) || typeof n.title!=='string' || typeof n.source!=='string') fail()
      if(n.pinned!==undefined && typeof n.pinned!=='boolean') fail()
      if(n.takeaway!==undefined && (typeof n.takeaway!=='string' || n.takeaway.length>4000)) fail()
      if(n.brief!==undefined && (typeof n.brief!=='string' || n.brief.length>4000)) fail()
      if(n.label!==undefined && (typeof n.label!=='string' || n.label.length>80)) fail()
      for(const m of n.messages) {
        checkId(m.id)
        if(typeof m.text!=='string'||!['assistant','user'].includes(m.role)) fail()
        if(m.pinned!==undefined && typeof m.pinned!=='boolean') fail()
      }
    }
    const byId = new Map(nodes.map(n=>[n.id,n]))
    // Spots marked "不懂" or "重点" wait in their own node, each a plain quote of one of its messages.
    for(const n of nodes) {
      for(const list of [n.unclear,n.highlights]) {
        if(list===undefined) continue
        if(!Array.isArray(list)||list.length>300) fail()
        for(const u of list) {
          if(typeof u?.id!=='string'||!n.messages.some(m=>m.id===u.mid)||typeof u.quote!=='string'||!u.quote.trim()||
            !Number.isInteger(u.start)||u.start<0||u.end!==u.start+u.quote.length) fail()
        }
      }
    }
    const valid = new Set()
    for(const n of nodes) {
      if(!n.parent) {
        if(n.parent!==null || n.anchor) fail()
        continue
      }
      // A study chapter node hangs off its topic root without quoting any text;
      // a dedicated practice node hangs off its chapter node (or topic root) without quoting text.
      if(n.chapter!==undefined) {
        if(typeof n.chapter!=='string'||!n.chapter||n.practice!==undefined||n.anchor||byId.get(n.parent)?.parent!==null) fail()
      } else if(n.practice!==undefined) {
        const up=byId.get(n.parent)
        if(typeof n.practice!=='string'||!n.practice||n.anchor||!up||(up.parent!==null&&!up.chapter)) fail()
      } else if(n.pageAsk!==undefined) {
        const up=byId.get(n.parent)
        if(!n.pageAsk||typeof n.pageAsk!=='object'||typeof n.pageAsk.doc!=='string'||!n.pageAsk.doc||
          !Number.isInteger(n.pageAsk.i)||n.pageAsk.i<0||n.anchor||!up||(up.parent!==null&&!up.chapter)) fail()
      } else {
        const {mid,start,end,quote} = n.anchor||{}
        const m = byId.get(n.parent)?.messages.find(x=>x.id===mid)
        if(!m||typeof quote!=='string'||!quote.trim()||!Number.isInteger(start)||start<0||end!==start+quote.length) fail()
        if(!relocate(m,n.anchor)&&legacy(m).slice(start,end)!==quote) fail()
      }
      let cur=n
      const seen=new Set()
      while(cur && !valid.has(cur)) {
        if(seen.has(cur)) fail()
        seen.add(cur)
        cur=byId.get(cur.parent)
      }
      seen.forEach(x=>valid.add(x))
    }
    return nodes
  }

  function clean(role,raw) {
    if(typeof raw!=='string') return ''
    let text=raw.replace(/\r\n?/g,'\n').trim()
    if(role==='user') {
      const request=text.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i)
      if(request) text=request[1].trim()
      if(/^# AGENTS\.md instructions|^<(task-notification|local-command-[\w-]+|bash-(?:input|stdout|stderr)|command-name|turn_aborted|ADDITIONAL_METADATA|USER_SETTINGS_CHANGE|command_sessions|subagent_notification|user_instructions)[ >]/i.test(text)) return ''
      text=text.replace(/<(environment_context|system-reminder|permissions|ide_opened_file|ide_selection|ide_context|codex_apps_client_time_context)\b[^>]*>[\s\S]*?<\/\1>/gi,'').trim()
    }
    return text
  }

  function parse(raw, filename='') {
    raw=raw.trim().replace(/\r\n?/g,'\n')
    if(!raw) throw Error('请粘贴回答或选择文件')
    let rows, source='文本'
    try {
      const data=JSON.parse(raw)
      if(data?.format==='forklearn/v1') return {nodes:validate(data.nodes)}
      rows = Array.isArray(data)?data:data?.messages||[data]
    } catch(err) {
      if(!(err instanceof SyntaxError)) throw err
      const lines=raw.split('\n').filter(l=>l.trim())
      if(/\.jsonl?$/i.test(filename) || (lines.length>1 && lines.every(s=>s.trim().startsWith('{')))) {
        try { rows=lines.map(line=>JSON.parse(line)) }
        catch { throw Error('无法解析 JSON / JSONL，请检查文件或直接粘贴回答') }
      }
    }
    if(!rows) return {source,messages:[message('assistant',raw)]}
    if(!Array.isArray(rows)) throw Error('无法识别消息列表')
    const messages=[], events=[]
    for(const row of rows) {
      if(!row) continue
      let m=row
      if(row.type==='userMessage'||row.type==='agentMessage') {
        if(row.phase==='commentary') continue
        source='Codex'
        m={role:row.type==='userMessage'?'user':'assistant',content:row.content??row.text}
      } else if(['USER_INPUT','PLANNER_RESPONSE'].includes(row.type)) {
        source='Antigravity'
        m={role:row.type==='USER_INPUT'?'user':'assistant',content:row.content}
      } else if(row.type==='response_item') {
        if(row.payload?.type!=='message'||row.payload.phase==='commentary') continue
        m=row.payload
        source='Codex'
      } else if(row.type==='event_msg') {
        const p=row.payload
        if(['user_message','agent_message'].includes(p?.type) && typeof p.message==='string')
          {
            const role=p.type==='user_message'?'user':'assistant'
            const value=clean(role,p.message)
            if(value&&p.phase!=='commentary') events.push(message(role,value))
          }
        continue
      } else if(['user','assistant'].includes(row.type) && row.message) {
        if(row.isMeta || row.isSidechain || row.isCompactSummary || row.isApiErrorMessage) continue
        source='Claude Code'
        m=row.message
      }
      if(!['user','assistant'].includes(m.role)) continue
      const text = Array.isArray(m.content) ? m.content
        .filter(p=>['text','input_text','output_text'].includes(p?.type) && typeof p.text==='string')
        .map(p=>p.text).join('\n') : m.content??m.text
      const value=clean(m.role,text)
      if(value) messages.push(message(m.role,value))
    }
    if(!messages.length && events.length) return {source:'Codex',messages:events}
    if(!messages.length) throw Error('未找到可读的用户或助手消息，请改为粘贴原文')
    return {source,messages}
  }

  // Group messages into Q&A turns, optionally attaching direct non-archived child branches per turn.
  function turns(node, nodes=[]) {
    const out=[]
    for(const m of node?.messages||[]) {
      if(m.role==='user'||!out.length) out.push({i:out.length,msgs:[]})
      out.at(-1).msgs.push(m)
    }
    const kids=nodes?.length?nodes.filter(c=>c.parent===node.id&&!c.archived):[]
    return out.map(t=>{
      const ids=new Set(t.msgs.map(m=>m.id))
      return {
        i:t.i,
        msgs:t.msgs,
        q:t.msgs.find(m=>m.role==='user'),
        a:[...t.msgs].reverse().find(m=>m.role==='assistant'),
        refs:[...new Set(t.msgs.flatMap(m=>m.refs||[]).filter(Boolean))],
        pinned:t.msgs.some(m=>m.pinned),
        branches:kids.filter(c=>ids.has(c.anchor?.mid))
      }
    })
  }

  // Extract structured headings from an assistant Markdown message (skipping fenced code blocks).
  function headings(raw) {
    if(typeof raw!=='string'||!raw) return []
    const out=[]
    let fenced=false
    for(const line of raw.split('\n')) {
      const s=line.trim()
      if(/^```/.test(s)) {fenced=!fenced;continue}
      if(fenced||!s) continue
      let m=s.match(/^#{1,4}\s+(.+?)\s*#*$/)
      if(!m) m=s.match(/^\*\*(\d{1,2}[.、\s\u3000]+[^*\n]{2,48})\*\*\s*$/)
      if(m) {
        const cleanText=m[1].replace(/[*`]/g,'').trim()
        if(cleanText) out.push(cut(cleanText,44))
        if(out.length>=8) break
      }
    }
    return out
  }

  // Build an in-node outline for fast micro-navigation across long conversations.
  function outline(nodes, node) {
    if(!node) return []
    return turns(node,nodes).map(t=>({
      i:t.i,
      mid:(t.q||t.a)?.id||'',
      aid:t.a?.id||'',
      title:cut(((t.q?.text||'').trim().split('\n')[0])||(t.i===0?node.title:(t.a?.text||'').trim().split('\n')[0]),44),
      pinned:t.pinned,
      branchCount:t.branches.length,
      headings:t.a?headings(t.a.text):[]
    }))
  }

  // Walk non-archived nodes in a tree in reading order (parent before children, sorted by anchor).
  function walkTree(nodes, root) {
    if(!root) return []
    const byParent=new Map()
    for(const n of nodes) {
      if(n.archived) continue
      const p=n.parent||null
      if(!byParent.has(p)) byParent.set(p,[])
      byParent.get(p).push(n)
    }
    const orderKids=n=>{
      const idx=new Map((n.messages||[]).map((m,i)=>[m.id,i]))
      return (byParent.get(n.id)||[]).slice().sort((a,b)=>(idx.get(a.anchor?.mid)??1e9)-(idx.get(b.anchor?.mid)??1e9)||(a.anchor?.start||0)-(b.anchor?.start||0))
    }
    const list=[], seen=new Set()
    const visit=n=>{
      if(!n||seen.has(n.id)) return
      seen.add(n.id)
      list.push(n)
      for(const k of orderKids(n)) visit(k)
    }
    visit(root)
    return list
  }

  function pins(nodes, root) {
    const out=[]
    for(const n of walkTree(nodes,root)) {
      const ts=turns(n)
      const crumb=path(nodes,n).map(x=>cut(x.title,16)).join(' › ')
      for(const t of ts) {
        for(const m of t.msgs) {
          if(!m.pinned) continue
          out.push({
            node:n,mid:m.id,role:m.role,text:m.text,
            preview:cut(m.text.replace(/[#*`>]/g,'').replace(/\s+/g,' ').trim(),120),
            path:crumb,turnIndex:t.i
          })
        }
      }
    }
    return out
  }

  function takeaways(nodes, root) {
    const out=[]
    for(const n of walkTree(nodes,root)) {
      const text=(n.takeaway||'').trim()
      if(!text) continue
      out.push({
        node:n,takeaway:text,
        path:path(nodes,n).map(x=>cut(x.title,16)).join(' › '),
        done:!!n.done,label:n.label||''
      })
    }
    return out
  }

  // Structured organization summary for the Chat Conclusions Board view.
  function treeSummary(nodes, root) {
    const all=walkTree(nodes,root)
    const branches=all.filter(n=>n.parent)
    const pinList=pins(nodes,root)
    const takeList=takeaways(nodes,root)
    const byLabel=new Map()
    for(const n of all) {
      if(!n.label) continue
      if(!byLabel.has(n.label)) byLabel.set(n.label,[])
      byLabel.get(n.label).push(n)
    }
    return {
      total:all.length,
      branches:branches.length,
      done:branches.filter(n=>n.done).length,
      todo:branches.filter(n=>!n.done).length,
      pinnedCount:pinList.length,
      takeawayCount:takeList.length,
      takeaways:takeList,
      pins:pinList,
      byLabel:[...byLabel.entries()].map(([label,items])=>({label,items})),
      todoList:branches.filter(n=>!n.done),
      doneList:branches.filter(n=>n.done)
    }
  }

  // Build a clean natural-language prompt carrying one or more branch conclusions back to the main thread.
  function composeCarry(items, {goal='continue'}={}) {
    const rows=[]
    for(const item of items||[]) {
      const n=item.node||item
      if(!n) continue
      const body=(item.takeaway??n.takeaway??'').trim() ||
        cut(([...(n.messages||[])].reverse().find(m=>m.role==='assistant')?.text||'').replace(/\s+/g,' ').trim(),280)
      if(!body) continue
      rows.push('- 「'+cut(n.title,40)+'」：'+body)
    }
    if(!rows.length) return ''
    if(goal==='synthesize') {
      return '下面是我从多个追问分支沉淀出的关键结论，请帮我合并整理为一份清晰、无重复的综合结论（给出核心共识、关键分歧或边界条件，以及下一步行动建议，不调用工具）：\n\n'+rows.join('\n')
    }
    return '【分支结论汇入】\n'+rows.join('\n')+'\n\n基于以上结论，继续推进：'
  }

  // Fast cached lowercase index + multi-keyword AND search returning ranked snippet previews.
  const lcMsgCache=new WeakMap()
  function msgLower(m) {
    let hit=lcMsgCache.get(m)
    if(!hit||hit.raw!==m.text) {
      const flat=String(m.text||'').replace(/\s+/g,' ').trim()
      hit={raw:m.text,flat,low:flat.toLowerCase()}
      lcMsgCache.set(m,hit)
    }
    return hit
  }
  function searchTree(nodes, rawTerm, {study=null, includeArchived=false, limit=40}={}) {
    const q=(rawTerm||'').trim().toLowerCase()
    if(!q) return []
    const tokens=q.split(/\s+/).filter(Boolean)
    if(!tokens.length) return []
    const matchAll=low=>tokens.every(tk=>low.includes(tk))
    const byId=new Map(nodes.map(n=>[n.id,n]))
    const rootCache=new Map(), archCache=new Map()
    const rootOf=n=>{
      if(rootCache.has(n.id)) return rootCache.get(n.id)
      let cur=n, guard=0
      while(cur?.parent&&byId.has(cur.parent)&&guard++<80) cur=byId.get(cur.parent)
      rootCache.set(n.id,cur||n)
      return cur||n
    }
    const archivedIn=n=>{
      if(archCache.has(n.id)) return archCache.get(n.id)
      let cur=n, ans=false, guard=0
      while(cur&&guard++<80) { if(cur.archived){ans=true;break} cur=cur.parent?byId.get(cur.parent):null }
      archCache.set(n.id,ans)
      return ans
    }
    const findSpanInFlat=(flat,probe)=>{
      if(!flat||!probe) return null
      const esc=String(probe).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
      const m=new RegExp(esc,'i').exec(flat)
      return m?{at:m.index,len:m[0].length}:null
    }
    const snippetOf=(flat)=>{
      const hit=findSpanInFlat(flat,q)||findSpanInFlat(flat,tokens[0])
      if(!hit) return cut(flat,72)
      const start=Math.max(0,hit.at-20), end=Math.min(flat.length,hit.at+hit.len+46)
      return (start>0?'…':'')+flat.slice(start,end)+(end<flat.length?'…':'')
    }
    const hits=[]
    for(const n of nodes) {
      const r=rootOf(n)
      if(study!==null && !!r?.study!==study) continue
      const shelved=archivedIn(n)
      if(shelved&&!includeArchived) continue
      let best=null
      const consider=(score,kind,snippet,mid=null)=>{
        if(!best||score>best.score) best={node:n,root:r,score,kind,snippet,mid,shelved}
      }
      const titleLow=(n.title||'').toLowerCase()
      if(matchAll(titleLow)) consider(titleLow===q?105:titleLow.includes(q)?88:80,'标题',cut(n.title,60))
      const labelLow=(n.label||'').toLowerCase()
      if(labelLow&&matchAll(labelLow)) consider(76,'标签','标签：'+n.label)
      if(n.takeaway) {
        const flat=n.takeaway.replace(/\s+/g,' ').trim(), low=flat.toLowerCase()
        if(matchAll(low)) consider(72,'结论',snippetOf(flat,low))
      }
      if(n.brief) {
        const flat=n.brief.replace(/\s+/g,' ').trim(), low=flat.toLowerCase()
        if(matchAll(low)) consider(66,'背景',snippetOf(flat,low))
      }
      if(n.anchor?.quote) {
        const flat=n.anchor.quote.replace(/\s+/g,' ').trim(), low=flat.toLowerCase()
        if(matchAll(low)) consider(58,'引文','「'+snippetOf(flat,low)+'」',n.anchor.mid)
      }
      for(const m of n.messages||[]) {
        if(m.role==='user'&&m.task&&['teach','teachPart','teachPage','quiz'].includes(m.task)) continue
        const {flat,low}=msgLower(m)
        if(matchAll(low)) {
          const exactBonus=low.includes(q)?6:0
          consider((m.pinned?68:48)+exactBonus,m.pinned?'收藏':n.chapter?'讲解':n.practice?'习题':'正文',snippetOf(flat,low),m.id)
          break
        }
      }
      if(!best&&tokens.length>1) {
        const msgEntries=(n.messages||[]).filter(m=>!(m.role==='user'&&m.task&&['teach','teachPart','teachPage','quiz'].includes(m.task))).map(m=>({m,...msgLower(m)}))
        const combined=[titleLow,labelLow,(n.takeaway||'').toLowerCase(),(n.anchor?.quote||'').toLowerCase(),...msgEntries.map(e=>e.low)].join(' ')
        if(matchAll(combined)) {
          const hitEntry=msgEntries.find(e=>tokens.some(tk=>e.low.includes(tk)))
          if(hitEntry) {
            const hitTok=tokens.find(tk=>hitEntry.low.includes(tk))||tokens[0]
            const sp=findSpanInFlat(hitEntry.flat,hitTok)
            const at=sp?sp.at:0, len=sp?sp.len:hitTok.length
            const s=Math.max(0,at-18), e=Math.min(hitEntry.flat.length,at+len+46)
            const snip=(s>0?'…':'')+hitEntry.flat.slice(s,e)+(e<hitEntry.flat.length?'…':'')
            consider(46,n.chapter?'讲解':n.practice?'习题':'正文',snip,hitEntry.m.id)
          } else {
            consider(46,'标题',cut(n.title,60))
          }
        }
      }
      if(best) {
        if(r?.pinned) best.score+=4
        if(shelved) best.score-=20
        hits.push(best)
      }
    }
    return hits.sort((a,b)=>b.score-a.score).slice(0,limit)
  }

  function formatPageRanges(nums, prefix='', suffix='') {
    const sorted=[...new Set(nums.filter(n=>Number.isInteger(n)&&n>0))].sort((a,b)=>a-b)
    if(!sorted.length) return ''
    const parts=[]
    let start=sorted[0], end=sorted[0]
    for(let i=1;i<=sorted.length;i++) {
      const cur=sorted[i]
      if(cur===end+1) {end=cur;continue}
      parts.push(start===end?prefix+start+suffix:(prefix==='P'?'P'+start+'–P'+end:prefix+start+'–'+end+suffix))
      start=end=cur
    }
    return parts.join('、')
  }

  function formatCompactRefs(refs, caption) {
    if(!caption||!Array.isArray(refs)||!refs.length) return ''
    const seen=new Set()
    const order=[]
    const groups=new Map()
    for(const r of refs) {
      const label=String(caption(r)||'').trim()
      if(!label||seen.has(label)) continue
      seen.add(label)
      const mZh=label.match(/^(.+?)\s*·\s*第\s*(\d+)\s*页$/)
      if(mZh) {
        const key='zh\0'+mZh[1].trim()
        if(!groups.has(key)) {groups.set(key,{kind:'zh',doc:mZh[1].trim(),pages:[]});order.push({type:'group',key})}
        groups.get(key).pages.push(Number(mZh[2]))
        continue
      }
      const mP=label.match(/^(.+?)\s*·\s*P(\d+)$/)
      if(mP) {
        const key='p\0'+mP[1].trim()
        if(!groups.has(key)) {groups.set(key,{kind:'p',doc:mP[1].trim(),pages:[]});order.push({type:'group',key})}
        groups.get(key).pages.push(Number(mP[2]))
        continue
      }
      order.push({type:'raw',label})
    }
    const items=order.map(entry=>{
      if(entry.type==='raw') return entry.label
      const g=groups.get(entry.key)
      if(g.kind==='zh') return g.doc+' · 第 '+formatPageRanges(g.pages)+' 页'
      return g.doc+' · '+formatPageRanges(g.pages,'P')
    }).filter(Boolean)
    return items.length?'\n\n- 出处：'+items.join('；'):''
  }

  function cleanExportMarkdown(raw, {refs=[], caption=null}={}) {
    if(typeof raw!=='string'||!raw) return ''
    const lines=raw.split('\n')
    const out=[]
    let buf=[], fenceChar='', fenceLen=0
    const flushPlain=()=>{
      if(!buf.length) return
      let chunk=buf.join('\n')
      buf=[]
      chunk=chunk.replace(/<<<FIGCACHE[\s\S]*?FIGCACHE>>>/gi,'')
      chunk=chunk.replace(/!\[([^\]]*)\]\(#ref-(\d+)\)/g,(_m,alt,numStr)=>{
        const idx=Number(numStr)-1
        const ref=idx>=0&&idx<refs.length?refs[idx]:null
        const src=ref&&caption?String(caption(ref)||'').trim():''
        const title=String(alt||'').trim()||'参考图'
        return '\n\n> *图示：'+title+(src?'（'+src+'）':'')+'*\n\n'
      })
      chunk=chunk.replace(/\[([^\]]+)\]\(#ref-\d+\)/g,'$1')
      chunk=chunk.replace(/\{\{\s*refimg\s*:\s*(\d+)\s*(?:\|\s*([^}]+?))?\s*\}\}/gi,(_m,numStr,cap)=>{
        const label=String(cap||'').trim()
        return '*[配图：'+(label||'第 '+numStr+' 页')+']*'
      })
      out.push(chunk)
    }
    for(const line of lines) {
      const m=line.match(/^\s*(`{3,}|~{3,})/)
      if(!fenceChar) {
        if(m) {
          flushPlain()
          fenceChar=m[1][0]; fenceLen=m[1].length
          out.push(line)
        } else {
          buf.push(line)
        }
      } else {
        out.push(line)
        const closeRe=new RegExp('^\\s*'+fenceChar+'{'+fenceLen+',}\\s*$')
        if(closeRe.test(line)) {fenceChar='';fenceLen=0}
      }
    }
    flushPlain()
    return out.join('\n').replace(/\n{3,}/g,'\n\n').trim()
  }

  function activeLectureSetForNode(root, n) {
    const active=new Set(), superseded=new Set()
    if(!n?.chapter||!root?.study) return {active,superseded}
    const msgs=n.messages||[]
    const isTeach=m=>m&&m.role==='assistant'&&['teach','teachPart','teachPage'].includes(m.task)&&m.text
    const lastIdx=msgs.findLastIndex(isTeach)
    if(lastIdx<0) return {active,superseded}
    const last=msgs[lastIdx]
    const parts=[last]
    if(last.task==='teachPart') {
      const secStart=root.study.sections?.find(x=>x.id===n.chapter)?.start??0
      if((last.refs?.[0]?.i??0)>secStart) {
        for(let k=lastIdx-1;k>=0;k--) {
          const m=msgs[k]
          if(!isTeach(m)) continue
          if(m.task!=='teachPart') break
          parts.unshift(m)
          if((m.refs?.[0]?.i??0)<=secStart) break
        }
      }
    }
    for(const m of parts) active.add(m)
    for(const m of msgs) if(isTeach(m)&&!active.has(m)) superseded.add(m)
    return {active,superseded}
  }

  // Export a focused learning path, structured digest, unresolved review checklist, branch subtree,
  // or full dialogue tree as structured Markdown (zero DOM dependencies, testable offline).
  function exportTreeMarkdown(nodes, root, {mode='all', targetId=null, turnIndex=null, caption=null, maxAnswerChars=Infinity, cleanForReader=true}={}) {
    if(!root) return ''
    const byParent=new Map()
    for(const n of nodes) {
      if(n.archived) continue
      const p=n.parent||null
      if(!byParent.has(p)) byParent.set(p,[])
      byParent.get(p).push(n)
    }
    const orderKids=n=>{
      const idx=new Map((n.messages||[]).map((m,i)=>[m.id,i]))
      return (byParent.get(n.id)||[]).slice().sort((a,b)=>(idx.get(a.anchor?.mid)??1e9)-(idx.get(b.anchor?.mid)??1e9)||(a.anchor?.start||0)-(b.anchor?.start||0))
    }
    const turnsOf=n=>turns(n)
    const maybeCut=s=>Number.isFinite(maxAnswerChars)?cut(s,maxAnswerChars):s
    const fmtRefs=refs=>formatCompactRefs(refs,caption)
    const fmtBody=(raw,refs=[])=>{
      const base=maybeCut(String(raw||'').trim())
      return cleanForReader?cleanExportMarkdown(base,{refs,caption}):base
    }
    const fmtNode=(n,depth,maxTurn=Infinity)=>{
      const hashes='#'.repeat(Math.min(6,Math.max(2,depth+2)))
      const tags=[n.done?'已学会':(n.parent?'待学习':'主线'),...(n.label?[n.label]:[])].join(' · ')
      const lines=[hashes+' '+n.title+'（'+tags+'）']
      if(n.anchor?.quote) lines.push('> 引文：「'+cut(n.anchor.quote.replace(/\s+/g,' '),220)+'」')
      if(n.takeaway?.trim()) lines.push('> **结论**：'+n.takeaway.trim().replace(/\n+/g,'\n> '))
      const {active:activeTeach,superseded:oldTeach}=activeLectureSetForNode(root,n)
      const ts=turnsOf(n).slice(0,Number.isInteger(maxTurn)?maxTurn+1:Infinity)
      for(const t of ts) {
        const allAsst=t.msgs.filter(m=>m.role==='assistant'&&m.text)
        const asstMsgs=allAsst.filter(m=>!oldTeach.has(m))
        const onlySuperseded=allAsst.length>0&&asstMsgs.length===0
        if(onlySuperseded) continue
        const isLectureTurn=asstMsgs.length>0&&asstMsgs.every(m=>activeTeach.has(m))
        const star=t.pinned?'★ ':''
        if(isLectureTurn) {
          for(const am of asstMsgs) {
            const body=fmtBody(am.text,am.refs?.length?am.refs:t.refs)
            if(body) lines.push('',(am.pinned?'★ ':'')+body)
            const refLine=fmtRefs(am.refs?.length?am.refs:t.refs)
            if(refLine) lines.push(refLine.replace(/^\n+/,''))
          }
          continue
        }
        if(t.q?.text?.trim()) {
          const qText=cleanForReader?cleanExportMarkdown(t.q.text.trim(),{refs:t.refs,caption}):t.q.text.trim()
          if(qText.includes('\n')||qText.length>200) lines.push('',star+'**问**：','',qText)
          else lines.push('- '+star+'**问**：'+qText)
        }
        for(const am of asstMsgs) {
          const refs=am.refs?.length?am.refs:t.refs
          const body=fmtBody(am.text,refs)
          const refLine=fmtRefs(refs)
          const srcLine=Array.isArray(am.sources)&&am.sources.length
            ?('\n*联网参考*：'+am.sources.filter(s=>s?.url).map(s=>'['+String(s.title||s.domain||s.url).replace(/[\[\]]/g,'')+']('+s.url+')').join(' · '))
            :''
          if(body.includes('\n')||body.length>200) {
            lines.push('',(am.pinned?'★ ':'')+'**答**：','',body)
            if(refLine) lines.push(refLine.replace(/^\n+/,''))
            if(srcLine) lines.push(srcLine.replace(/^\n+/,''))
          } else {
            lines.push('- '+(am.pinned?'★ ':'')+'**答**：'+body+(refLine?refLine.replace(/^\n+/,'\n'):'')+(srcLine?srcLine.replace(/^\n+/,'\n'):''))
          }
        }
        if(!asstMsgs.length&&t.refs?.length) {
          const refLine=fmtRefs(t.refs)
          if(refLine) lines.push(refLine.replace(/^\n+/,''))
        }
      }
      return lines.join('\n').replace(/\n{3,}/g,'\n\n')
    }

    if(mode==='digest') {
      const sum=treeSummary(nodes,root)
      const out=['# '+root.title+' · 结构化对话纪要','']
      if(root.brief?.trim()) out.push('## 会话背景与目标','',root.brief.trim(),'')
      out.push('## 核心结论（'+sum.takeawayCount+'）','')
      if(sum.takeaways.length) {
        for(const item of sum.takeaways) {
          out.push('- **'+item.node.title+'**'+(item.label?' ['+item.label+']':'')+(item.done?' ✓':'')+'：'+item.takeaway.replace(/\n+/g,' '))
        }
      } else out.push('- 暂未记录分支结论。')
      out.push('')
      if(sum.pins.length) {
        out.push('## 收藏要点（'+sum.pins.length+'）','')
        for(const p of sum.pins) {
          out.push('### ★ '+p.path+'（第 '+(p.turnIndex+1)+' 轮 · '+(p.role==='user'?'提问':'回答')+'）','',fmtBody(p.text),'')
        }
      }
      if(sum.todoList.length) {
        out.push('## 待消化 / 待探索分支（'+sum.todoList.length+'）','')
        for(const b of sum.todoList) {
          out.push('- [ ] **'+b.title+'**'+(b.label?' ['+b.label+']':'')+(b.takeaway?' — '+cut(b.takeaway,120):''))
        }
        out.push('')
      }
      out.push('## 主线脉络','',fmtNode(root,1),'')
      return out.join('\n').replace(/\n{3,}/g,'\n\n').trim()+'\n'
    }

    if(mode==='path') {
      const target=nodes.find(n=>n.id===targetId)||root
      const line=path(nodes,target)
      const out=['# '+root.title+' · 学习路径提纲','']
      line.forEach((n,i)=>{
        const isLast=i===line.length-1
        let upto=Infinity
        if(!isLast) {
          const nextAnchor=line[i+1].anchor?.mid
          const found=turnsOf(n).findIndex(t=>t.q?.id===nextAnchor||t.a?.id===nextAnchor)
          if(found>=0) upto=found
        } else if(Number.isInteger(turnIndex)) upto=turnIndex
        out.push(fmtNode(n,i,upto),'')
      })
      return out.join('\n').replace(/\n{3,}/g,'\n\n').trim()+'\n'
    }

    if(mode==='review') {
      const pool=[...subtree(nodes,root)].filter(n=>!n.archived&&((n.parent&&!n.done)||n.label))
      const out=['# '+root.title+' · 待复习与重点分支清单','']
      if(!pool.length) return out.concat('当前对话树中没有未掌握的待学习分支或已加标签节点。').join('\n')+'\n'
      for(const n of pool) {
        const crumb=path(nodes,n).map(x=>cut(x.title,18)).join(' › ')
        out.push('**路径**：'+crumb,fmtNode(n,1),'')
      }
      return out.join('\n').replace(/\n{3,}/g,'\n\n').trim()+'\n'
    }

    const startNode=mode==='branch'?(nodes.find(n=>n.id===targetId)||root):root
    const header=mode==='branch'?'# '+startNode.title+' · 分支总结提纲':'# '+root.title+' · 对话树笔记'
    const out=[header,'']
    if(mode==='all'&&root.study?.sections?.length&&root.study.sections.some(sec=>sec.checked||nodes.some(x=>x.parent===root.id&&x.chapter===sec.id&&!x.archived&&x.done))) {
      const doneCnt=root.study.sections.filter(sec=>sec.checked||nodes.some(x=>x.parent===root.id&&x.chapter===sec.id&&!x.archived&&x.done)).length
      out.push('## 学习进度清单（'+doneCnt+'/'+root.study.sections.length+'）','')
      for(const sec of root.study.sections) {
        const isDone=Boolean(sec.checked||nodes.some(x=>x.parent===root.id&&x.chapter===sec.id&&!x.archived&&x.done))
        out.push('- ['+(isDone?'x':' ')+'] '+(sec.group?sec.group+' · ':'')+sec.title)
      }
      out.push('')
    }
    const walk=(n,depth)=>{
      out.push(fmtNode(n,depth),'')
      for(const kid of orderKids(n)) walk(kid,depth+1)
    }
    walk(startNode,0)
    return out.join('\n').replace(/\n{3,}/g,'\n\n').trim()+'\n'
  }

  // Count non-archived descendant follow-up branches under a node (excluding the node itself).
  function branchStats(nodes, node) {
    if(!node) return {total:0,done:0,todo:0}
    const kids=new Map()
    for(const n of nodes) {
      if(n.archived) continue
      if(!kids.has(n.parent)) kids.set(n.parent,[])
      kids.get(n.parent).push(n)
    }
    let total=0,done=0
    const stack=[...(kids.get(node.id)||[])]
    const seen=new Set([node.id])
    while(stack.length) {
      const cur=stack.pop()
      if(seen.has(cur.id)) continue
      seen.add(cur.id)
      total++
      if(cur.done) done++
      for(const k of kids.get(cur.id)||[]) stack.push(k)
    }
    return {total,done,todo:total-done}
  }

  return {clean,legacy,relocate,mergeHistory,prepare,route,modes,message,root,child,subtree,branchStats,path,prompt,anchor,visible,tokens,cut,parse,validate,turns,headings,outline,pins,takeaways,treeSummary,composeCarry,searchTree,exportTreeMarkdown}
})()
if (typeof module!=='undefined') module.exports=ForkLearn
