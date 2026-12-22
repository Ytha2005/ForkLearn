'use strict'
// Cross-platform encrypted credential store backed by Electron safeStorage (macOS Keychain /
// Windows DPAPI / Linux Secret Service) via an AES-256-GCM master key.
// Transparently migrates legacy plaintext keys-*.json or macOS Keychain entries on first load.
const crypto=require('node:crypto')
const fs=require('node:fs')
const {join}=require('node:path')

const ENC_PREFIX='fl-vault-v1:'

function encryptJson(obj,keyBuf) {
  const iv=crypto.randomBytes(12)
  const cipher=crypto.createCipheriv('aes-256-gcm',keyBuf,iv)
  const ct=Buffer.concat([cipher.update(JSON.stringify(obj),'utf8'),cipher.final()])
  const tag=cipher.getAuthTag()
  return ENC_PREFIX+iv.toString('base64')+':'+tag.toString('base64')+':'+ct.toString('base64')
}

function decryptJson(raw,keyBuf) {
  if(typeof raw!=='string'||!raw.startsWith(ENC_PREFIX)) return null
  const parts=raw.slice(ENC_PREFIX.length).split(':')
  if(parts.length!==3) return null
  const iv=Buffer.from(parts[0],'base64')
  const tag=Buffer.from(parts[1],'base64')
  const ct=Buffer.from(parts[2],'base64')
  const decipher=crypto.createDecipheriv('aes-256-gcm',keyBuf,iv)
  decipher.setAuthTag(tag)
  const plain=Buffer.concat([decipher.update(ct),decipher.final()]).toString('utf8')
  return JSON.parse(plain)
}

function writeAtomic(file,data) {
  const tmp=file+'.'+process.pid+'.'+crypto.randomBytes(4).toString('hex')+'.tmp'
  fs.writeFileSync(tmp,data,{mode:0o600})
  fs.renameSync(tmp,file)
}

// Called inside Electron main process (desktop/main.js) once app is ready.
// Protects a random 32-byte AES master key with OS-native safeStorage (DPAPI / Keychain / libsecret).
// Uses async safeStorage methods on Electron 45+ to avoid deprecation warnings, falling back to sync cleanly.
async function initDesktopVaultKey(safeStorage,userDataDir) {
  if(!safeStorage) return null
  const avail=typeof safeStorage.isAsyncEncryptionAvailable==='function'
    ?await safeStorage.isAsyncEncryptionAvailable()
    :!!safeStorage.isEncryptionAvailable?.()
  if(!avail) return null
  fs.mkdirSync(userDataDir,{recursive:true,mode:0o700})
  const keyFile=join(userDataDir,'vault.key')
  try {
    if(fs.existsSync(keyFile)) {
      const enc=fs.readFileSync(keyFile)
      const dec=typeof safeStorage.decryptStringAsync==='function'
        ?await safeStorage.decryptStringAsync(enc)
        :safeStorage.decryptString(enc)
      const rawHex=typeof dec==='string'?dec:(typeof dec?.result==='string'?dec.result:'')
      const hex=rawHex.trim()
      if(/^[a-f0-9]{64}$/i.test(hex)) {
        if(dec&&typeof dec==='object'&&dec.shouldReEncrypt&&typeof safeStorage.encryptStringAsync==='function') {
          try { writeAtomic(keyFile,await safeStorage.encryptStringAsync(hex)) } catch {}
        }
        return hex
      }
    }
  } catch {}
  const freshHex=crypto.randomBytes(32).toString('hex')
  try {
    const enc=typeof safeStorage.encryptStringAsync==='function'
      ?await safeStorage.encryptStringAsync(freshHex)
      :safeStorage.encryptString(freshHex)
    writeAtomic(keyFile,enc)
    return freshHex
  } catch {
    return null
  }
}

function loadOrCreateLocalFallbackKey(dir) {
  fs.mkdirSync(dir,{recursive:true,mode:0o700})
  const keyFile=join(dir,'.vault-local.key')
  try {
    if(fs.existsSync(keyFile)) {
      const hex=fs.readFileSync(keyFile,'utf8').trim()
      if(/^[a-f0-9]{64}$/i.test(hex)) return Buffer.from(hex,'hex')
    }
  } catch {}
  const hex=crypto.randomBytes(32).toString('hex')
  writeAtomic(keyFile,hex)
  return Buffer.from(hex,'hex')
}

function createVaultStore(account='default',dir='',{masterKeyHex='',legacyStore=null}={}) {
  if(!dir) return legacyStore
  const safeName=String(account||'default').replace(/[^\w-]/g,'_')
  const encFile=join(dir,'vault-'+safeName+'.enc')
  const legacyPlainFile=join(dir,'keys-'+safeName+'.json')
  const keyBuf=(/^[a-f0-9]{64}$/i.test(String(masterKeyHex||'')))
    ?Buffer.from(masterKeyHex,'hex')
    :(process.platform!=='darwin'?loadOrCreateLocalFallbackKey(dir):null)

  // On standalone macOS (outside Electron without safeStorage master key), keep using macOS Keychain directly.
  if(!keyBuf) return legacyStore

  return {
    encrypted:true,
    backend:masterKeyHex?'safeStorage':'local-aes256',
    load() {
      try {
        if(fs.existsSync(encFile)) {
          const parsed=decryptJson(fs.readFileSync(encFile,'utf8').trim(),keyBuf)
          if(parsed) return parsed
        }
      } catch {}
      // Seamless one-time migration from legacy plaintext JSON or macOS Keychain
      let migrated=null
      try {
        if(fs.existsSync(legacyPlainFile)) {
          migrated=JSON.parse(fs.readFileSync(legacyPlainFile,'utf8'))
        }
      } catch {}
      if(!migrated&&legacyStore) {
        try { migrated=legacyStore.load() } catch {}
      }
      if(migrated&&typeof migrated==='object') {
        try {
          fs.mkdirSync(dir,{recursive:true,mode:0o700})
          writeAtomic(encFile,encryptJson(migrated,keyBuf))
          try { if(fs.existsSync(legacyPlainFile)) fs.unlinkSync(legacyPlainFile) } catch {}
        } catch {}
        return migrated
      }
      return null
    },
    save(cfg) {
      if(!cfg) {
        try { if(fs.existsSync(encFile)) fs.unlinkSync(encFile) } catch {}
        try { if(fs.existsSync(legacyPlainFile)) fs.unlinkSync(legacyPlainFile) } catch {}
        try { legacyStore?.save(null) } catch {}
        return
      }
      fs.mkdirSync(dir,{recursive:true,mode:0o700})
      writeAtomic(encFile,encryptJson(cfg,keyBuf))
      try { if(fs.existsSync(legacyPlainFile)) fs.unlinkSync(legacyPlainFile) } catch {}
    }
  }
}

module.exports={encryptJson,decryptJson,initDesktopVaultKey,createVaultStore}
