'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const net=require('node:net')
const fs=require('node:fs')
const {spawn}=require('node:child_process')
const {mkdtempSync}=require('node:fs')
const {rm}=require('node:fs/promises')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {
  DEFAULT_PORT,
  SMOKE_PORT,
  isValidPort,
  readSavedPort,
  writeSavedPort,
  resolveInitialPort,
  classifyListenError,
  canBindPort,
  findAvailablePort,
  buildPortConflictGuidance
}=require('../port-config')

const tmp=t=>{
  const dir=mkdtempSync(join(tmpdir(),'fl-port-cfg-'))
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:12,retryDelay:80}))
  return dir
}

test('port-config.js 端口优先级解析、持久化读写与损坏文件容错',t=>{
  const dir=tmp(t)
  const cfgPath=join(dir,'shell','port.json')

  assert.equal(isValidPort(4818),true)
  assert.equal(isValidPort(1024),false)
  assert.equal(isValidPort(65535),false)
  assert.equal(isValidPort('abc'),false)

  // Default & smoke without saved config
  assert.deepEqual(resolveInitialPort({configPath:cfgPath}),{port:DEFAULT_PORT,source:'default'})
  assert.deepEqual(resolveInitialPort({configPath:cfgPath,smoke:true}),{port:SMOKE_PORT,source:'smoke'})
  assert.deepEqual(resolveInitialPort({envPort:19999,configPath:cfgPath,smoke:true}),{port:19999,source:'env'})

  // Persist fixed port and verify reload
  const saved=writeSavedPort(cfgPath,24818,{previousPort:4818,reason:'eacces'})
  assert.equal(saved.port,24818)
  assert.equal(saved.previousPort,4818)
  assert.equal(saved.reason,'eacces')
  assert.equal(readSavedPort(cfgPath),24818)
  assert.deepEqual(resolveInitialPort({configPath:cfgPath}),{port:24818,source:'config'})
  // Env override still wins over saved config
  assert.deepEqual(resolveInitialPort({envPort:25000,configPath:cfgPath}),{port:25000,source:'env'})

  // Corrupt port.json falls back cleanly to 4818
  fs.writeFileSync(cfgPath,'{not-json','utf8')
  assert.equal(readSavedPort(cfgPath),0)
  assert.deepEqual(resolveInitialPort({configPath:cfgPath}),{port:DEFAULT_PORT,source:'default'})
})

test('port-config.js 精准识别 Windows EACCES 系统保留端口与 EADDRINUSE 并生成中文排查指引',()=>{
  const eacces1=classifyListenError('[ForkLearn listen-error] code=EACCES port=4818 message=listen EACCES: permission denied 127.0.0.1:4818',4818)
  assert.equal(eacces1.kind,'eacces')
  assert.equal(eacces1.isPortError,true)

  const eacces2=classifyListenError("Error: listen EACCES: permission denied 127.0.0.1:4818\n  syscall: 'listen'",4818)
  assert.equal(eacces2.kind,'eacces')
  assert.equal(eacces2.isPortError,true)

  const busy=classifyListenError('[ForkLearn listen-error] code=EADDRINUSE port=4818',4818)
  assert.equal(busy.kind,'eaddrinuse')
  assert.equal(busy.isPortError,true)

  const other=classifyListenError('SyntaxError: unexpected token',4818)
  assert.equal(other.kind,'other')
  assert.equal(other.isPortError,false)

  const winGuide=buildPortConflictGuidance({kind:'eacces',port:4818,altPort:14818,isWin:true})
  assert.match(winGuide.message,/系统保留|WSL2|Hyper-V/)
  assert.match(winGuide.detail,/excludedportrange/)
  assert.match(winGuide.detail,/14818/)
  assert.match(winGuide.detail,/自动备份/)

  const envGuide=buildPortConflictGuidance({kind:'eacces',port:4818,fromEnv:true,isWin:true})
  assert.match(envGuide.detail,/FORKLEARN_PORT=4818/)
})

test('findAvailablePort 真实跳过已占用端口并返回可绑定的回环固定端口',async t=>{
  // Occupy a real ephemeral loopback port first
  const blocker=net.createServer()
  await new Promise((ok,no)=>blocker.once('error',no).listen(0,'127.0.0.1',ok))
  t.after(()=>new Promise(ok=>blocker.close(()=>ok())))
  const busyPort=blocker.address().port

  assert.equal(await canBindPort(busyPort,'127.0.0.1'),false)

  // Candidate list starts with busyPort -> must skip it and pick the next free port
  const freeServer=net.createServer()
  await new Promise((ok,no)=>freeServer.once('error',no).listen(0,'127.0.0.1',ok))
  const secondPort=freeServer.address().port
  await new Promise(ok=>freeServer.close(()=>ok()))

  const picked=await findAvailablePort({
    exclude:[4818],
    candidates:[4818,busyPort,secondPort]
  })
  assert.notEqual(picked,4818)
  assert.notEqual(picked,busyPort)
  assert.equal(await canBindPort(picked,'127.0.0.1'),true)
})

