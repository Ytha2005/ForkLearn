import JSZip from 'jszip'
import {renderAsync} from 'docx-preview'
import {PPTXViewer} from 'pptxviewjs'
import {domToCanvas} from 'modern-screenshot'

if(typeof globalThis!=='undefined'&&!globalThis.JSZip) globalThis.JSZip=JSZip

/**
 * Capture a crisp cropped Canvas of a normalized rectangle [x0,y0,x1,y1] inside any DOM element
 * (Markdown, HTML, native DOCX, rich notes) using open-source modern-screenshot.
 */
export async function captureDomCrop(targetEl,boxNorm,{maxSide=1600}={}){
  if(!targetEl||!boxNorm) return null
  const rect=targetEl.getBoundingClientRect()
  if(rect.width<16||rect.height<16) return null
  const x0=Math.max(0,Math.min(1,Number(boxNorm.x0)||0))
  const y0=Math.max(0,Math.min(1,Number(boxNorm.y0)||0))
  const x1=Math.max(x0+0.01,Math.min(1,Number(boxNorm.x1)||1))
  const y1=Math.max(y0+0.01,Math.min(1,Number(boxNorm.y1)||1))
  const maxDim=Math.max(rect.width,rect.height,1)
  const dpr=Math.min(2,(typeof window!=='undefined'&&window.devicePixelRatio)||1.5)
  const effScale=Math.max(1,Math.min(dpr,3800/maxDim))
  const fullCanvas=await domToCanvas(targetEl,{
    scale:effScale,
    backgroundColor:'#ffffff',
    maximumCanvasSize:4096,
    timeout:3500,
    fetchFn:async(url)=>{
      // Never fetch cross-origin https:// images embedded in Markdown notes (e.g. CC badges/GitHub images)
      // because connect-src is 'self'; return a 1x1 transparent placeholder to avoid CSP console errors & stalls.
      if(typeof url==='string'&&/^https?:\/\//i.test(url)){
        const curOrigin=(typeof location!=='undefined'&&location.origin)||''
        if(!curOrigin||!url.startsWith(curOrigin)){
          return 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
        }
      }
      return false
    },
    filter:node=>{
      const cl=node?.classList
      if(!cl) return true
      return !cl.contains('boxSelSaved')&&!cl.contains('boxSelDraft')&&!cl.contains('boxSelTag')&&!cl.contains('boxSelDel')&&!cl.contains('codeBar')
    }
  })
  if(!fullCanvas||!fullCanvas.width||!fullCanvas.height) return null
  const cx0=Math.max(0,Math.floor(x0*fullCanvas.width))
  const cy0=Math.max(0,Math.floor(y0*fullCanvas.height))
  const cw=Math.max(16,Math.min(fullCanvas.width-cx0,Math.ceil((x1-x0)*fullCanvas.width)))
  const ch=Math.max(16,Math.min(fullCanvas.height-cy0,Math.ceil((y1-y0)*fullCanvas.height)))
  const scaleOut=Math.min(1,maxSide/Math.max(cw,ch))
  const outW=Math.max(16,Math.round(cw*scaleOut))
  const outH=Math.max(16,Math.round(ch*scaleOut))
  const cropCanvas=document.createElement('canvas')
  cropCanvas.width=outW
  cropCanvas.height=outH
  const ctx=cropCanvas.getContext('2d')
  ctx.fillStyle='#ffffff'
  ctx.fillRect(0,0,outW,outH)
  ctx.drawImage(fullCanvas,cx0,cy0,cw,ch,0,0,outW,outH)
  let dataUrl=''
  try{
    const thScale=Math.min(1,220/Math.max(outW,outH))
    const th=document.createElement('canvas')
    th.width=Math.max(24,Math.round(outW*thScale))
    th.height=Math.max(24,Math.round(outH*thScale))
    th.getContext('2d').drawImage(cropCanvas,0,0,th.width,th.height)
    dataUrl=th.toDataURL('image/jpeg',0.84)
  }catch{}
  return {canvas:cropCanvas,dataUrl}
}

/**
 * Render an authentic .docx binary directly into DOM using open-source docx-preview.
 * Preserves tables, borders, merged cells, images, headers/footers, typography and page breaks.
 */
export async function renderDocx(bytesOrBlob,bodyContainer,styleContainer){
  const buf=bytesOrBlob instanceof Blob
    ? await bytesOrBlob.arrayBuffer()
    : (bytesOrBlob instanceof Uint8Array
      ? bytesOrBlob.buffer.slice(bytesOrBlob.byteOffset,bytesOrBlob.byteOffset+bytesOrBlob.byteLength)
      : bytesOrBlob)
  await renderAsync(buf,bodyContainer,styleContainer,{
    className:'flDocx',
    inWrapper:false,
    ignoreWidth:false,
    ignoreHeight:false,
    ignoreFonts:false,
    breakPages:true,
    renderHeaders:true,
    renderFooters:true,
    renderFootnotes:true,
    renderEndnotes:true,
    useBase64URL:true,
    ignoreLastRenderedPageBreak:true,
    debug:false
  })
  return {
    pages:[...bodyContainer.querySelectorAll('section.flDocx')]
  }
}

/**
 * Load a .pptx binary into an open-source PptxViewJS Canvas viewer instance.
 */
export async function openPptxViewer(bytesOrBlob){
  const buf=bytesOrBlob instanceof Blob
    ? new Uint8Array(await bytesOrBlob.arrayBuffer())
    : (bytesOrBlob instanceof Uint8Array ? bytesOrBlob : new Uint8Array(bytesOrBlob))
  const viewer=new PPTXViewer({
    slideSizeMode:'fit',
    backgroundColor:'#ffffff',
    debug:false
  })
  await viewer.loadFile(buf)
  const count=viewer.getSlideCount()
  // Read authentic slide dimensions (supports both 4:3 and 16:9 decks cleanly)
  const proc=viewer.processor||viewer._processor||null
  const dim=proc?.getSlideDimensions?.()||viewer.presentation?.slideSize||null
  let sw=Number(dim?.width||dim?.cx)||960
  let sh=Number(dim?.height||dim?.cy)||540
  if(sw>100000) sw=Math.round(sw/9525)
  if(sh>100000) sh=Math.round(sh/9525)
  if(!(sw>100&&sh>100)){sw=960;sh=540}
  return {
    viewer,
    slideCount:count,
    width:sw,
    height:sh,
    async renderSlide(index,maxTarget=1280){
      const dpr=Math.min(2,(typeof window!=='undefined'&&window.devicePixelRatio)||1)
      const logicalScale=Math.min(1.8,(maxTarget/dpr)/Math.max(sw,sh,1))
      const logicalW=Math.max(320,Math.round(sw*logicalScale))
      const logicalH=Math.max(240,Math.round(sh*logicalScale))
      const canvas=document.createElement('canvas')
      canvas.width=Math.round(logicalW*dpr)
      canvas.height=Math.round(logicalH*dpr)
      canvas.style.width=logicalW+'px'
      canvas.style.height=logicalH+'px'
      await viewer.renderSlide(index,canvas,{quality:'high'})
      // Clear fixed pixel style so CSS responsive width:100% fills the reader cleanly
      canvas.style.width=''
      canvas.style.height=''
      return canvas
    },
    destroy(){
      try{viewer.destroy()}catch{}
    }
  }
}
