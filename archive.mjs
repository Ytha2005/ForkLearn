// Single-file .forklearn course archive (.zip) packing, unpacking, and collision-safe ID remapping.
// Bundles tree state + hydrated doc.pages + original PDF/Office/Markdown/Image blobs so a course
// can be shared with classmates or restored on another computer in one click.
import {zipSync,unzipSync,strToU8,strFromU8} from 'fflate'

export const ARCHIVE_FORMAT='forklearn/archive-v1'

export function packCourseArchive({root,groupNodes,docFiles=[]}) {
  if(!root||!Array.isArray(groupNodes)||!groupNodes.length) {
    throw new Error('缺少可导出的课程数据')
  }
  const cleanNodes=groupNodes.map(n=>{
    const {thread:_t,link:_l,preferred:_p,error:_e,workspace:_w,...rest}=n
    return rest
  })
  const entries={}
  const fileManifest=[]
  for(const f of docFiles) {
    if(!f?.docId||!f.bytes||!f.bytes.length) continue
    const safeId=String(f.docId).replace(/[^a-zA-Z0-9-]/g,'')
    const safeExt=String(f.ext||'bin').replace(/[^a-z0-9]/gi,'').toLowerCase()||'bin'
    if(!safeId) continue
    const path=`files/${safeId}.${safeExt}`
    const u8=f.bytes instanceof Uint8Array?f.bytes:new Uint8Array(f.bytes)
    // Store raw files at level 0 (PDF/DOCX/PPTX/JPEG/PNG are already compressed) for instant multi-100MB exports
    entries[path]=[u8,{level:0}]
    fileManifest.push({docId:safeId,ext:safeExt,size:u8.byteLength,path})
  }
  const manifest={
    format:ARCHIVE_FORMAT,
    version:1,
    exportedAt:new Date().toISOString(),
    title:String(root.title||'ForkLearn 课程'),
    isStudy:!!root.study,
    nodeCount:cleanNodes.length,
    docCount:fileManifest.length,
    files:fileManifest
  }
  entries['manifest.json']=[strToU8(JSON.stringify(manifest,null,2)),{level:6}]
  entries['tree.json']=[strToU8(JSON.stringify({format:'forklearn/v1',nodes:cleanNodes})),{level:6}]
  return zipSync(entries)
}

export function unpackCourseArchive(bytes) {
  const u8=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes)
  if(u8.length<22||u8[0]!==0x50||u8[1]!==0x4b) {
    throw new Error('不是有效的 .forklearn 课程包文件')
  }
  let unzipped
  try {
    unzipped=unzipSync(u8)
  } catch {
    throw new Error('课程包已损坏或无法解压')
  }
  if(!unzipped['manifest.json']||!unzipped['tree.json']) {
    throw new Error('课程包缺少 manifest.json 或 tree.json')
  }
  let manifest, tree
  try {
    manifest=JSON.parse(strFromU8(unzipped['manifest.json']))
    tree=JSON.parse(strFromU8(unzipped['tree.json']))
  } catch {
    throw new Error('课程包元数据格式无效')
  }
  if(manifest?.format!==ARCHIVE_FORMAT||!Array.isArray(tree?.nodes)||!tree.nodes.length) {
    throw new Error('不支持的课程包版本或内容为空')
  }
  const files=new Map()
  for(const [entryPath,data] of Object.entries(unzipped)) {
    const m=entryPath.match(/^files\/([a-zA-Z0-9-]{1,80})\.([a-z0-9]{1,10})$/)
    if(!m||!data||!data.byteLength) continue
    files.set(m[1],{docId:m[1],ext:m[2].toLowerCase(),bytes:data})
  }
  return {manifest,nodes:tree.nodes,files}
}

// Remaps every node ID and message ID cleanly when importing a course archive whose IDs already exist locally,
// while preserving internal docId / sectionId links so original files attach cleanly under the new rootId.
export function remapArchiveNodes(rawNodes,makeId=()=>crypto.randomUUID()) {
  const cloned=structuredClone(rawNodes)
  const nodeMap=new Map()
  const msgMap=new Map()
  for(const n of cloned) {
    nodeMap.set(n.id,makeId())
    for(const m of (n.messages||[])) {
      if(m?.id) msgMap.set(m.id,makeId())
    }
  }
  const mapNodeId=id=>nodeMap.get(id)||id
  const mapMsgId=id=>msgMap.get(id)||id
  const remapRef=ref=>{
    if(!ref||typeof ref!=='object') return
    if(ref.node) ref.node=mapNodeId(ref.node)
    if(ref.mid) ref.mid=mapMsgId(ref.mid)
  }
  for(const n of cloned) {
    n.id=mapNodeId(n.id)
    if(n.parent) n.parent=mapNodeId(n.parent)
    if(n.anchor?.mid) n.anchor.mid=mapMsgId(n.anchor.mid)
    if(Array.isArray(n.refs)) n.refs.forEach(remapRef)
    for(const list of [n.unclear,n.highlights]) {
      if(!Array.isArray(list)) continue
      for(const u of list) {
        if(u?.mid) u.mid=mapMsgId(u.mid)
      }
    }
    for(const m of (n.messages||[])) {
      if(m?.id) m.id=mapMsgId(m.id)
      if(Array.isArray(m?.refs)) m.refs.forEach(remapRef)
    }
    if(n.study) {
      for(const note of (n.study.notes||[])) remapRef(note?.ref)
      for(const card of (n.study.cards||[])) remapRef(card?.ref)
      for(const qz of (n.study.quizzes||[])) {
        for(const item of (qz?.items||[])) {
          remapRef(item?.ref)
          if(Array.isArray(item?.refs)) item.refs.forEach(remapRef)
        }
      }
    }
  }
  return cloned
}
