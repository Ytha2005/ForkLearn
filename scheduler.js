'use strict'
const {randomUUID,createHash}=require('node:crypto')

const PRIORITY=Object.freeze({
  FOREGROUND:0,
  USER:1,
  PREFETCH:2,
  BACKGROUND:3
})

const PRIORITY_NAMES=Object.freeze(['foreground','user','prefetch','background'])

function normalizePriority(value,fallback=PRIORITY.USER) {
  if(typeof value==='number'&&Number.isFinite(value)) {
    return Math.max(0,Math.min(3,Math.round(value)))
  }
  if(typeof value==='string') {
    const s=value.trim().toLowerCase()
    if(!s) return fallback
    if(/^[0-3]$/.test(s)) return Number(s)
    if(s==='p0'||s==='foreground'||s==='interactive'||s==='urgent'||s==='realtime') return PRIORITY.FOREGROUND
    if(s==='p1'||s==='high'||s==='user'||s==='batch') return PRIORITY.USER
    if(s==='p2'||s==='normal'||s==='prefetch'||s==='lookahead') return PRIORITY.PREFETCH
    if(s==='p3'||s==='low'||s==='background'||s==='bg'||s==='idle') return PRIORITY.BACKGROUND
  }
  return fallback
}

function channelOf({agent,auth='account',mode='chat',hasDirectLlm=false}) {
  const eng=String(agent||'api')
  if(eng==='api') return {key:'api',isCli:false}
  if(auth==='key'&&hasDirectLlm&&(!mode||mode==='chat')) return {key:'direct:'+eng,isCli:false}
  return {key:'cli:'+eng,isCli:true}
}

function prefixKeyOf(prompt) {
  return typeof prompt==='string'&&prompt.length>=2400
    ? createHash('sha1').update(prompt.slice(0,2048)).digest('hex').slice(0,12)
    : ''
}

