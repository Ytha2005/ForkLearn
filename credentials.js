'use strict'
// API keys for the three platform agents. A key runs the platform's own agent
// (Codex, Claude Code) with tools and approvals, instead of a bare chat call.
// Each agent gets a private home so the user's own sign-in is never touched.
const {keychain,probeVision,isValidModelId}=require('./providers')

const platforms={
  openai:{engine:'codex',label:'OpenAI'},
  anthropic:{engine:'claude',label:'Anthropic 及兼容接口'},
  deepseek:{engine:'dsh',label:'DeepSeek CLI'}
}
// Providers with Anthropic-compatible endpoints that Claude Code can drive,
// plus unified wire formats (chat / responses / anthropic) driven by bundled Codex CLI.
const MAX_SAVED_MODELS=2000
const WIRE_FORMATS=new Set(['responses','chat','anthropic'])
const presets={
  openai:{base:'',models:[],wireFormat:'responses'},
  anthropic:{base:'',models:[],wireFormat:'anthropic'},
  deepseek:{base:'https://api.deepseek.com/anthropic',models:[],wireFormat:'anthropic'},
  moonshot:{base:'https://api.moonshot.cn/anthropic',models:[],wireFormat:'anthropic'},
  zhipu:{base:'https://open.bigmodel.cn/api/anthropic',models:[],wireFormat:'anthropic'},
  siliconflow:{base:'https://api.siliconflow.cn/v1',models:[],wireFormat:'chat'},
  openrouter:{base:'https://openrouter.ai/api/v1',models:[],wireFormat:'chat'},
  dashscope:{base:'https://dashscope.aliyuncs.com/compatible-mode/v1',models:[],wireFormat:'chat'},
  volcengine:{base:'https://ark.cn-beijing.volces.com/api/v3',models:[],wireFormat:'chat'},
  custom:{base:'',models:[]}
}
const engineOf=Object.fromEntries(Object.entries(platforms).map(([p,v])=>[v.engine,p]))

function check(platform,input) {
  if(!platforms[platform]) throw Error('未知服务商')
  const key=typeof input.key==='string'?input.key.trim():''
  if(!key||/[\s]/.test(key)||key.length>400) throw Error('请填写有效的 API Key')
  const out={key}
  const official={openai:'openai',anthropic:'anthropic',deepseek:'deepseek'}[platform]
  const named=platform==='anthropic'?(presets[input.preset]&&input.preset)
    :platform==='deepseek'?(['deepseek','siliconflow','openrouter','custom'].includes(input.preset)&&input.preset)
    :(['openai','deepseek','anthropic','siliconflow','openrouter','custom'].includes(input.preset)&&input.preset)
  {
    const preset=named||official
    const rawWire=typeof input.wireFormat==='string'?input.wireFormat.trim().toLowerCase():''
    const wireFormat=WIRE_FORMATS.has(rawWire)?rawWire:(
      platform==='openai'?(preset==='deepseek'||preset==='siliconflow'||preset==='openrouter'?'chat':preset==='anthropic'?'anthropic':'responses')
      :platform==='anthropic'?'anthropic'
      :'chat'
    )
    const presetDefaultBase=platform==='openai'&&preset==='deepseek'?'https://api.deepseek.com/v1'
      :platform==='deepseek'&&preset==='deepseek'?''
      :(presets[preset]?.base||'')
    const base=(input.base||presetDefaultBase).trim().replace(/\/+$/,'')
    if(preset==='custom'&&!base) throw Error('自定义中转需要填写接口地址')
    if(base) {
      const url=new URL(base)
      if(url.username||url.password||url.search||url.hash||
         !(url.protocol==='https:'||url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)))
        throw Error('地址需使用 HTTPS，只有本机可以使用 HTTP')
      out.base=url.href.replace(/\/+$/,'')
    }
    const models=[...new Set((Array.isArray(input.models)?input.models:String(input.models||'').split(/[\s,，]+/))
      .map(m=>String(m).trim()).filter(Boolean))]
    if(models.some(m=>!isValidModelId(m))) throw Error('模型 ID 无效（不能为空、不能包含空白或控制字符，且不能以 - 开头）')
    if(base&&!models.length) models.push(...(presets[preset]?.models||[]))
    if(platform==='openai'&&preset==='deepseek'&&!models.length) models.push('deepseek-chat')
    if(base&&!models.length) throw Error('请先点「拉取」获取可用模型，或手动填写至少一个模型 ID')
    if(preset!==official||models.length) Object.assign(out,{preset,models:models.slice(0,MAX_SAVED_MODELS)})
    if((platform==='openai'&&wireFormat!=='responses')||(platform==='anthropic'&&wireFormat!=='anthropic')) out.wireFormat=wireFormat
    if(input.visionVerified) out.visionVerified=true
    if(Array.isArray(input.visionModels)&&input.visionModels.length) {
      out.visionModels=[...new Set(input.visionModels.map(m=>String(m).trim()).filter(Boolean))].slice(0,MAX_SAVED_MODELS)
    }
  }
  return out
}

