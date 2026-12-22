'use strict'
// Request trace: one line per step of a model request (received, assistant started, first output,
// finished), so a request that hangs shows where it stopped. Never records prompts, answers, keys or
// paths. Kept to about 1 MB: the previous file is kept as requests.log.1.
const fs=require('node:fs')
const {join}=require('node:path')

function tracer(dir) {
  if(!dir) return ()=>{}
  const file=join(dir,'requests.log')
  let ready=false
  return (event,fields={})=>{
    try {
      if(!ready) {fs.mkdirSync(dir,{recursive:true,mode:0o700});ready=true}
      try {if(fs.statSync(file).size>1048576) fs.renameSync(file,file+'.1')} catch {}
      const parts=Object.entries(fields).filter(([,v])=>v!==undefined&&v!=='').map(([k,v])=>k+'='+String(v).replace(/\s+/g,'_').slice(0,80))
      fs.appendFileSync(file,new Date().toISOString()+' '+event+(parts.length?' '+parts.join(' '):'')+'\n',{mode:0o600})
    } catch {}
  }
}

module.exports={tracer}
