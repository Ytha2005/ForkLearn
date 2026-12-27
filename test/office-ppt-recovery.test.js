'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const vm=require('node:vm')
const {pathToFileURL}=require('node:url')

const {
  isExecutablePath,
  findInPath,
  parseRegQueryValues,
  detectOfficeEngine,
  buildWindowsComScript,
  convertOfficeBufferToPdf,
  resetOfficeEngineCaches
}=require('../office-convert')
const {createServer}=require('../server')

test('isExecutablePath and findInPath accept WindowsApps APPEXECLINK reparse points (winget.exe)',t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fl-exec-test-'))
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}))
  const regular=path.join(tmp,'tool.bin')
  fs.writeFileSync(regular,'ok')
  assert.equal(isExecutablePath(regular,'darwin'),true)
  assert.equal(isExecutablePath(regular,'win32'),true)
  assert.equal(isExecutablePath(tmp,'win32'),false)
  assert.equal(isExecutablePath(path.join(tmp,'missing.exe'),'win32'),false)

  // Dangling symlink simulates WindowsApps APPEXECLINK where statSync throws ENOENT/EACCES
  if(process.platform!=='win32'){
    const linkPath=path.join(tmp,'winget-alias.exe')
    fs.symlinkSync(path.join(tmp,'nonexistent-target.exe'),linkPath)
    assert.equal(isExecutablePath(linkPath,'darwin'),false)
    assert.equal(isExecutablePath(linkPath,'win32'),true)
  }else{
    const foundWinget=findInPath(['winget.exe','winget'])
    if(foundWinget) assert.equal(isExecutablePath(foundWinget,'win32'),true)
  }
})

test('parseRegQueryValues extracts Windows Registry LibreOffice UNO and App Paths cleanly',()=>{
  const unoOut=[
    '',
    'HKEY_LOCAL_MACHINE\\SOFTWARE\\LibreOffice\\UNO\\InstallPath',
    '    (默认)    REG_SZ    D:\\Program Files\\LibreOffice\\program',
    ''
  ].join('\r\n')
  assert.deepEqual(parseRegQueryValues(unoOut),['D:\\Program Files\\LibreOffice\\program'])

  const appPathOut=[
    'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\soffice.exe',
    '    (Default)    REG_EXPAND_SZ    "E:\\Tools\\LibreOffice\\program\\soffice.exe"',
    ''
  ].join('\n')
  assert.deepEqual(parseRegQueryValues(appPathOut),['E:\\Tools\\LibreOffice\\program\\soffice.exe'])
})

test('detectOfficeEngine reports accurate capability matrix across Windows and macOS',()=>{
  const winBoth=detectOfficeEngine(os.tmpdir(),{
    _platform:'win32',hasBuiltin:true,
    _winProbe:{libreofficeBin:'D:\\LibreOffice\\program\\soffice.com',hasWindowsCom:{ppt:true,word:true,pptApp:'PowerPoint',wordApp:'Word'},canAutoInstall:true}
  })
  assert.equal(winBoth.engine,'windows-com+libreoffice')
  assert.equal(winBoth.canConvertLegacyPpt,true)
  assert.equal(winBoth.canConvertLegacyDoc,true)
  assert.deepEqual(winBoth.engines,['windows-com','libreoffice','builtin-electron'])

  const winPptOnly=detectOfficeEngine(os.tmpdir(),{
    _platform:'win32',hasBuiltin:true,
    _winProbe:{libreofficeBin:'',hasWindowsCom:{ppt:true,word:true},canAutoInstall:true}
  })
  assert.equal(winPptOnly.engine,'windows-com+builtin')
  assert.equal(winPptOnly.canConvertLegacyPpt,true)

  const winLoOnly=detectOfficeEngine(os.tmpdir(),{
    _platform:'win32',hasBuiltin:true,
    _winProbe:{libreofficeBin:'C:\\LibreOffice\\program\\soffice.com',hasWindowsCom:{ppt:false,word:false},canAutoInstall:true}
  })
  assert.equal(winLoOnly.engine,'libreoffice')
  assert.equal(winLoOnly.canConvertLegacyPpt,true)

  const winNone=detectOfficeEngine(os.tmpdir(),{
    _platform:'win32',hasBuiltin:true,
    _winProbe:{libreofficeBin:'',hasWindowsCom:{ppt:false,word:false},canAutoInstall:true}
  })
  assert.equal(winNone.engine,'builtin-electron')
  assert.equal(winNone.canConvertLegacyPpt,false)
  assert.equal(winNone.legacyPptNeedsLibreOffice,true)

  const macBuiltin=detectOfficeEngine(os.tmpdir(),{
    _platform:'darwin',hasBuiltin:true,
    _winProbe:{libreofficeBin:'',canAutoInstall:false}
  })
  assert.equal(macBuiltin.engine,'builtin-electron')
  assert.equal(macBuiltin.canConvertLegacyPpt,false)
  assert.equal(macBuiltin.canConvertLegacyDoc,true)
})

