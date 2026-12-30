'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const http=require('node:http')
const {generateKeyPairSync,sign:cryptoSign}=require('node:crypto')
const {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {gzipSync}=require('node:zlib')

const {
  compareSemver,
  isAllowedPatchPath,
  isSafeRemoteUrl,
  collectPatchFiles,
  packHotPatch,
  unpackHotPatch,
  readUpdateState,
  prepareBootTarget,
  markBootHealthy,
  rollbackActiveUpdate,
  checkForHotUpdate,
  downloadAndInstallHotUpdate
}=require('../hot-updater')
const {createServer}=require('../server')

const repoRoot=join(__dirname,'..')

function makeSampleFiles(version='1.0.1'){
  return [
    {path:'package.json',data:Buffer.from(JSON.stringify({name:'forklearn',version}),'utf8')},
    {path:'server.js',data:Buffer.from(`'use strict'\nconsole.log('ForkLearn mock ${version}')\n`,'utf8')},
    {path:'web/index.html',data:Buffer.from(`<!doctype html><title>ForkLearn ${version}</title>`,'utf8')},
    {path:'web/app.js',data:Buffer.from(`window.__FL_VER='${version}'`,'utf8')}
  ]
}

test('hot-updater: 真实项目补丁打包体积 < 2.5 MB 且解包字节完全一致',()=>{
  const tmp=mkdtempSync(join(tmpdir(),'fl-patch-real-'))
  try{
    const files=collectPatchFiles(repoRoot,{includeDemoPdf:false})
    assert.ok(files.some(f=>f.path==='server.js'))
    assert.ok(files.some(f=>f.path==='web/app.js'))
    assert.ok(files.some(f=>f.path==='web/demo/study-demo.js'))
    assert.ok(!files.some(f=>/\.pdf$/i.test(f.path)),'默认补丁不重复携带大体积示范 PDF')

    const pkg=JSON.parse(readFileSync(join(repoRoot,'package.json'),'utf8'))
    const packed=packHotPatch({version:pkg.version,minShellVersion:'1.0.0',files})
    assert.ok(packed.size<2.5*1024*1024,`热更补丁体积应小于 2.5 MB，实际 ${(packed.size/1024/1024).toFixed(2)} MB`)

    const outDir=join(tmp,'unpacked')
    const res=unpackHotPatch(packed.buffer,outDir,{expectedSha256:packed.sha256,expectedVersion:pkg.version})
    assert.equal(res.version,pkg.version)
    assert.equal(res.fileCount,files.length)
    assert.equal(readFileSync(join(outDir,'web','app.js'),'utf8'),readFileSync(join(repoRoot,'web','app.js'),'utf8'))
  }finally{rmSync(tmp,{recursive:true,force:true})}
})

test('hot-updater: 安全校验拦截路径穿越、篡改、明文 HTTP 与 Ed25519 伪造签名',()=>{
  assert.equal(compareSemver('1.0.1','1.0.0')>0,true)
  assert.equal(compareSemver('1.10.0','1.2.0')>0,true)
  assert.equal(compareSemver('1.0.0','1.0.0'),0)

  // Path allowlist
  assert.equal(isAllowedPatchPath('server.js'),true)
  assert.equal(isAllowedPatchPath('web/demo/study-demo.js'),true)
  assert.equal(isAllowedPatchPath('../evil.js'),false)
  assert.equal(isAllowedPatchPath('/etc/passwd'),false)
  assert.equal(isAllowedPatchPath('C:\\Windows\\a.js'),false)
  assert.equal(isAllowedPatchPath('web/../desktop/main.js'),false)
  assert.equal(isAllowedPatchPath('desktop/main.js'),false)
  assert.equal(isAllowedPatchPath('node_modules/a/index.js'),false)

  // Remote URL safety
  assert.equal(isSafeRemoteUrl('https://github.com/a/b'),true)
  assert.equal(isSafeRemoteUrl('http://evil.example/patch.flpatch'),false)
  assert.equal(isSafeRemoteUrl('http://127.0.0.1:4818/update.json',{allowLocalHttp:false}),false)
  assert.equal(isSafeRemoteUrl('http://127.0.0.1:4818/update.json',{allowLocalHttp:true}),true)

  const tmp=mkdtempSync(join(tmpdir(),'fl-patch-sec-'))
  try{
    const packed=packHotPatch({version:'1.0.1',minShellVersion:'1.0.0',files:makeSampleFiles('1.0.1')})
    // Whole-file SHA-256 mismatch
    assert.throws(()=>unpackHotPatch(packed.buffer,join(tmp,'bad-sha'),{expectedSha256:'0'.repeat(64)}),/SHA-256/)

    // Tampered single byte inside gzip stream (re-gzipped with forged inner content)
    const tampered=Buffer.from(packed.buffer)
    tampered[tampered.length-1]^=0xff
    assert.throws(()=>unpackHotPatch(tampered,join(tmp,'corrupt')),/解压失败|损坏|校验/)

    // Forged malicious path header
    const badHdr=Buffer.from(JSON.stringify({format:'forklearn-hot-patch-v1',version:'1.0.1',minShellVersion:'1.0.0',files:[{path:'../pwn.js',size:1,sha256:''}]}))
    const len=Buffer.alloc(4); len.writeUInt32BE(badHdr.length,0)
    const badGz=gzipSync(Buffer.concat([Buffer.from('FLPATCH1'),len,badHdr,Buffer.from('x')]))
    assert.throws(()=>unpackHotPatch(badGz,join(tmp,'trav')),/非法路径/)

    // Ed25519 valid & invalid signature
    const {publicKey,privateKey}=generateKeyPairSync('ed25519')
    const pubPem=publicKey.export({type:'spki',format:'pem'}).toString()
    const goodSig=cryptoSign(null,packed.buffer,privateKey).toString('base64')
    const okOut=unpackHotPatch(packed.buffer,join(tmp,'sig-ok'),{expectedSha256:packed.sha256,publicKeyPem:pubPem,signature:goodSig})
    assert.equal(okOut.version,'1.0.1')
    assert.throws(()=>unpackHotPatch(packed.buffer,join(tmp,'sig-bad'),{expectedSha256:packed.sha256,publicKeyPem:pubPem,signature:Buffer.alloc(64).toString('base64')}),/数字签名/)
  }finally{rmSync(tmp,{recursive:true,force:true})}
})

test('hot-updater: 多镜像自动故障转移、底层版本门控、自动崩溃回滚与新版全量包覆盖',async()=>{
  const tmp=mkdtempSync(join(tmpdir(),'fl-patch-flow-'))
  const baseRoot=join(tmp,'base')
  const updatesDir=join(tmp,'updates')
  mkdirSync(baseRoot,{recursive:true})
  writeFileSync(join(baseRoot,'package.json'),JSON.stringify({name:'forklearn',version:'1.0.0'}))
  writeFileSync(join(baseRoot,'server.js'),'// base 1.0.0')

  const p101=packHotPatch({version:'1.0.1',minShellVersion:'1.0.0',files:makeSampleFiles('1.0.1')})
  const p102=packHotPatch({version:'1.0.2',minShellVersion:'1.0.0',files:makeSampleFiles('1.0.2')})
  const p200=packHotPatch({version:'2.0.0',minShellVersion:'2.0.0',files:makeSampleFiles('2.0.0')})

  let activeManifest=null
  const srv=http.createServer((req,res)=>{
    if(req.url.startsWith('/update.json')){
      res.writeHead(200,{'Content-Type':'application/json'})
      return res.end(JSON.stringify(activeManifest))
    }
    if(req.url==='/mirror-fail.flpatch'){res.writeHead(502);return res.end('bad gateway')}
    if(req.url==='/p101.flpatch'){res.writeHead(200);return res.end(p101.buffer)}
    if(req.url==='/p102.flpatch'){res.writeHead(200);return res.end(p102.buffer)}
    res.writeHead(404);res.end()
  })
  await new Promise(ok=>srv.listen(0,'127.0.0.1',ok))
  const port=srv.address().port
  const baseUrl=`http://127.0.0.1:${port}`

  try{
    // 1. Mirror failover: first URL 502 -> automatically falls back to second URL and installs 1.0.1!
    activeManifest={
      version:'1.0.1',minShellVersion:'1.0.0',notes:'修复公式换行',
      patch:{size:p101.size,sha256:p101.sha256,urls:[`${baseUrl}/mirror-fail.flpatch`,`${baseUrl}/p101.flpatch`]}
    }
    const chk1=await checkForHotUpdate({currentVersion:'1.0.0',shellVersion:'1.0.0',updatesDir,manifestUrls:[`${baseUrl}/update.json`],allowLocalHttp:true})
    assert.equal(chk1.available,true)
    assert.equal(chk1.mode,'hot')

    const inst1=await downloadAndInstallHotUpdate({checkResult:chk1,updatesDir,shellVersion:'1.0.0',allowLocalHttp:true})
    assert.equal(inst1.version,'1.0.1')
    assert.equal(inst1.usedUrl,`${baseUrl}/p101.flpatch`)

    // Boot picks 1.0.1 and marks healthy
    const b1=prepareBootTarget({baseRoot,updatesDir,shellVersion:'1.0.0'})
    assert.equal(b1.isHotPatched,true)
    assert.equal(b1.version,'1.0.1')
    markBootHealthy({updatesDir,activeVersion:'1.0.1'})
    assert.equal(readUpdateState(updatesDir).pendingVersion,'')

    // 2. Install 1.0.2, simulate crash -> automatic rollback to 1.0.1 and quarantine 1.0.2!
    activeManifest={
      version:'1.0.2',minShellVersion:'1.0.0',
      patch:{size:p102.size,sha256:p102.sha256,urls:[`${baseUrl}/p102.flpatch`]}
    }
    const chk2=await checkForHotUpdate({currentVersion:'1.0.1',shellVersion:'1.0.0',updatesDir,manifestUrls:[`${baseUrl}/update.json`],allowLocalHttp:true})
    await downloadAndInstallHotUpdate({checkResult:chk2,updatesDir,shellVersion:'1.0.0',allowLocalHttp:true})
    const fb=rollbackActiveUpdate({updatesDir,failedVersion:'1.0.2',baseRoot,shellVersion:'1.0.0'})
    assert.equal(fb.version,'1.0.1')
    assert.equal(fb.isHotPatched,true)
    assert.ok(readUpdateState(updatesDir).badVersions.includes('1.0.2'))
    // Next check for quarantined 1.0.2 recommends full package instead of looping broken hot-patch
    const chk2Again=await checkForHotUpdate({currentVersion:'1.0.1',shellVersion:'1.0.0',updatesDir,manifestUrls:[`${baseUrl}/update.json`],allowLocalHttp:true})
    assert.equal(chk2Again.mode,'full')

    // 3. minShellVersion > shellVersion -> mode: 'full' (refuses incompatible hot-patch)
    activeManifest={
      version:'2.0.0',minShellVersion:'2.0.0',
      patch:{size:p200.size,sha256:p200.sha256,urls:[`${baseUrl}/p102.flpatch`]}
    }
    const chk200=await checkForHotUpdate({currentVersion:'1.0.1',shellVersion:'1.0.0',updatesDir,manifestUrls:[`${baseUrl}/update.json`],allowLocalHttp:true})
    assert.equal(chk200.available,true)
    assert.equal(chk200.mode,'full')

    // 4. User later installs a newer full installer v1.1.0 -> supersedes old v1.0.1 overlay!
    const bUpgraded=prepareBootTarget({baseRoot,updatesDir,shellVersion:'1.1.0'})
    assert.equal(bUpgraded.isHotPatched,false)
    assert.equal(bUpgraded.version,'1.1.0')
    assert.equal(bUpgraded.root,baseRoot)
  }finally{
    srv.close()
    rmSync(tmp,{recursive:true,force:true})
  }
})

test('server.js /api/update/* 接口闭环：status -> check -> apply 触发安全重启回调',async()=>{
  const tmp=mkdtempSync(join(tmpdir(),'fl-patch-srv-'))
  const updatesDir=join(tmp,'updates')
  const p105=packHotPatch({version:'1.0.5',minShellVersion:'1.0.0',files:makeSampleFiles('1.0.5')})
  let restartedVersion=''

  const mockFetch=async(url)=>{
    if(String(url).includes('update.json')) return {ok:true,status:200,json:async()=>({version:'1.0.5',minShellVersion:'1.0.0',notes:'测试热更',patch:{size:p105.size,sha256:p105.sha256,urls:['http://127.0.0.1:9/p.flpatch']}})}
    return {ok:true,status:200,arrayBuffer:async()=>p105.buffer.buffer.slice(p105.buffer.byteOffset,p105.buffer.byteOffset+p105.buffer.byteLength)}
  }

  const appSrv=createServer(async()=>({text:'ok'}),{list:()=>[],get:()=>null},{status:()=>({}),set:()=>{}},{
    backupDir:tmp,
    workspaces:join(tmp,'ws'),
    directFetch:mockFetch,
    appVersion:'1.0.0',
    shellVersion:'1.0.0',
    updatesDir,
    updateManifestUrls:['http://127.0.0.1:9/update.json'],
    onRestartForUpdate:v=>{restartedVersion=v}
  })
  await new Promise(ok=>appSrv.listen(0,'127.0.0.1',ok))
  const port=appSrv.address().port
  const post=async(path,body='{}')=>{
    const r=await fetch(`http://127.0.0.1:${port}${path}`,{
      method:'POST',
      headers:{'X-ForkLearn-Agent':'api','Origin':`http://127.0.0.1:${port}`,'Content-Type':'text/plain'},
      body
    })
    return {status:r.status,data:await r.json()}
  }
  try{
    const st=await post('/api/update/status')
    assert.equal(st.status,200)
    assert.equal(st.data.version,'1.0.0')
    assert.equal(st.data.canHotUpdate,true)

    const chk=await post('/api/update/check')
    assert.equal(chk.status,200)
    assert.equal(chk.data.available,true)
    assert.equal(chk.data.mode,'hot')
    assert.equal(chk.data.latestVersion,'1.0.5')

    const appRes=await post('/api/update/apply',JSON.stringify({restart:true}))
    assert.equal(appRes.status,200)
    assert.equal(appRes.data.version,'1.0.5')
    assert.equal(appRes.data.restarting,true)
    assert.ok(existsSync(join(updatesDir,'v-1.0.5','server.js')))
    await new Promise(r=>setTimeout(r,400))
    assert.equal(restartedVersion,'1.0.5')
  }finally{
    appSrv.close()
    rmSync(tmp,{recursive:true,force:true})
  }
})

test('热更新下载拦截 HTTPS -> HTTP 降级重定向，允许安全的 HTTPS -> HTTPS 重定向',async()=>{
  const tmp=mkdtempSync(join(tmpdir(),'fl-patch-redir-'))
  const updatesDir=join(tmp,'updates')
  const p109=packHotPatch({version:'1.0.9',minShellVersion:'1.0.0',files:makeSampleFiles('1.0.9')})
  try{
    // 1. HTTPS -> HTTP downgrade must be rejected
    const downgradeFetch=async(url)=>{
      if(String(url).startsWith('https://mirror.example/update.json')){
        return {ok:false,status:302,headers:new Headers({location:'http://evil.example/update.json'})}
      }
      throw Error('should never follow http downgrade')
    }
    await assert.rejects(
      ()=>checkForHotUpdate({
        currentVersion:'1.0.0',shellVersion:'1.0.0',updatesDir,
        manifestUrls:['https://mirror.example/update.json'],
        fetchImpl:downgradeFetch,allowLocalHttp:false
      }),
      /降级|不安全/
    )

    // 2. HTTPS -> HTTPS redirect (e.g. GitHub Releases -> CDN) succeeds cleanly
    const safeRedirectFetch=async(url)=>{
      const s=String(url)
      if(s.startsWith('https://github.example/update.json')){
        return {ok:false,status:302,headers:new Headers({location:'https://cdn.example/update.json'})}
      }
      if(s.startsWith('https://cdn.example/update.json')){
        return {ok:true,status:200,headers:new Headers(),json:async()=>({
          version:'1.0.9',minShellVersion:'1.0.0',
          patch:{size:p109.size,sha256:p109.sha256,urls:['https://github.example/p109.flpatch']}
        })}
      }
      if(s==='https://github.example/p109.flpatch'){
        return {ok:false,status:302,headers:new Headers({location:'https://objects.example/p109.flpatch'})}
      }
      if(s==='https://objects.example/p109.flpatch'){
        return {ok:true,status:200,headers:new Headers(),arrayBuffer:async()=>p109.buffer.buffer.slice(p109.buffer.byteOffset,p109.buffer.byteOffset+p109.buffer.byteLength)}
      }
      return {ok:false,status:404,headers:new Headers()}
    }
    const chk=await checkForHotUpdate({
      currentVersion:'1.0.0',shellVersion:'1.0.0',updatesDir,
      manifestUrls:['https://github.example/update.json'],
      fetchImpl:safeRedirectFetch,allowLocalHttp:false
    })
    assert.equal(chk.available,true)
    assert.equal(chk.mode,'hot')
    const inst=await downloadAndInstallHotUpdate({
      checkResult:chk,updatesDir,shellVersion:'1.0.0',
      fetchImpl:safeRedirectFetch,allowLocalHttp:false
    })
    assert.equal(inst.version,'1.0.9')
  }finally{
    rmSync(tmp,{recursive:true,force:true})
  }
})

test('publish-mirrors 三国内镜像（CNB + R2 + OBS）正确生成 downloads.json 与多镜像 update.json',()=>{
  const {parseCnbVerifyUrl,buildUpdatedDownloadsJson,buildUpdatedManifest}=require('../scripts/publish-mirrors')
  const parsed=parseCnbVerifyUrl('https://api.cnb.cool/Ytha2005/ForkLearn/-/releases/12345/asset-upload-confirmation/tokABC/%2FYtha2005%2FForkLearn%2F-%2Freleases%2Fdownload%2Fv1.0.0%2Fping.txt?ttl=0')
  assert.deepEqual(parsed,{token:'tokABC',assetPath:'/Ytha2005/ForkLearn/-/releases/download/v1.0.0/ping.txt'})
  const curDl=JSON.parse(readFileSync(join(__dirname,'..','site','downloads.json'),'utf8'))
  const mirrorUrls={
    cnb:{baseUrl:'https://cnb.cool/yth/forklearn/-/releases/download/v1.0.0',probeUrl:'https://cnb.cool/yth/forklearn/-/releases/download/v1.0.0/ping.txt'},
    r2:{baseUrl:'https://dl.forklearn.ythqwq.xyz/v1.0.0',probeUrl:'https://dl.forklearn.ythqwq.xyz/ping.txt'},
    obs:{baseUrl:'https://forklearn-dl.obs.cn-north-4.myhuaweicloud.com/v1.0.0',probeUrl:'https://forklearn-dl.obs.cn-north-4.myhuaweicloud.com/ping.txt'}
  }
  const artifacts={
    macFile:'ForkLearn-1.0.0-mac-arm64.dmg',
    macX64File:'ForkLearn-1.0.0-mac-x64.dmg',
    winFile:'ForkLearn-1.0.0-win-x64-setup.exe',
    patchFile:'ForkLearn-1.0.0-patch.flpatch',
    items:[
      {name:'ForkLearn-1.0.0-mac-arm64.dmg',size:208047595},
      {name:'ForkLearn-1.0.0-mac-x64.dmg',size:215000000},
      {name:'ForkLearn-1.0.0-win-x64-setup.exe',size:197366056}
    ]
  }
  const nextDl=buildUpdatedDownloadsJson(curDl,{
    version:'1.0.0',releaseDate:'2026-12-22',artifacts,mirrorUrls,
    panShareUrl:'https://www.123pan.com/s/demo'
  })
  assert.equal(nextDl.files.macX64.file,'ForkLearn-1.0.0-mac-x64.dmg')
  assert.equal(nextDl.files.macX64.size,'约 205 MB')
  const cn=nextDl.channels.find(c=>c.id==='cn')
  assert.equal(cn.ready,true)
  assert.deepEqual(cn.mirrors.map(m=>[m.id,m.free,m.ready]),[
    ['cnb',true,true],
    ['r2',true,true],
    ['obs',false,true]
  ])
  const pan=nextDl.channels.find(c=>c.id==='pan')
  assert.equal(pan.ready,true)
  assert.equal(pan.shareUrl,'https://www.123pan.com/s/demo')
  const nextDlSplit=buildUpdatedDownloadsJson(curDl,{
    version:'1.0.0',releaseDate:'2026-12-22',artifacts,mirrorUrls,
    panMacUrl:'https://pan.quark.cn/s/mac',panWinUrl:'https://pan.quark.cn/s/win'
  })
  assert.deepEqual(nextDlSplit.channels.find(c=>c.id==='pan').shareUrls,{
    macArm64:'https://pan.quark.cn/s/mac',
    winSetup:'https://pan.quark.cn/s/win'
  })

  const nextMan=buildUpdatedManifest(
    {version:'1.0.0',patch:{file:'ForkLearn-1.0.0-patch.flpatch',urls:[]}},
    {version:'1.0.0',patchFile:'ForkLearn-1.0.0-patch.flpatch',mirrorUrls}
  )
  assert.equal(nextMan.patch.urls.length,4)
  assert.ok(nextMan.patch.urls[0].startsWith('https://cnb.cool/'))
  assert.ok(nextMan.patch.urls[1].startsWith('https://dl.forklearn.ythqwq.xyz/'))
  assert.ok(nextMan.patch.urls[2].startsWith('https://forklearn-dl.obs.'))
  assert.ok(nextMan.patch.urls[3].startsWith('https://github.com/'))
})

test('extract-changelog 精准提取各版本发布说明与简短摘要',()=>{
  const {extractReleaseNotes,extractShortSummary}=require('../scripts/extract-changelog')
  const n101=extractReleaseNotes('v1.0.1')
  assert.ok(n101.includes('修复弹窗「确定」按钮消失的严重问题'))
  assert.ok(!n101.includes('首个公开发布版本'))
  const n100=extractReleaseNotes('1.0.0')
  assert.ok(n100.includes('首个公开发布版本'))
  assert.ok(!n100.includes('修复弹窗「确定」按钮消失的严重问题'))
  const s101=extractShortSummary('1.0.1')
  assert.ok(s101.includes('修复弹窗'))
})

test('新完整安装包通知（latestShellVersion）在热更已最新但底层壳较旧时返回 mode=shell',async()=>{
  const manifest={
    version:'1.0.6',
    minShellVersion:'1.0.0',
    latestShellVersion:'1.0.6',
    shellNotes:'新版完整安装包已修复 Windows 4818 系统保留端口冲突。',
    notes:'增量更新摘要',
    patch:{size:1234,sha256:'a'.repeat(64),urls:['https://cnb.cool/Ytha2005/ForkLearn/-/releases/download/v1.0.6/p.flpatch']}
  }
  const mockFetch=async()=>({ok:true,status:200,json:async()=>manifest})

  // Case 1: User already hot-patched to 1.0.6 on shell 1.0.0 -> gets non-mandatory mode='shell' installer notice even if manifest has mandatory:true!
  const shellRes=await checkForHotUpdate({
    currentVersion:'1.0.6',
    shellVersion:'1.0.0',
    manifestUrls:['https://forklearn.ythqwq.xyz/update.json'],
    fetchImpl:async()=>({ok:true,status:200,json:async()=>({...manifest,mandatory:true})})
  })
  assert.equal(shellRes.available,true)
  assert.equal(shellRes.mode,'shell')
  assert.equal(shellRes.mandatory,false,'仅外层底座落后时不得强制阻塞使用')
  assert.equal(shellRes.latestVersion,'1.0.6')
  assert.match(shellRes.notes,/4818/)

  // Case 2: User installed full 1.0.6 shell -> up to date (mode='none')!
  const noneRes=await checkForHotUpdate({
    currentVersion:'1.0.6',
    shellVersion:'1.0.6',
    manifestUrls:['https://forklearn.ythqwq.xyz/update.json'],
    fetchImpl:mockFetch
  })
  assert.equal(noneRes.available,false)
  assert.equal(noneRes.mode,'none')

  // Case 3: User on older 1.0.5 -> prioritizes fast hot-patch first (mode='hot'), always allowing temporary skip!
  const hotRes=await checkForHotUpdate({
    currentVersion:'1.0.5',
    shellVersion:'1.0.0',
    manifestUrls:['https://forklearn.ythqwq.xyz/update.json'],
    fetchImpl:async()=>({ok:true,status:200,json:async()=>({...manifest,mandatory:true})})
  })
  assert.equal(hotRes.available,true)
  assert.equal(hotRes.mode,'hot')
  assert.equal(hotRes.mandatory,false,'热更新应允许临时跳过，即使清单标了 mandatory:true')

  // Case 4: Full installer upgrade (shell < minShellVersion) still respects explicit mandatory:true
  const fullRes=await checkForHotUpdate({
    currentVersion:'1.0.5',
    shellVersion:'1.0.0',
    manifestUrls:['https://forklearn.ythqwq.xyz/update.json'],
    fetchImpl:async()=>({ok:true,status:200,json:async()=>({...manifest,minShellVersion:'2.0.0',mandatory:true})})
  })
  assert.equal(fullRes.available,true)
  assert.equal(fullRes.mode,'full')
  assert.equal(fullRes.mandatory,true,'仅不兼容底座的完整包强更显式声明时才保持 mandatory:true')
})

test('更新清单含 Cloudflare R2 兜底，且服务端启动即并行预检并复用结果；热更新允许临时跳过并按更慢频率提醒',async()=>{
  const {DEFAULT_MANIFEST_URLS}=require('../hot-updater')
  assert.ok(DEFAULT_MANIFEST_URLS[0].includes('cnb.cool/Ytha2005/ForkLearn/-/releases/latest/download/update.json'),'默认清单首位应为国内直连 CNB update.json')
  assert.ok(DEFAULT_MANIFEST_URLS.some(u=>u.includes('forklearn.ythqwq.xyz/update.json')))
  assert.ok(DEFAULT_MANIFEST_URLS.some(u=>u.includes('.r2.dev/update.json')),'默认清单应包含 R2 根清单兜底')
  assert.ok(DEFAULT_MANIFEST_URLS.some(u=>u.includes('github.com/Ytha2005/ForkLearn')))

  const tmp=mkdtempSync(join(tmpdir(),'fl-prefetch-'))
  let fetchCalls=0
  const mockFetch=async()=>{
    fetchCalls++
    return {ok:true,status:200,json:async()=>({
      version:'1.0.11',minShellVersion:'1.0.0',mandatory:true,notes:'强制更新测试',
      patch:{size:1234,sha256:'b'.repeat(64),urls:['https://cnb.cool/Ytha2005/ForkLearn/-/releases/download/v1.0.11/p.flpatch']}
    })}
  }
  const appSrv=createServer(async()=>({text:'ok'}),{list:()=>[],get:()=>null},{status:()=>({}),set:()=>{}},{
    backupDir:tmp,
    workspaces:join(tmp,'ws'),
    directFetch:mockFetch,
    appVersion:'1.0.10',
    shellVersion:'1.0.10',
    updatesDir:join(tmp,'updates'),
    updateManifestUrls:['https://forklearn.ythqwq.xyz/update.json'],
    autoUpdateCheck:true
  })
  await new Promise(ok=>appSrv.listen(0,'127.0.0.1',ok))
  const port=appSrv.address().port
  try{
    await new Promise(r=>setTimeout(r,60))
    assert.equal(fetchCalls,1,'createServer 启动时应立即并行预检 1 次 update.json')
    const r=await fetch(`http://127.0.0.1:${port}/api/update/check`,{
      method:'POST',
      headers:{'X-ForkLearn-Agent':'api','Origin':`http://127.0.0.1:${port}`,'Content-Type':'text/plain'},
      body:'{}'
    })
    const data=await r.json()
    assert.equal(data.available,true)
    assert.equal(data.mode,'hot')
    assert.equal(data.mandatory,false,'热更新允许临时跳过')
    assert.equal(data.latestVersion,'1.0.11')
    assert.equal(fetchCalls,1,'首次 /api/update/check 应直接复用启动预检结果不重复发请求')
  }finally{
    appSrv.close()
    rmSync(tmp,{recursive:true,force:true})
  }

  // Verify frontend skippable hot-update reminder cadence (1h -> 2h -> 4h, in-memory only so every launch prompts)
  const fs=require('node:fs')
  const appSrc=fs.readFileSync(join(__dirname,'../web/app.js'),'utf8')
  assert.match(appSrc,/UPDATE_REMIND_BACKOFF_MS=\[60\*60\*1000,2\*60\*60\*1000,4\*60\*60\*1000\]/)
  assert.match(appSrc,/UPDATE_POLL_INTERVAL_MS=60\*60\*1000/)
  assert.match(appSrc,/UPDATE_FOCUS_MIN_GAP_MS=30\*60\*1000/)
  assert.match(appSrc,/const isMandatory=r\.mode==='full'&&r\.mandatory===true/)
  assert.match(appSrc,/openUpdateModal\(r,\{manual:true\}\)/)
  const patchScript=fs.readFileSync(join(__dirname,'../scripts/build-patch.js'),'utf8')
  assert.match(patchScript,/const mandatory=args\.includes\('--mandatory'\)/)
})
