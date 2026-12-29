'use strict'
// Universal local loopback protocol bridge for BOTH bundled Codex CLI (/responses)
// and Claude Code CLI (/v1/messages) across all three wire formats:
//   - Chat Completions (/chat/completions)
//   - Anthropic Messages (/v1/messages)
//   - OpenAI Responses (/responses)
// Handles Chinese & global relays (DeepSeek, OpenAI, Anthropic, ModelBest, OpenRouter,
// SiliconFlow, Volcengine Ark, Alibaba DashScope/Qwen, Zhipu BigModel, Moonshot Kimi,
// Gemini OpenAI-compat, One-API/New-API, LiteLLM, Ollama, vLLM, LM Studio) with:
//   - Smart Base URL normalization (strips pasted endpoint suffixes, avoids double /v1)
//   - Provider-aware thinking control & live reasoning streaming (incl. <think> tags)
//   - Automatic HTTP 400/422 param-sanitization retry, 401 auth-header fallback,
//     and 404/405/501 /responses -> /chat/completions automatic fallback
//   - Shared course-prefix Anthropic ephemeral cache breakpoints
// Strictly authenticated per-process via a random Bearer/x-api-key token; reads upstream credentials server-side.
const {randomUUID,createHash}=require('node:crypto')

const VERSIONED_ROOT_RE=/(?:\/v\d+(?:alpha|beta)?|\/v\d+(?:alpha|beta)?\/openai|\/compatible-mode\/v\d+|\/api\/paas\/v\d+|\/api\/v\d+|\/openai)$/i

function stripApiSuffix(base) {
  return String(base||'').trim()
    .replace(/\/+$/,'')
    .replace(/\/(?:chat\/completions|responses|messages|models)$/i,'')
    .replace(/\/+$/,'')
}

function normalizeChatEndpoint(base) {
  const raw=String(base||'https://api.deepseek.com/v1').trim().replace(/\/+$/,'')
  if(/\/chat\/completions$/i.test(raw)) return raw
  let clean=stripApiSuffix(raw)
  if(/\/anthropic$/i.test(clean)) clean=clean.replace(/\/anthropic$/i,'')
  if(VERSIONED_ROOT_RE.test(clean)) return clean+'/chat/completions'
  return clean+'/v1/chat/completions'
}

function normalizeResponsesEndpoint(base) {
  const raw=String(base||'https://api.openai.com/v1').trim().replace(/\/+$/,'')
  if(/\/responses$/i.test(raw)) return raw
  let clean=stripApiSuffix(raw)
  if(/\/anthropic$/i.test(clean)) clean=clean.replace(/\/anthropic$/i,'')
  if(VERSIONED_ROOT_RE.test(clean)) return clean+'/responses'
  return clean+'/v1/responses'
}

function normalizeAnthropicEndpoint(base) {
  const raw=String(base||'https://api.anthropic.com').trim().replace(/\/+$/,'')
  if(/\/messages$/i.test(raw)) return raw
  const clean=stripApiSuffix(raw)
  if(/\/v\d+$/i.test(clean)) return clean+'/messages'
  return clean+'/v1/messages'
}

function detectProviderFamily(base='',model='') {
  const b=String(base||'').toLowerCase(), m=String(model||'').toLowerCase()
  if(/deepseek\.com/.test(b)||/^deepseek/.test(m)) return 'deepseek'
  if(/dashscope\.aliyuncs\.com/.test(b)||/^qwen/.test(m)) return 'qwen'
  if(/bigmodel\.cn/.test(b)||/^glm-/.test(m)) return 'zhipu'
  if(/openrouter\.ai/.test(b)) return 'openrouter'
  if(/api\.openai\.com/.test(b)||/^(?:o[134](?:-|$)|gpt-5)/.test(m)) return 'openai'
  if(/api\.anthropic\.com/.test(b)) return 'anthropic'
  return 'generic'
}

function isOfficialAnthropicBase(base='') {
  return !base||/^https:\/\/api\.anthropic\.com(?:\/|$)/i.test(String(base).trim())
}

function isVisionRejectError(status,text) {
  if(status!==400&&status!==422) return false
  return /(?:does not support|not support|unsupported|invalid)[^.\n]{0,40}(?:image|vision|multimodal|image_url)/i.test(String(text||''))
}

function extractImageUrl(part) {
  if(!part||typeof part!=='object') return ''
  if(typeof part.image_url==='string') return part.image_url
  if(typeof part.image_url?.url==='string') return part.image_url.url
  if(typeof part.url==='string') return part.url
  return ''
}

function parseDataUrl(url) {
  const m=String(url||'').match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/)
  if(!m) return null
  return {media_type:m[1],data:m[2].replace(/\s+/g,'')}
}

const THINK_BUDGETS={low:2048,medium:6144,high:12288,xhigh:20480,max:24576}

function applyChatThinking(req,eff,family,model='') {
  const cleanEff=String(eff||'').toLowerCase()
  const active=/^(low|medium|high|xhigh|max)$/.test(cleanEff)
  const off=cleanEff==='off'||cleanEff==='none'
  if(family==='deepseek') {
    if(active) req.thinking={type:'enabled'}
    else if(off&&!/reasoner/i.test(model)) req.thinking={type:'disabled'}
  } else if(family==='qwen') {
    if(active) req.enable_thinking=true
    else if(off) req.enable_thinking=false
  } else if(family==='zhipu') {
    if(active) req.thinking={type:'enabled'}
    else if(off) req.thinking={type:'disabled'}
  } else if(family==='openrouter') {
    if(active) req.reasoning={effort:/^(low|medium|high)$/.test(cleanEff)?cleanEff:'high'}
  } else if(active&&/^(low|medium|high)$/.test(cleanEff)) {
    req.reasoning_effort=cleanEff
  }
}

function applySharedPrefixCache(messages) {
  for(const m of messages) {
    if(m.role!=='user'||!Array.isArray(m.content)) continue
    let tagged=false
    for(let bi=0;bi<m.content.length;bi++) {
      const blk=m.content[bi]
      if(blk?.type!=='text'||typeof blk.text!=='string'||blk.text.length<1800) continue
      if(blk.cache_control) {tagged=true;break}
      const sepMatch=blk.text.match(/\n\n(?:---+|\u3010(?:本节任务|当前任务|任务指令|出题任务|批改任务))/)
      if(sepMatch&&sepMatch.index>=1200) {
        const prefix=blk.text.slice(0,sepMatch.index)
        const suffix=blk.text.slice(sepMatch.index)
        m.content.splice(bi,1,{type:'text',text:prefix,cache_control:{type:'ephemeral'}},{type:'text',text:suffix})
        tagged=true;break
      }
    }
    if(tagged) break
  }
}

// Inline <think>...</think> tag parser for relays/local servers (Ollama/vLLM/R1) that embed thinking inside content.
function createInlineThinkSplitter(onThink,onText) {
  let inThink=false, buf=''
  const OPEN='<think>', CLOSE='</think>'
  const flushTail=()=>{
    if(!buf) return
    if(inThink) onThink(buf)
    else onText(buf)
    buf=''
  }
  const push=chunk=>{
    if(!chunk) return
    buf+=chunk
    for(;;) {
      if(!inThink) {
        const idx=buf.indexOf(OPEN)
        if(idx>=0) {
          if(idx>0) onText(buf.slice(0,idx))
          buf=buf.slice(idx+OPEN.length)
          inThink=true
          continue
        }
        // Hold possible partial '<think>' prefix at tail
        let hold=0
        for(let k=Math.min(buf.length,OPEN.length-1);k>=1;k--) {
          if(OPEN.startsWith(buf.slice(-k))) {hold=k;break}
        }
        if(buf.length>hold) {onText(buf.slice(0,buf.length-hold));buf=buf.slice(buf.length-hold)}
        break
      } else {
        const idx=buf.indexOf(CLOSE)
        if(idx>=0) {
          if(idx>0) onThink(buf.slice(0,idx))
          buf=buf.slice(idx+CLOSE.length)
          inThink=false
          continue
        }
        let hold=0
        for(let k=Math.min(buf.length,CLOSE.length-1);k>=1;k--) {
          if(CLOSE.startsWith(buf.slice(-k))) {hold=k;break}
        }
        if(buf.length>hold) {onThink(buf.slice(0,buf.length-hold));buf=buf.slice(buf.length-hold)}
        break
      }
    }
  }
  return {push,flush:flushTail}
}

// ---- Format Converters ----