test('convertOfficeBufferToPdf multi-engine fallback preserves errors, prefers COM for Windows .ppt, and bypasses cache',async t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fl-off-rec-'))
  t.after(()=>{resetOfficeEngineCaches();fs.rmSync(tmp,{recursive:true,force:true})})
  const fakePdf=Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')
  const samplePpt=Buffer.from([0xD0,0xCF,0x11,0xE0,0xA1,0xB1,0x1A,0xE1,...Buffer.alloc(80,1)])
  const samplePptx=Buffer.from('PK\x03\x04synthetic-pptx-payload-0123456789')

  // 1. Windows .ppt with COM + LibreOffice: tries COM FIRST, falls back to LibreOffice, NEVER calls builtin
  const calls1=[]
  const res1=await convertOfficeBufferToPdf(samplePpt,'ppt',{
    dataDir:tmp,_platform:'win32',bypassCache:true,
    _winProbe:{libreofficeBin:'D:\\LO\\soffice.com',hasWindowsCom:{ppt:true,word:true}},
    builtinRenderer:async()=>{calls1.push('builtin');return fakePdf},
    _engineRunners:{
      windowsCom:async()=>{calls1.push('windows-com');throw Error('COM busy 0x80010001')},
      libreoffice:async()=>{calls1.push('libreoffice');return fakePdf}
    }
  })
  assert.equal(res1.engine,'libreoffice')
  assert.deepEqual(calls1,['windows-com','libreoffice'])
  assert.equal(res1.attempted.length,1)
  assert.equal(res1.attempted[0].engine,'windows-com')

  // 2. Windows .ppt where both COM and LibreOffice fail: preserves real CONVERT_FAILED & attempted details (NOT masked as NO_OFFICE_ENGINE!)
  const calls2=[]
  await assert.rejects(
    ()=>convertOfficeBufferToPdf(samplePpt,'ppt',{
      dataDir:tmp,_platform:'win32',bypassCache:true,
      _winProbe:{libreofficeBin:'D:\\LO\\soffice.com',hasWindowsCom:{ppt:true,word:true}},
      builtinRenderer:async()=>{calls2.push('builtin');return fakePdf},
      _engineRunners:{
        windowsCom:async()=>{calls2.push('windows-com');throw Error('PowerPoint SaveAs failed')},
        libreoffice:async()=>{calls2.push('libreoffice');throw Error('LibreOffice exit 1')}
      }
    }),
    err=>{
      assert.equal(err.code,'CONVERT_FAILED')
      assert.equal(err.attempted.length,2)
      assert.match(err.message,/PowerPoint SaveAs failed/)
      assert.match(err.message,/LibreOffice exit 1/)
      assert.deepEqual(calls2,['windows-com','libreoffice'])
      return true
    }
  )

  // 3. Windows .ppt with no COM & no LibreOffice: returns NO_OFFICE_ENGINE cleanly without invoking builtin
  let builtinCalled=false
  await assert.rejects(
    ()=>convertOfficeBufferToPdf(samplePpt,'ppt',{
      dataDir:tmp,_platform:'win32',bypassCache:true,
      _winProbe:{libreofficeBin:'',hasWindowsCom:{ppt:false,word:false}},
      builtinRenderer:async()=>{builtinCalled=true;return fakePdf}
    }),
    err=>{
      assert.equal(err.code,'NO_OFFICE_ENGINE')
      assert.equal(builtinCalled,false)
      return true
    }
  )

  // 4. Windows .pptx tries LibreOffice -> COM -> builtin
  const calls4=[]
  const res4=await convertOfficeBufferToPdf(samplePptx,'pptx',{
    dataDir:tmp,_platform:'win32',bypassCache:true,
    _winProbe:{libreofficeBin:'D:\\LO\\soffice.com',hasWindowsCom:{ppt:true,word:true}},
    builtinRenderer:async()=>{calls4.push('builtin');return fakePdf},
    _engineRunners:{
      libreoffice:async()=>{calls4.push('libreoffice');throw Error('lo crash')},
      windowsCom:async()=>{calls4.push('windows-com');throw Error('com crash')},
      builtin:async()=>{calls4.push('builtin');return fakePdf}
    }
  })
  assert.equal(res4.engine,'builtin-electron')
  assert.deepEqual(calls4,['libreoffice','windows-com','builtin'])

  // 5. Cache hit vs bypassCache=true
  let runCount=0
  const optsCache={
    dataDir:tmp,_platform:'win32',
    _winProbe:{libreofficeBin:'D:\\LO\\soffice.com',hasWindowsCom:{ppt:false,word:false}},
    _engineRunners:{libreoffice:async()=>{runCount++;return fakePdf}}
  }
  const hit=await convertOfficeBufferToPdf(samplePptx,'pptx',optsCache)
  assert.equal(hit.cached,true)
  assert.equal(runCount,0)
  const fresh=await convertOfficeBufferToPdf(samplePptx,'pptx',{...optsCache,bypassCache:true})
  assert.equal(fresh.cached,false)
  assert.equal(runCount,1)
})

