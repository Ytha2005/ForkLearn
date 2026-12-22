'use strict'
// Built-in zero-install Office -> PDF renderer running inside Electron's hidden BrowserWindow.
// Converts .docx/.docm/.dotx/.dotm via docx-preview + printToPDF (vector selectable PDF),
// .pptx/.pptm/.ppsx via pptxviewjs + printToPDF (exact slide aspect ratio), and
// .doc/.rtf on macOS via built-in /usr/bin/textutil -> HTML + printToPDF.
const {execFile}=require('node:child_process')
const fs=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')

const BUILTIN_HTML_EXTS=new Set(['docx','docm','dotx','dotm','pptx','pptm','ppsx'])
const MAC_TEXTUTIL_EXTS=new Set(['doc','rtf'])

function canRenderBuiltin(ext,platform=process.platform) {
  const clean=String(ext||'').replace(/^\./,'').toLowerCase()
  if(BUILTIN_HTML_EXTS.has(clean)) return true
  if(platform==='darwin'&&MAC_TEXTUTIL_EXTS.has(clean)&&fs.existsSync('/usr/bin/textutil')) return true
  return false
}

function textutilToHtml(inPath,outHtmlPath,timeoutMs=30000) {
  return new Promise((resolve,reject)=>{
    execFile('/usr/bin/textutil',['-convert','html','-output',outHtmlPath,inPath],{timeout:timeoutMs},(err,_out,stderr)=>{
      if(err||!fs.existsSync(outHtmlPath)) {
        return reject(Error('macOS textutil 转换失败：'+String(stderr||err?.message||'').slice(0,160)))
      }
      resolve(outHtmlPath)
    })
  })
}

async function renderOfficeToPdfInElectron({BrowserWindow,session,jobUrl,inPath,ext,timeoutMs=75000}) {
  const clean=String(ext||'').replace(/^\./,'').toLowerCase()
  if(!canRenderBuiltin(clean)) {
    const err=Error('内置渲染器暂不支持旧版二进制 .'+clean+'，建议安装免费开源 LibreOffice')
    err.code='NO_OFFICE_ENGINE'
    throw err
  }
  const ses=session.fromPartition('office-render-hidden')
  if(!ses.__flHardened&&ses.webRequest?.onBeforeRequest) {
    ses.__flHardened=true
    ses.webRequest.onBeforeRequest((details,callback)=>{
      try {
        const u=new URL(details.url)
        const ok=u.protocol==='file:'||u.protocol==='data:'||u.protocol==='blob:'
          ||(u.protocol==='http:'&&(u.hostname==='127.0.0.1'||u.hostname==='localhost'))
        callback({cancel:!ok})
      } catch {
        callback({cancel:true})
      }
    })
  }
  const win=new BrowserWindow({
    width:1100,
    height:900,
    show:false,
    frame:false,
    backgroundColor:'#ffffff',
    webPreferences:{
      session:ses,
      contextIsolation:true,
      nodeIntegration:false,
      sandbox:true
    }
  })
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))

  let tempDir=''
  try {
    const deadline=Date.now()+Math.max(15000,timeoutMs)
    const remaining=()=>Math.max(3000,deadline-Date.now())

    if(process.platform==='darwin'&&MAC_TEXTUTIL_EXTS.has(clean)) {
      tempDir=fs.mkdtempSync(join(tmpdir(),'fl-doc-html-'))
      const htmlPath=join(tempDir,'doc.html')
      await textutilToHtml(inPath,htmlPath,Math.min(30000,remaining()))
      let html=fs.readFileSync(htmlPath,'utf8')
      const docCsp='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src file: data: blob:; font-src file: data:;">'
      const printStyle='<style>@page{size:A4;margin:16mm 14mm}body{font-family:-apple-system,"PingFang SC","Songti SC",serif!important;font-size:12pt;line-height:1.65;color:#111;max-width:100%}table{border-collapse:collapse;max-width:100%;word-break:break-word}td,th{border:1px solid #999;padding:4px 6px}img{max-width:100%;height:auto}</style>'
      html=html.includes('</head>')?html.replace('</head>',docCsp+printStyle+'</head>'):(docCsp+printStyle+html)
      fs.writeFileSync(htmlPath,html,'utf8')
      await win.loadFile(htmlPath)
      const pdfBuf=await win.webContents.printToPDF({
        printBackground:true,
        preferCSSPageSize:true,
        pageSize:'A4',
        margins:{marginType:'default'}
      })
      if(!pdfBuf||pdfBuf.length<32||pdfBuf.subarray(0,5).toString('ascii')!=='%PDF-') {
        throw Error('内置文档渲染未生成有效 PDF')
      }
      return pdfBuf
    }

    await win.loadURL(jobUrl)
    const status=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('内置 Office 渲染超时')),remaining())
      const poll=async()=>{
        if(win.isDestroyed()) {clearTimeout(timer);return reject(Error('渲染窗口已关闭'))}
        try {
          const state=await win.webContents.executeJavaScript('window.__FL_OFFICE_STATE__ || null',true)
          if(state?.done) {clearTimeout(timer);return resolve(state)}
          if(state?.error) {clearTimeout(timer);return reject(Error(state.error))}
        } catch(e) {
          clearTimeout(timer)
          return reject(e)
        }
        setTimeout(poll,120)
      }
      poll()
    })

    const pdfBuf=await win.webContents.printToPDF({
      printBackground:true,
      preferCSSPageSize:true,
      margins:{marginType:'none'}
    })
    if(!pdfBuf||pdfBuf.length<32||pdfBuf.subarray(0,5).toString('ascii')!=='%PDF-') {
      throw Error('内置 Office 渲染未生成有效 PDF（'+(status?.pages||0)+' 页）')
    }
    return pdfBuf
  } finally {
    try { if(!win.isDestroyed()) win.destroy() } catch {}
    if(tempDir) { try { fs.rmSync(tempDir,{recursive:true,force:true}) } catch {} }
  }
}

