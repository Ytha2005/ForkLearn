'use strict'
// ForkLearn desktop shell: boots server.js from a verified userData hot-update overlay
// (if newer than the installed shell) with automatic crash rollback, and shows it in one window.
const {app,BrowserWindow,Menu,dialog,shell,session,safeStorage,nativeTheme}=require('electron')
const {fork}=require('node:child_process')
const {join,delimiter,resolve}=require('node:path')
const {tmpdir}=require('node:os')
const {randomUUID}=require('node:crypto')
const {existsSync,readFileSync,writeFileSync}=require('node:fs')

const smoke=process.argv.includes('--smoke')
const envPort=Number(process.env.FORKLEARN_PORT||0)
const baseRoot=existsSync(join(__dirname,'server.js'))?__dirname:join(__dirname,'..')
const shellVersion=(()=>{try{return JSON.parse(readFileSync(join(baseRoot,'package.json'),'utf8')).version||'1.0.0'}catch{return '1.0.0'}})()
const {initDesktopVaultKey}=require(join(baseRoot,'vault.js'))
const {renderOfficeToPdfInElectron}=require(join(baseRoot,'office-pdf.js'))
const proxyFetch=existsSync(join(baseRoot,'proxy-fetch.js'))?require(join(baseRoot,'proxy-fetch.js')).proxyFetch:fetch
const {
  resolveInitialPort,
  writeSavedPort,
  classifyListenError,
  findAvailablePort,
  buildPortConflictGuidance
}=require(join(baseRoot,'port-config.js'))
const {
  DEFAULT_MANIFEST_URLS,
  prepareBootTarget,
  markBootHealthy,
  rollbackActiveUpdate,
  checkForHotUpdate,
  downloadAndInstallHotUpdate
}=require(join(baseRoot,'hot-updater.js'))

app.setName('ForkLearn')
if(process.env.FORKLEARN_APP_DATA) app.setPath('appData',process.env.FORKLEARN_APP_DATA)
// Keep Chromium's profile apart from ForkLearn's own data folder.
app.setPath('userData',join(app.getPath('appData'),'ForkLearn','shell'))
const updatesDir=process.env.FORKLEARN_UPDATES_DIR||join(app.getPath('appData'),'ForkLearn','updates')
const portConfigFile=()=>join(app.getPath('userData'),'port.json')
// Fixed per-install port: saved trees live in the origin's IndexedDB, so once chosen the port persists in port.json.
const initialPort=resolveInitialPort({envPort,configPath:portConfigFile(),smoke})
let port=initialPort.port
let portSource=initialPort.source
const currentOrigin=()=>`http://127.0.0.1:${port}`

let server=null, win=null, quitting=false, serverRestarts=0, vaultKeyHex='', renderRecoverTimes=[]
let pageReady=false
const extractDeepLink=argv=>{
  if(!Array.isArray(argv)) return ''
  for(const arg of argv){
    const s=String(arg||'').trim()
    if(s.length<=2048&&/^forklearn:\/\/import(?:\?[^\r\n]*)?$/i.test(s)) return s
  }
  return ''
}
let pendingDeepLink=smoke?'':extractDeepLink(process.argv)
function dispatchDeepLink(rawUrl){
  const s=String(rawUrl||'').trim()
  if(smoke||!s||s.length>2048||!/^forklearn:\/\/import(?:\?[^\r\n]*)?$/i.test(s)) return
  pendingDeepLink=s
  if(!win||win.isDestroyed()) return
  if(process.env.FORKLEARN_HEADLESS!=='1') {
    if(win.isMinimized()) win.restore()
    win.show()
    win.focus()
  }
  if(!pageReady) return
  const lit=JSON.stringify(s)
  pendingDeepLink=''
  win.webContents.executeJavaScript(
    `window.__forklearnPendingDeepLink=${lit};window.dispatchEvent(new CustomEvent('forklearn-deeplink',{detail:{url:${lit}}}));`
  ).catch(()=>{ pendingDeepLink=s })
}
let activeTarget=smoke
  ?{root:baseRoot,version:shellVersion,shellVersion,isHotPatched:false,rolledBackFrom:''}
  :prepareBootTarget({baseRoot,updatesDir,shellVersion})