// 1. OpenAI Responses -> OpenAI Chat Completions
function responsesToChatRequest(body,upstream={}) {
  const family=detectProviderFamily(upstream?.base,body.model)
  const messages=[]
  if(typeof body.instructions==='string'&&body.instructions.trim()) {
    messages.push({role:'system',content:body.instructions})
  }
  const input=Array.isArray(body.input)?body.input:(typeof body.input==='string'?[{role:'user',content:body.input}]:[])
  for(const item of input) {
    if(!item||typeof item!=='object') continue
    if(item.type==='function_call') {
      const tc={id:item.call_id||item.id||('call_'+randomUUID().slice(0,8)),type:'function',function:{name:item.name||'',arguments:typeof item.arguments==='string'?item.arguments:JSON.stringify(item.arguments||{})}}
      const prev=messages.at(-1)
      if(prev&&prev.role==='assistant'&&Array.isArray(prev.tool_calls)) prev.tool_calls.push(tc)
      else messages.push({role:'assistant',content:null,...(family==='deepseek'?{reasoning_content:''}:{}),tool_calls:[tc]})
      continue
    }
    if(item.type==='function_call_output') {
      const outStr=typeof item.output==='string'?item.output:JSON.stringify(item.output??'')
      messages.push({role:'tool',tool_call_id:item.call_id||'',content:outStr})
      continue
    }
    const role=item.role==='developer'?'system':(item.role||'user')
    if(!['system','user','assistant'].includes(role)) continue
    if(typeof item.content==='string') {
      if(item.content) messages.push({role,content:item.content})
      continue
    }
    if(Array.isArray(item.content)) {
      const parts=[]
      let hasImg=false
      for(const p of item.content) {
        if(!p||typeof p!=='object') continue
        if(p.type==='input_text'||p.type==='output_text'||p.type==='text') {
          if(typeof p.text==='string'&&p.text) parts.push({type:'text',text:p.text})
        } else if(p.type==='input_image'||p.type==='image_url') {
          const url=extractImageUrl(p)
          if(url) {hasImg=true;parts.push({type:'image_url',image_url:{url}})}
        }
      }
      if(!parts.length) continue
      if(!hasImg) messages.push({role,content:parts.map(p=>p.text).join('\n')})
      else messages.push({role,content:parts})
    }
  }
  const req={
    model:body.model,
    messages,
    stream:true,
    stream_options:{include_usage:true}
  }
  if(Number.isFinite(body.max_output_tokens)&&body.max_output_tokens>0) {
    if(family==='openai'&&/^(?:o[134](?:-|$)|gpt-5)/i.test(String(body.model||''))) req.max_completion_tokens=body.max_output_tokens
    else req.max_tokens=body.max_output_tokens
  }
  if(Number.isFinite(body.temperature)) req.temperature=body.temperature
  applyChatThinking(req,body.reasoning?.effort,family,body.model)
  if(String(body.reasoning?.effort||'').toLowerCase()==='low'&&(family==='deepseek'||family==='qwen'||family==='zhipu')) {
    appendLowEffortTail(messages,false)
  }
  if(Array.isArray(body.tools)&&body.tools.length) {
    const fnTools=body.tools.filter(t=>t&&t.type==='function'&&t.name).map(t=>({
      type:'function',
      function:{name:t.name,description:t.description||'',parameters:t.parameters||{type:'object',properties:{}}}
    }))
    if(fnTools.length) req.tools=fnTools
  }
  return req
}

const LOW_EFFORT_TAIL_NOTE='\n\n（低思考档位：思考草稿控制在 200 字以内，只列核心提纲并迅速核对关键公式后立即开始输出正文，勿反复展开草稿。）'
const LOW_EFFORT_VISION_TAIL_NOTE='\n\n（低思考档位：思考草稿严格控制在 150 字以内；附图只用 3–5 句概括关键结构与视图特征，严禁逐像素反复推演，确认要点后立即输出完整正文。）'
const DIRECT_OUTPUT_TAIL_NOTE='\n\n（请直接输出完整正式正文，不要输出任何思考草稿。）'

function messagesHaveImage(messages) {
  if(!Array.isArray(messages)) return false
  for(const m of messages) {
    if(!Array.isArray(m?.content)) continue
    for(const b of m.content) {
      if(b?.type==='image'||b?.type==='image_url'||b?.type==='input_image') return true
    }
  }
  return false
}

function appendDirectOutputTail(messages,isAnthropic=false) {
  if(!Array.isArray(messages)||!messages.length) return
  for(let i=messages.length-1;i>=0;i--) {
    const m=messages[i]
    if(m?.role!=='user') continue
    if(typeof m.content==='string') {
      if(!m.content.includes('直接输出完整正式正文')) m.content+=DIRECT_OUTPUT_TAIL_NOTE
      return
    }
    if(Array.isArray(m.content)) {
      if(m.content.some(b=>b?.type==='text'&&typeof b.text==='string'&&b.text.includes('直接输出完整正式正文'))) return
      const lastBlk=m.content.at(-1)
      if(lastBlk?.type==='text'&&typeof lastBlk.text==='string'&&!(isAnthropic&&lastBlk.cache_control)) {
        lastBlk.text+=DIRECT_OUTPUT_TAIL_NOTE
      } else {
        m.content.push({type:'text',text:DIRECT_OUTPUT_TAIL_NOTE.trim()})
      }
      return
    }
  }
}

function appendLowEffortTail(messages,isAnthropic=false) {
  if(!Array.isArray(messages)||!messages.length) return
  let totalChars=0
  for(const m of messages) {
    if(m?.role!=='user') continue
    if(typeof m.content==='string') totalChars+=m.content.length
    else if(Array.isArray(m.content)) {
      for(const b of m.content) if(b?.type==='text'&&typeof b.text==='string') totalChars+=b.text.length
    }
  }
  const hasImg=messagesHaveImage(messages)
  if(totalChars<120&&!hasImg) return
  const note=hasImg?LOW_EFFORT_VISION_TAIL_NOTE:LOW_EFFORT_TAIL_NOTE
  for(let i=messages.length-1;i>=0;i--) {
    const m=messages[i]
    if(m?.role!=='user') continue
    if(typeof m.content==='string') {
      if(!m.content.includes('低思考档位')) m.content+=note
      return
    }
    if(Array.isArray(m.content)) {
      if(m.content.some(b=>b?.type==='text'&&typeof b.text==='string'&&b.text.includes('低思考档位'))) return
      const lastBlk=m.content.at(-1)
      // Keep the note as the VERY LAST item (after any image blocks and never mutating a cache_control prefix block!)
      if(lastBlk?.type==='text'&&typeof lastBlk.text==='string'&&!(isAnthropic&&lastBlk.cache_control)) {
        lastBlk.text+=note
      } else {
        m.content.push({type:'text',text:note.trim()})
      }
      return
    }
  }
}

// 2. OpenAI Responses -> Anthropic Messages
function responsesToAnthropicRequest(body,upstream={}) {
  const eff=String(body.reasoning?.effort||'').toLowerCase()
  const budget=THINK_BUDGETS[eff]||0
  const system=typeof body.instructions==='string'&&body.instructions.trim()
    ?[{type:'text',text:body.instructions,cache_control:{type:'ephemeral'}}]
    :undefined
  const rawMsgs=[]
  const input=Array.isArray(body.input)?body.input:(typeof body.input==='string'?[{role:'user',content:body.input}]:[])
  for(const item of input) {
    if(!item||typeof item!=='object') continue
    if(item.type==='function_call') {
      let parsedArgs={}
      try{parsedArgs=typeof item.arguments==='string'?JSON.parse(item.arguments||'{}'):(item.arguments||{})}catch{}
      rawMsgs.push({role:'assistant',content:[{type:'tool_use',id:item.call_id||item.id||('toolu_'+randomUUID().slice(0,8)),name:item.name||'',input:parsedArgs}]})
      continue
    }
    if(item.type==='function_call_output') {
      const outStr=typeof item.output==='string'?item.output:JSON.stringify(item.output??'')
      rawMsgs.push({role:'user',content:[{type:'tool_result',tool_use_id:item.call_id||'',content:outStr}]})
      continue
    }
    if(item.role==='system'||item.role==='developer') continue
    const role=item.role==='assistant'?'assistant':'user'
    const blocks=[]
    if(typeof item.content==='string') {
      if(item.content) blocks.push({type:'text',text:item.content})
    } else if(Array.isArray(item.content)) {
      for(const p of item.content) {
        if(!p||typeof p!=='object') continue
        if(p.type==='input_text'||p.type==='output_text'||p.type==='text') {
          if(typeof p.text==='string'&&p.text) blocks.push({type:'text',text:p.text})
        } else if(p.type==='input_image'||p.type==='image_url') {
          const parsed=parseDataUrl(extractImageUrl(p))
          if(parsed) blocks.push({type:'image',source:{type:'base64',media_type:parsed.media_type,data:parsed.data}})
        }
      }
    }
    if(blocks.length) rawMsgs.push({role,content:blocks})
  }
  const messages=[]
  for(const m of rawMsgs) {
    const prev=messages.at(-1)
    if(prev&&prev.role===m.role) prev.content.push(...m.content)
    else messages.push({role:m.role,content:[...m.content]})
  }
  applySharedPrefixCache(messages)
  if(eff==='low'&&!isOfficialAnthropicBase(upstream?.base)) appendLowEffortTail(messages,true)
  const baseMax=Math.min(32768,Math.max(4096,Number(body.max_output_tokens)||16384))
  const req={
    model:body.model,
    max_tokens:budget?Math.min(32768,Math.max(24576,baseMax,budget+20480)):baseMax,
    ...(system?{system}:{}),
    ...(budget?{thinking:{type:'enabled',budget_tokens:budget}}:{}),
    messages,
    stream:true
  }
  if(Array.isArray(body.tools)&&body.tools.length) {
    const fnTools=body.tools.filter(t=>t&&t.type==='function'&&t.name).map(t=>({
      name:t.name,description:t.description||'',input_schema:t.parameters||{type:'object',properties:{}}
    }))
    if(fnTools.length) req.tools=fnTools
  }
  return req
}

