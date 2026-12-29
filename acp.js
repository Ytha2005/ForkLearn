'use strict'
// Minimal Agent Client Protocol client: one process per turn, session resumed by ID.
// Permission requests are passed to `approve`, which returns allow, allow_session or deny.
const {spawn}=require('node:child_process')
const {createInterface}=require('node:readline')

// The agent's own modes. "default" still asks before edits and commands.
const agentModes={read:'default',ask:'default',auto:'auto',all:'auto'}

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
  if(isWin&&child.pid&&child._flShell) {
    try { spawn('taskkill',['/PID',String(child.pid),'/T','/F'],{stdio:'ignore',windowsHide:true}).unref() } catch {}
    return
  }
  try { child.kill(sig) } catch {}
}
function talk({bin,args=['acp'],cwd,id,prompt,images=[],mode='ask',modes:modeMap=agentModes,auth,model,effort,approve,onEvent=()=>{},onProgress=null,signal,env,timeout=360000}) {
  return new Promise((resolve,reject)=>{
    const child=spawnCmd(bin,args,{cwd,env})
    const lines=createInterface({input:child.stdout})
    const waiting=new Map()
    let seq=0,session,finished=false,text='',tools=0,thinkChars=0,thinkTokF=0,textTokF=0,sentLen=0,lastProg=0,lastPhase='',lastChars=0
    const emitProg=(phase,force=false)=>{
      if(!onProgress) return
      const now=Date.now(),firstText=lastChars===0&&text.length>0
      if(!force&&!firstText&&phase===lastPhase&&now-lastProg<60) return
      lastProg=now;lastPhase=phase;lastChars=text.length
      const thinkTok=Math.round(thinkTokF),textTok=Math.round(textTokF)
      const delta=text.slice(sentLen)
      sentLen=text.length
      const quizLines=text?text.split('\n').filter(l=>l.includes('｜')).length:0
      onProgress({phase,tokens:thinkTok+textTok,thinkTokens:thinkTok,chars:text.length,thinkChars,quizLines,...(delta?{delta}:{})})
    }
    const calls=new Map()
    const send=obj=>{if(!child.stdin.destroyed)child.stdin.write(JSON.stringify({jsonrpc:'2.0',...obj})+'\n')}
    const call=(method,params)=>new Promise((ok,fail)=>{
      const n=++seq
      waiting.set(n,{ok,fail})
      send({id:n,method,params})
    })
    function finish(error,result) {
      if(finished) return
      finished=true
      clearTimeout(idleTimer)
      clearTimeout(hardTimer)
      signal?.removeEventListener('abort',abort)
      for(const w of waiting.values()) w.fail(Error('closed'))
      lines.close()
      child.stdin.end()
      const kill=setTimeout(()=>killTree(child),isWin?300:1500)
      kill.unref()
      error?reject(Error(error)):resolve(result)
    }
    function abort() {
      if(session) send({method:'session/cancel',params:{sessionId:session}})
      finish('已停止请求')
    }
    const idleMs=Math.max(15000,Number(timeout)||360000)
    const hardMs=Math.max(idleMs*2,900000)
    let idleTimer=setTimeout(abort,idleMs)
    const hardTimer=setTimeout(abort,hardMs)
    const touchIdle=()=>{
      if(finished) return
      clearTimeout(idleTimer)
      idleTimer=setTimeout(abort,idleMs)
    }
    child.on('error',()=>finish('助手未能启动'))
    child.on('close',()=>finish('助手意外退出，请检查登录和版本'))
    child.stderr.resume()
    child.stdin.on('error',()=>finish('助手连接已断开'))
    if(signal?.aborted) return abort()
    signal?.addEventListener('abort',abort,{once:true})

    async function permission(msg) {
      const {options=[]}=msg.params||{}
      // Some agents (dsh) send only the tool call ID; the details came with the tool_call update.
      const toolCall={...calls.get(msg.params?.toolCall?.toolCallId),...msg.params?.toolCall}
      const {kind,title,detail}=describeCall(toolCall)
      let decision='deny'
      try {
        decision=await approve({kind,title,detail,tool:toolCall.name})
      } catch {}
      if(finished) return
      const want=decision==='allow_session'?['allow_always','allow_once']:decision==='allow'?['allow_once']:['reject_once','reject_always']
      const option=want.map(k=>options.find(o=>o.kind===k)).find(Boolean)
      send({id:msg.id,result:option?{outcome:{outcome:'selected',optionId:option.optionId}}:{outcome:{outcome:'cancelled'}}})
    }

    lines.on('line',line=>{
      if(finished) return
      touchIdle()
      let msg
      try {msg=JSON.parse(line)} catch {return}
      if(msg.method&&msg.id!==undefined) {
        if(msg.method==='session/request_permission') return void permission(msg)
        // ForkLearn does not offer its own file system or terminal to the agent.
        return send({id:msg.id,error:{code:-32601,message:'Not supported in ForkLearn'}})
      }
      if(msg.id!==undefined) {
        const w=waiting.get(msg.id)
        waiting.delete(msg.id)
        if(!w) return
        return msg.error?w.fail(Error(msg.error.message||'请求失败')):w.ok(msg.result)
      }
      const u=msg.params?.update
      if(msg.method!=='session/update'||msg.params.sessionId!==session||!u) return
      if(u.sessionUpdate==='agent_thought_chunk'||u.sessionUpdate==='thought') {
        const t=u.content?.text||''
        thinkChars+=t.length;thinkTokF+=tokenFloat(t)
        emitProg('thinking')
      }
      if(u.sessionUpdate==='agent_message_chunk'&&u.content?.type==='text') {
        const t=u.content.text||''
        text+=t;textTokF+=tokenFloat(t)
        emitProg('writing')
      }
      if(u.sessionUpdate==='tool_call') tools++
      if(u.sessionUpdate==='tool_call'||u.sessionUpdate==='tool_call_update') {
        const merged={...calls.get(u.toolCallId),...Object.fromEntries(Object.entries(u).filter(([,v])=>v!==undefined))}
        calls.set(u.toolCallId,merged)
        const {kind,title}=describeCall(merged)
        onEvent({type:'tool',id:u.toolCallId,title,kind,status:u.status})
      }
    })

    ;(async()=>{
      await call('initialize',{protocolVersion:1,clientCapabilities:{fs:{readTextFile:false,writeTextFile:false},terminal:false},
        clientInfo:{name:'forklearn',title:'ForkLearn',version:'0.3.0'}})
      if(auth) await call('authenticate',{methodId:auth}).catch(err=>{
        throw Error(/license/i.test(err.message)?'这个账号没有可用的许可，请改用 API Key':'助手登录失败：'+err.message)})
      const opened=id
        ? await call('session/resume',{sessionId:id,cwd,mcpServers:[]})
            .catch(()=>call('session/load',{sessionId:id,cwd,mcpServers:[]}))
            .catch(()=>{throw Error('无法恢复会话，请从新会话开始')})
        : await call('session/new',{cwd,mcpServers:[]})
      session=id||opened?.sessionId
      if(typeof session!=='string'||!session) throw Error('助手没有返回会话编号')
      // Agents without session modes (dsh) are confined by their own sandbox setting instead.
      const want=modeMap[mode]
      const modes=opened?.modes
      if(want&&modes&&modes.currentModeId!==want) {
        if(!modes.availableModes?.some(m=>m.id===want)) throw Error('助手不支持所选审批模式')
        await call('session/set_mode',{sessionId:session,modeId:want})
      }
      // Model first: the thinking levels on offer depend on the model.
      const ids=configIds(opened?.configOptions)
      // Agents without a model config option take the model through session/set_model.
      if(model&&!opened?.configOptions?.length&&opened?.models) await call('session/set_model',{sessionId:session,modelId:model})
      else if(model) await call('session/set_config_option',{sessionId:session,configId:ids.model,value:model})
      if(effort) {
        const effCfg=(opened?.configOptions||[]).find(o=>o.id===ids.effort||o.category==='thought_level')
        const allowedEffs=(effCfg?.options||[]).map(o=>o.value)
        const isOff=effort==='off'||effort==='none'
        const targetEff=isOff
          ?(allowedEffs.includes('disabled')?'disabled':(allowedEffs.length&&!allowedEffs.includes(effort)?(allowedEffs.includes('minimal')?'minimal':allowedEffs.includes('low')?'low':''):effort))
          :effort
        if(targetEff) {
          await call('session/set_config_option',{sessionId:session,configId:ids.effort,value:targetEff})
            .catch(()=>{if(!isOff) throw Error('所选模型不支持这个思考强度')})
        }
      }
      const promptBlocks=[{type:'text',text:prompt}]
      if(Array.isArray(images)) {
        for(const im of images) {
          if(im&&typeof im.base64==='string'&&im.base64) {
            promptBlocks.push({type:'image',data:im.base64,mimeType:im.mimeType||'image/png'})
          }
        }
      }
      const result=await call('session/prompt',{sessionId:session,prompt:promptBlocks})
      if(result?.stopReason==='cancelled') return finish('已停止请求')
      if(result?.stopReason==='refusal') return finish('助手拒绝回答本轮问题')
      // After a denied tool call agents often end the turn without any text.
      if(!text.trim()&&tools) return finish(null,{answer:'（助手本轮没有文字回答，请查看下方的工具记录。）',id:session})
      if(!text.trim()) return finish('未返回回答')
      finish(null,{answer:text.trim(),id:session})
    })().catch(err=>{
      // Some agents nest the provider's JSON error inside the message; pull out the innermost text.
      let detail=String(err.message)
      for(let i=0;i<3;i++) {const m=detail.match(/"message"\s*:\s*"((?:[^"\\]|\\.)*)"/);if(!m) break;try {detail=JSON.parse('"'+m[1]+'"')} catch {break}}
      if(/api key not valid|api_key_invalid|invalid api key|incorrect api key|invalid key|unauthenticated/i.test(detail)) return finish('API Key 无效或没有权限，请在来源菜单的「API Key」里检查')
      if(/auth|login|credential|401/i.test(detail)) return finish('助手未登录或授权失效，请在「助手与 API」中登录')
      if(/quota|rate|429|exhaust/i.test(detail)) return finish('助手额度或频率受限，请稍后再试')
      finish(detail==='closed'?'助手连接已断开':detail)
    })
  })
}
function describeCall(c={}) {
  const input=c.rawInput||c.args||{}
  const command=input.CommandLine||input.command
  const kind=command?'execute':c.kind||'other'
  const title=String(command||c.title||c.name||'工具操作').slice(0,400)
  const detail=String(input.justification||input.description||c.locations?.map(l=>l.path).join('\n')||'').slice(0,2000)
  return {kind,title,detail}
}
const configIds=(options=[])=>({model:options.find(o=>o.category==='model')?.id||'model',
  effort:options.find(o=>o.category==='thought_level')?.id||'thought_level'})