const boundsFile=()=>join(app.getPath('userData'),'window.json')

function fail(reason) {
  if(quitting) return
  quitting=true
  if(smoke) console.log('Smoke test failed: '+reason)
  else dialog.showErrorBox('无法启动 ForkLearn',reason)
  server?.kill()
  app.exit(1)
}

function relaunchForUpdate() {
  quitting=true
  try { server?.kill() } catch {}
  app.relaunch()
  app.exit(0)
}

function start(attempt=0) {
  return new Promise((ok,bad)=>{
    const target=activeTarget
    const baseNodeModules=join(baseRoot,'node_modules')
    const nodePath=[baseNodeModules,process.env.NODE_PATH].filter(Boolean).join(delimiter)
    server=fork(join(target.root,'server.js'),[],{
      cwd:target.root,
      silent:true,
      env:{
        ...process.env,
        PORT:String(port),
        ELECTRON_RUN_AS_NODE:'1',
        NODE_USE_ENV_PROXY:'1',
        FORKLEARN_BASE_ROOT:baseRoot,
        FORKLEARN_ACTIVE_ROOT:target.root,
        FORKLEARN_SHELL_VERSION:shellVersion,
        FORKLEARN_UPDATES_DIR:updatesDir,
        NODE_PATH:nodePath
      }
    })
    let ready=false, log=''
    const sendInit=()=>{
      try { server?.send({type:'init-desktop',vaultKeyHex,hasBuiltinOffice:true}) } catch {}
    }
    server.on('message',async msg=>{
      if(msg?.type==='server-boot') return sendInit()
      if(msg?.type==='relaunch-for-update') return relaunchForUpdate()
      if(msg?.type==='office-render-pdf'&&msg.id) {
        try {
          const pdfBuf=await renderOfficeToPdfInElectron({
            BrowserWindow,session,
            jobUrl:msg.jobUrl,inPath:msg.inPath,ext:msg.ext,timeoutMs:msg.timeoutMs
          })
          const outPath=join(tmpdir(),'fl-ipc-pdf-'+randomUUID().slice(0,10)+'.pdf')
          writeFileSync(outPath,pdfBuf,{mode:0o600})
          server?.send({type:'office-render-pdf-done',id:msg.id,ok:true,pdfPath:outPath})
        } catch(err) {
          server?.send({type:'office-render-pdf-done',id:msg.id,ok:false,error:err?.message||'内置渲染失败',code:err?.code||''})
        }
      }
    })
    server.stdout.on('data',d=>{
      if(!ready&&String(d).includes('ForkLearn')){
        ready=true
        if(!smoke) markBootHealthy({updatesDir,activeVersion:target.version})
        ok()
      }
    })
    server.stderr.on('data',d=>{log=(log+d).slice(-2000)})
    server.on('exit',()=>{
      if(quitting) return
      const listenErr=classifyListenError(log,port)
      const addrBusy=listenErr.isPortError
      const why=addrBusy
        ? buildPortConflictGuidance({kind:listenErr.kind,port,fromEnv:portSource==='env'}).message
        : '本地服务已退出。'+(log?'\n\n'+log.trim().split('\n').slice(-6).join('\n'):'')
      if(!ready) {
        // Automatic same-launch rollback: if a newly applied hot-update crashes before listening,
        // quarantine it and immediately boot from the previous healthy version / built-in shell.
        if(!addrBusy&&target.isHotPatched&&attempt<2) {
          const fb=rollbackActiveUpdate({updatesDir,failedVersion:target.version,baseRoot,shellVersion})
          activeTarget={...fb,shellVersion,rolledBackFrom:target.version}
          return start(attempt+1).then(ok,bad)
        }
        const err=new Error(why)
        if(addrBusy) err.portConflict=listenErr
        return bad(err)
      }
      if(!smoke&&!addrBusy&&serverRestarts<3) {
        serverRestarts++
        setTimeout(()=>{
          if(quitting) return
          start().then(()=>{serverRestarts=Math.max(0,serverRestarts-1)}).catch(e=>fail(e.message))
        },450)
        return
      }
      fail(why)
    })
  })
}

