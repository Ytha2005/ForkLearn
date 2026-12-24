'use strict'
// Persistent local port resolution, conflict diagnosis (Windows Hyper-V/WSL2 excludedportrange EACCES & EADDRINUSE),
// and safe bindable fallback port probing for the ForkLearn desktop shell.
const net=require('node:net')
const {dirname}=require('node:path')
const {existsSync,mkdirSync,readFileSync,renameSync,writeFileSync}=require('node:fs')

const DEFAULT_PORT=4818
const SMOKE_PORT=14818
const CANDIDATE_PORTS=Object.freeze([
  14818,24818,34818,44818,
  18418,28418,38418,48418,
  4819,4820,14819,24819
])

function isValidPort(val) {
  const n=Number(val)
  return Number.isInteger(n)&&n>1024&&n<65535
}

function readSavedPort(configPath) {
  if(!configPath||!existsSync(configPath)) return 0
  try {
    const obj=JSON.parse(readFileSync(configPath,'utf8'))
    return isValidPort(obj?.port)?Number(obj.port):0
  } catch {
    return 0
  }
}

function writeSavedPort(configPath,port,meta={}) {
  if(!configPath) throw Error('缺少端口配置路径')
  if(!isValidPort(port)) throw Error('非法端口号：'+port)
  mkdirSync(dirname(configPath),{recursive:true})
  const payload={
    port:Number(port),
    ...(isValidPort(meta.previousPort)?{previousPort:Number(meta.previousPort)}:{}),
    ...(meta.reason?{reason:String(meta.reason)}:{}),
    updatedAt:new Date().toISOString()
  }
  const tmp=configPath+'.tmp.'+process.pid
  writeFileSync(tmp,JSON.stringify(payload,null,2)+'\n','utf8')
  renameSync(tmp,configPath)
  return payload
}

function resolveInitialPort({envPort=0,configPath='',smoke=false}={}) {
  if(isValidPort(envPort)) return {port:Number(envPort),source:'env'}
  if(smoke) return {port:SMOKE_PORT,source:'smoke'}
  const saved=readSavedPort(configPath)
  if(isValidPort(saved)) return {port:saved,source:'config'}
  return {port:DEFAULT_PORT,source:'default'}
}

function classifyListenError(stderrText,port) {
  const text=String(stderrText||'')
  const isEacces=/\bEACCES\b|code=EACCES|permission denied/i.test(text)
  const isAddrInUse=/\bEADDRINUSE\b|code=EADDRINUSE|address already in use/i.test(text)
  if(isEacces) return {kind:'eacces',isPortError:true,port:Number(port)||DEFAULT_PORT}
  if(isAddrInUse) return {kind:'eaddrinuse',isPortError:true,port:Number(port)||DEFAULT_PORT}
  return {kind:'other',isPortError:false,port:Number(port)||DEFAULT_PORT}
}

function canBindPort(port,host='127.0.0.1') {
  if(!isValidPort(port)) return Promise.resolve(false)
  return new Promise(resolve=>{
    const srv=net.createServer()
    srv.unref()
    let settled=false
    const done=ok=>{
      if(settled) return
      settled=true
      try { srv.close() } catch {}
      resolve(ok)
    }
    srv.once('error',()=>done(false))
    srv.once('listening',()=>done(true))
    try { srv.listen(Number(port),host) } catch { done(false) }
  })
}

async function findAvailablePort({exclude=[],candidates=CANDIDATE_PORTS,host='127.0.0.1',probe=canBindPort}={}) {
  const skip=new Set((exclude||[]).map(Number).filter(Number.isInteger))
  for(const p of candidates) {
    if(skip.has(p)||!isValidPort(p)) continue
    if(await probe(p,host)) return p
  }
  // Fallback to OS-assigned ephemeral loopback port if every preset candidate is unavailable.
  return new Promise(resolve=>{
    const srv=net.createServer()
    srv.unref()
    srv.once('error',()=>resolve(0))
    srv.once('listening',()=>{
      const addr=srv.address()
      const picked=typeof addr==='object'&&addr?Number(addr.port):0
      try { srv.close() } catch {}
      resolve(isValidPort(picked)&&!skip.has(picked)?picked:0)
    })
    try { srv.listen(0,host) } catch { resolve(0) }
  })
}

function buildPortConflictGuidance({kind='eaddrinuse',port=DEFAULT_PORT,altPort=0,fromEnv=false,isWin=process.platform==='win32'}={}) {
  const isEacces=kind==='eacces'
  const title=`本地端口 ${port} 无法监听`
  const message=isEacces
    ? `端口 ${port} 被系统保留或禁止监听`+(isWin?'（常见于开启了 WSL2 / Hyper-V / Docker 的 Windows 设备）':'')
    : `端口 ${port} 已被其他程序或旧版 ForkLearn 占用`
  const lines=[]
  if(isEacces&&isWin) {
    lines.push(`Windows 可能会将 ${port} 所在区间划入系统保留端口（可运行 netsh interface ipv4 show excludedportrange protocol=tcp 查看）。`)
  } else if(isEacces) {
    lines.push(`当前系统安全策略或防火墙阻止了本机监听 127.0.0.1:${port}。`)
  } else {
    lines.push(`如果已有旧版 ForkLearn 在后台运行，请先退出后再重试；如果被其他软件占用，也可切换到一个新的固定端口。`)
  }
  if(fromEnv) {
    lines.push(`当前端口来自环境变量 FORKLEARN_PORT=${port}，请将其修改为其他未被占用/保留的端口（1025–65534）后重新启动。`)
  } else if(isValidPort(altPort)) {
    lines.push(`点击「改用固定端口 ${altPort} 并启动」后，ForkLearn 会把 ${altPort} 持久化写入本机配置，后续每次启动都会固定使用该端口。`)
    lines.push(`提示：若您此前已在 ${port} 端口保存过课程数据，切换端口后可在「设置 → 外观与数据」一键恢复最近的本地自动备份，或释放 ${port} 端口后点击「重试端口 ${port}」。`)
  } else {
    lines.push(`也可通过设置环境变量 FORKLEARN_PORT 指定可用端口（例如 14818 或 24818）后重新启动。`)
  }
  return {title,message,detail:lines.join('\n\n')}
}

module.exports={
  DEFAULT_PORT,
  SMOKE_PORT,
  CANDIDATE_PORTS,
  isValidPort,
  readSavedPort,
  writeSavedPort,
  resolveInitialPort,
  classifyListenError,
  canBindPort,
  findAvailablePort,
  buildPortConflictGuidance
}
