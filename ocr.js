'use strict'
// Loaded on demand in an isolated worker process so onnxruntime-node never destabilizes server.js.
const {spawn}=require('node:child_process')
const {accessSync,constants}=require('node:fs')
const {join,delimiter}=require('node:path')
const {tmpdir,homedir}=require('node:os')
const fs=require('node:fs/promises')

const workerScript=join(__dirname,'ocr-worker.js')
let worker=null, reqId=0, inflight=null, queue=Promise.resolve(), waiting=0

// Prefer standard system Node (uses macOS system malloc instead of Electron's PartitionAlloc which can SIGTRAP on large ONNX arenas),
// falling back to Electron's bundled Node runtime when system Node is absent.
function workerRuntime(){
  if(!process.versions.electron) return {exec:process.execPath,env:{...process.env}}
  const isWin=process.platform==='win32'
  const exe=isWin?'node.exe':'node'
  const dirs=[...(process.env.PATH||'').split(delimiter),...(isWin?[]:['/opt/homebrew/bin','/usr/local/bin',join(homedir(),'.nvm/current/bin')])]
  for(const d of dirs.filter(Boolean)){
    const cand=join(d,exe)
    try{accessSync(cand,isWin?constants.F_OK:constants.X_OK);return {exec:cand,env:{...process.env,ELECTRON_RUN_AS_NODE:''}}}catch{}
  }
  return {exec:process.execPath,env:{...process.env,ELECTRON_RUN_AS_NODE:'1'}}
}

function ensureWorker(){
  if(worker&&worker.connected&&!worker.killed) return worker
  const {exec,env}=workerRuntime()
  if(!env.ELECTRON_RUN_AS_NODE) delete env.ELECTRON_RUN_AS_NODE
  const child=spawn(exec,[workerScript],{stdio:['ignore','ignore','pipe','ipc'],env,windowsHide:true})
  let errBuf=''
  child.stderr?.on('data',d=>{errBuf=(errBuf+d).slice(-1000)})
  child.on('message',msg=>{
    if(!inflight||!msg||msg.id!==inflight.id)return
    const cur=inflight; inflight=null
    clearTimeout(cur.timer)
    if(msg.ok) cur.resolve({lines:msg.lines||[]})
    else cur.reject(Error(msg.error||'文字识别失败'))
  })
  const failAll=reason=>{
    if(worker===child) worker=null
    if(!inflight)return
    const cur=inflight; inflight=null
    clearTimeout(cur.timer)
    cur.reject(Error(reason))
  }
  child.on('error',err=>failAll('无法启动识别进程：'+err.message))
  child.on('exit',(code,sig)=>failAll('文字识别进程意外退出（'+(sig||code)+'）'+(errBuf?': '+errBuf.trim().split('\n').pop():'')))
  child.unref?.()
  worker=child
  return child
}

async function recognize(buf){
  if(waiting>=32)throw Error('识别队列已满，请稍后重试')
  waiting++
  const job=queue.then(async()=>{
    const dir=await fs.mkdtemp(join(tmpdir(),'forklearn-ocr-'))
    try{
      const file=join(dir,'page.png')
      await fs.writeFile(file,buf,{mode:0o600})
      const child=ensureWorker()
      const id=++reqId
      return await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>{
          if(inflight?.id===id){
            inflight=null
            try{child.kill('SIGKILL')}catch{}
            if(worker===child) worker=null
            reject(Error('文字识别超时，请重试'))
          }
        },45000)
        inflight={id,resolve,reject,timer}
        child.send({id,file},err=>{
          if(err&&inflight?.id===id){
            inflight=null; clearTimeout(timer)
            reject(Error('文字识别通信失败：'+err.message))
          }
        })
      })
    } finally {await fs.rm(dir,{recursive:true,force:true})}
  })
  queue=job.catch(()=>{}).finally(()=>waiting--)
  return job
}

async function readPng(req){
  if(req.headers['content-type']!=='image/png')throw Error('请提供 PNG 图片')
  const buffers=[]
  let size=0
  for await(const chunk of req){
    if((size+=chunk.length)>16*1024*1024)throw Error('图片过大')
    buffers.push(chunk)
  }
  const buf=Buffer.concat(buffers)
  if(buf.length<33||buf.toString('hex',0,8)!=='89504e470d0a1a0a'||buf.toString('ascii',12,16)!=='IHDR'||
     !buf.readUInt32BE(16)||!buf.readUInt32BE(20)||Math.max(buf.readUInt32BE(16),buf.readUInt32BE(20))>2500)
    throw Error('图片格式或尺寸不正确')
  return buf
}
module.exports={recognize,readPng}