// 3. Sanitize Anthropic Messages coming from Claude Code CLI for third-party Anthropic-compatible relays
function sanitizeAnthropicForRelay(body,upstream={}) {
  const req={...body}
  if(isOfficialAnthropicBase(upstream?.base)) return req
  const eff=String(body.output_config?.effort||'').toLowerCase()
  // Third-party relays (One-API/New-API/DeepSeek/Kimi/BigModel/ModelBest/LiteLLM) reject or misinterpret
  // Claude-SDK-only fields like context_management, output_config, and thinking.type='adaptive'.
  delete req.context_management
  delete req.output_config
  delete req.metadata
  if(req.thinking?.type==='adaptive') {
    const budget=THINK_BUDGETS[eff]||THINK_BUDGETS.low
    req.thinking={type:'enabled',budget_tokens:budget}
    req.max_tokens=Math.min(32768,Math.max(24576,Number(req.max_tokens)||16384,budget+20480))
  }
  if(Array.isArray(req.messages)) {
    req.messages=req.messages.map(m=>({
      ...m,
      content:Array.isArray(m.content)?m.content.map(b=>({...b})):m.content
    }))
    applySharedPrefixCache(req.messages)
    if(req.thinking?.type==='enabled'&&(eff==='low'||!eff)) appendLowEffortTail(req.messages,true)
  }
  return req
}

// 4. Anthropic Messages (from Claude Code CLI) -> OpenAI Chat Completions
function anthropicToChatRequest(body,upstream={}) {
  const family=detectProviderFamily(upstream?.base,body.model)
  const messages=[]
  const sysText=typeof body.system==='string'?body.system
    :Array.isArray(body.system)?body.system.filter(b=>b?.type==='text'&&b.text).map(b=>b.text).join('\n\n'):''
  if(sysText.trim()) messages.push({role:'system',content:sysText})

  for(const m of (Array.isArray(body.messages)?body.messages:[])) {
    if(!m||typeof m!=='object') continue
    if(typeof m.content==='string') {
      if(m.content) messages.push({role:m.role==='assistant'?'assistant':'user',content:m.content})
      continue
    }
    if(!Array.isArray(m.content)) continue
    if(m.role==='assistant') {
      let text='', reasoning=''
      const toolCalls=[]
      for(const b of m.content) {
        if(!b) continue
        if(b.type==='thinking'&&b.thinking) reasoning+=b.thinking
        else if(b.type==='text'&&b.text) text+=b.text
        else if(b.type==='tool_use') {
          toolCalls.push({id:b.id||('call_'+randomUUID().slice(0,8)),type:'function',function:{name:b.name||'',arguments:JSON.stringify(b.input||{})}})
        }
      }
      if(toolCalls.length) {
        messages.push({role:'assistant',content:text||null,...(family==='deepseek'?{reasoning_content:reasoning}:{}),tool_calls:toolCalls})
      } else if(text) {
        messages.push({role:'assistant',content:text})
      }
    } else {
      const parts=[]
      let hasImg=false
      for(const b of m.content) {
        if(!b) continue
        if(b.type==='tool_result') {
          if(parts.length) {
            messages.push({role:'user',content:hasImg?[...parts]:parts.map(p=>p.text).join('\n')})
            parts.length=0;hasImg=false
          }
          const contentStr=typeof b.content==='string'?b.content
            :Array.isArray(b.content)?b.content.filter(x=>x?.type==='text').map(x=>x.text).join('\n'):JSON.stringify(b.content??'')
          messages.push({role:'tool',tool_call_id:b.tool_use_id||'',content:contentStr})
        } else if(b.type==='text'&&b.text) {
          parts.push({type:'text',text:b.text})
        } else if(b.type==='image'&&b.source?.type==='base64'&&b.source.data) {
          hasImg=true
          parts.push({type:'image_url',image_url:{url:'data:'+(b.source.media_type||'image/png')+';base64,'+b.source.data}})
        }
      }
      if(parts.length) {
        messages.push({role:'user',content:hasImg?parts:parts.map(p=>p.text).join('\n')})
      }
    }
  }
  const req={
    model:body.model,
    messages,
    stream:body.stream!==false,
    ...(body.stream!==false?{stream_options:{include_usage:true}}:{})
  }
  if(Number.isFinite(body.max_tokens)&&body.max_tokens>0) {
    const cap=Math.min(32768,body.max_tokens)
    if(family==='openai'&&/^(?:o[134](?:-|$)|gpt-5)/i.test(String(body.model||''))) req.max_completion_tokens=cap
    else req.max_tokens=cap
  }
  if(Number.isFinite(body.temperature)) req.temperature=body.temperature
  let eff=''
  if(body.thinking?.type==='disabled'||body.thinking===undefined) eff='off'
  else eff=String(body.output_config?.effort||'low').toLowerCase()
  applyChatThinking(req,eff,family,body.model)
  if(Array.isArray(body.tools)&&body.tools.length) {
    const fnTools=body.tools.filter(t=>t?.name).map(t=>({
      type:'function',
      function:{name:t.name,description:t.description||'',parameters:t.input_schema||{type:'object',properties:{}}}
    }))
    if(fnTools.length) req.tools=fnTools
  }
  return req
}

// 5. Anthropic Messages (from Claude Code CLI) -> OpenAI Responses
function anthropicToResponsesRequest(body) {
  const sysText=typeof body.system==='string'?body.system
    :Array.isArray(body.system)?body.system.filter(b=>b?.type==='text'&&b.text).map(b=>b.text).join('\n\n'):''
  const input=[]
  for(const m of (Array.isArray(body.messages)?body.messages:[])) {
    if(!m||typeof m!=='object') continue
    if(typeof m.content==='string') {
      if(m.content) input.push({role:m.role==='assistant'?'assistant':'user',content:m.content})
      continue
    }
    if(!Array.isArray(m.content)) continue
    if(m.role==='assistant') {
      const parts=[]
      for(const b of m.content) {
        if(!b) continue
        if(b.type==='text'&&b.text) parts.push({type:'output_text',text:b.text})
        else if(b.type==='tool_use') {
          if(parts.length) {input.push({role:'assistant',content:[...parts]});parts.length=0}
          input.push({type:'function_call',call_id:b.id||('call_'+randomUUID().slice(0,8)),name:b.name||'',arguments:JSON.stringify(b.input||{})})
        }
      }
      if(parts.length) input.push({role:'assistant',content:parts})
    } else {
      const parts=[]
      for(const b of m.content) {
        if(!b) continue
        if(b.type==='tool_result') {
          if(parts.length) {input.push({role:'user',content:[...parts]});parts.length=0}
          const out=typeof b.content==='string'?b.content
            :Array.isArray(b.content)?b.content.filter(x=>x?.type==='text').map(x=>x.text).join('\n'):JSON.stringify(b.content??'')
          input.push({type:'function_call_output',call_id:b.tool_use_id||'',output:out})
        } else if(b.type==='text'&&b.text) {
          parts.push({type:'input_text',text:b.text})
        } else if(b.type==='image'&&b.source?.type==='base64'&&b.source.data) {
          parts.push({type:'input_image',image_url:'data:'+(b.source.media_type||'image/png')+';base64,'+b.source.data})
        }
      }
      if(parts.length) input.push({role:'user',content:parts})
    }
  }
  const req={
    model:body.model,
    ...(sysText.trim()?{instructions:sysText}:{}),
    input,
    stream:body.stream!==false
  }
  if(Number.isFinite(body.max_tokens)&&body.max_tokens>0) req.max_output_tokens=Math.min(32768,body.max_tokens)
  if(body.thinking&&body.thinking.type!=='disabled') {
    const eff=String(body.output_config?.effort||'low').toLowerCase()
    req.reasoning={effort:/^(low|medium|high)$/.test(eff)?eff:'medium',summary:'auto'}
  }
  if(Array.isArray(body.tools)&&body.tools.length) {
    const fnTools=body.tools.filter(t=>t?.name).map(t=>({
      type:'function',name:t.name,description:t.description||'',parameters:t.input_schema||{type:'object',properties:{}}
    }))
    if(fnTools.length) req.tools=fnTools
  }
  return req
}

// ---- Resilient Upstream Fetch with Automatic 400/401 Self-Healing ----

