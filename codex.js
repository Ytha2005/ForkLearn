'use strict'
const {spawn}=require('node:child_process')
const {createInterface}=require('node:readline')
const {existsSync,readdirSync}=require('node:fs')
const {join}=require('node:path')
const {homedir}=require('node:os')

const isWin=process.platform==='win32'
const quoteWinArg=s=>/[\s"&|<>^()]/.test(s)?`"${String(s).replace(/"/g,'""')}"`:String(s)
const spawnCmd=(bin,args,opts)=>{
  if(isWin&&/\.(cmd|bat)$/i.test(bin)) {
    const comspec=process.env.ComSpec||'cmd.exe'
    const line=[`"${bin}"`,...args.map(quoteWinArg)].join(' ')
    const c=spawn(comspec,['/d','/s','/c',`"${line}"`],{...opts,windowsHide:true,windowsVerbatimArguments:true})
    c._flShell=true
    return c
  }
  return spawn(bin,args,{...opts,windowsHide:true})
}
const killTree=(child,sig)=>{
  if(!child||child.exitCode!==null||child.killed) return
  if(isWin&&child.pid) {
    try { spawn('taskkill',['/PID',String(child.pid),'/T','/F'],{stdio:'ignore',windowsHide:true}).unref() } catch {}
    return
  }
  try { child.kill(sig) } catch {}
}
const defaultDataDir=process.env.FORKLEARN_HOME||(
  process.platform==='darwin'?join(homedir(),'Library/Application Support/ForkLearn'):
  isWin?join(process.env.APPDATA||join(homedir(),'AppData/Roaming'),'ForkLearn'):
  join(process.env.XDG_CONFIG_HOME||join(homedir(),'.config'),'ForkLearn')
)
const managedCli=join(defaultDataDir,'cli','node_modules','.bin',isWin?'codex.cmd':'codex')
const bundled=join(__dirname,'bin',isWin?'codex.exe':'codex')
const appBundle='/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex'
const home=process.env.CODEX_HOME||join(homedir(),'.codex')
function findWinCodexDesktop(baseHome=home,localApp=process.env.LOCALAPPDATA||join(homedir(),'AppData','Local'),progFiles=process.env.ProgramFiles||'C:\\Program Files') {
  const pluginBin=join(baseHome,'plugins','.plugin-appserver','codex.exe')
  if(existsSync(pluginBin)) return pluginBin
  const direct=join(localApp,'Programs','Codex','resources','codex.exe')
  if(existsSync(direct)) return direct
  const winApps=join(progFiles,'WindowsApps')
  try {
    const dirs=readdirSync(winApps).filter(n=>/^OpenAI\.Codex_/i.test(n)).sort().reverse()
    for(const d of dirs) {
      const cand=join(winApps,d,'app','resources','codex.exe')
      if(existsSync(cand)) return cand
    }
  } catch {}
  return ''
}
const codexPath=()=>{
  if(existsSync(managedCli)) return managedCli
  if(existsSync(bundled)) return bundled
  if(!isWin&&existsSync(appBundle)) return appBundle
  if(isWin) { const winDesk=findWinCodexDesktop(); if(winDesk) return winDesk }
  return 'codex'
}
const uuid=id=>typeof id==='string' && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id)

// Only use indexed rows for display. All mutations go through app-server.
function query(name,sql,...args) {
  const file=join(home,name+'.sqlite')
  if(!existsSync(file)) return []
  let db
  try {
    db=new (require('node:sqlite').DatabaseSync)(file,{readOnly:true})
    return db.prepare(sql).all(...args)
  } catch {return []}
  finally {db?.close()}
}
function threads() {
  return query('state_5',`SELECT id,title,cwd,rollout_path,updated_at,source FROM threads
    WHERE archived=0 AND source IN ('vscode','cli','exec','appServer','app_server') ORDER BY updated_at DESC`)
    .filter(t=>uuid(t.id))
}
function items(id) {
  return query('thread_history_1',`SELECT item_json FROM thread_items
    WHERE thread_id=? AND item_type IN ('userMessage','agentMessage') ORDER BY rollout_ordinal`,id)
    .flatMap(row=>{try{return [JSON.parse(row.item_json)]}catch{return []}})
}

function tokenFloat(str) {
  if(!str) return 0
  let cjk=0,other=0
  for(let i=0;i<str.length;i++) {
    const c=str.charCodeAt(i)
    if((c>=0x4e00&&c<=0x9fff)||(c>=0x3400&&c<=0x4dbf)||(c>=0x3000&&c<=0x30ff)||(c>=0xac00&&c<=0xd7af)||(c>=0xff00&&c<=0xffef)) cjk++
    else other++
  }
  return cjk*0.75+other*0.28
}

function sanitizeCodexDetail(raw,maxLen=160) {
  let s=String(raw||'').replace(/\x1b\[[0-9;]*m/g,'')
  s=s
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi,'Bearer [REDACTED]')
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g,'sk-[REDACTED]')
    .replace(/\b(?:AIza[A-Za-z0-9_-]{16,}|gh[pou]_[A-Za-z0-9]{16,})\b/g,'[REDACTED]')
    .replace(/((?:api[_-]?key|access[_-]?token|refresh[_-]?token|authorization|secret|password)\s*[:=]\s*["']?)[^\s"',;}{]+/gi,'$1[REDACTED]')
    .replace(/[A-Za-z]:\\[^\s"'<>|]+/g,'[path]')
    .replace(/\/(?:Users|home|var|tmp|opt|Applications|private)\/[^\s"'<>|]+/g,'[path]')
  const lines=s.split(/\r?\n/).map(l=>l.trim()).filter(Boolean)
  const picked=lines.length>1?(lines.find(l=>/(?:error|fail|denied|unauthoriz|invalid|limit|quota|timeout|connect|refused|401|403|400|429|5\d\d)/i.test(l))||lines[lines.length-1]):(lines[0]||'')
  const clean=picked.replace(/\s+/g,' ').trim()
  return clean.length>maxLen?(clean.slice(0,maxLen-1)+'…'):clean
}

function extractCodexErrorMeta(errObj) {
  if(!errObj||typeof errObj!=='object') return {kind:'',httpStatus:null,message:'',details:''}
  const info=errObj.codexErrorInfo
  let kind='', httpStatus=null
  if(typeof info==='string') {
    kind=info
  } else if(info&&typeof info==='object') {
    const keys=Object.keys(info)
    if(keys.length) {
      kind=keys[0]
      const inner=info[kind]
      const st=Number(inner?.httpStatusCode??inner?.http_status_code)
      if(Number.isFinite(st)&&st>0) httpStatus=st
    }
  }
  const message=typeof errObj.message==='string'?errObj.message:''
  const details=typeof errObj.additionalDetails==='string'?errObj.additionalDetails:''
  return {kind,httpStatus,message,details}
}

function isImmediateAbortCodexError(errObj) {
  const {kind,httpStatus,message}=extractCodexErrorMeta(errObj)
  if(['unauthorized','usageLimitExceeded','sessionBudgetExceeded','contextWindowExceeded','badRequest','cyberPolicy'].includes(kind)) return true
  if(httpStatus===401||httpStatus===403||httpStatus===400) return true
  if(/(?:401|unauthorized|invalid[_\s-]?api[_\s-]?key|refresh_token_reused|token.*expired|usage limit|context.*(?:window|length)|unsupported.*model|model.*not.*found)/i.test(message)) return true
  return false
}

function formatCodexError(errObj,{apiKey=false,stderrTail=''}={}) {
  const {kind,httpStatus,message,details}=extractCodexErrorMeta(errObj)
  const rawCombined=[message,details].filter(Boolean).join(' · ')
  const shortDetail=sanitizeCodexDetail(rawCombined||stderrTail)

  if(kind==='unauthorized'||httpStatus===401||httpStatus===403||/(?:unauthorized|invalid[_\s-]?api[_\s-]?key|refresh_token_reused|token.*expired|re-?login|authentication failed|\b401\b)/i.test(rawCombined)) {
    if(apiKey) return 'API Key 无效或没有权限（401），请在来源菜单的「API Key」里检查'
    return 'Codex 登录已失效或无权限（'+(httpStatus||401)+'），请在「设置 → Codex」或 Codex 客户端重新登录后重试'
  }
  if(kind==='usageLimitExceeded'||kind==='sessionBudgetExceeded'||/(?:usage limit|quota exceeded|weekly limit|5-?hour limit|billing|insufficient_quota)/i.test(rawCombined)) {
    return 'Codex 订阅额度已用尽，请等待重置或切换 API Key / 其他助手'+(shortDetail?`（${shortDetail}）`:'')
  }
  if(httpStatus===429||/(?:rate[_\s-]?limit|too many requests|\b429\b|quota|limit)/i.test(rawCombined)) {
    return 'Codex 额度或频率受限（429），请降低并发或稍后重试'+(shortDetail?`（${shortDetail}）`:'')
  }
  if(kind==='contextWindowExceeded'||/context.*(?:window|length|limit)|too many tokens/i.test(rawCombined)) {
    return '本轮内容超出 Codex 模型上下文上限，请精简上下文或更换模型'
  }
  if(kind==='badRequest'||httpStatus===400||/(?:unsupported.*model|model.*not.*found|not supported.*chatgpt|invalid.*effort|bad[_\s-]?request)/i.test(rawCombined)) {
    return 'Codex 拒绝了当前模型或参数请求（400）'+(shortDetail?`：${shortDetail}`:'，请在右下角切换模型后重试')
  }
  if(kind==='cyberPolicy') {
    return '请求被 Codex 安全策略拦截，请调整表述后重试'
  }
  if(kind==='serverOverloaded'||kind==='internalServerError'||(httpStatus&&httpStatus>=500)) {
    return 'Codex 服务端暂时繁忙或异常（'+(httpStatus||'5xx')+'），请稍后重试'
  }
  if(['httpConnectionFailed','responseStreamConnectionFailed','responseStreamDisconnected','responseTooManyFailedAttempts'].includes(kind)||/(?:connect|dns|tls|ssl|proxy|timeout|econn|network|stream disconnected|failed to send request)/i.test(rawCombined)) {
    return '无法连接 Codex 服务（网络或代理异常）'+(shortDetail?`：${shortDetail}`:'，请检查代理或网络后重试')
  }
  if(shortDetail) return 'Codex 本轮未完成：'+shortDetail
  return 'Codex 本轮未完成，请检查账号或网络'
}

function talk({prompt,images=[],id,cwd,signal,env,bin=codexPath(),sandbox='read-only',approvalPolicy='never',model,effort,apiKey,baseInstructions,ephemeral=false,configOverrides=[],timeout=300000,approve,onEvent=()=>{},onProgress=null}) {
  return new Promise((resolve,reject)=>{
    const cfgArgs=Array.isArray(configOverrides)&&configOverrides.length?configOverrides.flatMap(kv=>['-c',String(kv)]):[]
    const child=spawnCmd(bin,['app-server',...cfgArgs,'--stdio'],{cwd,env})
    const lines=createInterface({input:child.stdout})
    let finished=false,thread,turn,usage=null,thinkChars=0,thinkTokF=0,textTokF=0,streamText='',sentLen=0,lastProg=0,lastPhase='',lastChars=0
    let lastTurnError=null, stderrTail=''
    const emitProg=(phase,force=false)=>{
      if(!onProgress) return
      const now=Date.now(),firstText=lastChars===0&&streamText.length>0
      if(!force&&!firstText&&phase===lastPhase&&now-lastProg<60) return
      lastProg=now;lastPhase=phase;lastChars=streamText.length
      const thinkTok=Math.round(thinkTokF),textTok=Math.round(textTokF)
      const delta=streamText.slice(sentLen)
      sentLen=streamText.length
      const quizLines=streamText?((streamText.match(/<<<Q\b/gi)||[]).length||streamText.split('\n').filter(l=>l.includes('｜')).length):0
      onProgress({phase,tokens:thinkTok+textTok,thinkTokens:thinkTok,chars:streamText.length,thinkChars,quizLines,...(delta?{delta}:{})})
    }
    const parts=new Map()
    function send(obj) {if(!child.stdin.destroyed)child.stdin.write(JSON.stringify(obj)+'\n')}
    const rpc=(id,method,params)=>send({id,method,params})
    const abort=()=>{
      if(thread&&turn) rpc(5,'turn/interrupt',{threadId:thread,turnId:turn})
      finish('Codex 已停止或超时')
    }
    // Activity-aware idle timeout + hard ceiling so healthy streaming turns never time out early while stalled turns abort cleanly.
    const idleMs=Math.max(15000,Number(approve?900000:timeout)||300000)
    const hardMs=Math.max(idleMs*2,approve?1200000:600000)
    let idleTimer=setTimeout(abort,idleMs)
    const hardTimer=setTimeout(abort,hardMs)
    const touchIdle=()=>{
      if(finished) return
      clearTimeout(idleTimer)
      idleTimer=setTimeout(abort,idleMs)
    }
    function finish(error) {
      if(finished) return
      finished=true
      clearTimeout(idleTimer)
      clearTimeout(hardTimer)
      signal?.removeEventListener('abort',abort)
      lines.close()
      child.stdin.end()
      const kill=setTimeout(()=>killTree(child),isWin?300:1500)
      kill.unref()
      const replies=[...parts.values()]
      const finals=replies.filter(m=>m.phase!=='commentary')
      const answer=(finals.length?finals:replies).map(m=>m.text).join('\n\n').trim()
      if(error||!answer)reject(Error(error||'Codex 没有返回可显示的回答'))
      else resolve({answer,id:ephemeral?undefined:thread,...(usage?{usage}:{})})
    }
    child.on('error',()=>finish('无法启动 Codex App Server'))
    child.on('close',code=>{
      if(finished) return
      if(lastTurnError) return finish(formatCodexError(lastTurnError,{apiKey:!!apiKey,stderrTail}))
      const tail=sanitizeCodexDetail(stderrTail)
      finish(tail?`Codex App Server 意外退出（${code??'unknown'}）：${tail}`:'Codex App Server 意外退出')
    })
    child.stderr?.setEncoding?.('utf8')
    child.stderr?.on('data',d=>{stderrTail=(stderrTail+String(d)).slice(-1200)})
    child.stdin.on('error',()=>finish('Codex 连接已断开'))
    if(signal?.aborted) return abort()
    signal?.addEventListener('abort',abort,{once:true})
    lines.on('line',line=>{
      if(finished) return
      touchIdle()
      let msg
      try { msg=JSON.parse(line) } catch {return}
      const {method,params:p={},result:r}=msg
      if(method&&msg.id!=null) {
        if(approve&&(method==='item/commandExecution/requestApproval'||method==='item/fileChange/requestApproval')) {
          const command=method.startsWith('item/command')
          const title=command?(p.command||'运行命令'):'修改文件'+(p.grantRoot?' · '+p.grantRoot:'')
          Promise.resolve(approve({kind:command?'execute':'edit',title:String(title).slice(0,400),detail:String(p.reason||'').slice(0,2000),tool:method}))
            .catch(()=>'deny').then(d=>{
              if(!finished) send({id:msg.id,result:{decision:d==='allow_session'?'acceptForSession':d==='allow'?'accept':'decline'}})
            })
        }
        else if(method.endsWith('/requestApproval')&&method!=='item/permissions/requestApproval') send({id:msg.id,result:{decision:'decline'}})
        else if(method==='item/permissions/requestApproval') send({id:msg.id,result:{permissions:{},scope:'turn'}})
        else send({id:msg.id,error:{code:-32601,message:'Not supported in ForkLearn'}})
        return
      }
      if(msg.error) {
        const detail=msg.error.message||''
        if(/rollout|not found|cannot resume/i.test(detail)) return finish('原线程缺少可恢复的记录。可在输入框上方切换到「仅在本页继续」。')
        const clean=sanitizeCodexDetail(detail)
        if(/(?:unauthorized|401|not logged in|login required)/i.test(detail)) {
          return finish(apiKey?'API Key 无效或没有权限（401），请在来源菜单的「API Key」里检查':'Codex 登录已失效或未登录，请在「设置 → Codex」或 Codex 客户端重新登录后重试')
        }
        return finish('Codex 请求未完成（'+msg.error.code+'）'+(clean?`：${clean}`:'，请检查本机登录和版本'))
      }
      // Capture upstream Codex error notifications and abort immediately on non-retriable failures
      // (auth, quota exhausted, unsupported model, context limit) instead of letting CLI spin through 5 retries.
      if(method==='error'&&p.error) {
        lastTurnError=p.error
        if(isImmediateAbortCodexError(p.error)) {
          return finish(formatCodexError(p.error,{apiKey:!!apiKey,stderrTail}))
        }
      }
      if(msg.id===1&&apiKey) {
        send({method:'initialized',params:{}})
        return rpc(9,'account/login/start',{type:'apiKey',apiKey})
      }
      if(msg.id===1||msg.id===9) {
        if(msg.id===1) send({method:'initialized',params:{}})
        const opts={sandbox,approvalPolicy,...(baseInstructions?{baseInstructions}:{}) }
        if(id) rpc(2,'thread/resume',{...opts,threadId:id,excludeTurns:true})
        else rpc(2,'thread/start',{...opts,cwd,ephemeral:!!ephemeral})
      } else if(msg.id===2) {
        thread=r?.thread?.id
        if(!uuid(thread)||(id&&thread!==id)) return finish('Codex 会话编号不匹配，已阻止发送')
        if(r.thread.status?.type==='active') return finish('原会话正在运行，请等待本轮完成')
        const input=[{type:'text',text:prompt,text_elements:[]}]
        if(Array.isArray(images)) {
          for(const im of images) {
            if(im?.path) input.push({type:'localImage',path:im.path})
            else if(im?.base64) input.push({type:'image',url:'data:'+(im.mimeType||'image/png')+';base64,'+im.base64})
          }
        }
        const cleanEffort=effort&&effort!=='off'&&effort!=='none'?effort:undefined
        rpc(3,'turn/start',{threadId:thread,input,...(model?{model}:{}),...(cleanEffort?{effort:cleanEffort}:{})})
      } else if(msg.id===3) turn=r?.turn?.id
      else if(p.threadId===thread && thread) {
        if(method==='turn/started') {turn=p.turn.id;emitProg('thinking',true)}
        if(method==='item/reasoning/summaryTextDelta'||method==='item/reasoning/textDelta') {
          const t=p.delta||''
          thinkChars+=t.length;thinkTokF+=tokenFloat(t)
          emitProg('thinking')
        }
        if(method==='item/agentMessage/delta') {
          const t=p.delta||''
          streamText+=t;textTokF+=tokenFloat(t)
          emitProg('writing')
        }
        const item=p.item
        if((method==='item/started'||method==='item/completed')&&['commandExecution','fileChange'].includes(item?.type))
          onEvent({type:'tool',id:item.id,kind:item.type==='fileChange'?'edit':'execute',
            title:String(item.command||'修改文件').slice(0,400),status:method==='item/started'?'in_progress':item.status||'completed'})
        if(method==='item/completed'&&p.item?.type==='agentMessage'&&p.item.text&&(!turn||p.turnId===turn)) parts.set(p.item.id,p.item)
        if(method==='thread/tokenUsage/updated'&&p.tokenUsage) {
          const u=p.tokenUsage.last||p.tokenUsage.total||p.tokenUsage
          if(u) usage={
            input_tokens:Number(u.inputTokens??u.input_tokens)||0,
            output_tokens:Number(u.outputTokens??u.output_tokens)||0,
            cached_tokens:Number(u.cachedInputTokens??u.cached_tokens??u.input_tokens_details?.cached_tokens)||0
          }
        }
        if(method==='turn/completed'&&(!turn||p.turn.id===turn)) {
          if(p.turn?.usage) {
            const u=p.turn.usage
            usage={
              input_tokens:Number(u.inputTokens??u.input_tokens)||0,
              output_tokens:Number(u.outputTokens??u.output_tokens)||0,
              cached_tokens:Number(u.cachedInputTokens??u.cached_tokens??u.input_tokens_details?.cached_tokens)||0
            }
          }
          if(p.turn.status!=='completed') return finish(formatCodexError(p.turn.error||lastTurnError,{apiKey:!!apiKey,stderrTail}))
          finish()
        }
      }
    })
    rpc(1,'initialize',{clientInfo:{name:'forklearn',title:'ForkLearn',version:'0.6.0'},capabilities:{experimentalApi:true}})
  })
}
// Lists models through the app server. This does not start a turn or use quota.
function models({bin=codexPath(),env}={}) {
  return new Promise((resolve,reject)=>{
    const child=spawnCmd(bin,['app-server','--stdio'],{env})
    const lines=createInterface({input:child.stdout})
    const done=(err,value)=>{clearTimeout(timer);lines.close();try{child.stdin.end()}catch{};killTree(child);err?reject(err):resolve(value)}
    const timer=setTimeout(()=>done(Error('读取 Codex 模型超时')),15000)
    const seen=new Map()
    let reqId=2, pages=0
    child.on('error',()=>done(Error('无法启动 Codex')))
    child.stdin.on('error',()=>{})
    child.stderr.resume()
    lines.on('line',line=>{
      let msg
      try {msg=JSON.parse(line)} catch {return}
      if(msg.id===1) {
        child.stdin.write(JSON.stringify({method:'initialized',params:{}})+'\n')
        child.stdin.write(JSON.stringify({id:reqId,method:'model/list',params:{limit:100}})+'\n')
      } else if(msg.id===reqId) {
        if(msg.error) return pages===0?done(Error('Codex 未返回模型列表')):done(null,[...seen.values()])
        for(const m of (msg.result?.data||[])) {
          if(m.hidden) continue
          const id=m.model||m.id
          if(!id||seen.has(id)) continue
          seen.set(id,{id,name:m.displayName||m.id,
            efforts:(m.supportedReasoningEfforts||[]).map(e=>e.reasoningEffort).filter(e=>/^(low|medium|high|xhigh|max)$/.test(e)),
            effort:m.defaultReasoningEffort,default:!!m.isDefault})
        }
        pages++
        const nextCursor=msg.result?.nextCursor
        if(nextCursor&&pages<5) {
          reqId++
          child.stdin.write(JSON.stringify({id:reqId,method:'model/list',params:{limit:100,cursor:nextCursor}})+'\n')
        } else {
          done(null,[...seen.values()])
        }
      }
    })
    child.stdin.write(JSON.stringify({id:1,method:'initialize',params:{clientInfo:{name:'forklearn',title:'ForkLearn',version:'0.6.0'},capabilities:{experimentalApi:true}}})+'\n')
  })
}
module.exports={talk,models,threads,items,uuid,codexPath,findWinCodexDesktop,formatCodexError,sanitizeCodexDetail}
