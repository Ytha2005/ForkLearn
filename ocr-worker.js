'use strict'
// Isolated OCR worker process so native onnxruntime-node allocations never touch server.js (or Electron's PartitionAlloc).
const {existsSync,readFileSync}=require('node:fs')
const {join}=require('node:path')
const {pathToFileURL}=require('node:url')
const baseRoot=process.env.FORKLEARN_BASE_ROOT||__dirname
let service, idleTimer
const resetIdle=()=>{
  clearTimeout(idleTimer)
  idleTimer=setTimeout(()=>process.exit(0),120000)
  idleTimer.unref?.()
}
async function getService(){
  if(service)return service
  const pkgEntry=require.resolve('ppu-paddle-ocr',{paths:[baseRoot,__dirname]})
  const {PaddleOcrService}=await import(pathToFileURL(pkgEntry).href)
  const modelPath=name=>join(existsSync(join(__dirname,'models',name))?__dirname:baseRoot,'models',name)
  const o=new PaddleOcrService({model:{
    detection:modelPath('PP-OCRv6_small_det.ort'),
    recognition:modelPath('PP-OCRv6_small_rec.ort'),
    charactersDictionary:modelPath('ppocrv6_dict.txt')
  }})
  await o.initialize()
  service=o
  return o
}
process.on('message',async msg=>{
  if(!msg||typeof msg.id!=='number'||typeof msg.file!=='string')return
  clearTimeout(idleTimer)
  try{
    const instance=await getService()
    const buf=readFileSync(msg.file)
    const ab=buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength)
    const result=await instance.recognize(ab)
    const lines=(result.lines||[]).flat().map(({text,box,confidence})=>({text,box,confidence}))
    process.send?.({id:msg.id,ok:true,lines})
  }catch(err){
    process.send?.({id:msg.id,ok:false,error:err?.message||'文字识别失败'})
  }finally{
    resetIdle()
  }
})
process.on('disconnect',()=>process.exit(0))
resetIdle()