// Strict-CSP-safe HTML host page (loads external module script /internal/office-render-script.js)
function buildOfficeRenderPageHtml(token,ext) {
  const safeTok=encodeURIComponent(String(token||''))
  const safeExt=encodeURIComponent(String(ext||'').toLowerCase())
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="fl-office-token" content="${safeTok}">
<meta name="fl-office-ext" content="${safeExt}">
<style id="pageRule">
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #ffffff; color: #111111; }
  #docxRoot section.flDocx { margin: 0 auto !important; box-shadow: none !important; page-break-after: always; break-after: page; }
  #docxRoot section.flDocx:last-child { page-break-after: auto; break-after: auto; }
  .slidePage { width: 100vw; height: 100vh; page-break-after: always; break-after: page; overflow: hidden; display: flex; align-items: center; justify-content: center; background: #ffffff; }
  .slidePage:last-child { page-break-after: auto; break-after: auto; }
  .slidePage img { width: 100%; height: 100%; object-fit: contain; display: block; }
</style>
</head>
<body>
<div id="docxStyles"></div>
<div id="docxRoot"></div>
<div id="pptxRoot"></div>
<script type="module" src="/internal/office-render-script.js"></script>
</body>
</html>`
}

const OFFICE_RENDER_SCRIPT_JS=`import {renderDocx, openPptxViewer} from '/office-view.js';
const token = decodeURIComponent(document.querySelector('meta[name="fl-office-token"]')?.content || '');
const ext = decodeURIComponent(document.querySelector('meta[name="fl-office-ext"]')?.content || '');
window.__FL_OFFICE_STATE__ = {done: false};
(async () => {
  try {
    const resp = await fetch('/internal/office-render-data?token=' + encodeURIComponent(token));
    if (!resp.ok) throw new Error('无法读取待渲染文档 (' + resp.status + ')');
    const buf = new Uint8Array(await resp.arrayBuffer());
    if (/^pp/.test(ext)) {
      const viewer = await openPptxViewer(buf);
      try {
        const w = Math.max(320, Math.round(viewer.width || 960));
        const h = Math.max(240, Math.round(viewer.height || 540));
        const styleEl = document.getElementById('pageRule');
        styleEl.textContent = '@page { size: ' + w + 'px ' + h + 'px; margin: 0; } html,body{margin:0;padding:0;background:#fff}.slidePage{width:' + w + 'px;height:' + h + 'px;page-break-after:always;break-after:page;overflow:hidden;background:#fff}.slidePage:last-child{page-break-after:auto;break-after:auto}.slidePage img{width:100%;height:100%;object-fit:contain;display:block}';
        const root = document.getElementById('pptxRoot');
        const count = Math.min(viewer.slideCount || 0, 260);
        if (!count) throw new Error('PPTX 中未检测到有效幻灯片');
        for (let i = 0; i < count; i++) {
          const cv = await viewer.renderSlide(i, 1440);
          const url = cv.toDataURL('image/jpeg', 0.92);
          cv.width = 1; cv.height = 1;
          const page = document.createElement('div');
          page.className = 'slidePage';
          const img = document.createElement('img');
          img.src = url;
          await img.decode().catch(() => {});
          page.appendChild(img);
          root.appendChild(page);
        }
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        window.__FL_OFFICE_STATE__ = {done: true, pages: count};
      } finally {
        viewer.destroy();
      }
    } else {
      const bodyEl = document.getElementById('docxRoot');
      const styleEl = document.getElementById('docxStyles');
      const out = await renderDocx(buf, bodyEl, styleEl);
      const imgs = [...bodyEl.querySelectorAll('img')];
      await Promise.all(imgs.map(im => im.complete ? Promise.resolve() : new Promise(r => { im.onload = im.onerror = r; })));
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      window.__FL_OFFICE_STATE__ = {done: true, pages: (out?.pages?.length) || 1};
    }
  } catch (err) {
    window.__FL_OFFICE_STATE__ = {done: false, error: String(err?.message || err || '内置渲染失败')};
  }
})();
`

module.exports={
  BUILTIN_HTML_EXTS,
  MAC_TEXTUTIL_EXTS,
  canRenderBuiltin,
  renderOfficeToPdfInElectron,
  buildOfficeRenderPageHtml,
  OFFICE_RENDER_SCRIPT_JS
}
