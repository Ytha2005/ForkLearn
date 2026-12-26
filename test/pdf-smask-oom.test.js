'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const zlib=require('node:zlib')
const {pathToFileURL}=require('node:url')

const {patchPdfWorkerSource,MAX_MASKED_DIM,MAX_MASKED_PIXELS}=require('../pdf-worker-patch')
const {buildWindowsComScript,withBuiltinLock}=require('../office-convert')
const {createServer}=require('../server')

// Build a minimal valid 1-page PDF containing a 2x2 Indexed RGB image paired with a
// gigantic 1-bit FlateDecode SMask (60000 x 6000) carrying an opaque vertical band in the center.
function buildSyntheticSmaskPdf(maskW=60000, maskH=6000) {
  const rowBytes=(maskW+7)>>3
  const raw=Buffer.alloc(rowBytes*maskH,0)
  // Paint an opaque rectangle across the middle (x: 15000..45000, y: 1500..4500)
  const xStartByte=Math.floor(maskW*0.25/8), xEndByte=Math.floor(maskW*0.75/8)
  for(let y=Math.floor(maskH*0.25);y<Math.floor(maskH*0.75);y++) {
    raw.fill(0xff,y*rowBytes+xStartByte,y*rowBytes+xEndByte)
  }
  const smaskCompressed=zlib.deflateSync(raw,{level:9})

  const parts=[]
  const offsets=[0]
  const push=b=>{parts.push(Buffer.isBuffer(b)?b:Buffer.from(b,'latin1'))}
  const byteLen=()=>parts.reduce((acc,b)=>acc+b.length,0)
  const obj=(n,body)=>{
    offsets[n]=byteLen()
    push(`${n} 0 obj\n`)
    if(Buffer.isBuffer(body)) push(body)
    else push(body)
    push('\nendobj\n')
  }

  push('%PDF-1.4\n%\xff\xff\xff\xff\n')
  obj(1,'<< /Type /Catalog /Pages 2 0 R >>')
  obj(2,'<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
  obj(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 400] /Resources << /XObject << /Im1 5 0 R >> >> /Contents 4 0 R >>')
  const stream4='q 400 0 0 40 100 180 cm /Im1 Do Q'
  obj(4,`<< /Length ${stream4.length} >>\nstream\n${stream4}\nendstream`)
  const imData=Buffer.from([0x00,0x00]) // 2x2 1-bit indexed
  obj(5,Buffer.concat([
    Buffer.from(`<< /Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace [/Indexed /DeviceRGB 1 <000000FFFFFF>] /BitsPerComponent 1 /SMask 6 0 R /Length ${imData.length} >>\nstream\n`,'latin1'),
    imData,
    Buffer.from('\nendstream','latin1')
  ]))
  obj(6,Buffer.concat([
    Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${maskW} /Height ${maskH} /ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /FlateDecode /Length ${smaskCompressed.length} >>\nstream\n`,'latin1'),
    smaskCompressed,
    Buffer.from('\nendstream','latin1')
  ]))

  const xrefOff=byteLen()
  push(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`)
  for(let i=1;i<offsets.length;i++) {
    push(String(offsets[i]).padStart(10,'0')+' 00000 n \n')
  }
  push(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefOff}\n%%EOF\n`)
  return Buffer.concat(parts)
}

test('patchPdfWorkerSource patches minified & unminified pdf.js workers cleanly and caps 60000x6000 1-bit SMask without OOM',async t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fl-smask-test-'))
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}))

  // 1. Real minified worker patches cleanly & loads as valid ESM exporting WorkerMessageHandler
  const minPath=path.join(__dirname,'..','node_modules','pdfjs-dist','build','pdf.worker.min.mjs')
  const fullPath=path.join(__dirname,'..','node_modules','pdfjs-dist','build','pdf.worker.mjs')
  const minRes=patchPdfWorkerSource(fs.readFileSync(minPath,'utf8'))
  const fullRes=patchPdfWorkerSource(fs.readFileSync(fullPath,'utf8'))
  assert.equal(minRes.patched,true,'minified worker must match both drawWidth and fillGrayBuffer')
  assert.equal(minRes.drawPatched,true)
  assert.equal(minRes.grayPatched,true)
  assert.equal(fullRes.patched,true,'unminified worker must match both drawWidth and fillGrayBuffer')

  const patchedMinFile=path.join(tmp,'pdf.worker.min.mjs')
  fs.writeFileSync(patchedMinFile,minRes.code,'utf8')
  const workerMod=await import(pathToFileURL(patchedMinFile).href)
  assert.equal(typeof workerMod.WorkerMessageHandler,'function')

  // 2. Synthetic 2x2 image + 60000x6000 SMask PDF decodes safely under 4096px / 16MB / <250MB RSS delta and preserves opaque strokes
  globalThis.pdfjsWorker=workerMod
  const pdfjs=await import('../node_modules/pdfjs-dist/legacy/build/pdf.mjs')
  const pdfBuf=buildSyntheticSmaskPdf(60000,6000)
  const rssBefore=process.memoryUsage().rss
  const book=await pdfjs.getDocument({data:new Uint8Array(pdfBuf),useWorkerFetch:false,isEvalSupported:false}).promise
  try {
    const p=await book.getPage(1)
    const ops=await p.getOperatorList()
    const imgNames=new Set()
    for(let i=0;i<ops.fnArray.length;i++) {
      if(ops.fnArray[i]===pdfjs.OPS.paintImageXObject&&typeof ops.argsArray[i]?.[0]==='string') imgNames.add(ops.argsArray[i][0])
    }
    assert.ok(imgNames.size>=1,'expected synthetic image XObject')
    let opaqueCount=0
    for(const nm of imgNames) {
      const obj=await new Promise(ok=>p.objs.get(nm,ok))
      assert.ok(obj&&obj.width>0&&obj.height>0)
      assert.ok(obj.width<=MAX_MASKED_DIM,`width ${obj.width} exceeds ${MAX_MASKED_DIM}`)
      assert.ok(obj.height<=MAX_MASKED_DIM,`height ${obj.height} exceeds ${MAX_MASKED_DIM}`)
      assert.ok(obj.width*obj.height<=MAX_MASKED_PIXELS)
      assert.ok(obj.data.byteLength<=MAX_MASKED_PIXELS,`data ${obj.data.byteLength} exceeds 16MB`)
      for(let k=3;k<obj.data.length;k+=4) if(obj.data[k]>128) opaqueCount++
    }
    assert.ok(opaqueCount>1000,'decoded SMask must retain opaque center band strokes')
    const rssDeltaMB=Math.round((process.memoryUsage().rss-rssBefore)/1048576)
    assert.ok(rssDeltaMB<250,`RSS delta too high: ${rssDeltaMB}MB`)
    p.cleanup()
  } finally {
    await book.destroy()
  }
})

test('server.js serves patched /pdf/build/pdf.worker.min.mjs?v=smask1 and office-convert.js serializes builtin & disables COM alerts',async t=>{
  // 1. Server serves patched worker with query string cache-buster
  const traces=[]
  const srv=createServer(async()=>({answer:'ok'}),undefined,undefined,{trace:(ev,m)=>traces.push({ev,m})})
  await new Promise((ok,no)=>srv.on('error',no).listen(0,'127.0.0.1',ok))
  t.after(()=>srv.close())
  const base=`http://127.0.0.1:${srv.address().port}`
  const r=await fetch(base+'/pdf/build/pdf.worker.min.mjs?v=smask1',{headers:{Host:new URL(base).host}})
  assert.equal(r.status,200)
  const body=await r.text()
  assert.match(body,/_flCapDims/)
  assert.match(body,/_syS=Math\.max/)

  // 2. Windows COM scripts disable alerts & macros
  const pptScript=buildWindowsComScript(true)
  const wordScript=buildWindowsComScript(false)
  assert.match(pptScript,/DisplayAlerts = 1/)
  assert.match(pptScript,/AutomationSecurity = 3/)
  assert.match(wordScript,/DisplayAlerts = 0/)
  assert.match(wordScript,/AutomationSecurity = 3/)

  // 3. Builtin renderer lock runs strictly sequentially (max concurrent === 1)
  let active=0, maxActive=0
  await Promise.all([1,2,3].map(()=>withBuiltinLock(async()=>{
    active++
    if(active>maxActive) maxActive=active
    await new Promise(ok=>setTimeout(ok,20))
    active--
  })))
  assert.equal(maxActive,1)
  void traces
})