const TRANSIENT_HTTP_STATUSES=new Set([429,500,502,503,504,529])
// Track upstream (base + key) pairs that have already returned at least one HTTP 2xx in this process:
// invalid new keys still fail fast on 401 with zero retries, while mid-session transient 401 blips from
// overloaded third-party relays self-heal cleanly with a short backoff retry!
const verifiedUpstreamKeys=new Set()
const preferredAnthropicAuth=new Map()
function upstreamAuthSig(upstream) {
  const base=String(upstream?.base||'').trim()
  const key=String(upstream?.key||'').trim()
  if(!base||!key) return ''
  return createHash('sha256').update(base+'\0'+key).digest('hex').slice(0,24)
}

function sleepAbortable(ms,signal) {
  if(!ms||ms<=0) return Promise.resolve()
  return new Promise((resolve,reject)=>{
    if(signal?.aborted) return reject(signal.reason||Error('Aborted'))
    const onAbort=()=>{clearTimeout(t);reject(signal.reason||Error('Aborted'))}
    const t=setTimeout(()=>{signal?.removeEventListener?.('abort',onAbort);resolve()},ms)
    signal?.addEventListener?.('abort',onAbort,{once:true})
  })
}

function parseRetryAfterMs(res,fallbackMs) {
  const raw=res?.headers?.get?.('retry-after')
  if(!raw) return fallbackMs
  const sec=Number(raw)
  if(Number.isFinite(sec)&&sec>=0) return Math.min(12000,Math.max(300,Math.round(sec*1000)))
  const at=Date.parse(raw)
  if(Number.isFinite(at)) return Math.min(12000,Math.max(300,at-Date.now()))
  return fallbackMs
}

async function fetchWithRelayFallback({endpoint,headers,payload,wireFormat,upstream,signal,sendFetch=fetch,retryBaseMs=1500,maxRetries=4,headerTimeoutMs=45000}) {
  let activeHeaders={...headers}
  if(!Object.keys(activeHeaders).some(k=>k.toLowerCase()==='user-agent')) {
    activeHeaders['User-Agent']='ForkLearn/1.0'
  }
  let activePayload={...payload}
  const authSig=upstreamAuthSig(upstream)
  const isKnownValidKey=!!(authSig&&verifiedUpstreamKeys.has(authSig))
  if(wireFormat==='anthropic'&&!isOfficialAnthropicBase(upstream?.base)&&authSig&&preferredAnthropicAuth.get(authSig)==='bearer'&&activeHeaders['x-api-key']&&!activeHeaders.Authorization) {
    activeHeaders={...activeHeaders,Authorization:'Bearer '+upstream.key}
    delete activeHeaders['x-api-key']
  }
  const attemptOnce=async()=>{
    if(!(headerTimeoutMs>0)) return sendFetch(endpoint,{method:'POST',headers:activeHeaders,body:JSON.stringify(activePayload),signal})
    const hdrCtl=new AbortController()
    const onParentAbort=()=>hdrCtl.abort(signal.reason||Error('Aborted'))
    if(signal?.aborted) onParentAbort()
    else signal?.addEventListener?.('abort',onParentAbort,{once:true})
    let timedOut=false
    const hdrTimer=setTimeout(()=>{timedOut=true;hdrCtl.abort(Object.assign(Error('Upstream response header timeout'),{code:'ETIMEDOUT'}))},headerTimeoutMs)
    try {
      return await sendFetch(endpoint,{method:'POST',headers:activeHeaders,body:JSON.stringify(activePayload),signal:hdrCtl.signal})
    } catch(err) {
      signal?.removeEventListener?.('abort',onParentAbort)
      if(timedOut&&!signal?.aborted) throw Object.assign(Error('Upstream response header timeout'),{code:'ETIMEDOUT'})
      throw err
    } finally {
      clearTimeout(hdrTimer)
    }
  }
  const attempt=async()=>{
    let lastErr=null
    let transient401Retries=0
    for(let tries=0;tries<=maxRetries;tries++) {
      try {
        const res=await attemptOnce()
        if(res.ok&&authSig) verifiedUpstreamKeys.add(authSig)
        const isTransient401=res.status===401&&isKnownValidKey&&transient401Retries<3
        if((!TRANSIENT_HTTP_STATUSES.has(res.status)&&!isTransient401)||tries===maxRetries||signal?.aborted) return res
        if(isTransient401) transient401Retries++
        try { await res.body?.cancel?.() } catch {}
        const baseDelay=retryBaseMs*Math.pow(1.9,tries)
        const jitter=retryBaseMs>50?Math.round(Math.random()*Math.min(700,baseDelay*0.3)):0
        const min401Floor=(isTransient401&&retryBaseMs>=100)?1200:0
        const waitMs=Math.min(12000,Math.max(min401Floor,parseRetryAfterMs(res,Math.round(baseDelay+jitter))))
        await sleepAbortable(waitMs,signal)
      } catch(err) {
        lastErr=err
        const netCode=String(err?.cause?.code||err?.code||'').toUpperCase()
        const isHardNet=/^(?:ENOTFOUND|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|UND_ERR_CONNECT_TIMEOUT|ERR_TLS_CERT_ALTNAME_INVALID)$/.test(netCode)
        const netMaxRetries=isHardNet?Math.min(1,maxRetries):maxRetries
        if(signal?.aborted||tries>=netMaxRetries) {
          if(isHardNet) {
            const nice=Error(`上游接口无法连接（${netCode}），请检查网络、代理设置或 API Base URL`)
            nice.cause=err
            throw nice
          }
          throw err
        }
        const baseDelay=isHardNet?Math.min(1000,retryBaseMs):retryBaseMs*Math.pow(1.9,tries)
        const waitMs=Math.min(10000,Math.round(baseDelay+(retryBaseMs>50?Math.random()*500:0)))
        await sleepAbortable(waitMs,signal)
      }
    }
    throw lastErr||Error('Bridge upstream retry exhausted')
  }

  let upRes=await attempt()
  // 1. Auth fallback for custom Anthropic relays that expect Bearer instead of x-api-key (or vice-versa)
  if((upRes.status===401||upRes.status===403)&&wireFormat==='anthropic'&&!isOfficialAnthropicBase(upstream?.base)) {
    const err1=await upRes.text().catch(()=>'')
    if(activeHeaders['x-api-key']&&!activeHeaders.Authorization) {
      activeHeaders={...activeHeaders,Authorization:'Bearer '+upstream.key}
      delete activeHeaders['x-api-key']
      const retry=await attempt()
      if(retry.ok&&authSig) preferredAnthropicAuth.set(authSig,'bearer')
      if(retry.ok||retry.status!==401&&retry.status!==403) upRes=retry
      else {
        const err2=await retry.text().catch(()=>'')
        return {res:new Response(err1||err2,{status:retry.status,headers:{'Content-Type':'application/json'}})}
      }
    } else {
      return {res:new Response(err1,{status:upRes.status,headers:{'Content-Type':'application/json'}})}
    }
  }

  // 2. Parameter sanitization fallback on HTTP 400/422 (strips unsupported thinking/reasoning/stream_options/SDK fields)
  if(upRes.status===400||upRes.status===422) {
    const errText=await upRes.text().catch(()=>'')
    if(isVisionRejectError(upRes.status,errText)) {
      return {res:new Response(JSON.stringify({error:{message:'当前模型或中转站不支持多模态看图，请在「设置 → API Key」更换支持视觉的模型'}}),{status:400,headers:{'Content-Type':'application/json'}})}
    }
    const stripped={...activePayload}
    let changed=false
    for(const k of ['thinking','enable_thinking','reasoning_effort','reasoning','stream_options','context_management','output_config','metadata','include','store','prompt_cache_key','service_tier','enable_search','plugins']) {
      if(k in stripped) {delete stripped[k];changed=true}
    }
    if(Array.isArray(stripped.tools)) {
      const filteredTools=stripped.tools.filter(t=>!(t&&(t.type==='web_search'||t.type==='web_search_preview'||t.type==='web_search_20250305'||t.name==='web_search')))
      if(filteredTools.length!==stripped.tools.length) {
        if(filteredTools.length) stripped.tools=filteredTools
        else delete stripped.tools
        changed=true
      }
    }
    if(/max_completion_tokens/i.test(errText)&&'max_tokens' in stripped) {
      stripped.max_completion_tokens=stripped.max_tokens
      delete stripped.max_tokens
      changed=true
    }
    if(changed) {
      activePayload=stripped
      const retry=await attempt()
      if(retry.ok) return {res:retry,retriedClean:true}
      const err2=await retry.text().catch(()=>'')
      return {res:new Response(err2||errText,{status:retry.status,headers:{'Content-Type':'application/json'}})}
    }
    return {res:new Response(errText,{status:upRes.status,headers:{'Content-Type':'application/json'}})}
  }

  return {res:upRes}
}

// ---- SSE Emitters ----