test('buildWindowsComScript hardens PPT/Word COM with UTF-8, alerts off, WithWindow/ExportAsFixedFormat fallback, and COM release',()=>{
  const ppt=buildWindowsComScript(true)
  const word=buildWindowsComScript(false)
  for(const s of [ppt,word]){
    assert.match(s,/\[Console\]::OutputEncoding = \[System\.Text\.Encoding\]::UTF8/)
    assert.match(s,/AutomationSecurity = 3/)
    assert.match(s,/\$hadOpen/)
    assert.match(s,/FinalReleaseComObject/)
    assert.match(s,/\[GC\]::Collect\(\)/)
  }
  assert.match(ppt,/DisplayAlerts = 1/)
  assert.match(ppt,/ExportAsFixedFormat\(\$env:FL_OUT, 2\)/)
  assert.match(ppt,/SaveAs\(\$env:FL_OUT, 32\)/)
  assert.match(ppt,/Presentations\.Open\(\$env:FL_IN, -1, 0, -1\)/)
  assert.match(word,/DisplayAlerts = 0/)
})

test('decodePdfSymbolPua and pdfPage decode Symbol/OpenSymbol/Euclid Symbol PUA glyphs cleanly',async()=>{
  const mat=await import(pathToFileURL(path.join(__dirname,'../material.mjs')).href)
  assert.equal(mat.decodePdfSymbolPua('\uF0CE\uF0C3\uF0C6\uF0AB\uF0C8\uF0B9\uF0AE\uF06A\uF02A\uF07C','IAAAAA+Symbol'),'∈℘∅↔∪≠→ϕ*|')
  assert.equal(mat.decodePdfSymbolPua('\uF06C','IAAAAA+Symbol'),'λ')
  assert.equal(mat.decodePdfSymbolPua('\uF06C','GAAAAA+Wingdings-Regular'),'●')
  assert.equal(mat.decodePdfSymbolPua('普通中文 123','STSongti-SC-Bold'),'普通中文 123')

  const vp={width:720,height:540,convertToViewportPoint:(x,y)=>[x,540-y]}
  const items=[
    {str:'设 A,B',transform:[18,0,0,18,60,400],width:60,fontName:'f1'},
    {str:'\uF0CE',transform:[18,0,0,18,125,400],width:14,fontName:'f_sym'},
    {str:'\uF0C3',transform:[18,0,0,18,142,400],width:14,fontName:'f_open'},
    {str:'(G), A\uF0B9\uF0C6',transform:[18,0,0,18,158,400],width:80,fontName:'f_sym',hasEOL:true}
  ]
  const pg=mat.pdfPage(items,vp,'',{f1:'STSongti-SC-Bold',f_sym:'IAAAAA+Symbol',f_open:'JAAAAA+OpenSymbol'})
  assert.ok(pg.text.includes('∈'),'expected ∈ in: '+pg.text)
  assert.ok(pg.text.includes('℘'),'expected ℘ in: '+pg.text)
  assert.ok(pg.text.includes('≠∅'),'expected ≠∅ in: '+pg.text)
  assert.ok(!/[\uF020-\uF0FE]/.test(pg.text),'must not leave raw Symbol PUA chars: '+pg.text)
})

