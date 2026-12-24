'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const {pathToFileURL}=require('node:url')

async function loadStudy() {
  return await import(pathToFileURL(join(__dirname,'..','study.mjs')).href)
}

test('moveSectionInOutline: intra-chapter reorder, cross-chapter insert (3.1 after 2.5), drop-into-group, newGroup, and implicit doc groups',async()=>{
  const L=await loadStudy()
  const docs=[
    {id:'d1',name:'第1章 概论.pdf'},
    {id:'d2',name:'第2章 进程与调度.pdf'},
    {id:'d3',name:'第3章 内存管理.pdf'}
  ]
  // Intentionally omit explicit sec.group on d2/d3 to verify implicit doc-name materialization
  const sections=[
    {id:'s11',doc:'d1',start:0,end:4,title:'操作系统概述',group:'第 1 章 概论'},
    {id:'s12',doc:'d1',start:5,end:9,title:'系统调用',group:'第 1 章 概论'},
    {id:'s21',doc:'d2',start:0,end:2,title:'进程状态'},
    {id:'s22',doc:'d2',start:3,end:5,title:'线程模型'},
    {id:'s23',doc:'d2',start:6,end:8,title:'同步与互斥'},
    {id:'s24',doc:'d2',start:9,end:11,title:'死锁处理'},
    {id:'s25',doc:'d2',start:12,end:15,title:'CPU 调度算法'},
    {id:'s31',doc:'d3',start:0,end:4,title:'分页与二级页表'},
    {id:'s32',doc:'d3',start:5,end:9,title:'页面置换'}
  ]

  // 1. Cross-chapter precise insert: move 3.1 (s31) right after 2.5 (s25)
  const r1=L.moveSectionInOutline(sections,docs,'s31',{kind:'section',sectionId:'s25',position:'after'})
  assert.equal(r1.changed,true)
  const gi1=L.groupSectionsByChapter(r1.sections,docs)
  assert.equal(gi1.grouped,true)
  assert.equal(gi1.groups.length,3)
  assert.deepEqual(gi1.groups[1].items.map(x=>x.sec.id),['s21','s22','s23','s24','s25','s31'])
  assert.equal(gi1.codes.get('s31'),'2.6')
  assert.deepEqual(gi1.groups[2].items.map(x=>x.sec.id),['s32'])
  assert.equal(gi1.codes.get('s32'),'3.1')
  // Original section IDs, doc, and page spans remain 100% intact
  const movedS31=r1.sections.find(c=>c.id==='s31')
  assert.equal(movedS31.doc,'d3')
  assert.equal(movedS31.start,0)
  assert.equal(movedS31.end,4)
  assert.equal(movedS31.group,gi1.groups[1].title)

  // 2. Intra-chapter reorder: move s25 before s21 inside Chapter 2
  const r2=L.moveSectionInOutline(r1.sections,docs,'s25',{kind:'section',sectionId:'s21',position:'before'})
  assert.equal(r2.changed,true)
  const gi2=L.groupSectionsByChapter(r2.sections,docs)
  assert.deepEqual(gi2.groups[1].items.map(x=>x.sec.id),['s25','s21','s22','s23','s24','s31'])
  assert.equal(gi2.codes.get('s25'),'2.1')

  // 3. Drop into another chapter header (s32 is the last section in Chapter 3 -> Chapter 3 cleanly disappears when emptied!)
  const grp1Key=gi2.groups[0].key
  const r3=L.moveSectionInOutline(r2.sections,docs,'s32',{kind:'group',groupKey:grp1Key,position:'end'})
  assert.equal(r3.changed,true)
  const gi3=L.groupSectionsByChapter(r3.sections,docs)
  assert.equal(gi3.groups.length,2)
  assert.deepEqual(gi3.groups[0].items.map(x=>x.sec.id),['s11','s12','s32'])

  // 4. Move section into a brand-new chapter group at end, at top (beforeGroupKey), and between two chapters (afterGroupKey + unique collision guard)
  const r4=L.moveSectionInOutline(r3.sections,docs,'s32',{kind:'newGroup',title:'第 4 章 存储与文件'})
  assert.equal(r4.changed,true)
  const gi4=L.groupSectionsByChapter(r4.sections,docs)
  assert.equal(gi4.groups.length,3)
  assert.equal(gi4.groups[2].title,'第4章 存储与文件')
  assert.deepEqual(gi4.groups[2].items.map(x=>x.sec.id),['s32'])

  const rTop=L.moveSectionInOutline(r4.sections,docs,'s24',{kind:'newGroup',title:'置顶专题',beforeGroupKey:gi4.groups[0].key,unique:true})
  assert.equal(rTop.changed,true)
  const giTop=L.groupSectionsByChapter(rTop.sections,docs)
  assert.equal(giTop.groups[0].title,'置顶专题')
  assert.deepEqual(giTop.groups[0].items.map(x=>x.sec.id),['s24'])

  const rMid=L.moveSectionInOutline(rTop.sections,docs,'s23',{kind:'newGroup',title:giTop.groups[1].title,afterGroupKey:giTop.groups[1].key,unique:true})
  assert.equal(rMid.changed,true)
  const giMid=L.groupSectionsByChapter(rMid.sections,docs)
  assert.equal(giMid.groups.length,5)
  assert.equal(giMid.groups[2].title,giTop.groups[1].title+'（新章）')
  assert.deepEqual(giMid.groups[2].items.map(x=>x.sec.id),['s23'])

  // 5. No-op move returns changed: false
  const noop=L.moveSectionInOutline(r4.sections,docs,'s11',{kind:'section',sectionId:'s12',position:'before'})
  assert.equal(noop.changed,false)

  // 6. Flat single-chapter course reorder + promoting a section into a newGroup transitions cleanly to 2 chapters
  const flatDocs=[{id:'f1',name:'线性代数讲义.pdf'}]
  const flatSecs=[
    {id:'a1',doc:'f1',start:0,end:3,title:'行列式'},
    {id:'a2',doc:'f1',start:4,end:7,title:'矩阵运算'},
    {id:'a3',doc:'f1',start:8,end:12,title:'特征值'}
  ]
  const flatRe=L.moveSectionInOutline(flatSecs,flatDocs,'a3',{kind:'section',sectionId:'a1',position:'before'})
  assert.equal(flatRe.changed,true)
  assert.deepEqual(flatRe.sections.map(s=>s.id),['a3','a1','a2'])
  assert.equal(L.groupSectionsByChapter(flatRe.sections,flatDocs).grouped,false)
  const flatSplit=L.moveSectionInOutline(flatRe.sections,flatDocs,'a3',{kind:'newGroup',title:'专题复习'})
  assert.equal(flatSplit.changed,true)
  const giSplit=L.groupSectionsByChapter(flatSplit.sections,flatDocs)
  assert.equal(giSplit.grouped,true)
  assert.equal(giSplit.groups.length,2)
  assert.deepEqual(giSplit.groups[1].items.map(x=>x.sec.id),['a3'])
})

