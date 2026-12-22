'use strict'
// MCP stdio server used as Claude Code's --permission-prompt-tool. Each permission
// prompt is forwarded over a private Unix socket to the ForkLearn run that started
// this Claude process, and the user's decision comes back the same way.
const net=require('node:net')
const {createInterface}=require('node:readline')

const socket=process.env.FORKLEARN_APPROVE_SOCKET
const send=obj=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...obj})+'\n')

function ask(request) {
  return new Promise(resolve=>{
    if(!socket) return resolve('deny')
    const conn=net.connect(socket)
    let buf=''
    conn.setEncoding('utf8')
    conn.on('connect',()=>conn.write(JSON.stringify(request)+'\n'))
    conn.on('data',d=>{
      buf+=d
      if(!buf.includes('\n')) return
      conn.end()
      try {resolve(JSON.parse(buf).decision)} catch {resolve('deny')}
    })
    conn.on('error',()=>resolve('deny'))
    conn.on('close',()=>resolve('deny'))
  })
}

createInterface({input:process.stdin}).on('line',async line=>{
  let msg
  try {msg=JSON.parse(line)} catch {return}
  if(msg.id===undefined) return
  const reply=result=>send({id:msg.id,result})
  if(msg.method==='initialize') return reply({protocolVersion:msg.params?.protocolVersion||'2024-11-05',
    capabilities:{tools:{}},serverInfo:{name:'forklearn',version:'0.3.0'}})
  if(msg.method==='tools/list') return reply({tools:[{name:'approve',description:'Ask the ForkLearn user to approve a tool call',
    inputSchema:{type:'object',properties:{tool_name:{type:'string'},input:{type:'object'},tool_use_id:{type:'string'}},required:['tool_name','input']}}]})
  if(msg.method==='tools/call') {
    const {tool_name:tool='',input={}}=msg.params?.arguments||{}
    const decision=await ask({tool,input})
    const allowed=decision==='allow'||decision==='allow_session'
    return reply({content:[{type:'text',text:JSON.stringify(allowed
      ?{behavior:'allow',updatedInput:input}
      :{behavior:'deny',message:'用户在 ForkLearn 中拒绝了这次操作。不要换一种方式绕过。'})}]})
  }
  if(msg.method==='ping') return reply({})
  send({id:msg.id,error:{code:-32601,message:'Method not found'}})
})
