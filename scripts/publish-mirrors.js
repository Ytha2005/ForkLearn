#!/usr/bin/env node
'use strict'
// Multi-channel automated publisher for ForkLearn desktop releases & hot patches.
// Syncs release/v<version>/ across all 3 domestic mirrors:
//   1. Tencent Cloud CNB (free)       via `cnb` CLI
//   2. Cloudflare R2     (free)       via `wrangler` CLI
//   3. Huawei Cloud OBS  (voucher)    via `obsutil` CLI
// Then automatically refreshes site/downloads.json & update.json and deploys them
// to the official site server via scp.
const {execFileSync}=require('node:child_process')
const {existsSync,readFileSync,statSync,unlinkSync,writeFileSync}=require('node:fs')
const {homedir,tmpdir}=require('node:os')
const {join}=require('node:path')
const {extractReleaseNotes}=require('./extract-changelog')

const ROOT=join(__dirname,'..')
const DEFAULT_ENV_FILE=join(homedir(),'.forklearn-release.env')

function parseEnvFile(filePath){
  const out={}
  if(!filePath||!existsSync(filePath)) return out
  for(const rawLine of readFileSync(filePath,'utf8').split(/\r?\n/)){
    const line=rawLine.trim()
    if(!line||line.startsWith('#')) continue
    const eq=line.indexOf('=')
    if(eq<=0) continue
    const key=line.slice(0,eq).trim()
    let val=line.slice(eq+1).trim()
    if((val.startsWith('"')&&val.endsWith('"'))||(val.startsWith("'")&&val.endsWith("'"))) val=val.slice(1,-1)
    if(key) out[key]=val
  }
  return out
}