// Opens a throwaway session to read the agent's model and thinking-level options.
function options({bin,args=['acp'],cwd,env,auth}) {
  return new Promise((resolve,reject)=>{
    const child=spawnCmd(bin,args,{cwd,env})
    const lines=createInterface({input:child.stdout})
    const done=(err,value)=>{clearTimeout(timer);lines.close();try{child.stdin.end()}catch{};killTree(child);err?reject(err):resolve(value)}
    const timer=setTimeout(()=>done(Error('读取模型超时')),60000)
    const send=o=>child.stdin.write(JSON.stringify({jsonrpc:'2.0',...o})+'\n')
    child.on('error',()=>done(Error('助手未能启动')))
    child.stdin.on('error',()=>{})
    child.stderr.resume()
    lines.on('line',line=>{
      let msg
      try {msg=JSON.parse(line)} catch {return}
      if(msg.id===1&&auth) send({id:4,method:'authenticate',params:{methodId:auth}})
      else if(msg.id===1||msg.id===4) send({id:2,method:'session/new',params:{cwd,mcpServers:[]}})
      else if(msg.id===2) {
        if(msg.error) return done(Error(msg.error.message||'助手未返回模型'))
        if(msg.result?.sessionId) send({id:3,method:'session/close',params:{sessionId:msg.result.sessionId}})
        done(null,msg.result||{})
      } else if(msg.method&&msg.id!==undefined) send({id:msg.id,error:{code:-32601,message:'Not supported'}})
    })
    send({id:1,method:'initialize',params:{protocolVersion:1,clientCapabilities:{}}})
  })
}
// Probes whether an ACP-speaking CLI (such as CodeBuddy / WorkBuddy) has an active local login session.
function probeAuth({bin,args=['--acp'],cwd,env,timeout=12000}) {
  return new Promise(resolve=>{
    let settled=false
    const finish=status=>{
      if(settled) return
      settled=true
      clearTimeout(timer)
      lines.close()
      try{child.stdin.end()}catch{}
      killTree(child)
      resolve(status)
    }
    const child=spawnCmd(bin,args,{cwd,env})
    const lines=createInterface({input:child.stdout})
    const timer=setTimeout(()=>finish('unknown'),timeout)
    const send=o=>{try{if(!child.stdin.destroyed)child.stdin.write(JSON.stringify({jsonrpc:'2.0',...o})+'\n')}catch{}}
    child.on('error',()=>finish('unknown'))
    child.on('close',()=>finish('unknown'))
    child.stdin.on('error',()=>{})
    child.stderr.resume()
    lines.on('line',line=>{
      let msg
      try {msg=JSON.parse(line)} catch {return}
      if(msg.id===1) {
        if(msg.error) return finish('unknown')
        send({id:2,method:'session/new',params:{cwd,mcpServers:[]}})
      } else if(msg.id===2) {
        if(msg.result?.sessionId) {
          send({id:3,method:'session/close',params:{sessionId:msg.result.sessionId}})
          return finish('ready')
        }
        const errMsg=String(msg.error?.message||'')
        const errCat=String(msg.error?.data?.category||'')
        if(msg.error?.code===-32000||errCat==='auth'||/auth|login|credential|unauthenticated|401/i.test(errMsg)) return finish('login')
        return finish('unknown')
      } else if(msg.method&&msg.id!==undefined) {
        send({id:msg.id,error:{code:-32601,message:'Not supported'}})
      }
    })
    send({id:1,method:'initialize',params:{protocolVersion:1,clientCapabilities:{}}})
  })
}
// Drives interactive browser OAuth authentication over ACP (e.g. CodeBuddy / WorkBuddy internal WeChat or external OAuth).
function authenticate({bin,args=['--acp'],cwd,env,methodId='internal',onUrl=null,timeout=300000}) {
  return new Promise((resolve,reject)=>{
    let settled=false, urlSent=false
    const emitUrl=raw=>{
      if(urlSent||typeof raw!=='string') return
      const clean=raw.trim().replace(/[.,;)]+$/,'')
      if(!/^https:\/\/[^\s"'<>()]+$/i.test(clean)) return
      urlSent=true
      try{onUrl?.(clean)}catch{}
    }
    const finish=(err,res)=>{
      if(settled) return
      settled=true
      clearTimeout(timer)
      lines.close()
      try{child.stdin.end()}catch{}
      killTree(child)
      err?reject(err):resolve(res)
    }
    const child=spawnCmd(bin,args,{cwd,env})
    const lines=createInterface({input:child.stdout})
    const timer=setTimeout(()=>finish(Error('等待登录超时')),timeout)
    const send=o=>{try{if(!child.stdin.destroyed)child.stdin.write(JSON.stringify({jsonrpc:'2.0',...o})+'\n')}catch{}}
    child.on('error',err=>finish(Error('无法启动登录流程：'+err.message)))
    child.on('close',code=>finish(null,{ok:code===0}))
    child.stdin.on('error',()=>{})
    child.stderr?.on('data',d=>{
      const hit=String(d).match(/https:\/\/[^\s"'<>()]+/i)
      if(hit) emitUrl(hit[0])
    })
    lines.on('line',line=>{
      let msg
      try {msg=JSON.parse(line)} catch {
        const hit=line.match(/https:\/\/[^\s"'<>()]+/i)
        if(hit) emitUrl(hit[0])
        return
      }
      if(msg.params?.authUrl) emitUrl(msg.params.authUrl)
      else if(msg.params?.url&&/auth|login/i.test(String(msg.method||''))) emitUrl(msg.params.url)
      if(msg.id===1) {
        if(msg.error) return finish(null,{ok:false})
        send({id:2,method:'authenticate',params:{methodId}})
      } else if(msg.id===2) {
        return finish(null,{ok:!msg.error})
      } else if(msg.method&&msg.id!==undefined) {
        send({id:msg.id,error:{code:-32601,message:'Not supported'}})
      }
    })
    send({id:1,method:'initialize',params:{protocolVersion:1,clientCapabilities:{}}})
  })
}
module.exports={talk,options,probeAuth,authenticate,describeCall,configIds,agentModes}
