'use strict'
// Reset ForkLearn desktop/server runtime state back to a clean first-launch state
// (fresh welcome modal + built-in showcase course, zero leftover courses/backups/caches/keys).
// Never touches external assistant CLI logins (~/.codex, ~/.claude, ~/.gemini, etc.).
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const {execFileSync}=require('node:child_process')

function resolveDataDir() {
  if(process.env.FORKLEARN_HOME) return path.resolve(process.env.FORKLEARN_HOME)
  const home=os.homedir()
  if(process.platform==='darwin') return path.join(home,'Library','Application Support','ForkLearn')
  if(process.platform==='win32') return path.join(process.env.APPDATA||path.join(home,'AppData','Roaming'),'ForkLearn')
  return path.join(process.env.XDG_CONFIG_HOME||path.join(home,'.config'),'ForkLearn')
}

function stopRunningApp() {
  if(process.platform==='darwin') {
    try { execFileSync('osascript',['-e','tell application "ForkLearn" to quit'],{stdio:'ignore',timeout:3000}) } catch {}
    try { execFileSync('pkill',['-x','ForkLearn'],{stdio:'ignore',timeout:2000}) } catch {}
    try { execFileSync('pkill',['-f','/ForkLearn\\.app/Contents/'],{stdio:'ignore',timeout:2000}) } catch {}
  } else if(process.platform==='win32') {
    try { execFileSync('taskkill',['/IM','ForkLearn.exe','/F','/T'],{stdio:'ignore',timeout:5000}) } catch {}
  } else {
    try { execFileSync('pkill',['-f','forklearn'],{stdio:'ignore',timeout:2000}) } catch {}
  }
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms)
}

function removeDirWithRetry(target) {
  if(!fs.existsSync(target)) return false
  for(let attempt=0;attempt<6;attempt++) {
    try {
      fs.rmSync(target,{recursive:true,force:true})
      if(!fs.existsSync(target)) return true
    } catch {}
    sleep(350)
  }
  return !fs.existsSync(target)
}

function clearLegacyMacKeychain() {
  if(process.platform!=='darwin') return 0
  let cleared=0
  for(const account of ['default','platform-keys']) {
    try {
      execFileSync('/usr/bin/security',['delete-generic-password','-s','ForkLearn API','-a',account],{stdio:'ignore',timeout:3000})
      cleared++
    } catch {}
  }
  return cleared
}

function main() {
  const dataDir=resolveDataDir()
  if(!process.env.FORKLEARN_HOME&&path.basename(dataDir).toLowerCase()!=='forklearn') {
    throw Error('Refusing to remove unexpected directory: '+dataDir)
  }
  stopRunningApp()
  sleep(600)
  const existed=fs.existsSync(dataDir)
  const removed=existed?removeDirWithRetry(dataDir):true
  const kcCleared=clearLegacyMacKeychain()
  if(!removed) {
    console.error('Failed to completely remove ForkLearn data directory (file still locked).')
    process.exit(1)
  }
  console.log(JSON.stringify({
    ok:true,
    platform:process.platform,
    existed,
    removed:existed,
    legacyKeychainCleared:kcCleared
  }))
}

main()
