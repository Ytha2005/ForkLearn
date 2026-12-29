'use strict'
const fs=require('node:fs/promises')
const {constants}=require('node:fs')
const {homedir}=require('node:os')
const {join,basename,dirname,isAbsolute}=require('node:path')
const {createHash}=require('node:crypto')
const F=require('./web/core.js')
const codex=require('./codex')

const dirs={
  codex:[[join(process.env.CODEX_HOME||join(homedir(),'.codex'),'sessions'),3]],
  claude:[[join(process.env.CLAUDE_CONFIG_DIR||join(homedir(),'.claude'),'projects'),1]],
  agy:['antigravity','antigravity-ide','antigravity-cli'].map(name=>[join(homedir(),'.gemini',name,'brain'),1]),
  workbuddy:[]
}
const hash=text=>createHash('sha256').update(text).digest('hex')
const stamp=stat=>stat.size+'-'+stat.mtimeMs
async function listFiles(engine,base,depth) {
  const files=[]
  async function visit(dir,d) {
    const entries=await fs.readdir(dir,{withFileTypes:true}).catch(()=>[])
    for(const entry of entries) {
      const path=join(dir,entry.name)
      if(d>0&&entry.isDirectory()) {
        if(engine==='agy') files.push(join(path,'.system_generated/logs/transcript.jsonl'))
        else await visit(path,d-1)
      } else if(d===0&&entry.isFile()&&entry.name.endsWith('.jsonl')) files.push(path)
    }
  }
  await visit(base,depth)
  return files
}
function chat(row) {
  try {
    const {role,text}=F.parse(JSON.stringify(row)).messages[0]
    return {role,text}
  } catch {return null}
}
async function read(file,limit=Infinity) {
  const fd=await fs.open(file,constants.O_RDONLY|constants.O_NOFOLLOW)
  const messages=[],fallback=[]
  let nativeId,cwd
  try {
    const info=await fd.stat()
    if(!info.isFile()) throw Error('不可读取的记录')
    for await(const line of fd.readLines({autoClose:false})) {
      if(!line.trim()) continue
      let row
      try {row=JSON.parse(line)} catch {continue}
      if(!row) continue
      if(row.type==='session_meta') {nativeId=row.payload?.id;cwd=row.payload?.cwd}
      if(!['response_item','event_msg','user','assistant','USER_INPUT','PLANNER_RESPONSE'].includes(row.type)) continue
      if(row.type==='response_item'&&row.payload?.type!=='message') continue
      if(row.type==='event_msg'&&!['user_message','agent_message'].includes(row.payload?.type)) continue
      const m=chat(row)
      if(!m || (limit===1&&m.role!=='user')) continue
      if(row.sessionId&&basename(file)===row.sessionId+'.jsonl') {nativeId=row.sessionId;cwd=row.cwd||cwd}
      const group=row.type==='event_msg'?fallback:messages
      group.push(m)
      if(group.length>=limit) break
    }
    return {messages:messages.length?messages:fallback,version:stamp(info),nativeId,cwd}
  } finally {await fd.close()}
}
function library(roots=dirs) {
  const paths=new Map()
  async function index(engine) {
    if(!Object.hasOwn(roots,engine)) throw Error('未知来源')
    const items=[]
    const indexed=new Set()
    if(engine==='codex'&&roots===dirs) {
      for(const row of codex.threads()) {
        const key=hash(row.rollout_path||'codex:'+row.id)
        const info={engine,nativeId:row.id,indexed:true,cwd:row.cwd}
        paths.set(key,info)
        indexed.add(row.id)
        items.push({key,modified:row.updated_at*1000,project:basename(row.cwd||''),title:row.title||''})
      }
    }
    for(const [root,depth] of roots[engine]) {
      const base=await fs.realpath(root).catch(()=>null)
      if(!base) continue
      for(const file of await listFiles(engine,base,depth)) {
        const info=await fs.lstat(file).catch(()=>null)
        if(!info?.isFile()||!info.size) continue
        if(await fs.realpath(file).catch(()=>null)!==file) continue
        const key=hash(file)
        const entry={file,engine}
        if(engine==='codex') {
          if(indexed.has(basename(file,'.jsonl').slice(-36))||paths.get(key)?.indexed) {
            if(paths.get(key)?.indexed) paths.get(key).file=file
            continue
          }
        }
        if(engine==='agy'&&basename(dirname(base))==='antigravity-cli')
          entry.nativeId=basename(dirname(dirname(dirname(file))))
        const project=engine==='claude'?basename(dirname(file)).split('-').slice(-2).join('-'):''
        paths.set(key,entry)
        items.push({key,modified:info.mtimeMs,project})
      }
    }
    return items.sort((a,b)=>b.modified-a.modified)
  }
  async function list(engine,offset=0) {
    const items=await index(engine)
    const page=items.slice(offset,offset+32)
    await Promise.all(page.map(async item=>{
      const {file}=paths.get(item.key)
      const data=!item.title&&file?await read(file,1).catch(()=>null):null
      const title=F.clean('user',item.title)||data?.messages[0]?.text||item.project||'本地会话'
      item.title=F.cut(title.replace(/\s+/g,' '),80)
    }))
    return {items:page,total:items.length}
  }
  async function lookup(engine,key) {
    if(!paths.has(key)) await index(engine)
    const info=paths.get(key)
    if(!info||info.engine!==engine) throw Error('没有找到原会话')
    if(!info.indexed&&(!info.file||await fs.realpath(info.file)!==info.file)) throw Error('会话已不在原位置')
    return info
  }
  async function get(engine,key,version) {
    const info=await lookup(engine,key)
    let data
    if(info.indexed) {
      const rows=codex.items(info.nativeId)
      if(rows.length) {
        const tag='db-'+hash(JSON.stringify(rows))
        if(version===tag) return {unchanged:true}
        data={version:tag,messages:rows.map(chat).filter(Boolean)}
      }
    }
    if(!data?.messages.length&&info.file&&await fs.realpath(info.file)===info.file) {
      if(version===stamp(await fs.lstat(info.file))) return {unchanged:true}
      data=await read(info.file)
      if(codex.uuid(data.nativeId)) {info.nativeId=data.nativeId;info.cwd=data.cwd}
    }
    if(!data?.messages.length) throw Error('该会话暂时没有可读取的问答正文')
    return {messages:data.messages,version:data.version,native:codex.uuid(info.nativeId),
      codexId:engine==='codex'?info.nativeId:undefined}
  }
  async function resume(engine,key) {
    const info=await lookup(engine,key)
    if(!info.nativeId) await get(engine,key)
    if(!codex.uuid(info.nativeId)) throw Error('来源没有可恢复的会话编号，请仅在本页继续')
    const cwd=info.cwd&&isAbsolute(info.cwd)&&await fs.stat(info.cwd).then(s=>s.isDirectory(),()=>false)?info.cwd:undefined
    if(engine==='claude'&&!cwd) throw Error('Claude 原项目目录不存在，请仅在本页继续')
    return {id:info.nativeId,cwd}
  }
  return {get,list,resume}
}
module.exports={library}