test('server.js 端口冲突时输出结构化 listen-error 码，且补丁/更新弹窗/新建学习主题模型选择源码不变量完整',async t=>{
  // 1. Real server.js child process trying to bind an occupied port outputs [ForkLearn listen-error] code=EADDRINUSE
  const blocker=net.createServer()
  await new Promise((ok,no)=>blocker.once('error',no).listen(0,'127.0.0.1',ok))
  t.after(()=>new Promise(ok=>blocker.close(()=>ok())))
  const busyPort=blocker.address().port

  const childRes=await new Promise(resolve=>{
    const p=spawn(process.execPath,[join(__dirname,'../server.js')],{
      env:{...process.env,PORT:String(busyPort)},
      stdio:['ignore','pipe','pipe']
    })
    let stderr=''
    p.stderr.on('data',d=>{stderr+=d})
    const timer=setTimeout(()=>{try{p.kill()}catch{}},8000)
    p.on('exit',code=>{clearTimeout(timer);resolve({code,stderr})})
  })
  assert.notEqual(childRes.code,0)
  const parsed=classifyListenError(childRes.stderr,busyPort)
  assert.equal(parsed.isPortError,true,'server.js 监听冲突应输出可识别的端口错误码：'+childRes.stderr)
  assert.equal(parsed.kind,'eaddrinuse')

  // 2. Patch packaging & source invariants
  const {collectPatchFiles}=require('../hot-updater')
  const patchFiles=collectPatchFiles(join(__dirname,'..'))
  assert.ok(patchFiles.some(f=>f.path==='port-config.js'),'热更补丁应包含 port-config.js')

  const mainSrc=fs.readFileSync(join(__dirname,'../desktop/main.js'),'utf8')
  assert.match(mainSrc,/startWithPortRecovery/,'desktop/main.js 应支持端口冲突交互恢复与持久化')
  assert.match(mainSrc,/FORKLEARN_AUTO_UPDATE_UI/,'desktop/main.js 应向服务端传递自动更新弹窗开关')

  const appSrc=fs.readFileSync(join(__dirname,'../web/app.js'),'utf8')
  assert.match(appSrc,/感谢各位小伙伴的反馈和建议/,'更新弹窗与设置页检查更新应包含致谢文案')
  assert.match(appSrc,/function openUpdateModal\(/,'web/app.js 应内置统一更新弹窗')
  assert.match(appSrc,/function startAutoUpdatePoller\(/,'web/app.js 应内置启动 0ms 即检与定时轮询')
  assert.match(appSrc,/mandatoryUpdateActive/,'更新弹窗应保留对不兼容强制完整包的锁定能力')
  assert.match(appSrc,/r\.mode==='full'&&r\.mandatory===true/,'前端必须确保热更新与 mode=shell 均允许临时跳过，仅不兼容强制完整包阻塞')
  assert.match(appSrc,/UPDATE_REMIND_BACKOFF_MS=\[60\*60\*1000,2\*60\*60\*1000,4\*60\*60\*1000\]/,'前端应内置更慢的递增延期提醒周期（1h→2h→4h）')
  assert.match(appSrc,/addEventListener\('cancel'/,'强制完整包弹窗应拦截 Escape 键关闭')
  assert.match(appSrc,/runAutoUpdateCheck\(\{isStartup:true\}\)/,'启动时应 0ms 立即检查更新')
  assert.match(appSrc,/function onDialogClosed\(\)[\s\S]*closePopover[\s\S]*addEventListener\('close',onDialogClosed\)/,'关闭弹窗时应同步及异步兜底收起内部弹出的模型选择器')

  const studySrc=fs.readFileSync(join(__dirname,'../web/study.js'),'utf8')
  const createBlock=studySrc.slice(studySrc.indexOf('function create(){'),studySrc.indexOf('function welcome(){'))
  assert.match(createBlock,/enginePicker\(/,'新建学习主题弹窗必须提供模型选择器')
  assert.match(createBlock,/createTopicNode\(title,\{engine:/,'创建学习主题应把所选模型写入主题偏好')

  const styleBlock=studySrc.slice(studySrc.indexOf('function buildTopicStyleCard('),studySrc.indexOf('const depthTrack=buildSegTrack'))
  assert.match(styleBlock,/enginePicker\(/,'课程配置卡片应支持直接切换当前模型')
})