function createResponsesEmitter(res,model) {
  const respId='resp_'+randomUUID().replace(/-/g,'').slice(0,24)
  const rsId='rs_'+randomUUID().replace(/-/g,'').slice(0,24)
  const msgId='msg_'+randomUUID().replace(/-/g,'').slice(0,24)
  let started=false, rsOpen=false, rsDone=false, rsOutputIdx=-1, msgOpen=false, msgDone=false, msgOutputIdx=-1, nextOutputIdx=0
  let fullReasoning='', fullText=''
  const outputItems=[]
  const toolSlots=new Map()
  const usage={input_tokens:0,output_tokens:0,cached_tokens:0}

  const send=(type,payload)=>{
    if(res.destroyed||res.writableEnded) return
    res.write('event: '+type+'\ndata: '+JSON.stringify({type,...payload})+'\n\n')
  }
  const start=()=>{
    if(started) return
    started=true
    res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache','Connection':'keep-alive'})
    res.flushHeaders?.()
    send('response.created',{response:{id:respId,object:'response',created_at:Math.floor(Date.now()/1000),status:'in_progress',model,output:[]}})
  }
  const ensureReasoning=()=>{
    start()
    if(rsOpen) return
    rsOpen=true
    rsOutputIdx=nextOutputIdx++
    send('response.output_item.added',{output_index:rsOutputIdx,item:{id:rsId,type:'reasoning',summary:[],status:'in_progress'}})
    send('response.reasoning_summary_part.added',{item_id:rsId,output_index:rsOutputIdx,summary_index:0,part:{type:'summary_text',text:''}})
  }
  const closeReasoning=()=>{
    if(!rsOpen||rsDone) return
    rsDone=true
    const part={type:'summary_text',text:fullReasoning}
    const item={id:rsId,type:'reasoning',summary:[part],status:'completed'}
    send('response.reasoning_summary_text.done',{item_id:rsId,output_index:rsOutputIdx,summary_index:0,text:fullReasoning})
    send('response.reasoning_summary_part.done',{item_id:rsId,output_index:rsOutputIdx,summary_index:0,part})
    send('response.output_item.done',{output_index:rsOutputIdx,item})
    outputItems.push(item)
  }
  const ensureMessage=()=>{
    start()
    closeReasoning()
    if(msgOpen) return
    msgOpen=true
    msgOutputIdx=nextOutputIdx++
    send('response.output_item.added',{output_index:msgOutputIdx,item:{id:msgId,type:'message',role:'assistant',status:'in_progress',content:[]}})
    send('response.content_part.added',{item_id:msgId,output_index:msgOutputIdx,content_index:0,part:{type:'output_text',text:'',annotations:[]}})
  }
  const textDelta=delta=>{
    if(!delta) return
    ensureMessage()
    fullText+=delta
    send('response.output_text.delta',{item_id:msgId,output_index:msgOutputIdx,content_index:0,delta})
  }
  const reasoningDelta=delta=>{
    if(!delta) return
    ensureReasoning()
    fullReasoning+=delta
    send('response.reasoning_summary_text.delta',{item_id:rsId,output_index:rsOutputIdx,summary_index:0,delta})
  }
  const closeMessage=()=>{
    if(!msgOpen||msgDone) return
    msgDone=true
    const part={type:'output_text',text:fullText,annotations:[]}
    const item={id:msgId,type:'message',role:'assistant',status:'completed',content:[part]}
    send('response.output_text.done',{item_id:msgId,output_index:msgOutputIdx,content_index:0,text:fullText})
    send('response.content_part.done',{item_id:msgId,output_index:msgOutputIdx,content_index:0,part})
    send('response.output_item.done',{output_index:msgOutputIdx,item})
    outputItems.push(item)
  }
  const toolDelta=(slotKey,{id,name,argsDelta})=>{
    start()
    closeReasoning()
    closeMessage()
    let slot=toolSlots.get(slotKey)
    if(!slot) {
      const idx=nextOutputIdx++
      const itemId='fc_'+randomUUID().replace(/-/g,'').slice(0,20)
      const callId=id||('call_'+randomUUID().replace(/-/g,'').slice(0,16))
      slot={outputIndex:idx,itemId,callId,name:name||'',arguments:''}
      toolSlots.set(slotKey,slot)
      send('response.output_item.added',{output_index:idx,item:{id:itemId,type:'function_call',call_id:callId,name:slot.name,arguments:'',status:'in_progress'}})
    } else {
      if(id&&!slot.callId) slot.callId=id
      if(name&&!slot.name) slot.name=name
    }
    if(argsDelta) {
      slot.arguments+=argsDelta
      send('response.function_call_arguments.delta',{item_id:slot.itemId,output_index:slot.outputIndex,delta:argsDelta})
    }
  }
  const setUsage=({input,output,cached})=>{
    if(Number.isFinite(input)&&input>=0) usage.input_tokens=input
    if(Number.isFinite(output)&&output>=0) usage.output_tokens=output
    if(Number.isFinite(cached)&&cached>=0) usage.cached_tokens=cached
  }
  const finish=()=>{
    start()
    closeReasoning()
    closeMessage()
    for(const slot of toolSlots.values()) {
      const item={id:slot.itemId,type:'function_call',call_id:slot.callId,name:slot.name,arguments:slot.arguments,status:'completed'}
      send('response.function_call_arguments.done',{item_id:slot.itemId,output_index:slot.outputIndex,arguments:slot.arguments})
      send('response.output_item.done',{output_index:slot.outputIndex,item})
      outputItems.push(item)
    }
    send('response.completed',{
      response:{
        id:respId,object:'response',created_at:Math.floor(Date.now()/1000),status:'completed',model,output:outputItems,
        usage:{
          input_tokens:usage.input_tokens,
          output_tokens:usage.output_tokens,
          total_tokens:usage.input_tokens+usage.output_tokens,
          input_tokens_details:{cached_tokens:usage.cached_tokens}
        }
      }
    })
    if(!res.destroyed&&!res.writableEnded) res.end()
  }
  return {start,textDelta,reasoningDelta,toolDelta,setUsage,finish,getUsage:()=>({...usage})}
}

function createAnthropicEmitter(res,model) {
  const msgId='msg_'+randomUUID().replace(/-/g,'').slice(0,24)
  let started=false, curType=null, curIndex=-1, nextIndex=0
  const toolSlots=new Map()
  const usage={input_tokens:0,output_tokens:0,cached_tokens:0}

  const send=(type,payload)=>{
    if(res.destroyed||res.writableEnded) return
    res.write('event: '+type+'\ndata: '+JSON.stringify({type,...payload})+'\n\n')
  }
  const start=()=>{
    if(started) return
    started=true
    res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache','Connection':'keep-alive'})
    res.flushHeaders?.()
    send('message_start',{message:{id:msgId,type:'message',role:'assistant',content:[],model,stop_reason:null,stop_sequence:null,usage:{input_tokens:usage.input_tokens,cache_read_input_tokens:usage.cached_tokens,output_tokens:0}}})
  }
  const closeCurrent=()=>{
    if(curType!==null) {
      send('content_block_stop',{index:curIndex})
      curType=null;curIndex=-1
    }
  }
  const reasoningDelta=delta=>{
    if(!delta) return
    start()
    if(curType!=='thinking') {
      closeCurrent()
      curType='thinking';curIndex=nextIndex++
      send('content_block_start',{index:curIndex,content_block:{type:'thinking',thinking:''}})
    }
    send('content_block_delta',{index:curIndex,delta:{type:'thinking_delta',thinking:delta}})
  }
  const textDelta=delta=>{
    if(!delta) return
    start()
    if(curType!=='text') {
      closeCurrent()
      curType='text';curIndex=nextIndex++
      send('content_block_start',{index:curIndex,content_block:{type:'text',text:''}})
    }
    send('content_block_delta',{index:curIndex,delta:{type:'text_delta',text:delta}})
  }
  const toolDelta=(slotKey,{id,name,argsDelta})=>{
    start()
    let slot=toolSlots.get(slotKey)
    if(!slot) {
      closeCurrent()
      const idx=nextIndex++
      const callId=id||('toolu_'+randomUUID().replace(/-/g,'').slice(0,18))
      slot={index:idx,id:callId,name:name||''}
      toolSlots.set(slotKey,slot)
      curType='tool_use';curIndex=idx
      send('content_block_start',{index:idx,content_block:{type:'tool_use',id:slot.id,name:slot.name,input:{}}})
    } else if(curIndex!==slot.index) {
      closeCurrent()
      curType='tool_use';curIndex=slot.index
    }
    if(argsDelta) send('content_block_delta',{index:slot.index,delta:{type:'input_json_delta',partial_json:argsDelta}})
  }
  const setUsage=({input,output,cached})=>{
    if(Number.isFinite(input)&&input>=0) usage.input_tokens=input
    if(Number.isFinite(output)&&output>=0) usage.output_tokens=output
    if(Number.isFinite(cached)&&cached>=0) usage.cached_tokens=cached
  }
  const finish=()=>{
    start()
    closeCurrent()
    const stopReason=toolSlots.size?'tool_use':'end_turn'
    send('message_delta',{delta:{stop_reason:stopReason,stop_sequence:null},usage:{input_tokens:usage.input_tokens,cache_read_input_tokens:usage.cached_tokens,output_tokens:usage.output_tokens}})
    send('message_stop',{})
    if(!res.destroyed&&!res.writableEnded) res.end()
  }
  return {start,textDelta,reasoningDelta,toolDelta,setUsage,finish,getUsage:()=>({...usage})}
}