// Asks the provider which models a key can use. Supports Responses, Chat Completions, and Anthropic Messages endpoints.
const listEndpoints={deepseek:'https://api.deepseek.com/models',moonshot:'https://api.moonshot.cn/v1/models',zhipu:'https://open.bigmodel.cn/api/paas/v4/models'}
function stripEndpointTail(raw='') {
  return String(raw||'').trim().replace(/\/+$/,'').replace(/\/(?:chat\/completions|responses|messages|models)$/i,'').replace(/\/+$/,'')
}
function isCloudflareChallenge(res,text='') {
  const cfMit=String(res?.headers?.get?.('cf-mitigated')||'').toLowerCase()
  if(cfMit.includes('challenge')) return true
  const ct=String(res?.headers?.get?.('content-type')||'').toLowerCase()
  if((res?.status===403||res?.status===503)&&ct.includes('text/html')) {
    if(/(?:just a moment|attention required|cf-chl-|challenge-platform|cloudflare)/i.test(text)) return true
  }
  return false
}
function formatDiscoverNetError(err) {
  const code=String(err?.cause?.code||err?.code||'').toUpperCase()
  const name=String(err?.name||'')
  if(name==='TimeoutError'||name==='AbortError'||code==='ETIMEDOUT'||code==='UND_ERR_CONNECT_TIMEOUT') {
    return '连接模型列表接口超时（请检查网络、系统代理或接口地址）'
  }
  if(code) return '连不上模型列表接口（'+code+'，请检查网络、系统代理或接口地址）'
  return '连不上模型列表接口'
}
async function discover(platform,{key,preset,base,wireFormat},send=fetch) {
  const common={accept:'application/json','user-agent':'ForkLearn/1.0'}
  const bearer={...common,authorization:'Bearer '+key}, anthropic={...common,'x-api-key':key,'anthropic-version':'2023-06-01'}
  const tries=[], seenTry=new Set()
  const addTry=(url,headers)=>{
    const k=url+'|'+(headers.authorization?'b':'a')
    if(seenTry.has(k)) return
    seenTry.add(k)
    tries.push([url,headers])
  }
  const effectiveWire=wireFormat||(platform==='anthropic'?'anthropic':platform==='deepseek'?'chat':'responses')
  if(effectiveWire==='anthropic') {
    if(listEndpoints[preset]) addTry(listEndpoints[preset],bearer)
    const root=stripEndpointTail(base||'https://api.anthropic.com')
    const hasVer=/\/v\d+(?:alpha|beta)?$/i.test(root)
    if(hasVer) addTry(root+'/models',anthropic)
    else addTry(root+'/v1/models',anthropic)
    const bare=root.replace(/\/anthropic$/i,'')
    if(bare!==root) {addTry(bare+'/v1/models',bearer);addTry(bare+'/models',bearer)}
    if(!hasVer) addTry(root+'/v1/models',bearer)
    addTry(root+'/models',anthropic)
    addTry(root+'/models',bearer)
  } else {
    const root=stripEndpointTail(base||(preset==='deepseek'||platform==='deepseek'?'https://api.deepseek.com':'https://api.openai.com/v1'))
    if(preset==='deepseek'||platform==='deepseek') addTry(listEndpoints.deepseek,bearer)
    const bare=root.replace(/\/anthropic$/i,'')
    const hasVer=/(?:\/v\d+(?:alpha|beta)?|\/compatible-mode\/v\d+|\/api\/paas\/v\d+|\/api\/v\d+)$/i.test(bare)
    if(hasVer) {
      addTry(bare+'/models',bearer)
    } else if(/\/openai$/i.test(bare)) {
      addTry(bare+'/models',bearer)
      addTry(bare+'/v1/models',bearer)
    } else {
      addTry(bare+'/v1/models',bearer)
      addTry(bare+'/models',bearer)
    }
    addTry(bare+'/v1/models',anthropic)
    addTry(bare+'/models',anthropic)
  }
  let problem
  for(const [url,headers] of tries) {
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
      const arr=Array.isArray(body)?body:(body.data||body.models||[])
      const ids=arr.map(m=>typeof m==='string'?m:m?.id||m?.name)
        .filter(id=>typeof id==='string').map(id=>id.replace(/^models\//,'').trim()).filter(isValidModelId)
      if(ids.length) return [...new Set(ids)].sort()
      problem=problem||'服务商没有返回模型'
    } catch(err) {problem=problem||formatDiscoverNetError(err)}
  }
  throw Error(problem||'没有找到模型列表接口')
}

function credentials(store=null,send=fetch) {
  let saved={}
  try {saved=store?.load()||{}} catch {}
  const keys={}, remembered={}
  for(const p of Object.keys(platforms)) if(saved[p]) {try {keys[p]=check(p,saved[p]);remembered[p]=true} catch {}}
  function persist() {
    if(!store) return
    const keep=Object.fromEntries(Object.entries(keys).filter(([p])=>remembered[p]))
    store.save(Object.keys(keep).length?keep:null)
  }
  return {
    status() {
      return Object.fromEntries(Object.keys(platforms).map(p=>[p,keys[p]?
        {set:true,remembered:!!remembered[p],...(keys[p].visionVerified?{visionVerified:true}:{}),
          ...(keys[p].wireFormat?{wireFormat:keys[p].wireFormat}:{}),
          ...(keys[p].base?{base:keys[p].base,preset:keys[p].preset}:{}),
          ...(keys[p].models?{models:keys[p].models}:{}),
          ...(keys[p].visionModels?{visionModels:keys[p].visionModels}:{})}:{set:false}]))
    },
    bridgeUpstream(platform='openai') {
      const k=keys[platform]
      if(!k) return null
      const defWire=platform==='anthropic'?'anthropic':'responses'
      return {key:k.key,base:k.base||'',wireFormat:k.wireFormat||defWire,models:k.models||[]}
    },
    configure(platform,input) {
      if(!platforms[platform]) throw Error('未知服务商')
      if(input) {
        const merged=input.reuseSaved&&!String(input.key||'').trim()
          ?{...input,key:keys[platform]?.key||keys[input.fromPlatform]?.key||''}
          :input
        keys[platform]=check(platform,merged)
        remembered[platform]=!!merged.remember&&!!store
      }
      else {delete keys[platform];delete remembered[platform]}
      try {persist()} catch {remembered[platform]=false;throw Error('密钥已用于本次运行，但没能写入钥匙串')}
      return this.status()
    },
    // What a run with key auth needs: environment variables and, for Codex, the key to log in with.
    forEngine(engine) {
      const p=engineOf[engine], k=p&&keys[p]
      if(!k) throw Error('还没有为 '+(platforms[p]?.label||engine)+' 配置 API Key，请在来源菜单的「API Key」里填写')
      // A Codex relay is a custom model provider that reads its key from FORKLEARN_OPENAI_API_KEY.
      if(p==='openai') {
        const wf=k.wireFormat||'responses'
        if(k.base||wf!=='responses') return {base:k.base||(wf==='anthropic'?'https://api.anthropic.com':'https://api.deepseek.com/v1'),...(wf!=='responses'?{wireFormat:wf}:{}),env:{FORKLEARN_OPENAI_API_KEY:k.key},models:k.models}
        return {apiKey:k.key,env:{}}
      }
      if(p==='deepseek') return k.base
        ? {base:k.base,preset:k.preset||'custom',env:{FORKLEARN_DSH_API_KEY:k.key},models:k.models}
        : {preset:'deepseek',env:{DEEPSEEK_API_KEY:k.key},models:k.models}
      const wf=k.wireFormat||'anthropic'
      return {
        ...(k.base?{base:k.base}:{}),
        ...(wf!=='anthropic'?{wireFormat:wf}:{}),
        env:{ANTHROPIC_API_KEY:k.key,...(k.base?{ANTHROPIC_BASE_URL:k.base}:{})},
        models:k.models
      }
    },
    models(engine) {return keys[engineOf[engine]]?.models},
    // Lists models for a key being typed (input.key) or the saved one, without saving anything.
    async discover(platform,input={}) {
      if(!platforms[platform]) throw Error('未知服务商')
      const saved=keys[platform]
      const hasKeyInput=typeof input.key==='string'&&Boolean(input.key.trim())
      const key=hasKeyInput?input.key.trim():saved?.key
      if(!key) throw Error('请先填写 API Key')
      const official={openai:'openai',anthropic:'anthropic',deepseek:'deepseek'}[platform]
      const hasFormOverride=hasKeyInput||input.base!==undefined||input.preset!==undefined||input.wireFormat!==undefined
      const preset=hasFormOverride?(input.preset||official):(saved?.preset||official)
      const wireFormat=hasFormOverride?(input.wireFormat||''):(saved?.wireFormat||'')
      let base=hasFormOverride
        ?(input.base||(preset==='custom'||(platform==='deepseek'&&preset==='deepseek')?'':(platform==='openai'&&preset==='deepseek'?'https://api.deepseek.com/v1':presets[preset]?.base||'')))
        :(saved?.base||'')
      if(base) base=check(platform,{key,preset,base,wireFormat,models:'placeholder'}).base
      return discover(platform,{key,preset,base,wireFormat},send)
    },
    // Real lightweight 32x32 PNG multimodal capability probe before allowing an API key to be bound.
    async verifyVision(platform,input={}) {
      if(!platforms[platform]) throw Error('未知服务商')
      const saved=keys[platform]
      const hasKeyInput=typeof input.key==='string'&&Boolean(input.key.trim())
      const key=hasKeyInput?input.key.trim():saved?.key
      if(!key) throw Error('请先填写 API Key')
      const official={openai:'openai',anthropic:'anthropic',deepseek:'deepseek'}[platform]
      const hasFormOverride=hasKeyInput||input.base!==undefined||input.preset!==undefined||input.wireFormat!==undefined
      const preset=hasFormOverride?(input.preset||official):(saved?.preset||official)
      const wireFormat=hasFormOverride?(input.wireFormat||''):(saved?.wireFormat||'')
      let base=hasFormOverride
        ?(input.base||(preset==='custom'||(platform==='deepseek'&&preset==='deepseek')?'':(platform==='openai'&&preset==='deepseek'?'https://api.deepseek.com/v1':presets[preset]?.base||'')))
        :(saved?.base||'')
      if(base) base=check(platform,{key,preset,base,wireFormat,models:'placeholder'}).base
      const rawModels=(Array.isArray(input.models)?input.models:String(input.models||'').split(/[\s,，]+/)).map(m=>String(m).trim()).filter(Boolean)
      let model=(typeof input.model==='string'&&input.model.trim())||rawModels[0]||saved?.models?.[0]||''
      if(!model) {
        try {
          const listed=await discover(platform,{key,preset,base,wireFormat},send)
          const preferredVision=listed.find(id=>/(gpt-4o|gpt-4\.1|gpt-5|claude-|gemini-|deepseek-flash|deepseek-v4|vl|vision|omni|4v|k2\.5)/i.test(id))
          model=preferredVision||listed[0]||''
        } catch {}
      }
      if(!model) {
        if(platform==='openai'&&!base) model='gpt-4o-mini'
        else if(platform==='anthropic'&&!base) model='claude-3-5-haiku-latest'
        else if(preset==='deepseek'||/deepseek\.com/i.test(base)) model='deepseek-chat'
        else throw Error('请先拉取或填写要验证多模态能力的模型 ID')
      }
      const effWire=WIRE_FORMATS.has(wireFormat)?wireFormat:(platform==='anthropic'?'anthropic':platform==='openai'&&!base?'responses':'chat')
      const wireProvider=effWire==='anthropic'?'anthropic':effWire==='responses'?'openai':(base?'compatible':'deepseek')
      const wireBase=base||(effWire==='anthropic'?'https://api.anthropic.com/v1':effWire==='responses'?'https://api.openai.com/v1':'https://api.deepseek.com')
      return probeVision({provider:wireProvider,base:wireBase,key,model},send)
    },
    // Replaces the saved key's model list, e.g. after fetching it from the provider.
    setModels(platform,models) {
      const k=keys[platform]
      if(!k) throw Error('还没有保存这个服务商的 API Key')
      keys[platform]=check(platform,{...k,models})
      persist()
      return this.status()
    }
  }
}
module.exports={credentials,discover,platforms,presets,check}
