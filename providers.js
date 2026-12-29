'use strict'
const {randomUUID}=require('node:crypto')
const defaults={
  openai:'https://api.openai.com/v1',
  anthropic:'https://api.anthropic.com/v1',
  google:'https://generativelanguage.googleapis.com/v1beta',
  deepseek:'https://api.deepseek.com',
  compatible:''
}
function isValidModelId(id) {
  if(typeof id!=='string'||!id||id.length>200) return false
  if(/[\s\u0000-\u001f\u007f<>`\\;]/.test(id)) return false
  if(id.startsWith('-')) return false
  return true
}
function validate(input) {
  const {provider,model,key}=input
  if(!Object.hasOwn(defaults,provider)||typeof key!=='string'||!key.trim()||/[\r\n]/.test(key))
    throw Error('请选择服务商并填写有效的 API Key')
  if(!isValidModelId(model)) throw Error('请填写有效的模型 ID')
  const rawBase=(defaults[provider]||input.base||'').trim()
  if(!rawBase) throw Error('请填写接口地址 Base URL')
  const url=new URL(rawBase)
  if(url.username||url.password||url.search||url.hash||
     !(url.protocol==='https:'||url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)))
    throw Error('地址需使用 HTTPS，只有本机可以使用 HTTP')
  let cleanBase=url.href.replace(/\/+$/,'')
  if(provider==='compatible') cleanBase=cleanBase.replace(/\/chat\/completions$/i,'')
  return {provider,model,key:key.trim(),base:cleanBase,...(input.visionVerified?{visionVerified:true}:{})}
}
function formatAnthropicMessagesUrl(base) {
  const b=String(base||'').replace(/\/+$/,'')
  return /\/v\d+$/i.test(b)?b+'/messages':b+'/v1/messages'
}
function request(cfg,history) {
  const {provider,model,base,key}=cfg
  const headers={'Content-Type':'application/json','User-Agent':'ForkLearn/1.0'}
  if(provider==='anthropic') return {
    url:formatAnthropicMessagesUrl(base),headers:{...headers,'x-api-key':key,'anthropic-version':'2023-06-01'},
    body:{model,messages:history.map(m=>m.images?.length?{
      role:m.role,
      content:[
        ...m.images.map(im=>({type:'image',source:{type:'base64',media_type:im.mimeType||'image/png',data:im.base64}})),
        {type:'text',text:m.content}
      ]
    }:{role:m.role,content:m.content}),max_tokens:8192},
    answer:r=>r.content?.filter(b=>b.type==='text').map(b=>b.text).join('\n\n')
  }
  if(provider==='google') return {
    url:base+'/models/'+encodeURIComponent(model.replace(/^models\//,''))+':generateContent',
    headers:{...headers,'x-goog-api-key':key},
    body:{contents:history.map(m=>({
      role:m.role==='assistant'?'model':'user',
      parts:[
        ...(m.images?.length?m.images.map(im=>({inline_data:{mime_type:im.mimeType||'image/png',data:im.base64}})):[]),
        {text:m.content}
      ]
    }))},
    answer:r=>r.candidates?.[0]?.content?.parts?.filter(b=>!b.thought).map(b=>b.text||'').join('')
  }
  headers.Authorization='Bearer '+key
  if(provider==='openai') return {
    url:base+'/responses',headers,body:{model,input:history.map(m=>m.images?.length?{
      role:m.role,
      content:[
        {type:'input_text',text:m.content},
        ...m.images.map(im=>({type:'input_image',image_url:'data:'+(im.mimeType||'image/png')+';base64,'+im.base64}))
      ]
    }:{role:m.role,content:m.content}),store:false},
    answer:r=>r.output?.filter(b=>b.type==='message').flatMap(b=>b.content).filter(c=>c.type==='output_text').map(c=>c.text).join('\n\n')
  }
  return {url:base+'/chat/completions',headers,body:{model,messages:history.map(m=>m.images?.length?{
    role:m.role,
    content:[
      {type:'text',text:m.content},
      ...m.images.map(im=>({type:'image_url',image_url:{url:'data:'+(im.mimeType||'image/png')+';base64,'+im.base64}}))
    ]
  }:{role:m.role,content:m.content})},
    answer:r=>r.choices?.[0]?.message?.content}
}
// 99-byte canonical 32x32 RGB PNG used for lightweight real multimodal capability verification
// (some vision gateways reject 1x1 images as truncated/invalid).
const VISION_PROBE_PNG_B64='iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAKklEQVR42mO4o6FBU8QwasGoBaMWjFowasGoBaMWjFowasGoBaMWDBULAIahsD0l4r5QAAAAAElFTkSuQmCC'
function isCloudflareChallenge(res,text='') {
  const cfMit=String(res?.headers?.get?.('cf-mitigated')||'').toLowerCase()
  if(cfMit.includes('challenge')) return true
  const ct=String(res?.headers?.get?.('content-type')||'').toLowerCase()
  if((res?.status===403||res?.status===503)&&ct.includes('text/html')) {
    if(/(?:just a moment|attention required|cf-chl-|challenge-platform|cloudflare)/i.test(text)) return true
  }
  return false
}
async function probeVision(input,send=fetch) {
  const cfg=validate(input)
  const spec=request(cfg,[{role:'user',content:'Reply with OK.',images:[{mimeType:'image/png',base64:VISION_PROBE_PNG_B64}]}])
  const body={...spec.body}
  if(cfg.provider==='anthropic') body.max_tokens=16
  else if(cfg.provider==='openai') body.max_output_tokens=16
  else if(cfg.provider==='google') body.generationConfig={maxOutputTokens:16}
  else body.max_tokens=16
  let res
  try {
    res=await send(spec.url,{method:'POST',headers:spec.headers,body:JSON.stringify(body),signal:AbortSignal.timeout(25000),redirect:'follow'})
  } catch {
    throw Error('无法连接接口以验证多模态能力，请检查网络、系统代理与接口地址')
  }
  const text=await res.text().catch(()=>'')
  if(isCloudflareChallenge(res,text)) throw Error('目标中转站触发了 Cloudflare 安全验证（'+res.status+'），请开启系统代理/切换节点，或改用中转站直连/优化端点')
  if(res.status===401||res.status===403) throw Error('API Key 无效或没有权限（'+res.status+'）')
  if(res.status===404) throw Error('接口地址或模型「'+cfg.model+'」不存在（404）')
  if(res.status===429) throw Error('接口频率或额度受限（429），请稍后重试')
  if(!res.ok) {
    const low=text.toLowerCase()
    const notVision=/image|vision|multimodal|modality|image_url|input_image|unknown variant|unsupported.*type|cannot.*image|does not support/i.test(low)||res.status===400||res.status===415||res.status===422
    if(notVision) {
      throw Error('模型「'+cfg.model+'」不支持图片/多模态输入。ForkLearn 要求绑定支持多模态（看图）能力的模型与 API Key，请更换支持视觉的模型后重试。')
    }
    throw Error('多模态验证失败（HTTP '+res.status+'）：请检查模型与服务状态')
  }
  try {
    const data=JSON.parse(text)
    if(data?.error) {
      const msg=String(data.error?.message||data.error)
      if(/image|vision|multimodal|modality|unknown variant|unsupported/i.test(msg)) {
        throw Error('模型「'+cfg.model+'」不支持图片/多模态输入。ForkLearn 要求绑定支持多模态（看图）能力的模型与 API Key，请更换支持视觉的模型后重试。')
      }
      throw Error('多模态验证失败：'+msg.slice(0,120))
    }
  } catch(err) {
    if(err instanceof SyntaxError) return {ok:true,vision:true,model:cfg.model}
    throw err
  }
  return {ok:true,vision:true,model:cfg.model}
}
// Optional persistence in the macOS login keychain (or 0600 local store on Windows/Linux when fallbackDir is passed).
function keychain(run=require('node:child_process').execFileSync,account='default',fallbackDir='') {
  if(process.platform!=='darwin') {
    if(!fallbackDir) return null
    const fs=require('node:fs'), {join}=require('node:path')
    const file=join(fallbackDir,'keys-'+account.replace(/[^\w-]/g,'_')+'.json')
    return {
      load() {try {return JSON.parse(fs.readFileSync(file,'utf8'))} catch {return null}},
      save(cfg) {
        if(!cfg) {try {fs.unlinkSync(file)} catch {}; return}
        fs.mkdirSync(fallbackDir,{recursive:true,mode:0o700})
        fs.writeFileSync(file,JSON.stringify(cfg),{mode:0o600})
      }
    }
  }
  const id=['-s','ForkLearn API','-a',account]
  return {
    load() {
      try {return JSON.parse(run('/usr/bin/security',['find-generic-password',...id,'-w'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}))} catch {return null}
    },
    save(cfg) {
      try {run('/usr/bin/security',['delete-generic-password',...id],{stdio:'ignore'})} catch {}
      if(cfg) run('/usr/bin/security',['add-generic-password',...id,'-w',JSON.stringify(cfg)],{stdio:'ignore'})
    }
  }
}
async function discoverDirect({provider='compatible',base='',key=''},send=fetch) {
  const k=typeof key==='string'?key.trim():''
  if(!k) throw Error('请先填写 API Key')
  const rawBase=(defaults[provider]||base||'').trim().replace(/\/+$/,'').replace(/\/chat\/completions$/i,'')
  if(!rawBase) throw Error('请先填写接口地址 Base URL')
  const u=new URL(rawBase)
  if(u.username||u.password||u.search||u.hash||
     !(u.protocol==='https:'||u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))
    throw Error('地址需使用 HTTPS，只有本机可以使用 HTTP')
  const root=u.href.replace(/\/+$/,'')
  const common={accept:'application/json','user-agent':'ForkLearn/1.0'}
  const headers=provider==='anthropic'
    ?{...common,'x-api-key':k,'anthropic-version':'2023-06-01'}
    :{...common,authorization:'Bearer '+k}
  const hasVer=/\/v\d+(?:alpha|beta)?$/i.test(root)
  const tries=hasVer?[root+'/models']:[root+'/v1/models',root+'/models']
  let problem=''
  for(const url of tries) {
    try {
      const res=await send(url,{headers,redirect:'follow',signal:AbortSignal.timeout(15000)})
      if(res.status===401||res.status===403||res.status===503) {
        const txt=await res.text().catch(()=>'')
        if(isCloudflareChallenge(res,txt)) {
          problem='目标中转站触发了 Cloudflare 安全验证（'+res.status+'），请开启系统代理/切换节点，或改用中转站直连/优化端点'
          break
        }
        if(res.status===401||res.status===403) {problem='API Key 无效或没有权限（'+res.status+'）';continue}
        problem=problem||'模型列表接口返回 '+res.status;continue
      }
      if(!res.ok) {try{await res.body?.cancel?.()}catch{};problem=problem||'模型列表接口返回 '+res.status;continue}
      const body=await res.json()
      const ids=(body.data||body.models||[]).map(m=>typeof m==='string'?m:m?.id||m?.name)
        .filter(id=>typeof id==='string').map(id=>id.replace(/^models\//,'').trim()).filter(isValidModelId)
      if(ids.length) return [...new Set(ids)].sort()
      problem=problem||'服务商没有返回模型'
    } catch(err) {
      const code=String(err?.cause?.code||err?.code||'').toUpperCase()
      problem=problem||(code?'连不上模型列表接口（'+code+'，请检查网络、系统代理或接口地址）':'连不上模型列表接口')
    }
  }
  throw Error(problem||'未能获取模型列表，请手动填写模型 ID')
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
function providers(send=fetch,store=null) {
  let config=null, remembered=false
  const histories=new Map()
  try {
    const saved=store?.load()
    if(saved) {config=validate(saved);remembered=true}
  } catch {}
  // The same key, offered to agents (pi) through their usual environment variables.
  const envNames={openai:'OPENAI_API_KEY',anthropic:'ANTHROPIC_API_KEY',google:'GEMINI_API_KEY',deepseek:'DEEPSEEK_API_KEY'}
  function env(){
    return config&&envNames[config.provider]?{[envNames[config.provider]]:config.key}:{}
  }
  function status(){
    return config?{provider:config.provider,model:config.model,base:config.base,remembered,...(config.visionVerified?{visionVerified:true}:{})}:null
  }
  function configure(input) {
    config=input?validate(input):null
    remembered=!!(config&&input.remember&&store)
    if(store) {
      try {store.save(remembered?config:null)}
      catch {remembered=false;throw Error('密钥已用于本次运行，但没能写入钥匙串')}
    }
    histories.clear()
    return status()
  }
  async function ask(prompt,thread,signal,onProgress=null,images=[]) {
    const cfg=config
    if(!cfg) throw Error('请在「助手与 API」配置密钥和模型')
    const previous=thread?histories.get(thread):[]
    if(!previous) throw Error('API 会话已过期。请点重试，选择用新会话重新提问。')
    const hasImgs=Array.isArray(images)&&images.length>0
    const context=previous.concat({role:'user',content:prompt,...(hasImgs?{images}:{})})
    const spec=request(cfg,context)
    const wantStream=typeof onProgress==='function'&&(cfg.provider==='deepseek'||cfg.provider==='compatible')
    const reqBody=wantStream?{...spec.body,stream:true}:spec.body
    let res
    try {
      res=await send(spec.url,{method:'POST',headers:spec.headers,body:JSON.stringify(reqBody),
        signal:AbortSignal.any([signal,AbortSignal.timeout(150000)]),redirect:'follow'})
    } catch {throw Error('无法连接 API，请检查网络、系统代理、服务地址或超时')}
    if(!res.ok) {
      if(res.status===403||res.status===503) {
        const errTxt=await res.text().catch(()=>'')
        if(isCloudflareChallenge(res,errTxt)) throw Error('目标中转站触发了 Cloudflare 安全验证（'+res.status+'），请开启系统代理/切换节点，或改用中转站直连/优化端点')
      }
      const message=({401:'密钥失效',403:'没有访问权限',404:'地址或模型不存在',429:'请求过多或额度不足'})[res.status]||'请检查模型、参数和服务状态'
      throw Error('API '+res.status+' · '+message)
    }
    let answer='',truncated=false
    const ct=res.headers?.get?.('content-type')||''
    if(wantStream&&ct.includes('text/event-stream')&&res.body) {
      const reader=res.body.pipeThrough(new TextDecoderStream()).getReader()
      let buf='',thinkChars=0,thinkTokF=0,textTokF=0,reportedTokens=0,sentLen=0,lastEmit=0,lastPhase=''
      const emitProg=(phase,force=false)=>{
        const now=Date.now(),firstText=sentLen===0&&answer.length>0
        if(!force&&!firstText&&phase===lastPhase&&now-lastEmit<60) return
        lastEmit=now;lastPhase=phase
        const thinkTok=Math.round(thinkTokF),textTok=Math.round(textTokF)
        const tokens=Math.max(reportedTokens,thinkTok+textTok)
        const delta=answer.slice(sentLen)
        sentLen=answer.length
        const quizLines=answer?((answer.match(/<<<Q\b/gi)||[]).length||answer.split('\n').filter(l=>l.includes('｜')).length):0
        onProgress({phase,tokens,thinkTokens:phase==='thinking'?Math.max(reportedTokens,thinkTok):thinkTok,chars:answer.length,thinkChars,quizLines,...(delta?{delta}:{})})
      }
      for(;;) {
        const {value,done}=await reader.read()
        if(done) break
        buf+=value
        let i
        while((i=buf.indexOf('\n'))>=0) {
          const line=buf.slice(0,i).trim()
          buf=buf.slice(i+1)
          if(!line.startsWith('data:')) continue
          const payload=line.slice(5).trim()
          if(!payload||payload==='[DONE]') continue
          let chunk
          try {chunk=JSON.parse(payload)} catch {continue}
          const outTok=chunk?.usage?.completion_tokens
          if(Number.isFinite(outTok)) reportedTokens=Math.max(reportedTokens,outTok)
          const choice=chunk?.choices?.[0]
          if(choice?.finish_reason==='length') truncated=true
          const r=choice?.delta?.reasoning_content
          if(typeof r==='string'&&r) {thinkChars+=r.length;thinkTokF+=tokenFloat(r);emitProg('thinking')}
          const c=choice?.delta?.content
          if(typeof c==='string'&&c) {answer+=c;textTokF+=tokenFloat(c);emitProg('writing')}
        }
      }
      if(answer.length>sentLen) emitProg('writing',true)
    } else {
      try {
        const data=await res.json()
        answer=spec.answer(data)
        truncated=data?.choices?.[0]?.finish_reason==='length'||data?.stop_reason==='max_tokens'||data?.candidates?.[0]?.finishReason==='MAX_TOKENS'
      } catch {}
    }
    if(typeof answer!=='string'||!answer.trim())
      throw Error(truncated?'模型输出达到长度上限（思考过程占满额度，未生成正文），请减少单次资料量或切换非思考模型':'API 没有返回可显示的文字')
    if(cfg!==config) throw Error('API 配置已变化，请重新提问')
    const id=thread||randomUUID()
    // Keep at most two earlier pairs per conversation (text only, never retain large base64 images in memory).
    const plainContext=previous.concat({role:'user',content:prompt})
    const next=plainContext.concat({role:'assistant',content:answer}).slice(-4)
    while(next.reduce((sum,m)=>sum+m.content.length,0)>6000) next.splice(0,2)
    histories.set(id,next)
    if(histories.size>100) histories.delete(histories.keys().next().value)
    return {answer,thread:{engine:'api',key:id,model:cfg.model,historyChars:next.reduce((s,m)=>s+m.content.length,0)}}
  }
  async function discover(input={}) {
    const k=typeof input.key==='string'&&input.key.trim()?input.key.trim():config?.key||''
    const provider=input.provider||config?.provider||'compatible'
    const base=input.base||config?.base||''
    return discoverDirect({provider,base,key:k},send)
  }
  async function verifyVision(input={}) {
    const k=typeof input.key==='string'&&input.key.trim()?input.key.trim():config?.key||''
    const provider=input.provider||config?.provider||'compatible'
    const base=input.base!=null&&String(input.base).trim()?input.base:(config?.base||'')
    const model=input.model||config?.model||''
    return probeVision({provider,base,key:k,model},send)
  }
  return {status,configure,ask,env,discover,verifyVision}
}
module.exports={providers,keychain,request,validate,isValidModelId,discoverDirect,probeVision,VISION_PROBE_PNG_B64}