test('inspectDocPageRefImpact and clampDocPageRefs preserve progress safely on page count change',async()=>{
  const study=await import(pathToFileURL(path.join(__dirname,'../study.mjs')).href)
  const docId='doc-ppt-1'
  const mkState=()=>({
    study:{
      doc:docId,i:26,
      sections:[
        {id:'s1',doc:docId,start:0,end:10,title:'第1节'},
        {id:'s2',doc:docId,start:24,end:26,title:'第2节',links:[{doc:docId,start:20,end:26}]}
      ],
      notes:[{id:'n1',text:'笔记',ref:{doc:docId,i:26}},{id:'n2',text:'其他',ref:{doc:'other',i:99}}],
      cards:[{id:'c1',front:'q',back:'a',ref:{doc:docId,i:25}}],
      quizzes:[{id:'q1',items:[{prompt:'p',options:['A'],answer:'A',ref:{doc:docId,i:26},refs:[{doc:docId,i:25}]}]}],
      questionBank:{items:[{id:'b1',sourceRef:{doc:docId,i:26},refs:[{doc:docId,i:24}]}]}
    },
    nodes:[{id:'r',refs:[{doc:docId,i:26}],messages:[{role:'assistant',text:'ok',refs:[{doc:docId,i:25}]}]}]
  })

  const same=mkState()
  const impSame=study.inspectDocPageRefImpact(same.study,same.nodes,docId,27,27)
  assert.equal(impSame.changed,false)
  assert.equal(impSame.clampedSections,0)

  const shrunk=mkState()
  const imp=study.inspectDocPageRefImpact(shrunk.study,shrunk.nodes,docId,27,24)
  assert.equal(imp.changed,true)
  assert.equal(imp.shrunk,true)
  assert.equal(imp.clampedSections,1)
  assert.equal(imp.clampedNotes,2)
  assert.equal(imp.clampedQuizzes,1)
  assert.equal(imp.clampedBank,1)
  assert.equal(imp.clampedChatRefs,2)

  study.clampDocPageRefs(shrunk.study,shrunk.nodes,docId,24)
  assert.equal(shrunk.study.i,23)
  assert.equal(shrunk.study.sections[1].start,23)
  assert.equal(shrunk.study.sections[1].end,23)
  assert.equal(shrunk.study.sections[1].links[0].end,23)
  assert.equal(shrunk.study.notes[0].ref.i,23)
  assert.equal(shrunk.study.notes[1].ref.i,99,'other doc must not be touched')
  assert.equal(shrunk.study.cards[0].ref.i,23)
  assert.equal(shrunk.study.quizzes[0].items[0].ref.i,23)
  assert.equal(shrunk.study.quizzes[0].items[0].refs[0].i,23)
  assert.equal(shrunk.study.questionBank.items[0].sourceRef.i,23)
  assert.equal(shrunk.study.questionBank.items[0].refs[0].i,23)
  assert.equal(shrunk.nodes[0].refs[0].i,23)
  assert.equal(shrunk.nodes[0].messages[0].refs[0].i,23)
})

test('server.js /api/convert-office returns structured diagnostics and web/study.js parses cleanly',async t=>{
  // Syntax guard on web/study.js
  const studySrc=fs.readFileSync(path.join(__dirname,'../web/study.js'),'utf8')
  new vm.Script(studySrc,{filename:'web/study.js'})
  assert.match(studySrc,/applyDocSourceUpdate/)
  assert.match(studySrc,/replaceDocSourceFile/)
  assert.match(studySrc,/batchUpgradeOfficeDocs/)
  assert.match(studySrc,/X-ForkLearn-No-Cache/)

  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fl-srv-off-'))
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}))
  const srv=createServer(async()=>({answer:'ok'}),undefined,undefined,{workspaces:tmp,backupDir:tmp,autoUpdateCheck:false})
  await new Promise((ok,no)=>srv.on('error',no).listen(0,'127.0.0.1',ok))
  t.after(()=>srv.close())
  const port=srv.address().port
  const base=`http://127.0.0.1:${port}`

  const engRes=await fetch(base+'/api/office-engine',{
    method:'POST',
    headers:{Host:`127.0.0.1:${port}`,Origin:base,'X-ForkLearn-Agent':'api'}
  })
  assert.equal(engRes.status,200)
  const engJson=await engRes.json()
  assert.equal(typeof engJson.canConvertLegacyPpt,'boolean')
  assert.ok(Array.isArray(engJson.engines))

  // Invalid empty bytes with valid ext returns structured error with engine field
  const errRes=await fetch(base+'/api/convert-office',{
    method:'POST',
    headers:{Host:`127.0.0.1:${port}`,Origin:base,'X-ForkLearn-Agent':'api','X-ForkLearn-Ext':'ppt','X-ForkLearn-No-Cache':'1','Content-Type':'application/octet-stream'},
    body:Buffer.alloc(0)
  })
  assert.ok(errRes.status>=400)
  const errJson=await errRes.json()
  assert.equal(typeof errJson.code,'string')
  assert.ok(Array.isArray(errJson.attempted))
  assert.ok(errJson.engine&&typeof errJson.engine==='object')
})