// ---- Shared Upstream Stream Consumers ----

async function readChunkWithTimeout(reader,idleMs) {
  if(!(idleMs>0)) return reader.read()
  let timer
  const timeoutP=new Promise((_,reject)=>{
    timer=setTimeout(()=>reject(Object.assign(Error('Upstream SSE stream idle timeout'),{code:'ETIMEDOUT',sseIdleTimeout:true})),idleMs)
  })
  try {
    return await Promise.race([reader.read(),timeoutP])
  } finally {
    clearTimeout(timer)
  }
}

async function consumeChatUpstream(upRes,emitter,{idleTimeoutMs=0,onIdleTimeout=null}={}) {
  const ct=String(upRes.headers.get('content-type')||'').toLowerCase()
  let lastProgressAt=Date.now()
  const splitter=createInlineThinkSplitter(d=>{lastProgressAt=Date.now();emitter.reasoningDelta(d)},d=>{lastProgressAt=Date.now();emitter.textDelta(d)})
  if(!ct.includes('text/event-stream')&&upRes.body) {
    const data=await upRes.json().catch(()=>null)
    const m=data?.choices?.[0]?.message||{}
    const rText=m.reasoning_content||m.reasoning||m.reasoning_text
    if(typeof rText==='string'&&rText) emitter.reasoningDelta(rText)
    if(typeof m.content==='string'&&m.content) splitter.push(m.content)
    splitter.flush()
    for(const [idx,tc] of (m.tool_calls||[]).entries()) {
      emitter.toolDelta(String(idx),{id:tc.id,name:tc.function?.name,argsDelta:tc.function?.arguments||''})
    }
    if(data?.usage) emitter.setUsage({
      input:data.usage.prompt_tokens||0,
      output:data.usage.completion_tokens||0,
      cached:data.usage.prompt_tokens_details?.cached_tokens||data.usage.prompt_cache_hit_tokens||data.usage.cache_read_input_tokens||0
    })
    return
  }
  const reader=upRes.body.pipeThrough(new TextDecoderStream()).getReader()
  let buf=''
  try {
    for(;;) {
      const remMs=idleTimeoutMs>0?Math.max(1,idleTimeoutMs-(Date.now()-lastProgressAt)):0
      const {value,done}=await readChunkWithTimeout(reader,remMs)
      if(done) break
      buf+=value
      let nl
      while((nl=buf.indexOf('\n'))>=0) {
        const line=buf.slice(0,nl).trim()
        buf=buf.slice(nl+1)
        if(!line.startsWith('data:')) continue
        const dataStr=line.slice(5).trim()
        if(!dataStr||dataStr==='[DONE]') continue
        let ev
        try {ev=JSON.parse(dataStr)} catch {continue}
        const d=ev.choices?.[0]?.delta
        if(d) {
          const rDelta=d.reasoning_content||d.reasoning||d.reasoning_text
          if(typeof rDelta==='string'&&rDelta) {lastProgressAt=Date.now();emitter.reasoningDelta(rDelta)}
          if(typeof d.content==='string'&&d.content) {lastProgressAt=Date.now();splitter.push(d.content)}
          if(Array.isArray(d.tool_calls)) {
            for(const tc of d.tool_calls) {
              lastProgressAt=Date.now()
              emitter.toolDelta('c'+(tc.index??0),{id:tc.id,name:tc.function?.name,argsDelta:tc.function?.arguments||''})
            }
          }
        }
        if(ev.usage) {
          emitter.setUsage({
            input:ev.usage.prompt_tokens||0,
            output:ev.usage.completion_tokens||0,
            cached:ev.usage.prompt_tokens_details?.cached_tokens||ev.usage.prompt_cache_hit_tokens||ev.usage.cache_read_input_tokens||0
          })
        }
        if(emitter.shouldStop?.()) { reader.cancel().catch(()=>{}); break }
      }
      if(emitter.shouldStop?.()) break
      if(idleTimeoutMs>0&&Date.now()-lastProgressAt>=idleTimeoutMs) {
        throw Object.assign(Error('Upstream SSE stream idle timeout'),{code:'ETIMEDOUT',sseIdleTimeout:true})
      }
    }
  } catch(err) {
    if(err?.sseIdleTimeout) { reader.cancel().catch(()=>{}); onIdleTimeout?.() }
  }
  splitter.flush()
}

async function consumeAnthropicUpstream(upRes,emitter,{idleTimeoutMs=0,onIdleTimeout=null}={}) {
  const ct=String(upRes.headers.get('content-type')||'').toLowerCase()
  if(!ct.includes('text/event-stream')&&upRes.body) {
    const data=await upRes.json().catch(()=>null)
    for(const blk of (data?.content||[])) {
      if(blk.type==='thinking'&&blk.thinking) emitter.reasoningDelta(blk.thinking)
      else if(blk.type==='text'&&blk.text) emitter.textDelta(blk.text)
      else if(blk.type==='tool_use') emitter.toolDelta(blk.id,{id:blk.id,name:blk.name,argsDelta:JSON.stringify(blk.input||{})})
    }
    if(data?.usage) emitter.setUsage({input:data.usage.input_tokens||0,output:data.usage.output_tokens||0,cached:data.usage.cache_read_input_tokens||0})
    return
  }
  const reader=upRes.body.pipeThrough(new TextDecoderStream()).getReader()
  let buf='', lastProgressAt=Date.now()
  try {
    for(;;) {
      const remMs=idleTimeoutMs>0?Math.max(1,idleTimeoutMs-(Date.now()-lastProgressAt)):0
      const {value,done}=await readChunkWithTimeout(reader,remMs)
      if(done) break
      buf+=value
      let nl
      while((nl=buf.indexOf('\n'))>=0) {
        const line=buf.slice(0,nl).trim()
        buf=buf.slice(nl+1)
        if(!line.startsWith('data:')) continue
        const dataStr=line.slice(5).trim()
        if(!dataStr||dataStr==='[DONE]') continue
        let ev
        try {ev=JSON.parse(dataStr)} catch {continue}
        if(ev.type==='message_start'&&ev.message?.usage) {
          const u=ev.message.usage
          emitter.setUsage({input:u.input_tokens||0,output:u.output_tokens||0,cached:u.cache_read_input_tokens||0})
        } else if(ev.type==='content_block_start') {
          if(ev.content_block?.type==='tool_use') {lastProgressAt=Date.now();emitter.toolDelta('a'+ev.index,{id:ev.content_block.id,name:ev.content_block.name,argsDelta:''})}
        } else if(ev.type==='content_block_delta') {
          const d=ev.delta||{}
          if(d.type==='thinking_delta'&&d.thinking) {lastProgressAt=Date.now();emitter.reasoningDelta(d.thinking)}
          else if(d.type==='text_delta'&&d.text) {lastProgressAt=Date.now();emitter.textDelta(d.text)}
          else if(d.type==='input_json_delta'&&d.partial_json) {lastProgressAt=Date.now();emitter.toolDelta('a'+ev.index,{argsDelta:d.partial_json})}
        } else if(ev.type==='message_delta'&&ev.usage) {
          const curU=emitter.getUsage()
          emitter.setUsage({input:curU.input_tokens,output:ev.usage.output_tokens||curU.output_tokens,cached:curU.cached_tokens})
        }
        if(emitter.shouldStop?.()) { reader.cancel().catch(()=>{}); break }
      }
      if(emitter.shouldStop?.()) break
      if(idleTimeoutMs>0&&Date.now()-lastProgressAt>=idleTimeoutMs) {
        throw Object.assign(Error('Upstream SSE stream idle timeout'),{code:'ETIMEDOUT',sseIdleTimeout:true})
      }
    }
  } catch(err) {
    if(err?.sseIdleTimeout) { reader.cancel().catch(()=>{}); onIdleTimeout?.() }
  }
}

