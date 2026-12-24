'use strict'
const {describe,it}=require('node:test')
const assert=require('node:assert/strict')
const http=require('node:http')
const {mkdtempSync,rmSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {
  isAllowedZyxfOrigin,
  isSafeZyxfDownloadUrl,
  parseZyxfImportTarget,
  resolveZyxfImport,
  fetchZyxfFile
}=require('../zyxf-import')
const {createServer}=require('../server')

function listen(srv){
  return new Promise(ok=>srv.listen(0,'127.0.0.1',()=>ok(srv.address().port)))
}

describe('zyxf-import URL parsing & SSRF security',()=>{
  it('parses forklearn:// deep links and ZYXF share links across allowed origins',()=>{
    const t1=parseZyxfImportTarget('forklearn://import?source=zyxf&origin=https%3A%2F%2Fzyxf-demo.ythqwq.workers.dev&fileId=300&folderId=82&title=%E7%AC%AC01%E7%AB%A0')
    assert.deepEqual(t1,{
      source:'zyxf',
      origin:'https://zyxf-demo.ythqwq.workers.dev',
      kind:'file',
      fileId:300,
      folderId:82,
      title:'第01章'
    })

    const t2=parseZyxfImportTarget('forklearn://import?source=zyxf&origin=https%3A%2F%2Fzyxf.top&folderId=82')
    assert.deepEqual(t2,{source:'zyxf',origin:'https://zyxf.top',kind:'folder',fileId:0,folderId:82,title:''})

    const t3=parseZyxfImportTarget('https://zyxf-demo.ythqwq.workers.dev/folder/82?preview=300')
    assert.deepEqual(t3,{source:'zyxf',origin:'https://zyxf-demo.ythqwq.workers.dev',kind:'file',fileId:300,folderId:82,title:''})

    const t4=parseZyxfImportTarget('https://zyxf-demo.ythqwq.xyz/folder/12')
    assert.deepEqual(t4,{source:'zyxf',origin:'https://zyxf-demo.ythqwq.xyz',kind:'folder',fileId:0,folderId:12,title:''})

    const t5=parseZyxfImportTarget('https://zyxf.top/?preview=45')
    assert.deepEqual(t5,{source:'zyxf',origin:'https://zyxf.top',kind:'file',fileId:45,folderId:0,title:''})

    const t6=parseZyxfImportTarget('https://preview.zyxf.top/api/files/99/raw/99.pdf')
    assert.deepEqual(t6,{source:'zyxf',origin:'https://preview.zyxf.top',kind:'file',fileId:99,folderId:0,title:''})
  })

  it('rejects untrusted origins, SSRF targets, credentials, non-default ports, and root URLs',()=>{
    const badInputs=[
      '',
      'not a url',
      'https://evil.example/folder/1',
      'http://zyxf.top/folder/1',
      'http://127.0.0.1:4818/folder/1',
      'http://169.254.169.254/latest/meta-data',
      'https://user:pass@zyxf.top/folder/1',
      'https://zyxf.top:8443/folder/1',
      'https://zyxf.top/',
      'https://zyxf-demo.ythqwq.workers.dev/',
      'forklearn://exec?cmd=id',
      'forklearn://import?source=other&origin=https://zyxf.top&fileId=1',
      'forklearn://import?source=zyxf&origin=https://evil.example&fileId=1',
      'forklearn://import?source=zyxf&origin=https://zyxf.top'
    ]
    for(const inp of badInputs){
      assert.throws(()=>parseZyxfImportTarget(inp),/./,`should reject: ${inp}`)
    }

    assert.equal(isAllowedZyxfOrigin('https://zyxf.top'),true)
    assert.equal(isAllowedZyxfOrigin('https://zyxf-demo.ythqwq.workers.dev'),true)
    assert.equal(isAllowedZyxfOrigin('https://zyxf-demo.ythqwq.xyz'),true)
    assert.equal(isAllowedZyxfOrigin('https://evil-zyxf.top'),false)
    assert.equal(isAllowedZyxfOrigin('http://127.0.0.1:4818'),false)

    assert.equal(isSafeZyxfDownloadUrl('https://dl.zyxf.top/zyxf/a.pdf','https://zyxf.top'),true)
    assert.equal(isSafeZyxfDownloadUrl('https://pub-abc123.r2.dev/zyxf/.preview/a.ppt.pdf','https://zyxf-demo.ythqwq.workers.dev'),true)
    assert.equal(isSafeZyxfDownloadUrl('http://dl.zyxf.top/zyxf/a.pdf','https://zyxf.top'),false)
    assert.equal(isSafeZyxfDownloadUrl('https://evil.example/a.pdf','https://zyxf.top'),false)
    assert.equal(isSafeZyxfDownloadUrl('https://127.0.0.1/a.pdf','https://zyxf.top'),false)
  })
})

describe('zyxf-import end-to-end resolver, shadow PDF downloader & server routes',()=>{
  it('resolves folders/files, prefers shadow PDFs, falls back cleanly, blocks unsafe redirects, and works via server.js',async()=>{
    const fakePdf=Buffer.from('%PDF-1.4\n%fake shadow pdf bytes\n')
    const fakePpt=Buffer.from('RAW_PPT_BYTES')
    const fakeArchive=Buffer.from('PK\x03\x04FAKE_FORKLEARN_ARCHIVE')

    let mockPort=0
    const mockZyxf=http.createServer((req,res)=>{
      const base=`http://127.0.0.1:${mockPort}`
      if(req.url==='/api/folders/10/contents'){
        res.writeHead(200,{'Content-Type':'application/json'})
        return res.end(JSON.stringify({
          folder:{id:10,name:'大学化学'},
          breadcrumbs:[{id:10,name:'大学化学'}],
          folders:[{id:82,name:'课件讲义'}],
          files:[{id:501,name:'化学参考压缩包.zip',ext:'zip',size:4096,has_preview:false}]
        }))
      }
      if(req.url==='/api/folders/82/contents'){
        res.writeHead(200,{'Content-Type':'application/json'})
        return res.end(JSON.stringify({
          folder:{id:82,name:'课件讲义'},
          breadcrumbs:[{id:10,name:'大学化学'},{id:82,name:'课件讲义'}],
          folders:[],
          files:[
            {id:300,name:'第01章 原子的结构.ppt',ext:'ppt',size:2552320,has_preview:true},
            {id:301,name:'第02章 损坏影子测试.pptx',ext:'pptx',size:12345,has_preview:true},
            {id:302,name:'大学化学精讲.forklearn',ext:'forklearn',size:fakeArchive.length,has_preview:false}
          ]
        }))
      }
      if(req.url==='/api/files/300/url'){
        res.writeHead(200,{'Content-Type':'application/json'})
        return res.end(JSON.stringify({
          url:`${base}/r2/orig-300.ppt`,
          preview_url:`${base}/r2/preview-300.pdf`,
          preview_ext:'pdf',
          name:'第01章 原子的结构.ppt',
          ext:'ppt',
          size:2552320
        }))
      }
      if(req.url==='/api/files/301/url'){
        res.writeHead(200,{'Content-Type':'application/json'})
        return res.end(JSON.stringify({
          url:`${base}/r2/orig-301.pptx`,
          preview_url:`${base}/r2/broken-preview.pdf`,
          preview_ext:'pdf',
          name:'第02章 损坏影子测试.pptx',
          ext:'pptx',
          size:fakePpt.length
        }))
      }
      if(req.url==='/api/files/302/url'){
        res.writeHead(200,{'Content-Type':'application/json'})
        return res.end(JSON.stringify({
          url:`${base}/r2/pkg-302.forklearn`,
          name:'大学化学精讲.forklearn',
          ext:'forklearn',
          size:fakeArchive.length
        }))
      }
      if(req.url==='/api/files/999/url'){
        res.writeHead(200,{'Content-Type':'application/json'})
        return res.end(JSON.stringify({
          url:`${base}/r2/redirect-evil`,
          name:'恶意跳转测试.pdf',
          ext:'pdf',
          size:100
        }))
      }
      if(req.url==='/r2/preview-300.pdf'){
        res.writeHead(200,{'Content-Type':'application/pdf'})
        return res.end(fakePdf)
      }
      if(req.url==='/r2/broken-preview.pdf'){
        res.writeHead(404)
        return res.end('Not found')
      }
      if(req.url==='/r2/orig-301.pptx'){
        res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.presentationml.presentation'})
        return res.end(fakePpt)
      }
      if(req.url==='/r2/pkg-302.forklearn'){
        res.writeHead(200,{'Content-Type':'application/octet-stream'})
        return res.end(fakeArchive)
      }
      if(req.url==='/r2/redirect-evil'){
        res.writeHead(302,{Location:'https://evil.example/steal.pdf'})
        return res.end()
      }
      res.writeHead(404)
      res.end(JSON.stringify({error:'not found'}))
    })

    const tmpWs=mkdtempSync(join(tmpdir(),'fl-zyxf-test-'))
    const flSrv=createServer(undefined,undefined,undefined,{workspaces:tmpWs,backupDir:tmpWs,allowLocalZyxfHttp:true})
    try{
      mockPort=await listen(mockZyxf)
      const flPort=await listen(flSrv)
      const mockOrigin=`http://127.0.0.1:${mockPort}`
      const flOrigin=`http://127.0.0.1:${flPort}`

      // 1a. Direct module test: default single-level folder browse returns subfolders + direct files (zero truncation)
      const browsedFolder=await resolveZyxfImport(`${mockOrigin}/folder/10`,{allowLocalHttp:true})
      assert.equal(browsedFolder.suggestedTitle,'大学化学')
      assert.equal(browsedFolder.folders.length,1)
      assert.equal(browsedFolder.folders[0].name,'课件讲义')
      assert.equal(browsedFolder.files.length,1)
      assert.equal(browsedFolder.files[0].id,501)
      assert.equal(browsedFolder.files[0].supported,false)
      assert.match(browsedFolder.files[0].reason,/压缩包/)

      // 1b. Direct module test: recursive=true ("全选此夹") collects all nested files with relPath intact
      const resolvedFolder=await resolveZyxfImport(`${mockOrigin}/folder/10`,{allowLocalHttp:true,recursive:true})
      assert.equal(resolvedFolder.suggestedTitle,'大学化学')
      assert.equal(resolvedFolder.files.length,4)
      assert.equal(resolvedFolder.supportedCount,3)
      assert.equal(resolvedFolder.skippedCount,1)
      const pptItem=resolvedFolder.files.find(f=>f.id===300)
      assert.equal(pptItem.relPath,'课件讲义/第01章 原子的结构.ppt')
      assert.equal(pptItem.hasPreview,true)
      const archItem=resolvedFolder.files.find(f=>f.id===302)
      assert.equal(archItem.isArchive,true)
      assert.equal(archItem.supported,true)

      // 2. Direct module test: redirect to untrusted host is blocked
      await assert.rejects(
        ()=>fetchZyxfFile({origin:mockOrigin,fileId:999},{allowLocalHttp:true}),
        /安全域名/
      )

      // 3. Server route: GET /?import=... serves index.html cleanly
      const pageRes=await fetch(`${flOrigin}/?import=${encodeURIComponent(`${mockOrigin}/folder/82?preview=300`)}`)
      assert.equal(pageRes.status,200)
      assert.match(pageRes.headers.get('content-type')||'',/text\/html/)

      // 4. Server route: CSRF guard blocks missing Origin
      const noOrigin=await fetch(`${flOrigin}/api/zyxf/resolve`,{
        method:'POST',
        headers:{'Content-Type':'application/json','X-ForkLearn-Agent':'api'},
        body:JSON.stringify({url:`${mockOrigin}/folder/82?preview=300`})
      })
      assert.equal(noOrigin.status,403)

      // 5. Server route: POST /api/zyxf/resolve with forklearn:// deep link
      const dl=`forklearn://import?source=zyxf&origin=${encodeURIComponent(mockOrigin)}&fileId=300&folderId=82&title=${encodeURIComponent('第01章 原子的结构.ppt')}`
      const resResolve=await fetch(`${flOrigin}/api/zyxf/resolve`,{
        method:'POST',
        headers:{Origin:flOrigin,'Content-Type':'application/json','X-ForkLearn-Agent':'api'},
        body:JSON.stringify({url:dl})
      })
      assert.equal(resResolve.status,200)
      const jResolve=await resResolve.json()
      assert.equal(jResolve.ok,true)
      assert.equal(jResolve.suggestedTitle,'大学化学')
      assert.equal(jResolve.breadcrumb,'大学化学 / 课件讲义')
      assert.equal(jResolve.files[0].hasPreview,true)

      // 6. Server route: POST /api/zyxf/fetch prefers shadow PDF for Office file
      const resFetchPdf=await fetch(`${flOrigin}/api/zyxf/fetch`,{
        method:'POST',
        headers:{Origin:flOrigin,'Content-Type':'application/json','X-ForkLearn-Agent':'api'},
        body:JSON.stringify({origin:mockOrigin,fileId:300,preferPreview:true})
      })
      assert.equal(resFetchPdf.status,200)
      assert.equal(resFetchPdf.headers.get('x-forklearn-converted-pdf'),'1')
      assert.equal(resFetchPdf.headers.get('x-forklearn-orig-ext'),'ppt')
      assert.equal(resFetchPdf.headers.get('x-forklearn-ext'),'pdf')
      assert.equal(decodeURIComponent(resFetchPdf.headers.get('x-forklearn-filename')),'第01章 原子的结构.ppt')
      const pdfBytes=Buffer.from(await resFetchPdf.arrayBuffer())
      assert.deepEqual(pdfBytes,fakePdf)

      // 7. Server route: POST /api/zyxf/fetch gracefully falls back to original Office file if shadow PDF 404s
      const resFetchFb=await fetch(`${flOrigin}/api/zyxf/fetch`,{
        method:'POST',
        headers:{Origin:flOrigin,'Content-Type':'application/json','X-ForkLearn-Agent':'api'},
        body:JSON.stringify({origin:mockOrigin,fileId:301,preferPreview:true})
      })
      assert.equal(resFetchFb.status,200)
      assert.equal(resFetchFb.headers.get('x-forklearn-converted-pdf'),'0')
      assert.equal(resFetchFb.headers.get('x-forklearn-orig-ext'),'pptx')
      const pptBytes=Buffer.from(await resFetchFb.arrayBuffer())
      assert.deepEqual(pptBytes,fakePpt)

      // 8. Server route: .forklearn archive downloads intact
      const resFetchArch=await fetch(`${flOrigin}/api/zyxf/fetch`,{
        method:'POST',
        headers:{Origin:flOrigin,'Content-Type':'application/json','X-ForkLearn-Agent':'api'},
        body:JSON.stringify({origin:mockOrigin,fileId:302})
      })
      assert.equal(resFetchArch.status,200)
      assert.equal(resFetchArch.headers.get('x-forklearn-orig-ext'),'forklearn')
      assert.deepEqual(Buffer.from(await resFetchArch.arrayBuffer()),fakeArchive)
    }finally{
      await new Promise(ok=>flSrv.close(ok))
      await new Promise(ok=>mockZyxf.close(ok))
      rmSync(tmpWs,{recursive:true,force:true})
    }
  })
})