function createScheduler({
  system,
  computeConcurrencyCaps,
  batchCooldownMs=2000,
  fgGraceMs=180,
  fgWarmHoldMs=null,
  maxForegroundTotal=75
}={}) {
  const channels=new Map()
  const batches=new Map()
  const entriesById=new Map() // internal uid -> entry
  let seqCounter=0
  let promoteSeqCounter=0
  let totalCliInFlight=0
  let totalInFlight=0

  const safeCaps=()=>computeConcurrencyCaps(system())
  const warmHoldMs=Math.min(7000,Math.max(80,batchCooldownMs*3))
  const resolvedFgWarmHoldMs=Number.isFinite(fgWarmHoldMs)
    ? Math.max(0,fgWarmHoldMs)
    : Math.min(2500,Math.max(80,batchCooldownMs*2))
  const resolvedFgGraceMs=Math.min(600,Math.max(0,Math.min(fgGraceMs,Math.floor(batchCooldownMs*0.5))))

  function getChannel(key,isCli) {
    let ch=channels.get(key)
    if(ch) return ch
    const caps=safeCaps()
    const hardCap=isCli?caps.cliHardCap:caps.apiHardCap
    const recommended=isCli?caps.cliRecommended:caps.apiRecommended
    let effectiveLimit=recommended
    if(isCli&&caps.underPressure&&effectiveLimit>2) {
      effectiveLimit=Math.max(2,Math.min(3,Math.floor(effectiveLimit/3)))
    }
    ch={
      key,
      isCli:!!isCli,
      queue:[],
      running:new Set(),
      batches:new Set(),
      effectiveLimit,
      hardCap,
      cleanStreak:0,
      cooldownUntil:0,
      staggerUntil:0,
      warmPrefixes:new Map(),
      prefixWarming:new Map(),
      fgActive:0,
      fgWarming:0,
      lastFgEndAt:0,
      p1InFlight:0,
      bgInFlight:0,
      batchInFlight:0,
      wakeTimer:null
    }
    channels.set(key,ch)
    return ch
  }

  function pruneWarmPrefixes(ch,now) {
    for(const [pk,ts] of ch.warmPrefixes.entries()) {
      if(now-ts>300000) ch.warmPrefixes.delete(pk)
    }
    for(const [pk,until] of ch.prefixWarming.entries()) {
      if(until<=now) ch.prefixWarming.delete(pk)
    }
  }

  function schedulePump(ch,delayMs) {
    const ms=Math.max(8,Math.ceil(delayMs))
    if(ch.wakeTimer) clearTimeout(ch.wakeTimer)
    ch.wakeTimer=setTimeout(()=>{
      ch.wakeTimer=null
      pump(ch)
    },ms)
  }

  function markPrefixWarm(ch,pk) {
    if(!ch||!pk) return
    ch.warmPrefixes.set(pk,Date.now())
    if(ch.prefixWarming.has(pk)) {
      ch.prefixWarming.delete(pk)
      if(ch.queue.length>0) schedulePump(ch,8)
    }
  }

  function insertEntry(ch,entry) {
    ch.queue.push(entry)
    ch.queue.sort((a,b)=>(a.priority-b.priority)||(a.orderSeq-b.orderSeq))
  }

  function removeEntryFromQueue(ch,entry) {
    const idx=ch.queue.indexOf(entry)
    if(idx>=0) {
      ch.queue.splice(idx,1)
      return true
    }
    return false
  }

  function cleanupBatchIfDone(batch) {
    if(batch.finished) return
    if(batch.aborted||batch.remaining<=0) {
      batch.finished=true
      batches.delete(batch.batchId)
      for(const ch of batch.channels) ch.batches.delete(batch)
      if(batch.cleanupAbort) {batch.cleanupAbort();batch.cleanupAbort=null}
      batch.resolve()
    }
  }

  function notifyChannelThrottle(ch,payload,originBatch=null) {
    for(const b of ch.batches) {
      if(b.finished||b.aborted) continue
      if(originBatch&&b===originBatch) continue
      b.emit({
        type:'throttle',
        direction:payload.direction,
        prevLimit:payload.prevLimit,
        effectiveLimit:payload.effectiveLimit,
        maxWorkers:b.maxWorkers,
        reason:payload.reason
      })
    }
  }

  function beginForeground({agent,auth='account',mode='chat',hasDirectLlm=false,prompt=''}) {
    const info=channelOf({agent,auth,mode,hasDirectLlm})
    const ch=getChannel(info.key,info.isCli)
    const pk=prefixKeyOf(prompt)
    const now=Date.now()
    pruneWarmPrefixes(ch,now)
    ch.fgActive++
    ch.fgWarming++
    totalInFlight++
    if(ch.isCli) totalCliInFlight++

    let warmed=false
    let ended=false
    const releaseWarm=()=>{
      if(warmed) return
      warmed=true
      clearTimeout(warmTimer)
      ch.fgWarming=Math.max(0,ch.fgWarming-1)
      if(pk) markPrefixWarm(ch,pk)
      if(ch.queue.length>0) schedulePump(ch,8)
    }
    const warmTimer=resolvedFgWarmHoldMs>0
      ? setTimeout(releaseWarm,resolvedFgWarmHoldMs)
      : null
    if(resolvedFgWarmHoldMs===0) releaseWarm()

    return {
      channelKey:ch.key,
      markFirstToken() {
        releaseWarm()
      },
      end() {
        if(ended) return
        ended=true
        releaseWarm()
        ch.fgActive=Math.max(0,ch.fgActive-1)
        ch.lastFgEndAt=Date.now()
        totalInFlight=Math.max(0,totalInFlight-1)
        if(ch.isCli) totalCliInFlight=Math.max(0,totalCliInFlight-1)
        if(ch.queue.length>0) {
          schedulePump(ch,ch.fgActive===0&&resolvedFgGraceMs>0?resolvedFgGraceMs:8)
        }
      }
    }
  }

  function pickNextEntry(ch,now) {
    if(!ch.queue.length) return {entry:null,waitMs:null}
    let earliestWait=Infinity
    const noteWait=ms=>{
      if(Number.isFinite(ms)&&ms>0&&ms<earliestWait) earliestWait=ms
    }

    const fgBusy=ch.fgActive>0
    const inFgGrace=!fgBusy&&resolvedFgGraceMs>0&&ch.lastFgEndAt>0&&(now-ch.lastFgEndAt<resolvedFgGraceMs)
    const fgGraceLeft=inFgGrace?(resolvedFgGraceMs-(now-ch.lastFgEndAt)):0

    // Pre-scan whether any P1 entry is genuinely waiting for a channel slot (not blocked by its own batch cap or readyAt)
    let hasReadyP1=false
    for(const q of ch.queue) {
      if(q.priority===PRIORITY.USER&&!q.batch.aborted&&q.batch.inFlight<q.batch.maxWorkers&&q.readyAt<=now) {
        hasReadyP1=true
        break
      }
    }

    // Live hardware pressure guard for CLI channels
    const caps=safeCaps()
    ch.hardCap=ch.isCli?caps.cliHardCap:caps.apiHardCap
    if(ch.effectiveLimit>ch.hardCap) ch.effectiveLimit=ch.hardCap

    const p1Cap=fgBusy
      ? (ch.fgWarming>0?0:Math.min(ch.effectiveLimit,Math.max(1,Math.floor(ch.effectiveLimit/2)),2))
      : ch.effectiveLimit
    const bgCap=(fgBusy||inFgGrace)
      ? 0
      : (hasReadyP1
          ? 0
          : (ch.p1InFlight>0
              ? Math.min(ch.effectiveLimit,Math.max(1,Math.floor(ch.effectiveLimit*0.5)))
              : ch.effectiveLimit))

    for(let i=0;i<ch.queue.length;i++) {
      const e=ch.queue[i]
      if(e.cancelled||e.batch.aborted) {
        ch.queue.splice(i,1)
        i--
        continue
      }
      if(e.readyAt>now) {
        noteWait(e.readyAt-now)
        continue
      }
      const isP0=e.priority===PRIORITY.FOREGROUND
      // Cooldown gate: fresh P0 bypasses channel 429 cooldown so user interaction stays snappy; retries & P1-P3 obey cooldown
      if(ch.cooldownUntil>now&&!(isP0&&e.attempt===0)) {
        noteWait(ch.cooldownUntil-now)
        continue
      }
      // Stagger gate for CLI / high-fanout bursts (P0 bypasses stagger)
      if(!isP0&&ch.staggerUntil>now) {
        noteWait(ch.staggerUntil-now)
        continue
      }
      // Per-batch concurrency cap (P0 promoted item bypasses batch cap so user click runs immediately!)
      if(!isP0&&e.batch.inFlight>=e.batch.maxWorkers) {
        continue
      }
      // Hardware pressure guard before spawning another heavy CLI child process
      if(!isP0&&ch.isCli&&totalCliInFlight>=2&&caps.underPressure) {
        const prev=ch.effectiveLimit
        ch.effectiveLimit=Math.max(2,Math.min(ch.effectiveLimit,Math.floor(ch.effectiveLimit*0.7)))
        if(ch.effectiveLimit<prev) {
          const noticePayload={
            direction:'down',
            prevLimit:prev,
            effectiveLimit:ch.effectiveLimit,
            reason:'电脑负载较高，自动降载防卡顿'
          }
          e.batch.emit({type:'throttle',...noticePayload,maxWorkers:e.batch.maxWorkers})
          notifyChannelThrottle(ch,noticePayload,e.batch)
        }
        if(ch.batchInFlight>=ch.effectiveLimit) {
          noteWait(Math.max(120,Math.min(800,batchCooldownMs)))
          continue
        }
      }
      // Channel capacity check by priority tier
      if(isP0) {
        if(totalInFlight>=maxForegroundTotal) {
          noteWait(100)
          continue
        }
      } else if(e.priority===PRIORITY.USER) {
        if(ch.batchInFlight>=p1Cap) {
          if(fgBusy&&ch.fgWarming>0) noteWait(Math.min(200,resolvedFgWarmHoldMs||100))
          continue
        }
      } else {
        if(bgCap<=0||ch.batchInFlight>=bgCap) {
          if(inFgGrace&&fgGraceLeft>0) noteWait(fgGraceLeft)
          continue
        }
      }
      // Prefix-Affinity Warm-Start: hold duplicate cold prefixes until first item warms KV cache (P0 bypasses hold!)
      if(!isP0&&e.prefixKey) {
        const warmUntil=ch.prefixWarming.get(e.prefixKey)
        if(warmUntil&&warmUntil>now) {
          noteWait(warmUntil-now)
          continue
        }
        if(warmUntil&&warmUntil<=now) ch.prefixWarming.delete(e.prefixKey)
      }
      ch.queue.splice(i,1)
      return {entry:e,waitMs:null}
    }
    return {entry:null,waitMs:Number.isFinite(earliestWait)?earliestWait:null}
  }

  function launchEntry(ch,entry) {
    const now=Date.now()
    if(entry.prefixKey&&!ch.warmPrefixes.has(entry.prefixKey)&&ch.queue.some(q=>q.prefixKey===entry.prefixKey)) {
      ch.prefixWarming.set(entry.prefixKey,now+warmHoldMs)
    }
    const staggerMs=(batchCooldownMs>=500&&ch.isCli)?90:(entry.batch.maxWorkers>12?20:0)
    if(staggerMs>0&&entry.priority>PRIORITY.FOREGROUND&&ch.batchInFlight>0) {
      ch.staggerUntil=now+staggerMs
    }

    entry.state='running'
    entry.ctl=new AbortController()
    entry.countedAsFg=entry.priority===PRIORITY.FOREGROUND
    entry.countedAsFgWarm=entry.countedAsFg
    entry.countedAsP1=entry.priority===PRIORITY.USER
    entry.countedAsBg=entry.priority>=PRIORITY.PREFETCH
    entry.fgWarmReleased=false

    ch.running.add(entry)
    totalInFlight++
    if(ch.isCli) totalCliInFlight++
    entry.batch.inFlight++
    if(entry.countedAsFg) {
      ch.fgActive++
      ch.fgWarming++
    } else {
      ch.batchInFlight++
      if(entry.countedAsP1) ch.p1InFlight++
      else ch.bgInFlight++
    }

    const releaseEntryWarm=()=>{
      if(entry.fgWarmReleased) return
      entry.fgWarmReleased=true
      if(entry.countedAsFgWarm) {
        entry.countedAsFgWarm=false
        ch.fgWarming=Math.max(0,ch.fgWarming-1)
      }
      if(entry.prefixKey) markPrefixWarm(ch,entry.prefixKey)
      if(ch.queue.length>0) schedulePump(ch,8)
    }

    const onFirstToken=()=>{
      releaseEntryWarm()
    }

    Promise.resolve()
      .then(()=>entry.executor({
        item:entry.item,
        attempt:entry.attempt,
        signal:entry.ctl.signal,
        onFirstToken,
        effectiveLimit:ch.effectiveLimit
      }))
      .then(outcome=>{
        finishRunningEntry(ch,entry,outcome,releaseEntryWarm)
      },err=>{
        finishRunningEntry(ch,entry,{fatal:true,error:String(err?.message||err)},releaseEntryWarm)
      })
  }

  function finishRunningEntry(ch,entry,outcome,releaseEntryWarm) {
    releaseEntryWarm()
    ch.running.delete(entry)
    totalInFlight=Math.max(0,totalInFlight-1)
    if(ch.isCli) totalCliInFlight=Math.max(0,totalCliInFlight-1)
    entry.batch.inFlight=Math.max(0,entry.batch.inFlight-1)
    if(entry.countedAsFg) {
      ch.fgActive=Math.max(0,ch.fgActive-1)
      ch.lastFgEndAt=Date.now()
    } else {
      ch.batchInFlight=Math.max(0,ch.batchInFlight-1)
      if(entry.countedAsP1) ch.p1InFlight=Math.max(0,ch.p1InFlight-1)
      else ch.bgInFlight=Math.max(0,ch.bgInFlight-1)
    }

    if(entry.cancelled) {
      entry.state='cancelled'
      entriesById.delete(entry.uid)
      entry.batch.remaining--
      if(!entry.batch.aborted) {
        entry.batch.emit({id:entry.id,type:'cancelled',reason:'aborted',...(entry.taskKey?{taskKey:entry.taskKey}:{})})
      }
      cleanupBatchIfDone(entry.batch)
      pump(ch)
      return
    }
    if(entry.batch.aborted) {
      entry.state='aborted'
      entriesById.delete(entry.uid)
      cleanupBatchIfDone(entry.batch)
      pump(ch)
      return
    }

    if(outcome==='ok') {
      entry.state='done'
      entriesById.delete(entry.uid)
      entry.batch.remaining--
      ch.cleanStreak++
      const caps=safeCaps()
      ch.hardCap=ch.isCli?caps.cliHardCap:caps.apiHardCap
      if(ch.effectiveLimit<ch.hardCap&&ch.cleanStreak>=2) {
        if(!ch.isCli||(!caps.underPressure&&caps.loadRatio<1.45)) {
          ch.cleanStreak=0
          const prev=ch.effectiveLimit
          ch.effectiveLimit=Math.min(ch.hardCap,ch.effectiveLimit+2)
          if(ch.effectiveLimit>prev) {
            entry.batch.emit({type:'throttle',direction:'up',prevLimit:prev,effectiveLimit:ch.effectiveLimit,maxWorkers:entry.batch.maxWorkers})
          }
        }
      }
      cleanupBatchIfDone(entry.batch)
      pump(ch)
      return
    }

    if(outcome&&outcome.transient) {
      ch.cleanStreak=0
      const prev=ch.effectiveLimit
      if(outcome.shouldThrottle) {
        ch.effectiveLimit=Math.max(1,Math.floor(ch.effectiveLimit/2))
      }
      const baseWait=outcome.shouldThrottle
        ? batchCooldownMs
        : Math.min(900,Math.max(250,Math.round(batchCooldownMs*0.45)))
      const pauseMs=Math.round(baseWait*(1+entry.attempt*0.6+Math.random()*0.4))
      if(outcome.shouldThrottle) {
        ch.cooldownUntil=Math.max(ch.cooldownUntil,Date.now()+pauseMs)
      }
      if(entry.attempt<entry.batch.maxRetries) {
        entry.attempt++
        entry.state='queued'
        entry.ctl=null
        entry.readyAt=outcome.shouldThrottle?0:(Date.now()+pauseMs)
        insertEntry(ch,entry)
        const throttleEvt={
          direction:outcome.shouldThrottle?'down':'retry',
          prevLimit:prev,
          effectiveLimit:ch.effectiveLimit,
          retryingId:entry.id,
          attempt:entry.attempt,
          reason:String(outcome.msg||'').slice(0,80)
        }
        entry.batch.emit({type:'throttle',...throttleEvt,maxWorkers:entry.batch.maxWorkers})
        if(outcome.shouldThrottle) notifyChannelThrottle(ch,throttleEvt,entry.batch)
        pump(ch)
        return
      }
      entry.state='error'
      entriesById.delete(entry.uid)
      entry.batch.remaining--
      entry.batch.emit({id:entry.id,type:'error',error:outcome.msg||'生成失败'})
      cleanupBatchIfDone(entry.batch)
      pump(ch)
      return
    }

    entry.state='error'
    entriesById.delete(entry.uid)
    entry.batch.remaining--
    if(outcome&&outcome.fatal&&outcome.error) {
      entry.batch.emit({id:entry.id,type:'error',error:outcome.error})
    }
    cleanupBatchIfDone(entry.batch)
    pump(ch)
  }

  function pump(ch) {
    if(!ch) return
    const now=Date.now()
    pruneWarmPrefixes(ch,now)
    while(ch.queue.length>0) {
      const {entry,waitMs}=pickNextEntry(ch,Date.now())
      if(!entry) {
        if(waitMs!==null) schedulePump(ch,waitMs)
        break
      }
      launchEntry(ch,entry)
    }
  }

  function submitBatch({
    batchId=randomUUID().slice(0,12),
    items=[],
    auto=true,
    concurrency=null,
    priority=PRIORITY.USER,
    maxRetries=3,
    hasDirectLlm=false,
    signal,
    emit,
    executor
  }) {
    const defaultPrio=normalizePriority(priority,PRIORITY.USER)
    const isCliBatch=items.some(it=>channelOf({
      agent:it?.agent,
      auth:it?.auth==='key'?'key':'account',
      mode:it?.mode||'chat',
      hasDirectLlm
    }).isCli)
    const initCaps=safeCaps()
    const hardCap=isCliBatch?initCaps.cliHardCap:initCaps.apiHardCap
    const autoRec=isCliBatch?initCaps.cliRecommended:initCaps.apiRecommended
    const isAuto=auto===true||concurrency==='auto'||!Number.isFinite(Number(concurrency))
    const requested=isAuto?hardCap:Math.max(1,Math.min(hardCap,Math.round(Number(concurrency))))
    const maxWorkers=Math.max(1,Math.min(hardCap,requested))

    let resolveDone
    const done=new Promise(ok=>{resolveDone=ok})
    const batch={
      batchId,
      maxWorkers:Math.min(maxWorkers,Math.max(1,items.length)),
      hardCap,
      isAuto,
      maxRetries,
      inFlight:0,
      remaining:items.length,
      aborted:false,
      finished:false,
      emit,
      channels:new Set(),
      entries:[],
      resolve:resolveDone
    }
    batches.set(batchId,batch)

    const touchedChannels=new Set()
    for(const item of items) {
      const info=channelOf({
        agent:item?.agent,
        auth:item?.auth==='key'?'key':'account',
        mode:item?.mode||'chat',
        hasDirectLlm
      })
      const ch=getChannel(info.key,info.isCli)
      if(ch.isCli&&initCaps.underPressure&&ch.effectiveLimit>3) {
        ch.effectiveLimit=Math.max(2,Math.min(3,Math.floor(ch.effectiveLimit/3)))
      }
      batch.channels.add(ch)
      ch.batches.add(batch)
      touchedChannels.add(ch)
      const uid=batchId+':'+(++seqCounter)
      const entry={
        uid,
        batchId,
        id:String(item?.id||''),
        taskKey:typeof item?.taskKey==='string'?item.taskKey.trim().slice(0,160):'',
        item,
        batch,
        channel:ch,
        executor,
        priority:normalizePriority(item?.priority,defaultPrio),
        orderSeq:++seqCounter,
        attempt:0,
        readyAt:0,
        prefixKey:prefixKeyOf(item?.prompt),
        state:'queued',
        cancelled:false,
        ctl:null,
        countedAsFg:false,
        countedAsP1:false,
        countedAsBg:false,
        fgWarmReleased:false
      }
      entriesById.set(uid,entry)
      batch.entries.push(entry)
      insertEntry(ch,entry)
    }

    const firstCh=[...touchedChannels][0]
    const initEffectiveLimit=firstCh
      ? Math.min(isAuto?Math.min(firstCh.effectiveLimit,autoRec):batch.maxWorkers,items.length)
      : Math.min(batch.maxWorkers,items.length)

    emit({type:'batch',batchId,priority:defaultPrio})
    emit({
      type:'throttle',
      direction:'init',
      effectiveLimit:initEffectiveLimit,
      maxWorkers:batch.maxWorkers,
      hardCap,
      auto:isAuto,
      cpus:initCaps.cpus,
      totalMemGB:initCaps.totalMemGB
    })

    const onAbort=()=>{
      if(batch.aborted||batch.finished) return
      batch.aborted=true
      for(const entry of batch.entries) {
        if(entry.state==='queued') {
          removeEntryFromQueue(entry.channel,entry)
          entry.state='aborted'
          entriesById.delete(entry.uid)
        } else if(entry.state==='running'&&entry.ctl) {
          entry.ctl.abort()
        }
      }
      batch.remaining=0
      cleanupBatchIfDone(batch)
      for(const ch of batch.channels) pump(ch)
    }
    if(signal) {
      if(signal.aborted) onAbort()
      else {
        signal.addEventListener('abort',onAbort,{once:true})
        batch.cleanupAbort=()=>signal.removeEventListener('abort',onAbort)
      }
    }

    if(!batch.aborted) {
      for(const ch of touchedChannels) pump(ch)
      cleanupBatchIfDone(batch)
    }

    return {batchId,done}
  }

  function findMatches({batchId='',id='',taskKey=''}) {
    const bId=String(batchId||'').trim()
    const iId=String(id||'').trim()
    const tKey=String(taskKey||'').trim()
    if(!bId&&!iId&&!tKey) return []
    const out=[]
    for(const entry of entriesById.values()) {
      if(entry.state!=='queued'&&entry.state!=='running') continue
      if(tKey&&entry.taskKey!==tKey) continue
      if(bId&&entry.batchId!==bId) continue
      if(iId&&entry.id!==iId) continue
      out.push(entry)
    }
    return out
  }

  function control({action,batchId='',id='',taskKey='',priority=PRIORITY.FOREGROUND,abortRunning=false}={}) {
    const act=String(action||'').trim().toLowerCase()
    if(act!=='cancel'&&act!=='promote') {
      throw Error('无效的队列控制动作')
    }
    const matches=findMatches({batchId,id,taskKey})
    const results=[]
    const touchedChannels=new Set()

    if(act==='cancel') {
      for(const entry of matches) {
        const ch=entry.channel
        if(entry.state==='queued') {
          removeEntryFromQueue(ch,entry)
          entry.cancelled=true
          entry.state='cancelled'
          entriesById.delete(entry.uid)
          entry.batch.remaining--
          if(!entry.batch.aborted) {
            entry.batch.emit({id:entry.id,type:'cancelled',reason:'cancelled',...(entry.taskKey?{taskKey:entry.taskKey}:{})})
          }
          cleanupBatchIfDone(entry.batch)
          touchedChannels.add(ch)
          results.push({batchId:entry.batchId,id:entry.id,taskKey:entry.taskKey,previousState:'queued',cancelled:true})
        } else if(entry.state==='running') {
          if(abortRunning) {
            entry.cancelled=true
            entry.ctl?.abort()
            results.push({batchId:entry.batchId,id:entry.id,taskKey:entry.taskKey,previousState:'running',cancelled:true})
          } else {
            results.push({batchId:entry.batchId,id:entry.id,taskKey:entry.taskKey,previousState:'running',cancelled:false})
          }
        }
      }
      for(const ch of touchedChannels) pump(ch)
      return {ok:true,action:'cancel',matched:results.length,cancelled:results.filter(r=>r.cancelled).length,items:results}
    }

    const targetPrio=normalizePriority(priority,PRIORITY.FOREGROUND)
    for(const entry of matches) {
      const ch=entry.channel
      if(entry.state==='queued') {
        if(targetPrio<=entry.priority) {
          entry.priority=targetPrio
          entry.orderSeq=--promoteSeqCounter
          entry.readyAt=0
          removeEntryFromQueue(ch,entry)
          insertEntry(ch,entry)
          if(!entry.batch.aborted) {
            entry.batch.emit({id:entry.id,type:'promoted',priority:targetPrio,state:'queued',...(entry.taskKey?{taskKey:entry.taskKey}:{})})
          }
          touchedChannels.add(ch)
        }
        results.push({batchId:entry.batchId,id:entry.id,taskKey:entry.taskKey,state:'queued',priority:entry.priority,promoted:true})
      } else if(entry.state==='running') {
        if(targetPrio<entry.priority) {
          const wasFg=entry.countedAsFg
          const wasP1=entry.countedAsP1
          entry.priority=targetPrio
          if(targetPrio===PRIORITY.FOREGROUND&&!wasFg) {
            ch.batchInFlight=Math.max(0,ch.batchInFlight-1)
            if(wasP1) ch.p1InFlight=Math.max(0,ch.p1InFlight-1)
            else ch.bgInFlight=Math.max(0,ch.bgInFlight-1)
            entry.countedAsFg=true
            entry.countedAsP1=false
            entry.countedAsBg=false
            ch.fgActive++
            if(!entry.fgWarmReleased) {
              entry.countedAsFgWarm=true
              ch.fgWarming++
            }
            touchedChannels.add(ch)
          } else if(targetPrio===PRIORITY.USER&&!wasFg&&!wasP1) {
            ch.bgInFlight=Math.max(0,ch.bgInFlight-1)
            entry.countedAsP1=true
            entry.countedAsBg=false
            ch.p1InFlight++
            touchedChannels.add(ch)
          }
          if(!entry.batch.aborted) {
            entry.batch.emit({id:entry.id,type:'promoted',priority:targetPrio,state:'running',...(entry.taskKey?{taskKey:entry.taskKey}:{})})
          }
        }
        results.push({batchId:entry.batchId,id:entry.id,taskKey:entry.taskKey,state:'running',priority:entry.priority,promoted:true})
      }
    }
    for(const ch of touchedChannels) pump(ch)
    return {ok:true,action:'promote',matched:results.length,items:results}
  }

  function status() {
    const now=Date.now()
    const channelList=[]
    let totalQueued=0
    for(const ch of channels.values()) {
      const queuedByPriority=[0,0,0,0]
      for(const e of ch.queue) queuedByPriority[e.priority]++
      totalQueued+=ch.queue.length
      if(!ch.queue.length&&!ch.running.size&&!ch.fgActive&&ch.cooldownUntil<=now) continue
      channelList.push({
        channel:ch.key,
        isCli:ch.isCli,
        effectiveLimit:ch.effectiveLimit,
        hardCap:ch.hardCap,
        fgActive:ch.fgActive,
        fgWarming:ch.fgWarming,
        inFlight:ch.running.size,
        queued:ch.queue.length,
        queuedByPriority:{
          p0:queuedByPriority[0],
          p1:queuedByPriority[1],
          p2:queuedByPriority[2],
          p3:queuedByPriority[3]
        },
        cooldownMs:Math.max(0,ch.cooldownUntil-now)
      })
    }
    return {
      totalInFlight,
      totalCliInFlight,
      totalQueued,
      activeBatches:batches.size,
      channels:channelList
    }
  }

  function shutdown() {
    for(const ch of channels.values()) {
      if(ch.wakeTimer) {clearTimeout(ch.wakeTimer);ch.wakeTimer=null}
    }
    for(const batch of [...batches.values()]) {
      batch.aborted=true
      for(const entry of batch.entries) {
        if(entry.state==='running'&&entry.ctl) entry.ctl.abort()
        entriesById.delete(entry.uid)
      }
      batch.remaining=0
      cleanupBatchIfDone(batch)
    }
    channels.clear()
  }

  return {
    PRIORITY,
    PRIORITY_NAMES,
    normalizePriority,
    channelOf,
    prefixKeyOf,
    beginForeground,
    submitBatch,
    control,
    status,
    shutdown
  }
}

module.exports={
  PRIORITY,
  PRIORITY_NAMES,
  normalizePriority,
  channelOf,
  prefixKeyOf,
  createScheduler
}