test('moveChapterGroupInOutline & renameChapterGroupInOutline: whole-chapter reorder, merge rename, and contiguous array invariant',async()=>{
  const L=await loadStudy()
  const docs=[
    {id:'d1',name:'ch1.pdf'},
    {id:'d2',name:'ch2.pdf'},
    {id:'d3',name:'ch3.pdf'}
  ]
  const sections=[
    {id:'c1a',doc:'d1',start:0,end:2,title:'1A',group:'第一章 概述'},
    {id:'c1b',doc:'d1',start:3,end:5,title:'1B',group:'第一章 概述'},
    {id:'c2a',doc:'d2',start:0,end:2,title:'2A',group:'第二章 核心'},
    {id:'c3a',doc:'d3',start:0,end:2,title:'3A',group:'第三章 实战'},
    {id:'c3b',doc:'d3',start:3,end:5,title:'3B',group:'第三章 实战'}
  ]
  const gi0=L.groupSectionsByChapter(sections,docs)
  const [g1,g2,g3]=gi0.groups

  // Move Chapter 3 before Chapter 1
  const m1=L.moveChapterGroupInOutline(sections,docs,g3.key,g1.key,'before')
  assert.equal(m1.changed,true)
  assert.deepEqual(m1.sections.map(s=>s.id),['c3a','c3b','c1a','c1b','c2a'])
  const gi1=L.groupSectionsByChapter(m1.sections,docs)
  assert.deepEqual(gi1.groups.map(g=>g.title),['第三章 实战','第一章 概述','第二章 核心'])

  // Move Chapter 1 after Chapter 2
  const m2=L.moveChapterGroupInOutline(m1.sections,docs,g1.key,g2.key,'after')
  assert.equal(m2.changed,true)
  assert.deepEqual(m2.sections.map(s=>s.id),['c3a','c3b','c2a','c1a','c1b'])

  // Rename Chapter 2 to a brand-new title
  const r1=L.renameChapterGroupInOutline(m2.sections,docs,g2.key,'第二章 进阶核心')
  assert.equal(r1.changed,true)
  const giR1=L.groupSectionsByChapter(r1.sections,docs)
  assert.equal(giR1.groups[1].title,'第二章 进阶核心')

  // Rename Chapter 1 to match Chapter 3 -> cleanly merges into Chapter 3 contiguously
  const r2=L.renameChapterGroupInOutline(r1.sections,docs,g1.key,'第三章 实战')
  assert.equal(r2.changed,true)
  const giR2=L.groupSectionsByChapter(r2.sections,docs)
  assert.equal(giR2.groups.length,2)
  assert.deepEqual(giR2.groups[0].items.map(x=>x.sec.id),['c3a','c3b','c1a','c1b'])
})