async function consumeResponsesUpstream(upRes,emitter,{idleTimeoutMs=0,onIdleTimeout=null}={}) {
  const ct=String(upRes.headers.get('content-type')||'').toLowerCase()
  if(!ct.includes('text/event-stream')&&upRes.body) {
    const data=await upRes.json().catch(()=>null)
    for(const item of (data?.output||[])) {
      if(item.type==='reasoning') {
        for(const s of (item.summary||[])) if(s?.text) emitter.reasoningDelta(s.text)
      } else if(item.type==='message') {
        for(const p of (item.content||[])) if(p?.text) emitter.textDelta(p.text)
      } else if(item.type==='function_call') {
        emitter.toolDelta(item.call_id||item.id,{id:item.call_id||item.id,name:item.name,argsDelta:typeof item.arguments==='string'?item.arguments:JSON.stringify(item.arguments||{})})
      }
    }
    if(data?.usage) emitter.setUsage({input:data.usage.input_tokens||0,output:data.usage.output_tokens||0,cached:data.usage.input_tokens_details?.cached_tokens||0})
    return
  }
  const reader=upRes.body.pipeThrough(new TextDecoderStream()).getReader()
  let buf='', lastProgressAt=Date.now()
  try {
    for(;;) {
      const remMs=idleTimeoutMs>0?Math.max(1,idleTimeoutMs-(Date.now()-lastProgressAt)):0
      const {value,done}=await readChunkWithTimeout(reader,remMs)
      if(done) break
      buf+=value
      let nl
      while((nl=buf.indexOf('\n'))>=0) {
        const line=buf.slice(0,nl).trim()
        buf=buf.slice(nl+1)
        if(!line.startsWith('data:')) continue
        const dataStr=line.slice(5).trim()
        if(!dataStr||dataStr==='[DONE]') continue
        let ev
        try {ev=JSON.parse(dataStr)} catch {continue}
        if((ev.type==='response.reasoning_summary_text.delta'||ev.type==='response.reasoning_text.delta')&&ev.delta) {lastProgressAt=Date.now();emitter.reasoningDelta(ev.delta)}
        else if(ev.type==='response.output_text.delta'&&ev.delta) {lastProgressAt=Date.now();emitter.textDelta(ev.delta)}
        else if(ev.type==='response.output_item.added'&&ev.item?.type==='function_call') {
          lastProgressAt=Date.now()
          emitter.toolDelta(ev.item.id||('r'+ev.output_index),{id:ev.item.call_id||ev.item.id,name:ev.item.name,argsDelta:''})
        } else if(ev.type==='response.function_call_arguments.delta'&&ev.delta) {
          lastProgressAt=Date.now()
          emitter.toolDelta(ev.item_id||('r'+ev.output_index),{argsDelta:ev.delta})
        } else if(ev.type==='response.completed'&&ev.response?.usage) {
          const u=ev.response.usage
          emitter.setUsage({input:u.input_tokens||0,output:u.output_tokens||0,cached:u.input_tokens_details?.cached_tokens||0})
        }
        if(emitter.shouldStop?.()) { reader.cancel().catch(()=>{}); break }
      }
      if(emitter.shouldStop?.()) break
      if(idleTimeoutMs>0&&Date.now()-lastProgressAt>=idleTimeoutMs) {
        throw Object.assign(Error('Upstream SSE stream idle timeout'),{code:'ETIMEDOUT',sseIdleTimeout:true})
      }
    }
  } catch(err) {
    if(err?.sseIdleTimeout) { reader.cancel().catch(()=>{}); onIdleTimeout?.() }
  }
}

// ---- HTTP Handlers ----

// Handler 1: Codex CLI -> /internal/codex-bridge(/no-tools)?/responses -> (Chat | Anthropic | Responses relay w/ auto-fallback)
async function handleCodexBridge(req,res,{upstream,rawBody,sendFetch=fetch,trace=()=>{},lowThinkCharCap=0,retryBaseMs=1500,headerTimeoutMs=45000,streamIdleTimeoutMs=undefined,noTools=false}) {
  let body
  try {body=JSON.parse(rawBody||'{}')} catch {
    res.writeHead(400,{'Content-Type':'application/json'})
    return res.end(JSON.stringify({error:{message:'Invalid JSON body'}}))
  }
  let wireFormat=upstream.wireFormat==='anthropic'?'anthropic':upstream.wireFormat==='responses'?'responses':'chat'
  const model=body.model||upstream.models?.[0]||(wireFormat==='anthropic'?'claude-sonnet-4-5':wireFormat==='responses'?'gpt-4o':'deepseek-chat')
  const eff=String(body.reasoning?.effort||'').toLowerCase()
  const controller=new AbortController()
  res.on('close',()=>{if(!res.writableEnded) controller.abort()})

  const buildCall=(wf,stripThinking=false)=>{
    const endpoint=wf==='anthropic'?normalizeAnthropicEndpoint(upstream.base)
      :wf==='responses'?normalizeResponsesEndpoint(upstream.base)
      :normalizeChatEndpoint(upstream.base)
    const cleanBody=noTools?{...body,tools:undefined,tool_choice:undefined}:body
    const callBody=stripThinking?{...cleanBody,model,reasoning:{effort:'off'}}:{...cleanBody,model}
    const payload=wf==='anthropic'?responsesToAnthropicRequest(callBody,upstream)
      :wf==='responses'?{...callBody,stream:true}
      :responsesToChatRequest(callBody,upstream)
    if(noTools) {
      delete payload.tools
      delete payload.tool_choice
    }
    if(stripThinking) {
      delete payload.thinking
      delete payload.enable_thinking
      delete payload.reasoning_effort
      delete payload.reasoning
      if(Array.isArray(payload.messages)&&(wf!=='anthropic'||!isOfficialAnthropicBase(upstream?.base))) {
        appendDirectOutputTail(payload.messages,wf==='anthropic')
      }
    }
    const headers=wf==='anthropic'
      ?{'Content-Type':'application/json','x-api-key':upstream.key,'anthropic-version':'2023-06-01'}
      :{'Content-Type':'application/json','Authorization':'Bearer '+upstream.key}
    return {endpoint,payload,headers}
  }

  let firstCall=buildCall(wireFormat)
  const attemptCtl=new AbortController()
  const onParentAbort=()=>attemptCtl.abort()
  controller.signal.addEventListener('abort',onParentAbort,{once:true})
  let upRes
  try {
    upRes=(await fetchWithRelayFallback({...firstCall,wireFormat,upstream,signal:attemptCtl.signal,sendFetch,retryBaseMs,headerTimeoutMs})).res
    // Auto-fallback: if a relay configured as Responses returns 404/405/501, seamlessly translate to /chat/completions!
    if(wireFormat==='responses'&&(upRes.status===404||upRes.status===405||upRes.status===501)) {
      wireFormat='chat'
      firstCall=buildCall('chat')
      upRes=(await fetchWithRelayFallback({...firstCall,wireFormat:'chat',upstream,signal:attemptCtl.signal,sendFetch,retryBaseMs,headerTimeoutMs})).res
    }
  } catch(err) {
    res.writeHead(502,{'Content-Type':'application/json'})
    return res.end(JSON.stringify({error:{message:'Bridge upstream failed: '+(err?.message||'network error')}}))
  }
  if(!upRes.ok) {
    const errText=await upRes.text().catch(()=>'')
    res.writeHead(upRes.status,{'Content-Type':'application/json'})
    return res.end(errText||JSON.stringify({error:{message:'Upstream HTTP '+upRes.status}}))
  }

  // Direct SSE passthrough for Responses relays (when upstream already speaks Responses)
  if(wireFormat==='responses'&&String(upRes.headers.get('content-type')||'').toLowerCase().includes('text/event-stream')&&upRes.body) {
    res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache','Connection':'keep-alive'})
    res.flushHeaders?.()
    const reader=upRes.body.getReader()
    try {
      for(;;) {
        const {value,done}=await reader.read()
        if(done||controller.signal.aborted) {if(!done) reader.cancel().catch(()=>{}); break}
        if(!res.destroyed&&!res.writableEnded) res.write(value)
      }
    } catch {}
    if(!res.destroyed&&!res.writableEnded) res.end()
    return
  }

  const emitter=createResponsesEmitter(res,model)
  emitter.start()

  // Live Runaway-Thinking Circuit Breaker on third-party relays:
  // If a third-party relay ignores `budget_tokens` (e.g. burning 15k–25k tokens on mechanical blueprints
  // with zero text output), cleanly abort the runaway scratchpad and seamlessly complete once without thinking on the same stream!
  const hasImg=messagesHaveImage(firstCall.payload?.messages)
  const hasThinking=Boolean(firstCall.payload?.thinking||firstCall.payload?.enable_thinking)
  const isThirdPartyRelay=wireFormat==='anthropic'?!isOfficialAnthropicBase(upstream?.base):true
  const isThirdPartyThink=(eff==='low'||eff==='medium'||eff==='high')&&hasThinking&&isThirdPartyRelay
  const breakerCap=eff==='low'
    ?(lowThinkCharCap>0?lowThinkCharCap:(hasImg?5500:9000))
    :(eff==='medium'?(hasImg?18000:24000):40000)
  let thinkChars=0, textChars=0, sawTool=false, breakerTripped=false
  const guardedEmitter={
    ...emitter,
    reasoningDelta(d) {
      emitter.reasoningDelta(d)
      thinkChars+=String(d||'').length
      if(isThirdPartyThink&&!breakerTripped&&textChars===0&&!sawTool&&thinkChars>=breakerCap) {
        breakerTripped=true
        attemptCtl.abort()
      }
    },
    textDelta(d) {
      textChars+=String(d||'').length
      emitter.textDelta(d)
    },
    toolDelta(k,info) {
      sawTool=true
      emitter.toolDelta(k,info)
    },
    shouldStop() { return breakerTripped }
  }

  const effectiveStreamIdleMs=streamIdleTimeoutMs!==undefined?streamIdleTimeoutMs:Math.min(35000,Math.max(25000,headerTimeoutMs||35000))
  let streamStalled=false
  const streamOpts={
    idleTimeoutMs:effectiveStreamIdleMs,
    onIdleTimeout:()=>{
      if(thinkChars===0&&textChars===0&&!sawTool) streamStalled=true
      attemptCtl.abort()
    }
  }
  if(wireFormat==='anthropic') await consumeAnthropicUpstream(upRes,guardedEmitter,streamOpts)
  else if(wireFormat==='responses') await consumeResponsesUpstream(upRes,guardedEmitter,streamOpts)
  else await consumeChatUpstream(upRes,guardedEmitter,streamOpts)

  // Seamless fallback completion when:
  // 1) thinking tripped the breaker, OR
  // 2) upstream returned HTTP 200 SSE headers and then stalled with 0 tokens (black-holed socket or ping-only deadlock), OR
  // 3) upstream dropped a reasoning stream with zero visible text/tool output.
  // Bound fallback retries, header timeout, idle timeout, and total fallback wall-clock budget so a congested relay
  // never causes a 180s+ silent hang staring at "思考中...".
  const needsFallback=breakerTripped||streamStalled||(thinkChars>0&&textChars===0&&!sawTool)
  if(needsFallback&&!controller.signal.aborted&&!res.destroyed&&!res.writableEnded) {
    const fbHeaderTimeoutMs=Math.min(headerTimeoutMs||30000,30000)
    const fbIdleMs=Math.min(effectiveStreamIdleMs,30000)
    const fbDeadline=Date.now()+Math.max(1500,fbHeaderTimeoutMs*2.8)
    const fbThinkCap=eff==='low'?(hasImg?3500:5000):10000
    for(let fbTry=0;fbTry<2&&textChars===0&&!sawTool&&!controller.signal.aborted&&!res.destroyed&&!res.writableEnded;fbTry++) {
      if(fbTry>0&&Date.now()>=fbDeadline) break
      const fbCtl=new AbortController()
      const onFbParentAbort=()=>fbCtl.abort()
      controller.signal.addEventListener('abort',onFbParentAbort,{once:true})
      try {
        if(fbTry>0) await sleepAbortable(Math.min(2000,retryBaseMs),fbCtl.signal)
        const stripThinking=breakerTripped||thinkChars>0
        const fbCall=buildCall(wireFormat,stripThinking)
        const fbRes=(await fetchWithRelayFallback({...fbCall,wireFormat,upstream,signal:fbCtl.signal,sendFetch,maxRetries:2,retryBaseMs,headerTimeoutMs:fbHeaderTimeoutMs})).res
        if(fbRes.ok) {
          let fbThinkChars=0, fbStopped=false
          const fbEmitter={
            ...emitter,
            reasoningDelta(d) {
              emitter.reasoningDelta(d)
              fbThinkChars+=String(d||'').length
              if(isThirdPartyRelay&&!fbStopped&&textChars===0&&!sawTool&&fbThinkChars>=fbThinkCap) {
                fbStopped=true
                fbCtl.abort()
              }
            },
            textDelta(d) { textChars+=String(d||'').length; emitter.textDelta(d) },
            toolDelta(k,info) { sawTool=true; emitter.toolDelta(k,info) },
            shouldStop() { return fbStopped }
          }
          const fbStreamOpts={idleTimeoutMs:fbIdleMs,onIdleTimeout:()=>{fbStopped=true;fbCtl.abort()}}
          if(wireFormat==='anthropic') await consumeAnthropicUpstream(fbRes,fbEmitter,fbStreamOpts)
          else if(wireFormat==='responses') await consumeResponsesUpstream(fbRes,fbEmitter,fbStreamOpts)
          else await consumeChatUpstream(fbRes,fbEmitter,fbStreamOpts)
        }
      } catch {} finally {
        controller.signal.removeEventListener('abort',onFbParentAbort)
      }
    }
  }

  const finalU=emitter.getUsage()
  if(finalU.input_tokens||finalU.output_tokens||breakerTripped) {
    trace('usage',{engine:'codex-bridge',wire:wireFormat,in:finalU.input_tokens,cache_read:finalU.cached_tokens,out:finalU.output_tokens,...(breakerTripped?{thinkBreaker:true}:{})})
  }
  emitter.finish()
}