async function startWithPortRecovery() {
  for(let tries=0;tries<4;tries++) {
    try {
      return await start()
    } catch(err) {
      if(!err?.portConflict||smoke||quitting) throw err
      const kind=err.portConflict.kind
      if(portSource==='env') {
        const g=buildPortConflictGuidance({kind,port,fromEnv:true})
        throw new Error(`${g.message}\n\n${g.detail}`)
      }
      const altPort=await findAvailablePort({exclude:[port]})
      const g=buildPortConflictGuidance({kind,port,altPort,fromEnv:false})
      const buttons=altPort
        ? [`改用固定端口 ${altPort} 并启动`,`重试端口 ${port}`,'退出']
        : [`重试端口 ${port}`,'退出']
      const res=await dialog.showMessageBox({
        type:'warning',
        title:g.title,
        message:g.message,
        detail:g.detail,
        buttons,
        defaultId:0,
        cancelId:buttons.length-1
      })
      if(altPort&&res.response===0) {
        try { writeSavedPort(portConfigFile(),altPort,{previousPort:port,reason:kind}) } catch {}
        port=altPort
        portSource='config'
        continue
      }
      if((altPort&&res.response===1)||(!altPort&&res.response===0)) continue
      quitting=true
      app.exit(1)
      return
    }
  }
  throw new Error(`端口 ${port} 多次重试仍无法监听，请检查端口占用或通过环境变量 FORKLEARN_PORT 指定可用端口。`)
}

// Links leave the app: web pages and Codex thread links open in the system.
function external(url) {
  try {
    const u=new URL(url)
    if(['http:','https:'].includes(u.protocol)&&u.origin!==currentOrigin()) return shell.openExternal(url)
    if(u.protocol==='codex:'&&u.host==='threads'&&/^[0-9a-f-]{36}$/i.test(u.pathname.slice(1))) return shell.openExternal(url)
  } catch {}
}