test('outline manual reorder UI invariants: zero-reflow pointer drag, Move-To modal, context menus, and undo shortcut',()=>{
  const vm=require('node:vm')
  const studySrc=readFileSync(join(__dirname,'..','web','study.js'),'utf8')
  const appSrc=readFileSync(join(__dirname,'..','web','app.js'),'utf8')
  const styleSrc=readFileSync(join(__dirname,'..','web','style.css'),'utf8')
  new vm.Script(studySrc,{filename:'web/study.js'})
  new vm.Script(appSrc,{filename:'web/app.js'})
  assert.match(studySrc,/function bindOutlineDrag\(/)
  assert.match(studySrc,/function openMoveSectionModal\(/)
  assert.match(studySrc,/function openMoveChapterModal\(/)
  assert.match(studySrc,/function undoOutlineMove\(/)
  assert.match(studySrc,/translate3d\(/)
  assert.match(appSrc,/function popoverAt\(/)
  assert.match(appSrc,/Study\.bindOutlineDrag\(\$\('#tree'\)/)
  assert.match(appSrc,/Study\.undoOutlineMove/)
  assert.match(styleSrc,/\.outlineDragGhost/)
  assert.match(styleSrc,/\.outlineDropLine/)
  assert.match(styleSrc,/\.isDropTargetGroup/)
  // Universal right-click copy (both native Electron shell & hot-patchable web fallback + PDF page text + <mark> copy)
  const mainSrc=readFileSync(join(__dirname,'..','desktop','main.js'),'utf8')
  new vm.Script(mainSrc,{filename:'desktop/main.js'})
  assert.match(mainSrc,/win\.webContents\.on\('context-menu'/)
  assert.match(mainSrc,/__forklearnNativeContextMenu=true/)
  assert.match(appSrc,/function setupUniversalCopyContextMenu\(/)
  assert.match(appSrc,/function copyFallback\(/)
  assert.match(appSrc,/复制选中文本/)
  assert.match(appSrc,/复制第 '\+info\.pageNum\+' 页文字/)
  assert.match(studySrc,/function pageTextForElement\(/)
})