// Handler 2: Claude Code CLI -> /internal/claude-bridge/v1/messages -> (Anthropic relay | Chat Completions | Responses)
async function handleClaudeBridge(req,res,{upstream,rawBody,sendFetch=fetch,trace=()=>{},retryBaseMs=1500,headerTimeoutMs=45000}) {
  let body
  try {body=JSON.parse(rawBody||'{}')} catch {
    res.writeHead(400,{'Content-Type':'application/json'})
    return res.end(JSON.stringify({error:{message:'Invalid JSON body'}}))
  }
  let wireFormat=upstream.wireFormat==='chat'?'chat':upstream.wireFormat==='responses'?'responses':'anthropic'
  const model=body.model||upstream.models?.[0]||(wireFormat==='chat'?'deepseek-chat':wireFormat==='responses'?'gpt-4o':'claude-sonnet-4-5')
  const controller=new AbortController()
  res.on('close',()=>{if(!res.writableEnded) controller.abort()})

  const buildCall=wf=>{
    const endpoint=wf==='anthropic'?normalizeAnthropicEndpoint(upstream.base)
      :wf==='responses'?normalizeResponsesEndpoint(upstream.base)
      :normalizeChatEndpoint(upstream.base)
    const payload=wf==='anthropic'?sanitizeAnthropicForRelay({...body,model},upstream)
      :wf==='responses'?anthropicToResponsesRequest({...body,model})
      :anthropicToChatRequest({...body,model},upstream)
    const headers=wf==='anthropic'
      ?{'Content-Type':'application/json','x-api-key':upstream.key,'anthropic-version':'2023-06-01'}
      :{'Content-Type':'application/json','Authorization':'Bearer '+upstream.key}
    return {endpoint,payload,headers}
  }

  let upRes
  try {
    const first=buildCall(wireFormat)
    upRes=(await fetchWithRelayFallback({...first,wireFormat,upstream,signal:controller.signal,sendFetch,retryBaseMs,headerTimeoutMs})).res
    if(wireFormat==='responses'&&(upRes.status===404||upRes.status===405||upRes.status===501)) {
      wireFormat='chat'
      const fb=buildCall('chat')
      upRes=(await fetchWithRelayFallback({...fb,wireFormat:'chat',upstream,signal:controller.signal,sendFetch,retryBaseMs,headerTimeoutMs})).res
    }
  } catch(err) {
    res.writeHead(502,{'Content-Type':'application/json'})
    return res.end(JSON.stringify({error:{message:'Bridge upstream failed: '+(err?.message||'network error')}}))
  }
  if(!upRes.ok) {
    const errText=await upRes.text().catch(()=>'')
    res.writeHead(upRes.status,{'Content-Type':'application/json'})
    return res.end(errText||JSON.stringify({error:{message:'Upstream HTTP '+upRes.status}}))
  }

  // Native Anthropic relay streaming passthrough (preserves exact Anthropic SSE blocks & usage)
  if(wireFormat==='anthropic'&&String(upRes.headers.get('content-type')||'').toLowerCase().includes('text/event-stream')&&upRes.body) {
    res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache','Connection':'keep-alive'})
    res.flushHeaders?.()
    const reader=upRes.body.getReader()
    try {
      for(;;) {
        const {value,done}=await reader.read()
        if(done||controller.signal.aborted) {if(!done) reader.cancel().catch(()=>{}); break}
        if(!res.destroyed&&!res.writableEnded) res.write(value)
      }
    } catch {}
    if(!res.destroyed&&!res.writableEnded) res.end()
    return
  }

  // Non-streaming JSON passthrough for Anthropic
  if(wireFormat==='anthropic'&&!String(upRes.headers.get('content-type')||'').toLowerCase().includes('text/event-stream')) {
    const text=await upRes.text().catch(()=>'{}')
    res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'})
    return res.end(text)
  }

  const emitter=createAnthropicEmitter(res,model)
  emitter.start()
  if(wireFormat==='responses') await consumeResponsesUpstream(upRes,emitter)
  else await consumeChatUpstream(upRes,emitter)
  const finalU=emitter.getUsage()
  if(finalU.input_tokens||finalU.output_tokens) {
    trace('usage',{engine:'claude-bridge',wire:wireFormat,in:finalU.input_tokens,cache_read:finalU.cached_tokens,out:finalU.output_tokens})
  }
  emitter.finish()
}

module.exports={
  stripApiSuffix,
  normalizeChatEndpoint,
  normalizeResponsesEndpoint,
  normalizeAnthropicEndpoint,
  detectProviderFamily,
  isOfficialAnthropicBase,
  messagesHaveImage,
  appendDirectOutputTail,
  sleepAbortable,
  fetchWithRelayFallback,
  consumeChatUpstream,
  consumeAnthropicUpstream,
  consumeResponsesUpstream,
  responsesToChatRequest,
  responsesToAnthropicRequest,
  sanitizeAnthropicForRelay,
  anthropicToChatRequest,
  anthropicToResponsesRequest,
  handleCodexBridge,
  handleClaudeBridge
}
