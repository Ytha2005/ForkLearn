'use strict'
// ForkLearnUX: Dark Mode theme controller, Token Usage tracker (no price/cost),
// Cross-Tab IndexedDB write guard, Storage Quota protection, Auto-Snapshot backup,
// and Sanitized Diagnostics UI.
window.ForkLearnUX=(()=>{
  const THEME_KEY='forklearn-theme'
  const FONT_SIZE_KEY='forklearn-font-size'
  const USAGE_KEY='forklearn-usage-v1'
  const DEFAULT_FONT_SIZE=15, MIN_FONT_SIZE=12, MAX_FONT_SIZE=24
  const FONT_PRESETS=[
    {label:'小',size:13},
    {label:'标准',size:15},
    {label:'大',size:17},
    {label:'特大',size:20}
  ]
  const TAB_ID=(typeof crypto!=='undefined'&&crypto.randomUUID)?crypto.randomUUID():('tab-'+Math.random().toString(36).slice(2))

  // ---- 1. Theme (system | light | dark) ----
  const themeListeners=new Set()
  const mq=typeof window!=='undefined'&&window.matchMedia?window.matchMedia('(prefers-color-scheme: dark)'):null
  let themeMode=(()=>{
    try {
      const saved=localStorage.getItem(THEME_KEY)
      return ['system','light','dark'].includes(saved)?saved:'system'
    } catch { return 'system' }
  })()

  function resolveTheme(mode=themeMode) {
    if(mode==='dark') return 'dark'
    if(mode==='light') return 'light'
    return mq?.matches?'dark':'light'
  }
  function applyTheme(notify=false) {
    const eff=resolveTheme(themeMode)
    if(typeof document!=='undefined'&&document.documentElement) {
      document.documentElement.dataset.theme=eff
      document.documentElement.style.colorScheme=eff
    }
    if(notify) {
      for(const fn of themeListeners) { try { fn(eff,themeMode) } catch {} }
    }
    return eff
  }
  function getThemeMode() { return themeMode }
  function isDark() { return resolveTheme(themeMode)==='dark' }
  function setThemeMode(mode) {
    if(!['system','light','dark'].includes(mode)) return
    themeMode=mode
    try { localStorage.setItem(THEME_KEY,mode) } catch {}
    applyTheme(true)
  }
  function toggleThemeQuick() {
    setThemeMode(isDark()?'light':'dark')
    return resolveTheme()
  }
  function onThemeChange(fn) {
    themeListeners.add(fn)
    return ()=>themeListeners.delete(fn)
  }
  if(mq?.addEventListener) mq.addEventListener('change',()=>{if(themeMode==='system') applyTheme(true)})
  applyTheme(false)

  // ---- 1b. Reading Font Size (12px..24px, default 15px, persisted) ----
  const fontListeners=new Set()
  const clampFontSize=v=>{
    const n=Math.round(Number(v))
    if(!Number.isFinite(n)) return DEFAULT_FONT_SIZE
    return Math.max(MIN_FONT_SIZE,Math.min(MAX_FONT_SIZE,n))
  }
  let readingFontSize=(()=>{
    try {
      const saved=localStorage.getItem(FONT_SIZE_KEY)
      return saved!==null&&saved!==''?clampFontSize(saved):DEFAULT_FONT_SIZE
    } catch { return DEFAULT_FONT_SIZE }
  })()
  function applyReadingFontSize(notify=false) {
    if(typeof document!=='undefined'&&document.documentElement) {
      document.documentElement.style.setProperty('--reading-font-size',readingFontSize+'px')
      const lh=readingFontSize>=20?1.78:readingFontSize<=13?1.88:1.85
      document.documentElement.style.setProperty('--reading-line-height',String(lh))
    }
    if(notify) {
      for(const fn of fontListeners) { try { fn(readingFontSize) } catch {} }
    }
    return readingFontSize
  }
  function getReadingFontSize() { return readingFontSize }
  function setReadingFontSize(px) {
    const next=clampFontSize(px)
    readingFontSize=next
    try { localStorage.setItem(FONT_SIZE_KEY,String(next)) } catch {}
    return applyReadingFontSize(true)
  }
  function stepReadingFontSize(delta) {
    return setReadingFontSize(readingFontSize+(Number(delta)||0))
  }
  function resetReadingFontSize() {
    return setReadingFontSize(DEFAULT_FONT_SIZE)
  }
  function onFontSizeChange(fn) {
    fontListeners.add(fn)
    return ()=>fontListeners.delete(fn)
  }
  applyReadingFontSize(false)

  // ---- 2. Token Usage Tracker (Tokens ONLY — zero price/currency calculations) ----
  function todayKey() {
    const d=new Date()
    return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')
  }
  function emptyBucket() { return {calls:0,input:0,output:0,cached:0} }
  function loadUsage() {
    try {
      const raw=JSON.parse(localStorage.getItem(USAGE_KEY)||'null')
      if(raw&&typeof raw==='object'&&raw.total) {
        return {
          total:{...emptyBucket(),...raw.total},
          daily:(raw.daily&&typeof raw.daily==='object')?raw.daily:{},
          byTopic:(raw.byTopic&&typeof raw.byTopic==='object')?raw.byTopic:{}
        }
      }
    } catch {}
    return {total:emptyBucket(),daily:{},byTopic:{}}
  }
  let usageStore=loadUsage()
  function persistUsage() {
    try {
      // Keep at most 45 days of daily history & 80 topics
      const days=Object.keys(usageStore.daily).sort()
      while(days.length>45) delete usageStore.daily[days.shift()]
      const topics=Object.entries(usageStore.byTopic).sort((a,b)=>(b[1]?.updatedAt||0)-(a[1]?.updatedAt||0))
      if(topics.length>80) usageStore.byTopic=Object.fromEntries(topics.slice(0,80))
      localStorage.setItem(USAGE_KEY,JSON.stringify(usageStore))
    } catch {}
  }
  function addToBucket(b,inT,outT,cacheT) {
    b.calls=(b.calls||0)+1
    b.input=(b.input||0)+inT
    b.output=(b.output||0)+outT
    b.cached=(b.cached||0)+cacheT
  }
  function recordUsage(u,{topicId='',topicTitle=''}={}) {
    if(!u||typeof u!=='object') return
    const inT=Math.max(0,Math.round(Number(u.input_tokens??u.input)||0))
    const outT=Math.max(0,Math.round(Number(u.output_tokens??u.output)||0))
    const cacheT=Math.max(0,Math.round(Number(u.cached_tokens??u.cached)||0))
    if(!inT&&!outT&&!cacheT) return
    addToBucket(usageStore.total,inT,outT,cacheT)
    const tk=todayKey()
    usageStore.daily[tk]||=emptyBucket()
    addToBucket(usageStore.daily[tk],inT,outT,cacheT)
    if(topicId) {
      const cur=usageStore.byTopic[topicId]||{...emptyBucket(),title:topicTitle||'未命名主题',updatedAt:0}
      if(topicTitle) cur.title=topicTitle
      addToBucket(cur,inT,outT,cacheT)
      cur.updatedAt=Date.now()
      usageStore.byTopic[topicId]=cur
    }
    persistUsage()
  }
  function getUsageStats() {
    const tk=todayKey()
    return {
      total:{...usageStore.total},
      today:{...(usageStore.daily[tk]||emptyBucket())},
      byTopic:Object.entries(usageStore.byTopic)
        .map(([id,v])=>({id,...v}))
        .sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0))
    }
  }
  function getTopicUsage(topicId) {
    if(!topicId||!usageStore.byTopic[topicId]) return null
    return {...usageStore.byTopic[topicId]}
  }
  function resetUsage() {
    usageStore={total:emptyBucket(),daily:{},byTopic:{}}
    persistUsage()
  }
  function formatTokens(n) {
    const v=Math.max(0,Math.round(Number(n)||0))
    if(v>=1000000) return (v/1000000).toFixed(2)+'M'
    if(v>=10000) return (v/1000).toFixed(1)+'K'
    if(v>=1000) return (v/1000).toFixed(2)+'K'
    return String(v)
  }
  function cacheHitRate(b) {
    const inp=Number(b?.input)||0
    const cached=Number(b?.cached)||0
    if(!inp||!cached) return 0
    return Math.min(100,Math.round((cached/Math.max(inp,cached))*100))
  }

  // ---- 3. Cross-Tab Concurrent Write Guard (BroadcastChannel) ----
  let channel=null, lastKnownUpdated=0, staleFromOtherTab=false
  const staleListeners=new Set()
  try {
    if(typeof BroadcastChannel!=='undefined') {
      channel=new BroadcastChannel('forklearn-sync')
      channel.onmessage=ev=>{
        const msg=ev.data
        if(!msg||msg.tabId===TAB_ID) return
        if(msg.type==='state-saved'&&Number(msg.updated)>lastKnownUpdated) {
          staleFromOtherTab=true
          lastKnownUpdated=Number(msg.updated)
          for(const fn of staleListeners) { try { fn(msg) } catch {} }
        }
      }
    }
  } catch {}
  function noteLoadedTimestamp(ts) {
    if(Number.isFinite(ts)&&ts>lastKnownUpdated) lastKnownUpdated=ts
    staleFromOtherTab=false
  }
  function announceSaved(ts) {
    if(Number.isFinite(ts)&&ts>lastKnownUpdated) lastKnownUpdated=ts
    try { channel?.postMessage({type:'state-saved',tabId:TAB_ID,updated:lastKnownUpdated}) } catch {}
  }
  function isStaleTab() { return staleFromOtherTab }
  function onStaleTab(fn) { staleListeners.add(fn); return ()=>staleListeners.delete(fn) }

  // ---- 4. Storage Persistence + Quota Estimate + Auto-Backup ----
  try { navigator.storage?.persist?.().catch(()=>{}) } catch {}
  async function getStorageEstimate() {
    try {
      const est=await navigator.storage?.estimate?.()
      if(!est) return null
      const usageMB=Math.round(((est.usage||0)/(1024*1024))*10)/10
      const quotaMB=Math.round(((est.quota||0)/(1024*1024))*10)/10
      const pct=est.quota?Math.min(100,Math.round((est.usage||0)*100/est.quota)):0
      return {usageMB,quotaMB,pct}
    } catch { return null }
  }

  let lastAutoBackupAt=0, backupTimer=null, backupInflight=false
  function scheduleAutoBackup(getSnapshotFn,{immediate=false}={}) {
    if(typeof location!=='undefined'&&location.protocol==='file:') return
    const run=async()=>{
      if(backupInflight||staleFromOtherTab) return
      const now=Date.now()
      if(!immediate&&now-lastAutoBackupAt<240000) return
      const snap=getSnapshotFn?.()
      if(!snap||!Array.isArray(snap.nodes)||!snap.nodes.length) return
      backupInflight=true
      try {
        const res=await fetch('/api/backup/save',{
          method:'POST',
          headers:{'Content-Type':'application/json;charset=UTF-8','X-ForkLearn-Agent':'api'},
          body:JSON.stringify(snap)
        })
        if(res.ok) lastAutoBackupAt=Date.now()
      } catch {} finally {
        backupInflight=false
      }
    }
    if(immediate) return run()
    clearTimeout(backupTimer)
    backupTimer=setTimeout(run,8000)
  }

  return {
    getThemeMode,setThemeMode,isDark,toggleThemeQuick,onThemeChange,
    getReadingFontSize,setReadingFontSize,stepReadingFontSize,resetReadingFontSize,onFontSizeChange,
    FONT_PRESETS,DEFAULT_FONT_SIZE,MIN_FONT_SIZE,MAX_FONT_SIZE,
    recordUsage,getUsageStats,getTopicUsage,resetUsage,formatTokens,cacheHitRate,
    noteLoadedTimestamp,announceSaved,isStaleTab,onStaleTab,
    getStorageEstimate,scheduleAutoBackup
  }
})()