function loadConfig(envFile=DEFAULT_ENV_FILE){
  const fileVals=parseEnvFile(envFile)
  const get=k=>String(process.env[k]??fileVals[k]??'').trim()
  const obsBucket=get('OBS_BUCKET')
  const obsEndpoint=get('OBS_ENDPOINT').replace(/^https?:\/\//i,'').replace(/\/+$/,'')
  const obsPublicUrl=(get('OBS_PUBLIC_URL')||(obsBucket&&obsEndpoint?`https://${obsBucket}.${obsEndpoint}`:'')).replace(/\/+$/,'')
  return {
    envFile,
    cnbRepo:get('CNB_REPO').replace(/^https?:\/\/cnb\.cool\//i,'').replace(/\.git$/i,'').replace(/^\/+|\/+$/g,''),
    r2Bucket:get('R2_BUCKET'),
    r2PublicUrl:get('R2_PUBLIC_URL').replace(/\/+$/,''),
    obsBucket,
    obsEndpoint,
    obsPublicUrl,
    obsAk:get('OBS_AK'),
    obsSk:get('OBS_SK'),
    panShareUrl:get('PAN_SHARE_URL'),
    panMacUrl:get('PAN_MAC_URL'),
    panMacX64Url:get('PAN_MAC_X64_URL'),
    panWinUrl:get('PAN_WIN_URL'),
    siteSshTarget:get('SITE_SSH_TARGET')||'Tencent:/var/www/forklearn'
  }
}

function runCmd(bin,args,{stdio='pipe',env=process.env,allowFail=false}={}){
  try{
    const out=execFileSync(bin,args,{encoding:'utf8',stdio,env})
    return {ok:true,stdout:typeof out==='string'?out:''}
  }catch(err){
    if(allowFail){
      return {
        ok:false,
        stdout:String(err.stdout||''),
        stderr:String(err.stderr||err.message||''),
        status:err.status??1
      }
    }
    const detail=String(err.stderr||err.stdout||err.message||'').trim()
    throw new Error(`${bin} ${args.join(' ')} failed: ${detail}`)
  }
}

function hasBin(bin){
  return runCmd('which',[bin],{allowFail:true}).ok
}

function parseJsonFromOutput(text){
  const s=String(text||'').trim()
  if(!s) return null
  try{return JSON.parse(s)}catch{}
  const idx=s.search(/[\[{]/)
  if(idx>=0){
    try{return JSON.parse(s.slice(idx))}catch{}
  }
  return null
}

function contentTypeFor(name){
  if(name.endsWith('.json')) return 'application/json; charset=utf-8'
  if(name.endsWith('.txt')) return 'text/plain; charset=utf-8'
  if(name.endsWith('.dmg')) return 'application/x-apple-diskimage'
  return 'application/octet-stream'
}

function cacheControlFor(name){
  if(name==='update.json'||name==='ping.txt') return 'no-cache'
  return 'public, max-age=31536000, immutable'
}

function collectReleaseArtifacts(releaseDir,version,{patchOnly=false}={}){
  const macFile=`ForkLearn-${version}-mac-arm64.dmg`
  const macX64File=`ForkLearn-${version}-mac-x64.dmg`
  const winFile=`ForkLearn-${version}-win-x64-setup.exe`
  const patchFile=`ForkLearn-${version}-patch.flpatch`
  const pingPath=join(releaseDir,'ping.txt')
  if(!existsSync(pingPath)&&existsSync(releaseDir)) writeFileSync(pingPath,'ok\n')
  const names=patchOnly?[patchFile,'update.json','ping.txt']:[macFile,macX64File,winFile,patchFile,'update.json','ping.txt']
  const items=[]
  for(const name of names){
    const abs=join(releaseDir,name)
    if(existsSync(abs)){
      const st=statSync(abs)
      items.push({name,abs,size:st.size})
    }
  }
  return {macFile,macX64File,winFile,patchFile,items}
}

function formatSizeMb(bytes){
  return `约 ${Math.round(bytes/(1024*1024))} MB`
}

function buildUpdatedDownloadsJson(current,{version,releaseDate,artifacts,mirrorUrls,panShareUrl,panMacUrl,panMacX64Url,panWinUrl}){
  const next=JSON.parse(JSON.stringify(current))
  next.version=version
  next.releaseDate=releaseDate||new Date().toISOString().slice(0,10)
  const macItem=artifacts.items.find(i=>i.name===artifacts.macFile)
  const macX64Item=artifacts.macX64File?artifacts.items.find(i=>i.name===artifacts.macX64File):null
  const winItem=artifacts.items.find(i=>i.name===artifacts.winFile)
  if(next.files?.macArm64){
    next.files.macArm64.file=artifacts.macFile
    if(macItem) next.files.macArm64.size=formatSizeMb(macItem.size)
  }
  if(artifacts.macX64File&&(next.files?.macX64||macX64Item)){
    next.files=next.files||{}
    const prev=next.files.macX64||{label:'macOS (Intel)',arch:'Intel 芯片 · .dmg',file:artifacts.macX64File,size:'约 205 MB'}
    next.files.macX64={
      ...prev,
      file:artifacts.macX64File,
      ...(macX64Item?{size:formatSizeMb(macX64Item.size)}:{})
    }
  }
  if(next.files?.winSetup){
    next.files.winSetup.file=artifacts.winFile
    if(winItem) next.files.winSetup.size=formatSizeMb(winItem.size)
  }

  const cn=next.channels?.find(c=>c.id==='cn')
  if(cn){
    const byId=new Map((cn.mirrors||[]).map(m=>[m.id,m]))
    const specs=[
      {id:'cnb',name:'腾讯云 CNB',free:true,info:mirrorUrls.cnb},
      {id:'r2',name:'Cloudflare R2',free:true,info:mirrorUrls.r2},
      {id:'obs',name:'华为云 OBS',free:false,info:mirrorUrls.obs}
    ]
    cn.mirrors=specs.map(sp=>{
      const prev=byId.get(sp.id)||{id:sp.id,name:sp.name,free:sp.free,probeUrl:'',baseUrl:'',ready:false}
      if(sp.info?.baseUrl){
        return {
          id:sp.id,
          name:sp.name,
          free:sp.free,
          probeUrl:sp.info.probeUrl||`${sp.info.baseUrl}/ping.txt`,
          baseUrl:sp.info.baseUrl,
          ready:true
        }
      }
      return {...prev,id:sp.id,name:sp.name,free:sp.free}
    })
    cn.ready=cn.mirrors.some(m=>m.ready&&m.baseUrl)
  }

  const gh=next.channels?.find(c=>c.id==='github')
  if(gh){
    gh.baseUrl=`https://github.com/${next.githubRepo||'Ytha2005/ForkLearn'}/releases/download/v${version}`
  }

  const pan=next.channels?.find(c=>c.id==='pan')
  if(pan){
    if(panMacUrl||panMacX64Url||panWinUrl){
      pan.shareUrls={
        ...(pan.shareUrls||{}),
        ...(panMacUrl?{macArm64:panMacUrl}:{}),
        ...(panMacX64Url?{macX64:panMacX64Url}:{}),
        ...(panWinUrl?{winSetup:panWinUrl}:{})
      }
      delete pan.shareUrl
      pan.ready=true
    }else if(panShareUrl){
      pan.shareUrl=panShareUrl
      pan.ready=true
    }
  }
  return next
}

function buildUpdatedManifest(currentManifest,{version,patchFile,mirrorUrls,githubRepo='Ytha2005/ForkLearn',includeGithub=true}){
  const next=JSON.parse(JSON.stringify(currentManifest))
  const urls=[]
  for(const key of ['cnb','r2','obs']){
    const base=mirrorUrls[key]?.baseUrl
    if(base) urls.push(`${base.replace(/\/+$/,'')}/${patchFile}`)
  }
  if(includeGithub||!urls.length){
    urls.push(`https://github.com/${githubRepo}/releases/download/v${version}/${patchFile}`)
  }
  if(next.patch) next.patch.urls=[...new Set(urls)]
  return next
}

function checkMirrorStatus(cfg){
  const checks=[]
  // 1. CNB
  const hasCnb=hasBin('cnb')
  let cnbAuthed=Boolean(process.env.CNB_TOKEN)
  if(hasCnb&&!cnbAuthed){
    const st=runCmd('cnb',['status'],{allowFail:true})
    cnbAuthed=st.ok&&!/未登录|expired|过期/i.test(st.stdout+st.stderr)
  }
  checks.push({
    id:'cnb',name:'腾讯云 CNB (免费)',cli:'cnb',installed:hasCnb,
    authed:cnbAuthed,configured:Boolean(cfg.cnbRepo),
    hint:!cnbAuthed?'执行 cnb login 完成浏览器授权':(!cfg.cnbRepo?'在 ~/.forklearn-release.env 填写 CNB_REPO=组织/仓库':'就绪')
  })

  // 2. Cloudflare R2
  const hasWrangler=hasBin('wrangler')
  const hasRclone=hasBin('rclone')
  let r2Authed=Boolean(process.env.CLOUDFLARE_API_TOKEN)
  if(hasWrangler&&!r2Authed){
    const st=runCmd('wrangler',['whoami'],{allowFail:true,env:{...process.env,WRANGLER_HIDE_BANNER:'true'}})
    r2Authed=st.ok&&/logged in|associated with/i.test(st.stdout+st.stderr)&&!/not authenticated/i.test(st.stdout+st.stderr)
  }
  checks.push({
    id:'r2',name:'Cloudflare R2 (免费)',cli:`wrangler${hasRclone?' + rclone':''}`,installed:hasWrangler,
    authed:r2Authed,configured:Boolean(cfg.r2Bucket&&cfg.r2PublicUrl),
    hint:!r2Authed?'执行 wrangler login 完成浏览器授权':(!cfg.r2Bucket||!cfg.r2PublicUrl?'在 ~/.forklearn-release.env 填写 R2_BUCKET 与 R2_PUBLIC_URL':'就绪')
  })

  // 3. Huawei Cloud OBS
  const hasObs=hasBin('obsutil')
  let obsAuthed=Boolean(cfg.obsAk&&cfg.obsSk)
  const obsCfgPath=join(homedir(),'.obsutilconfig')
  if(!obsAuthed&&existsSync(obsCfgPath)){
    const txt=readFileSync(obsCfgPath,'utf8')
    const ak=/^ak=(.+)$/m.exec(txt)?.[1]?.trim()||''
    obsAuthed=Boolean(ak&&ak!=='*** Provide your Access Key ***')
  }
  checks.push({
    id:'obs',name:'华为云 OBS (代金券)',cli:'obsutil',installed:hasObs,
    authed:obsAuthed,configured:Boolean(cfg.obsBucket&&cfg.obsEndpoint),
    hint:!obsAuthed?'执行 obsutil config -i=<AK> -k=<SK> -e=<Endpoint>':(!cfg.obsBucket||!cfg.obsEndpoint?'在 ~/.forklearn-release.env 填写 OBS_BUCKET 与 OBS_ENDPOINT':'就绪')
  })

  // 4. Backup Netdisk
  const panConfigured=Boolean(cfg.panShareUrl||(cfg.panMacUrl&&cfg.panWinUrl))
  checks.push({
    id:'pan',name:'备用网盘 (一次性)',cli:'无需 CLI',installed:true,
    authed:true,configured:panConfigured,
    hint:panConfigured?'就绪':'可选：在 ~/.forklearn-release.env 填入 PAN_SHARE_URL 或 PAN_MAC_URL / PAN_WIN_URL'
  })

  return checks
}

function parseCnbVerifyUrl(verifyUrl){
  if(!verifyUrl) return null
  const u=new URL(verifyUrl,'https://api.cnb.cool')
  const marker='/asset-upload-confirmation/'
  const idx=u.pathname.indexOf(marker)
  if(idx>=0){
    const rest=u.pathname.slice(idx+marker.length).split('/')
    const token=decodeURIComponent(rest[0]||'')
    const assetPath=decodeURIComponent(rest.slice(1).join('/'))
    if(token&&assetPath) return {token,assetPath}
  }
  const token=u.searchParams.get('token')||u.searchParams.get('upload_token')||''
  const assetPath=u.searchParams.get('asset_path')||''
  if(token&&assetPath) return {token,assetPath}
  return null
}

function uploadToCnb(cfg,version,items,{dryRun=false}={}){
  const tag='v'+version
  const baseUrl=`https://cnb.cool/${cfg.cnbRepo}/-/releases/download/${tag}`
  console.log(`\n[CNB] 目标仓库: ${cfg.cnbRepo}  Tag: ${tag}`)
  if(dryRun){
    for(const it of items) console.log(`  [dry-run] upload ${it.name} (${formatSizeMb(it.size)}) -> ${baseUrl}/${it.name}`)
    return {baseUrl,probeUrl:`${baseUrl}/ping.txt`}
  }
  const unwrap=txt=>{
    const parsed=parseJsonFromOutput(txt)
    return parsed&&typeof parsed==='object'&&parsed.data&&typeof parsed.data==='object'?parsed.data:parsed
  }
  let rel=null
  const notesBody=extractReleaseNotes(version)
  let notesTmp=''
  if(notesBody){
    notesTmp=join(tmpdir(),`fl-cnb-notes-${version}-${process.pid}.md`)
    writeFileSync(notesTmp,notesBody+'\n','utf8')
  }
  try{
  const got=runCmd('cnb',['releases','get-release-by-tag','-v','--repo',cfg.cnbRepo,'--tag',tag],{allowFail:true})
  if(got.ok) rel=unwrap(got.stdout)
  if(!rel?.id){
    const createArgs=[
      'releases','post-release','-v',
      '--repo',cfg.cnbRepo,
      '--tag-name',tag,
      '--name',`ForkLearn ${tag}`,
      '--make-latest','true'
    ]
    if(notesTmp) createArgs.push('--body-file',notesTmp)
    const created=runCmd('cnb',createArgs)
    rel=unwrap(created.stdout)
  }else if(notesTmp){
    runCmd('cnb',[
      'releases','patch-release','-v',
      '--repo',cfg.cnbRepo,
      '--release-id',String(rel.id),
      '--name',`ForkLearn ${tag}`,
      '--body-file',notesTmp
    ],{allowFail:true})
  }
  }finally{
    if(notesTmp){try{unlinkSync(notesTmp)}catch{}}
  }
  if(!rel?.id) throw new Error('CNB Release 创建/查询未返回 release id，请确认仓库存在且已推送对应 tag')

  const existingAssets=new Map(
    (Array.isArray(rel.assets)?rel.assets:[]).map(a=>[String(a.name||''),Number(a.size||0)])
  )
  for(const it of items){
    const actualSize=statSync(it.abs).size
    it.size=actualSize
    if(existingAssets.get(it.name)===actualSize&&it.name!=='update.json'&&it.name!=='ping.txt'){
      console.log(`  [CNB] 跳过已存在且体积一致的 ${it.name} (${(actualSize/1024/1024).toFixed(2)} MB)`)
      continue
    }
    console.log(`  [CNB] 上传 ${it.name} (${(actualSize/1024/1024).toFixed(2)} MB)...`)
    const upMetaRes=runCmd('cnb',[
      'releases','post-release-asset-upload-url','-v',
      '--repo',cfg.cnbRepo,
      '--release-id',String(rel.id),
      '--asset-name',it.name,
      '--size',String(actualSize),
      '--overwrite'
    ])
    const upMeta=unwrap(upMetaRes.stdout)
    const uploadUrl=upMeta?.upload_url||upMeta?.uploadUrl
    if(!uploadUrl) throw new Error(`CNB 未返回 ${it.name} 的 upload_url: ${upMetaRes.stdout.slice(0,300)}`)

    if(upMeta?.form&&typeof upMeta.form==='object'&&Object.keys(upMeta.form).length){
      const curlArgs=['-fsSL','--noproxy','cnb.cool,*.cnb.cool','--retry','3','-X','POST',uploadUrl]
      for(const [k,v] of Object.entries(upMeta.form)) curlArgs.push('-F',`${k}=${v}`)
      curlArgs.push('-F',`file=@${it.abs}`)
      runCmd('curl',curlArgs,{stdio:'inherit'})
    }else{
      runCmd('curl',['-fsSL','--noproxy','cnb.cool,*.cnb.cool','--retry','3','-X','PUT','-H','Content-Type: application/octet-stream','--upload-file',it.abs,uploadUrl],{stdio:'inherit'})
    }

    const verifyUrl=upMeta?.verify_url||upMeta?.verifyUrl||''
    const parsedVerify=parseCnbVerifyUrl(verifyUrl)
    if(!parsedVerify) throw new Error(`无法解析 CNB 确认链接: ${verifyUrl}`)
    runCmd('cnb',[
      'releases','post-release-asset-upload-confirmation','-v',
      '--repo',cfg.cnbRepo,
      '--release-id',String(rel.id),
      '--upload-token',parsedVerify.token,
      '--asset-path',parsedVerify.assetPath,
      '--ttl','0'
    ])
  }
  return {baseUrl,probeUrl:`${baseUrl}/ping.txt`}
}

function remoteHeadSize(url){
  const res=runCmd('curl',['-sIL','--max-time','8',url],{allowFail:true})
  if(!res.ok) return -1
  const blocks=res.stdout.trim().split(/\r?\n\r?\n/)
  const last=blocks[blocks.length-1]||''
  if(!/^HTTP\/[\d.]+\s+200\b/m.test(last)) return -1
  const m=/^content-length:\s*(\d+)/im.exec(last)
  return m?Number(m[1]):-1
}

function uploadToR2(cfg,version,items,{dryRun=false}={}){
  const prefix='v'+version
  const baseUrl=`${cfg.r2PublicUrl}/${prefix}`
  const env={...process.env,WRANGLER_HIDE_BANNER:'true'}
  if(!process.env.R2_USE_PROXY){
    for(const k of ['http_proxy','https_proxy','HTTP_PROXY','HTTPS_PROXY','all_proxy','ALL_PROXY']) delete env[k]
  }
  console.log(`\n[R2] 目标桶: ${cfg.r2Bucket}  公网地址: ${baseUrl}`)
  const putOne=(key,filePath,name)=>{
    const actualSize=statSync(filePath).size
    if(dryRun){
      console.log(`  [dry-run] wrangler r2 object put ${cfg.r2Bucket}/${key} --file ${filePath} --remote`)
      return
    }
    if(name!=='update.json'&&name!=='ping.txt'&&remoteHeadSize(`${cfg.r2PublicUrl}/${key}`)===actualSize){
      console.log(`  [R2] 跳过已存在且体积一致的 ${key} (${(actualSize/1024/1024).toFixed(2)} MB)`)
      return
    }
    console.log(`  [R2] 上传 ${key} (${(actualSize/1024/1024).toFixed(2)} MB)...`)
    runCmd('wrangler',[
      'r2','object','put',`${cfg.r2Bucket}/${key}`,
      '--file',filePath,
      '--remote',
      '--content-type',contentTypeFor(name),
      '--cache-control',cacheControlFor(name)
    ],{stdio:'inherit',env})
  }
  for(const it of items){
    putOne(`${prefix}/${it.name}`,it.abs,it.name)
    if(it.name==='ping.txt'||it.name==='update.json') putOne(it.name,it.abs,it.name)
  }
  return {baseUrl,probeUrl:`${cfg.r2PublicUrl}/ping.txt`}
}

function uploadToObs(cfg,version,items,{dryRun=false}={}){
  const prefix='v'+version
  const baseUrl=`${cfg.obsPublicUrl}/${prefix}`
  console.log(`\n[OBS] 目标桶: obs://${cfg.obsBucket}/${prefix}  公网地址: ${baseUrl}`)
  const extraAuth=[]
  if(cfg.obsAk&&cfg.obsSk&&cfg.obsEndpoint) extraAuth.push(`-i=${cfg.obsAk}`,`-k=${cfg.obsSk}`,`-e=${cfg.obsEndpoint}`)
  const cpOne=(filePath,destKey)=>{
    const dest=`obs://${cfg.obsBucket}/${destKey}`
    if(dryRun){
      console.log(`  [dry-run] obsutil cp ${filePath} ${dest} -f -acl=public-read`)
      return
    }
    console.log(`  [OBS] 上传 ${destKey}...`)
    runCmd('obsutil',['cp',filePath,dest,'-f','-acl=public-read',...extraAuth],{stdio:'inherit'})
  }
  for(const it of items){
    cpOne(it.abs,`${prefix}/${it.name}`)
    if(it.name==='ping.txt'||it.name==='update.json') cpOne(it.abs,it.name)
  }
  return {baseUrl,probeUrl:`${cfg.obsPublicUrl}/ping.txt`}
}

function main(){
  const args=process.argv.slice(2)
  const argVal=flag=>{const i=args.indexOf(flag);return i>=0&&args[i+1]?args[i+1]:''}
  const dryRun=args.includes('--dry-run')
  const checkOnly=args.includes('--check')
  const patchOnly=args.includes('--patch-only')
  const onlyRaw=argVal('--only')
  const onlySet=onlyRaw?new Set(onlyRaw.split(',').map(s=>s.trim().toLowerCase()).filter(Boolean)):null
  const envFile=argVal('--env')||DEFAULT_ENV_FILE
  const pkg=JSON.parse(readFileSync(join(ROOT,'package.json'),'utf8'))
  const version=argVal('--version')||pkg.version||'1.0.0'
  const releaseDir=argVal('--dir')||join(ROOT,'release','v'+version)

  const cfg=loadConfig(envFile)
  const statusList=checkMirrorStatus(cfg)

  if(checkOnly){
    console.log(`ForkLearn 多渠道发布环境自检（配置文件: ${envFile}）\n`)
    for(const s of statusList){
      const icon=s.installed&&s.authed&&s.configured?'✅':'⚠️'
      console.log(`${icon} ${s.name.padEnd(20)} CLI=${s.installed?s.cli:'未安装'} | 登录=${s.authed?'已就绪':'未登录'} | 配置=${s.configured?'已填写':'未填写'} -> ${s.hint}`)
    }
    const readyCount=statusList.filter(s=>s.id!=='pan'&&s.installed&&s.authed&&s.configured).length
    console.log(`\n国内镜像已就绪: ${readyCount} / 3（GitHub Releases 已由 GitHub Actions 自动托管）`)
    return
  }

  if(!existsSync(releaseDir)){
    throw new Error(`未找到构建产物目录: ${releaseDir}（请先完成打包与 npm run build:patch）`)
  }
  const artifacts=collectReleaseArtifacts(releaseDir,version,{patchOnly})
  if(!artifacts.items.length) throw new Error(`目录为空: ${releaseDir}`)

  const want=id=>!onlySet||onlySet.has(id)
  const mirrorUrls={}
  const byId=new Map(statusList.map(s=>[s.id,s]))

  // Pre-compute URLs for all configured & authorized mirrors so update.json contains all mirrors BEFORE upload!
  if(want('cnb')&&byId.get('cnb').configured&&(dryRun||byId.get('cnb').authed)){
    mirrorUrls.cnb={
      baseUrl:`https://cnb.cool/${cfg.cnbRepo}/-/releases/download/v${version}`,
      probeUrl:`https://cnb.cool/${cfg.cnbRepo}/-/releases/download/v${version}/ping.txt`
    }
  }
  if(want('r2')&&byId.get('r2').configured&&(dryRun||byId.get('r2').authed)){
    mirrorUrls.r2={baseUrl:`${cfg.r2PublicUrl}/v${version}`,probeUrl:`${cfg.r2PublicUrl}/ping.txt`}
  }
  if(want('obs')&&byId.get('obs').configured&&(dryRun||byId.get('obs').authed)){
    mirrorUrls.obs={baseUrl:`${cfg.obsPublicUrl}/v${version}`,probeUrl:`${cfg.obsPublicUrl}/ping.txt`}
  }

  // Merge already-ready mirrors from current site/downloads.json so --only <mirror> never drops earlier mirrors from update.json
  const dlJsonPath=join(ROOT,'site','downloads.json')
  const curDl=JSON.parse(readFileSync(dlJsonPath,'utf8'))
  const existingReadyUrls={}
  for(const m of curDl.channels?.find(c=>c.id==='cn')?.mirrors||[]){
    if(m?.ready&&m.baseUrl&&['cnb','r2','obs'].includes(m.id)){
      existingReadyUrls[m.id]={baseUrl:m.baseUrl,probeUrl:m.probeUrl||`${m.baseUrl}/ping.txt`}
    }
  }
  const combinedMirrorUrls=patchOnly?mirrorUrls:{...existingReadyUrls,...mirrorUrls}

  // Refresh update.json with all ready mirror patch URLs before uploading!
  const updateJsonPath=join(releaseDir,'update.json')
  if(existsSync(updateJsonPath)){
    const curManifest=JSON.parse(readFileSync(updateJsonPath,'utf8'))
    const nextManifest=buildUpdatedManifest(curManifest,{
      version,patchFile:artifacts.patchFile,mirrorUrls:combinedMirrorUrls,includeGithub:!patchOnly
    })
    if(!dryRun){
      writeFileSync(updateJsonPath,JSON.stringify(nextManifest,null,2)+'\n')
      const upItem=artifacts.items.find(i=>i.name==='update.json')
      if(upItem) upItem.size=statSync(updateJsonPath).size
    }else console.log('\n[dry-run] update.json patch.urls =',JSON.stringify(nextManifest.patch?.urls))
  }

  const uploadedUrls={}
  if(mirrorUrls.cnb){
    uploadedUrls.cnb=uploadToCnb(cfg,version,artifacts.items,{dryRun})
  }else if(want('cnb')){
    console.log(`\n[CNB] 跳过（${byId.get('cnb').hint}）`)
  }

  if(mirrorUrls.r2){
    uploadedUrls.r2=uploadToR2(cfg,version,artifacts.items,{dryRun})
  }else if(want('r2')){
    console.log(`\n[R2] 跳过（${byId.get('r2').hint}）`)
  }

  if(mirrorUrls.obs){
    uploadedUrls.obs=uploadToObs(cfg,version,artifacts.items,{dryRun})
  }else if(want('obs')){
    console.log(`\n[OBS] 跳过（${byId.get('obs').hint}）`)
  }

  // Update site/downloads.json & sync to official site server (skip downloads.json on --patch-only so full installer links stay intact)
  if(!patchOnly){
    const nextDl=buildUpdatedDownloadsJson(curDl,{
      version,
      artifacts,
      mirrorUrls:uploadedUrls,
      panShareUrl:cfg.panShareUrl,
      panMacUrl:cfg.panMacUrl,
      panMacX64Url:cfg.panMacX64Url,
      panWinUrl:cfg.panWinUrl
    })
    if(!dryRun){
      writeFileSync(dlJsonPath,JSON.stringify(nextDl,null,2)+'\n')
      console.log(`\n[Site] 已更新本地 ${dlJsonPath}`)
    }else{
      console.log('\n[dry-run] 生成的 site/downloads.json 预览:\n'+JSON.stringify(nextDl,null,2))
    }
  }

  if(want('site')&&cfg.siteSshTarget){
    if(dryRun){
      console.log(`\n[dry-run] scp ${patchOnly?'update.json':'site/downloads.json & update.json'} -> ${cfg.siteSshTarget}/`)
    }else{
      console.log(`\n[Site] 同步 ${patchOnly?'update.json':'downloads.json 与 update.json'} 到 ${cfg.siteSshTarget}/ ...`)
      const toCopy=patchOnly?[]:[dlJsonPath]
      if(existsSync(updateJsonPath)) toCopy.push(updateJsonPath)
      if(toCopy.length) runCmd('scp',[...toCopy,`${cfg.siteSshTarget.replace(/\/+$/,'')}/`],{stdio:'inherit'})
      console.log(`[Site] 官网${patchOnly?'热更新清单':'下载配置与热更新清单'}已上线！`)
    }
  }
}

if(require.main===module){
  try{main()}catch(err){
    console.error('\n发布失败:',err.message||err)
    process.exit(1)
  }
}

module.exports={
  parseEnvFile,
  loadConfig,
  parseCnbVerifyUrl,
  buildUpdatedDownloadsJson,
  buildUpdatedManifest,
  checkMirrorStatus
}