function menu() {
  const dev=!app.isPackaged
  const isMac=process.platform==='darwin'
  const template=[
    ...(isMac?[{label:'ForkLearn',submenu:[{role:'about',label:'关于 ForkLearn'},{type:'separator'},
      {role:'hide',label:'隐藏 ForkLearn'},{role:'hideOthers',label:'隐藏其他'},{role:'unhide',label:'全部显示'},
      {type:'separator'},{role:'quit',label:'退出 ForkLearn'}]}]:[{label:'文件',submenu:[{role:'quit',label:'退出 ForkLearn'}]}]),
    {label:'编辑',submenu:[{role:'undo',label:'撤销'},{role:'redo',label:'重做'},{type:'separator'},
      {role:'cut',label:'剪切'},{role:'copy',label:'复制'},{role:'paste',label:'粘贴'},{role:'selectAll',label:'全选'}]},
    {label:'显示',submenu:[{role:'resetZoom',label:'实际大小'},{role:'zoomIn',label:'放大'},{role:'zoomOut',label:'缩小'},
      {type:'separator'},{role:'togglefullscreen',label:'全屏'},
      ...(dev?[{type:'separator'},{role:'reload',label:'重新载入'},{role:'toggleDevTools',label:'开发者工具'}]:[])]},
    {label:'窗口',submenu:[{role:'minimize',label:'最小化'},...(isMac?[{role:'zoom',label:'缩放'}]:[]),{role:'close',label:'关闭'}]}
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function setupHotUpdater() {
  if(smoke||(!app.isPackaged&&!process.env.FORKLEARN_UPDATE_URL)||process.env.FORKLEARN_DISABLE_AUTO_CHECK==='1') return
  const envUrl=String(process.env.FORKLEARN_UPDATE_URL||'').trim()
  const manifestUrls=envUrl?envUrl.split(',').map(s=>s.trim()).filter(Boolean):DEFAULT_MANIFEST_URLS
  const allowLocalHttp=Boolean(envUrl)
  setTimeout(async()=>{
    try{
      if(quitting||!win||win.isDestroyed()) return
      const info=await checkForHotUpdate({
        currentVersion:activeTarget.version,
        shellVersion,
        updatesDir,
        manifestUrls,
        fetchImpl:proxyFetch,
        allowLocalHttp
      })
      if(!info.available||quitting||!win||win.isDestroyed()) return
      if(info.mode==='hot') {
        const mb=info.size?`（增量补丁仅 ${(info.size/1024/1024).toFixed(1)} MB）`:''
        const notesTxt=String(info.notes||'').trim()
        const thanks=/感谢/.test(notesTxt)?'':'感谢各位小伙伴的反馈和建议！\n\n'
        const res=await dialog.showMessageBox(win,{
          type:'info',
          title:'发现 ForkLearn 新版本',
          message:`发现新版本 v${info.latestVersion} ${mb}`,
          detail:thanks+(notesTxt?notesTxt+'\n\n':'')+'支持秒级增量更新，无需重新下载完整安装包。',
          buttons:['立即更新并重启','稍后'],
          defaultId:0
        })
        if(res.response===0) {
          await downloadAndInstallHotUpdate({checkResult:info,updatesDir,shellVersion,fetchImpl:proxyFetch,allowLocalHttp})
          relaunchForUpdate()
        }
      } else if(info.mode==='full') {
        const notesTxt=String(info.notes||'').trim()
        const thanks=/感谢/.test(notesTxt)?'':'感谢各位小伙伴的反馈和建议！\n\n'
        const res=await dialog.showMessageBox(win,{
          type:'info',
          title:'发现 ForkLearn 重要更新',
          message:`有可用新版本 v${info.latestVersion}`,
          detail:thanks+(notesTxt?notesTxt+'\n\n':'')+(info.reason||'该版本包含底层引擎升级，请前往官网下载最新安装包。'),
          buttons:['前往官网下载','稍后'],
          defaultId:0
        })
        if(res.response===0&&info.fullDownloadUrl) external(info.fullDownloadUrl)
      }
    } catch {}
  },12000)
}

function open() {
  let bounds={width:1340,height:850}
  try {bounds={...bounds,...JSON.parse(readFileSync(boundsFile(),'utf8'))}} catch {}
  const ses=smoke?session.fromPartition('smoke'):session.defaultSession
  // Only clipboard writes (the 复制 buttons); no camera, location, notifications and so on.
  ses.setPermissionRequestHandler((_wc,perm,done)=>done(perm==='clipboard-sanitized-write'))
  const bg=nativeTheme.shouldUseDarkColors?'#0f1412':'#ffffff'
  const iconPath=join(baseRoot,'desktop','icon.png')
  win=new BrowserWindow({...bounds,minWidth:720,minHeight:510,title:'ForkLearn',show:!smoke&&process.env.FORKLEARN_HEADLESS!=='1',
    ...(process.platform!=='darwin'&&existsSync(iconPath)?{icon:iconPath}:{}),
    backgroundColor:bg,webPreferences:{session:ses,contextIsolation:true,nodeIntegration:false,sandbox:true}})
  win.webContents.setWindowOpenHandler(({url})=>{external(url);return {action:'deny'}})
  win.webContents.on('will-navigate',(e,url)=>{if(!url.startsWith(currentOrigin()+'/')){e.preventDefault();external(url)}})
  win.on('close',()=>{if(!smoke) try {writeFileSync(boundsFile(),JSON.stringify(win.getBounds()))} catch {}})
  win.webContents.on('did-fail-load',(_e,code,desc)=>{if(code!==-3) fail('页面加载失败：'+desc)})
  // Recover cleanly from Chromium renderer OOM/crash instead of leaving a permanently white window
  win.webContents.on('did-finish-load',()=>{
    pageReady=true
    if(pendingDeepLink) dispatchDeepLink(pendingDeepLink)
  })
  win.webContents.on('render-process-gone',(_e,details)=>{
    pageReady=false
    if(quitting||smoke||details?.reason==='clean-exit') return
    const now=Date.now()
    renderRecoverTimes=renderRecoverTimes.filter(t=>now-t<60000)
    if(renderRecoverTimes.length<2) {
      renderRecoverTimes.push(now)
      setTimeout(()=>{
        if(!quitting&&win&&!win.isDestroyed()) win.loadURL(currentOrigin()+'/')
      },350)
      return
    }
    dialog.showMessageBox(win,{
      type:'warning',
      title:'页面渲染中断',
      message:'页面因系统内存紧张或渲染进程异常中断（'+(details?.reason||'crashed')+'）。',
      detail:'您的课程资料与笔记已保存在本机，点击「重新载入」即可恢复。',
      buttons:['重新载入','关闭'],
      defaultId:0
    }).then(res=>{
      if(res.response===0&&!quitting&&win&&!win.isDestroyed()) {
        renderRecoverTimes=[]
        win.loadURL(currentOrigin()+'/')
      }
    }).catch(()=>{})
  })
  if(smoke) win.webContents.once('did-finish-load',check)
  win.loadURL(currentOrigin()+'/')
}

// Packaged-app check: defaults to Study Topics (学习主题), switches cleanly to 会话, and verifies PDF/WASM/OCR.
function check() {
  setTimeout(async()=>{
    try {
      const studyDefault=await win.webContents.executeJavaScript(`!!document.querySelector('#topics.on') && !!document.querySelector('.learning')`)
      if(!studyDefault) return fail('study-default')
      const ok=await win.webContents.executeJavaScript(`(()=>{
        document.querySelector('#chats').click()
        return document.querySelectorAll('.row').length === 15 && !!document.querySelector('.markdown pre code')
      })()`)
      if(!ok) return fail('render')
      // Exercise the packaged assets and OCR backend without prompting an assistant.
      const studyOK=await win.webContents.executeJavaScript('('+studyCheck.toString()+')()')
      if(studyOK!==true)return fail('study:'+(typeof studyOK==='string'?studyOK:'fail'))
      console.log('ForkLearn desktop smoke passed (chat, study, PDF, OCR)')
      quitting=true; server?.kill(); app.exit(0)
    } catch(e) {fail(e.message)}
  },800)
}

async function studyCheck(){
  const get=sel=>document.querySelector(sel)
  if(get('dialog[open]')) get('dialog[open]').close()
  get('#topics').click()
  get('aside [data-act=new]').click()
  get('#body input').value='合成主题'
  get('#ok').click()
  if(!get('.learning')||!get('.pane .topicOverviewCard')||get('.pane .composer')||!window.StudyLib)
    return 'dom-overview:'+JSON.stringify({dlg:!!get('dialog[open]'),learning:!!get('.learning'),overview:!!get('.pane .topicOverviewCard'),composer:!!get('.pane .composer'),StudyLib:!!window.StudyLib})
  // Verify KaTeX HTML font rendering, CJK/math bold fix (including bold inside slide-ref links), sanitized HTML visual cards (zero XSS), and inline bitfield SVG in real DOM.
  const probe=window.renderStudy({text:'值域校验：**归零制（RZ）**与**$n$位地址**、$[E]_{\\text{移}} \\in [0, 2^{k+1}-1]$、**[相联存储器（CAM）](#ref-1)**及[总线是**共享的传输介质**](#ref-3)\n\n{{bitfield: 操作码(8位); 偏移量(8位)}}\n\n{{visual: <div style="display:flex;gap:8px" onclick="alert(1)"><script>window.__xss=1</script><span>映射表</span></div>}}'})
  const strongs=[...probe.querySelectorAll('strong')].map(s=>s.textContent)
  if(strongs.length<4||(probe.textContent||'').includes('**'))return 'markdown-bold'
  if(!probe.querySelector('a.slideRefMark strong')||!probe.querySelector('.katex'))return 'katex-or-ref'
  if(!probe.querySelector('.studyDiagram.is-bitfield svg'))return 'bitfield'
  const vis=probe.querySelector('.studyDiagram.is-visual .visualInner')
  if(!vis||vis.querySelector('script')||vis.querySelector('[onclick]')||window.__xss)return 'visual-xss'
  const source=await fetch('/pdf/build/pdf.mjs')
  const worker=await fetch('/pdf/build/pdf.worker.min.mjs')
  const jbig2=await fetch('/pdf/wasm/jbig2.wasm')
  const katexCss=await fetch('/katex/katex.min.css')
  const katexFont=await fetch('/katex/fonts/KaTeX_Main-Regular.woff2')
  if(!source.ok||!worker.ok||!jbig2.ok||!katexCss.ok||!katexFont.ok)return 'static-assets'
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
  canvas.width=820;canvas.height=160
  ctx.fillStyle='white';ctx.fillRect(0,0,820,160)
  ctx.fillStyle='black';ctx.font='52px sans-serif';ctx.fillText('矩阵运算练习',40,92)
  const response=await fetch('/api/ocr',{method:'POST',body:await new Promise(ok=>canvas.toBlob(ok)),
    headers:{'X-ForkLearn-Agent':'api','Content-Type':'image/png'}})
  if(!response.ok)return 'ocr-http-'+response.status+':'+(await response.text()).slice(0,180)
  const ocrData=await response.json()
  return (ocrData.lines||[]).some(l=>l.text.includes('矩阵'))?true:'ocr-miss:'+JSON.stringify((ocrData.lines||[]).map(l=>l.text))
}

if(!smoke&&!envPort&&!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('child-process-gone',(_e,details)=>{
    if(quitting||smoke||details?.type!=='GPU') return
    if(win&&!win.isDestroyed()) {
      const reason=JSON.stringify(String(details?.reason||'gpu-gone').slice(0,40))
      win.webContents.executeJavaScript(`window.dispatchEvent(new CustomEvent('forklearn-gpu-reset',{detail:{reason:${reason}}}))`).catch(()=>{})
    }
  })
  app.on('open-url',(e,url)=>{
    e.preventDefault()
    dispatchDeepLink(url)
  })
  app.on('second-instance',(_e,argv)=>{
    if(win&&process.env.FORKLEARN_HEADLESS!=='1'){if(win.isMinimized())win.restore();win.show();win.focus()}
    const dl=extractDeepLink(argv)
    if(dl) dispatchDeepLink(dl)
  })
  app.on('before-quit',()=>{quitting=true;server?.kill()})
  app.on('window-all-closed',()=>app.quit())
  app.on('activate',()=>{if(!win&&!quitting)open()})
  app.whenReady().then(async()=>{
    menu()
    if(!smoke) {
      // Only register forklearn:// when running as the real packaged app so dev/headless Electron runs
      // never hijack macOS LaunchServices (com.github.Electron) or Windows registry with node_modules\electron.
      if(app.isPackaged&&process.env.FORKLEARN_HEADLESS!=='1') {
        try { app.setAsDefaultProtocolClient('forklearn') } catch {}
      }
      try { vaultKeyHex=(await initDesktopVaultKey(safeStorage,app.getPath('userData')))||'' } catch {}
    }
    if(smoke) setTimeout(()=>fail('timeout'),35000)
    return startWithPortRecovery()
  }).then(()=>{if(!quitting){open();setupHotUpdater()}}).catch(e=>fail(e.message))
}
