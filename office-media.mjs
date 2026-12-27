// Zero-dependency native Office media & equation decoders for ForkLearn:
// 1. Symbol / MT Extra / Wingdings font decoding + Boolean overbar -> LaTeX (`\overline{A}`)
// 2. MathType / Equation Editor 3.0 (MTEF v2/v3/v5) binary `Equation Native` -> LaTeX
// 3. WMF (`0xF01B` / `.wmf`) & EMF (`0xF01A` / `.emf`) vector metafile -> crisp SVG (for reader & multimodal vision)
import { inflateSync, unzlibSync } from 'fflate'

export const OVERBAR_MARK = '\uE001'

// Standard Windows Symbol font byte (0x20..0xFE) -> Unicode character
// Note: 0x60 is the radical-extender / overbar used in Chinese Digital Circuits .doc/.ppt (`\overline{A}`)
const SYMBOL_MAP = {
  0x20:' ',0x21:'!',0x22:'∀',0x23:'#',0x24:'∃',0x25:'%',0x26:'&',0x27:'∋',
  0x28:'(',0x29:')',0x2A:'*',0x2B:'+',0x2C:',',0x2D:'−',0x2E:'.',0x2F:'/',
  0x30:'0',0x31:'1',0x32:'2',0x33:'3',0x34:'4',0x35:'5',0x36:'6',0x37:'7',
  0x38:'8',0x39:'9',0x3A:':',0x3B:';',0x3C:'<',0x3D:'=',0x3E:'>',0x3F:'?',
  0x40:'≅',0x41:'Α',0x42:'Β',0x43:'Χ',0x44:'Δ',0x45:'Ε',0x46:'Φ',0x47:'Γ',
  0x48:'Η',0x49:'Ι',0x4A:'ϑ',0x4B:'Κ',0x4C:'Λ',0x4D:'Μ',0x4E:'Ν',0x4F:'Ο',
  0x50:'Π',0x51:'Θ',0x52:'Ρ',0x53:'Σ',0x54:'Τ',0x55:'Υ',0x56:'ς',0x57:'Ω',
  0x58:'Ξ',0x59:'Ψ',0x5A:'Ζ',0x5B:'[',0x5C:'∴',0x5D:']',0x5E:'⊥',0x5F:'_',
  0x60:OVERBAR_MARK,0x61:'α',0x62:'β',0x63:'χ',0x64:'δ',0x65:'ε',0x66:'φ',0x67:'γ',
  0x68:'η',0x69:'ι',0x6A:'ϕ',0x6B:'κ',0x6C:'λ',0x6D:'μ',0x6E:'ν',0x6F:'ο',
  0x70:'π',0x71:'θ',0x72:'ρ',0x73:'σ',0x74:'τ',0x75:'υ',0x76:'ϖ',0x77:'ω',
  0x78:'ξ',0x79:'ψ',0x7A:'ζ',0x7B:'{',0x7C:'|',0x7D:'}',0x7E:'~',
  0xA1:'ϒ',0xA2:"'",0xA3:'≤',0xA4:'/',0xA5:'∞',0xA6:'ƒ',0xA7:'♣',0xA8:'♦',
  0xA9:'♥',0xAA:'♠',0xAB:'↔',0xAC:'←',0xAD:'↑',0xAE:'→',0xAF:'↓',
  0xB0:'°',0xB1:'±',0xB2:'″',0xB3:'≥',0xB4:'×',0xB5:'∝',0xB6:'∂',0xB7:'·',
  0xB8:'÷',0xB9:'≠',0xBA:'≡',0xBB:'≈',0xBC:'…',0xBD:'|',0xBE:'—',0xBF:'↵',
  0xC0:'ℵ',0xC1:'ℑ',0xC2:'ℜ',0xC3:'℘',0xC4:'⊗',0xC5:'⊕',0xC6:'∅',0xC7:'∩',
  0xC8:'∪',0xC9:'⊃',0xCA:'⊇',0xCB:'⊄',0xCC:'⊂',0xCD:'⊆',0xCE:'∈',0xCF:'∉',
  0xD0:'∠',0xD1:'∇',0xD2:'®',0xD3:'©',0xD4:'™',0xD5:'∏',0xD6:'√',0xD7:'·',
  0xD8:'¬',0xD9:'∧',0xDA:'∨',0xDB:'⇔',0xDC:'⇐',0xDD:'⇑',0xDE:'⇒',0xDF:'⇓',
  0xE0:'◊',0xE1:'⟨',0xE2:'®',0xE3:'©',0xE4:'™',0xE5:'∑',0xE6:'(',0xE7:'|',
  0xE8:'(',0xE9:'[',0xEA:'|',0xEB:'[',0xEC:'{',0xED:'{',0xEE:'{',0xEF:'|',
  0xF1:'⟩',0xF2:'∫',0xF3:'⌠',0xF4:'|',0xF5:'⌡',0xF6:')',0xF7:'|',0xF8:')',
  0xF9:']',0xFA:'|',0xFB:']',0xFC:'}',0xFD:'}',0xFE:'}'
}

const WINGDINGS_MAP = {
  0x6C:'●',0x6E:'■',0x70:'□',0x71:'□',0x75:'◆',0x76:'❖',0x77:'◆',
  0x9F:'•',0xA1:'○',0xA4:'⊙',0xA7:'■',0xA8:'□',0xD8:'➢',0xE0:'→',
  0xE7:'⇐',0xE8:'⇒',0xE9:'⇑',0xEA:'⇓',0xEF:'←',0xF0:'→',0xF1:'↑',0xF2:'↓',
  0xFB:'✗',0xFC:'✓',0xFD:'☒',0xFE:'☑'
}

const MT_EXTRA_MAP = {
  0x23:'…',0x24:'⋯',0x25:'⋮',0x26:'⋱',0x27:'⋰',
  0x28:'(',0x29:')',0x36:'∂',0x43:'⋯',0x44:'⋮',0x49:'∩',0x4A:'∪',
  0x4C:'⟨',0x4D:'⟩',0x60:OVERBAR_MARK,0x61:'→',0x62:'←',0x63:'↔',
  0x68:'ℏ',0x6C:'ℓ',0x6D:'∓',0x6F:'°',0x70:'′',0x71:'″',0x72:'‴',
  0x76:'→',0x77:'←',0x7A:'⊙',0x7B:'⊕',0x7C:'⊗'
}

export function decodeSymbolFontChar(fontName = '', code = 0, { forSvg = false } = {}) {
  const fn = String(fontName || '').toLowerCase()
  let c = Number(code) || 0
  if (c >= 0xF000 && c <= 0xF0FF) c -= 0xF000
  if (c === 0xF8E5) return forSvg ? '¯' : OVERBAR_MARK
  if (/wingding/.test(fn)) {
    return WINGDINGS_MAP[c] || (c >= 0x20 && c <= 0x7E ? String.fromCharCode(c) : '')
  }
  if (/mt\s*extra|euclid\s*extra/.test(fn)) {
    const m = MT_EXTRA_MAP[c]
    if (m === OVERBAR_MARK) return forSvg ? '¯' : OVERBAR_MARK
    if (m) return m
  }
  if (/symbol/.test(fn) || !fn) {
    const m = SYMBOL_MAP[c]
    if (m === OVERBAR_MARK) return forSvg ? '¯' : OVERBAR_MARK
    if (m) return m
  }
  if (c >= 0x20 && c <= 0xFFFE) return String.fromCharCode(c)
  return ''
}

// Decode Microsoft Symbol / Euclid Symbol / OpenSymbol / Wingdings / MT Extra PUA codepoints
// (U+F020..U+F0FE, U+F8E5) inside extracted PDF text runs into clean searchable Unicode.
export function decodePdfSymbolPua(str = '', fontName = '') {
  const s = String(str || '')
  if (!s || !/[\uF020-\uF0FE\uF8E5]/.test(s)) return s
  const fn = String(fontName || '').toLowerCase()
  const isWingdings = /wingding/.test(fn)
  const isExtra = /mt\s*extra|euclid\s*extra/.test(fn)
  const isSymbol = /symbol/.test(fn)
  return s.replace(/\uF8E5/g, '¯').replace(/[\uF020-\uF0FE]/g, ch => {
    const code = ch.charCodeAt(0) - 0xF000
    let mapped = ''
    if (isWingdings) {
      mapped = WINGDINGS_MAP[code] || SYMBOL_MAP[code] || ''
    } else if (isExtra) {
      mapped = MT_EXTRA_MAP[code] || SYMBOL_MAP[code] || ''
    } else if (isSymbol) {
      mapped = SYMBOL_MAP[code] || ''
    } else {
      if (code === 0x6C || code === 0x9F) return '•'
      mapped = SYMBOL_MAP[code] || ''
    }
    if (mapped === OVERBAR_MARK) return '¯'
    return mapped || ch
  })
}

// Convert inline OVERBAR_MARK sequences (e.g. `\uE001A\uE001C+\uE001A\uE001B`) into clean LaTeX (`$\overline{A}\overline{C}+\overline{A}\overline{B}$`)
// and normalize stray Symbol PUA characters (`\uF0A2` -> `'`, `\uF0B7` -> `·`, `\uF06C` -> `•`, etc.)
export function normalizeOfficeSymbols(text = '') {
  let s = String(text || '')
  if (!s) return ''
  // Normalize known Symbol/Wingdings PUA characters that leak into PPT/DOCX text runs
  s = s.replace(/\uF8E5/g, OVERBAR_MARK)
    .replace(/[\uF020-\uF0FE]/g, ch => {
      const code = ch.charCodeAt(0) - 0xF000
      if (code === 0x6C || code === 0x9F || code === 0xB7) return '•'
      if (code === 0xA4) return '⊙'
      if (code === 0x60) return OVERBAR_MARK
      return SYMBOL_MAP[code] || ''
    })
    .replace(/\uF020/g, ' ')
    .replace(/\u2032/g, "'")

  if (!s.includes(OVERBAR_MARK)) return s

  // Expand each OVERBAR_MARK followed by a variable/digit (optionally with subscript digits like A1) or parenthesized group into `\overline{...}`
  // Process line-by-line so expressions never span across paragraphs
  return s.split('\n').map(line => {
    if (!line.includes(OVERBAR_MARK)) return line
    // Handle nested overbars right-to-left: e.g. `\uE001(\uE001B+\uE001C)` -> `\overline{(\overline{B}+\overline{C})}`
    let cur = line
    // First turn `\uE001` before single letter/digit (+ optional single subscript digit) into `\overline{X}`
    cur = cur.replace(new RegExp(OVERBAR_MARK + '([A-Za-z][0-9]?)', 'g'), '\\overline{$1}')
    // Next handle `\uE001` directly before `(` ... `)` (up to 2 passes for nested bars)
    for (let pass = 0; pass < 2 && cur.includes(OVERBAR_MARK); pass++) {
      let out = '', i = 0
      while (i < cur.length) {
        if (cur[i] === OVERBAR_MARK && cur[i + 1] === '(') {
          let depth = 0, j = i + 1
          for (; j < cur.length; j++) {
            if (cur[j] === '(') depth++
            else if (cur[j] === ')') { depth--; if (depth === 0) break }
          }
          if (depth === 0 && j < cur.length) {
            out += '\\overline{' + cur.slice(i + 2, j) + '}'
            i = j + 1
            continue
          }
        }
        if (cur[i] === OVERBAR_MARK) { i++; continue }
        out += cur[i++]
      }
      cur = out
    }
    cur = cur.replace(new RegExp(OVERBAR_MARK, 'g'), '')
    // Wrap contiguous algebraic expressions containing `\overline{...}` into crisp `$...$` math spans (outside existing `$...$`)
    const exprRe = /(?:\\overline\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}|[A-Za-z0-9_⊕⊙·⋅+\-*/=()'"^, ]){2,}/g
    let res = '', last = 0
    for (const m of cur.matchAll(exprRe)) {
      if (!m[0].includes('\\overline{')) continue
      // Trim leading/trailing plain spaces or list prefixes like `(1)` from the math span
      let rawSeg = m[0]
      let start = m.index, end = m.index + rawSeg.length
      const leadList = rawSeg.match(/^(\s*(?:\(\d+\)\s*)?)/)
      if (leadList && leadList[1]) { start += leadList[1].length; rawSeg = rawSeg.slice(leadList[1].length) }
      const leadSp = rawSeg.match(/^\s+/)
      if (leadSp) { start += leadSp[0].length; rawSeg = rawSeg.slice(leadSp[0].length) }
      const trailSp = rawSeg.match(/[\s,]+$/)
      if (trailSp) { end -= trailSp[0].length; rawSeg = rawSeg.slice(0, rawSeg.length - trailSp[0].length) }
      if (!rawSeg.includes('\\overline{')) continue
      // Avoid wrapping inside existing `$...$`
      const before = cur.slice(0, start)
      if ((before.match(/\$/g) || []).length % 2 === 1) continue
      res += cur.slice(last, start) + '$' + rawSeg.replace(/⊕/g, '\\oplus ').replace(/⊙/g, '\\odot ') + '$'
      last = end
    }
    res += cur.slice(last)
    return res
  }).join('\n')
}

// ============================================================================
// Pure-JS MathType / Equation Editor 3.0 MTEF (v2 / v3 / v5) -> LaTeX Decoder
// ============================================================================
function mtefCharToLatex(code, typeface) {
  // Handle MTEF Unicode / Windows-1252 / Symbol codepoints
  if (code === 0x2212) return '-'
  if (code === 0x00D7) return '\\times '
  if (code === 0x00F7) return '\\div '
  if (code === 0x00B1) return '\\pm '
  if (code === 0x2213) return '\\mp '
  if (code === 0x2264) return '\\le '
  if (code === 0x2265) return '\\ge '
  if (code === 0x2260) return '\\ne '
  if (code === 0x2248) return '\\approx '
  if (code === 0x2261) return '\\equiv '
  if (code === 0x221E) return '\\infty '
  if (code === 0x2295) return '\\oplus '
  if (code === 0x2297) return '\\otimes '
  if (code === 0x2299) return '\\odot '
  if (code === 0x22C5 || code === 0x00B7) return '\\cdot '
  if (code === 0x2192) return '\\to '
  if (code === 0x21D2) return '\\Rightarrow '
  if (code === 0x2194) return '\\leftrightarrow '
  if (code === 0x21D4) return '\\Leftrightarrow '
  if (code === 0x2227) return '\\land '
  if (code === 0x2228) return '\\lor '
  if (code === 0x00AC) return '\\neg '
  if (code === 0x2211) return '\\sum '
  if (code === 0x220F) return '\\prod '
  if (code === 0x222B) return '\\int '
  if (code === 0x2202) return '\\partial '
  if (code === 0x221A) return '\\sqrt{}'
  if (code === 0x00B0) return '^\\circ'
  if (code === 0x2032 || code === 0xF0A2) return "'"
  if (code === 0x2033) return "''"
  if (code === 0x03B1) return '\\alpha '
  if (code === 0x03B2) return '\\beta '
  if (code === 0x03B3) return '\\gamma '
  if (code === 0x03B4) return '\\delta '
  if (code === 0x03B5 || code === 0x03F5) return '\\varepsilon '
  if (code === 0x03B8) return '\\theta '
  if (code === 0x03BB) return '\\lambda '
  if (code === 0x03BC) return '\\mu '
  if (code === 0x03C0) return '\\pi '
  if (code === 0x03C1) return '\\rho '
  if (code === 0x03C3) return '\\sigma '
  if (code === 0x03C4) return '\\tau '
  if (code === 0x03C6 || code === 0x03D5) return '\\varphi '
  if (code === 0x03C9) return '\\omega '
  if (code === 0x0394) return '\\Delta '
  if (code === 0x03A3) return '\\Sigma '
  if (code === 0x03A9 || code === 0x2126) return '\\Omega '
  if (code === 0x03A6) return '\\Phi '
  if (code === 0x03A8) return '\\Psi '
  // Typeface 6 = Symbol (1-based MTEF typeface), Typeface 4 = LC Greek, 5 = UC Greek
  if ((typeface === 6 || typeface === 4 || typeface === 5) && code >= 0x20 && code <= 0xFE) {
    const sym = SYMBOL_MAP[code]
    if (sym && sym !== OVERBAR_MARK) return mtefCharToLatex(sym.charCodeAt(0), 1)
  }
  if (code >= 0xF020 && code <= 0xF0FE) {
    const sym = SYMBOL_MAP[code - 0xF000]
    if (sym && sym !== OVERBAR_MARK) return mtefCharToLatex(sym.charCodeAt(0), 1)
  }
  if (code >= 0xEB00 && code <= 0xEB0F) return ' '
  if (code === 0x20) return ' '
  if (code === 0x7B) return '\\{'
  if (code === 0x7D) return '\\}'
  if (code === 0x25) return '\\%'
  if (code >= 0x21 && code <= 0x7E) return String.fromCharCode(code)
  if (code >= 0x80 && code <= 0xFFFD && !(code >= 0xE000 && code <= 0xF8FF)) return String.fromCharCode(code)
  return ''
}

function applyMtefEmbell(base, emb) {
  if (!base) return ''
  switch (emb) {
    case 2: return `\\dot{${base}}`
    case 3: return `\\ddot{${base}}`
    case 4: return `\\dddot{${base}}`
    case 5: return `${base}'`
    case 6: return `${base}''`
    case 7: return `\\backprime ${base}`
    case 8: return `\\tilde{${base}}`
    case 9: return `\\hat{${base}}`
    case 11: return `\\vec{${base}}`
    case 12: return `\\overleftarrow{${base}}`
    case 13: return `\\overleftrightarrow{${base}}`
    case 17: return `\\overline{${base}}`
    case 18: return `\\underline{${base}}`
    case 19: return `${base}'''`
    default: return base
  }
}

export function parseMTEFToLatex(u8) {
  if (!u8 || u8.length < 8) return ''
  let pos = 0
  // Check 28-byte EQNOLEFILEHDR (`cbHdr === 28`)
  const hdrLen = u8[0] | (u8[1] << 8)
  if (hdrLen === 28 && u8.length > 33) {
    pos = 28
  }
  const mtefVer = u8[pos++]
  if (mtefVer < 1 || mtefVer > 5) return ''
  pos += 2 // platform, product
  pos += 2 // product version, subversion (v3: 2 bytes; v5: 2 bytes + null-terminated app key!)
  if (mtefVer >= 5) {
    while (pos < u8.length && u8[pos] !== 0) pos++
    pos++ // skip NUL
    if (pos < u8.length) pos++ // equation options byte
  }

  const readNudge = () => {
    if (pos + 2 > u8.length) return
    const dx = u8[pos++], dy = u8[pos++]
    if (dx === 128 && dy === 128 && pos + 4 <= u8.length) pos += 4
  }
  const readVarInt16 = () => {
    if (pos >= u8.length) return 0
    const b = u8[pos++]
    if (b === 0xFF && pos + 2 <= u8.length) {
      const v = u8[pos] | (u8[pos + 1] << 8); pos += 2; return v
    }
    return b
  }
  const readCString = () => {
    let s = ''
    while (pos < u8.length && u8[pos] !== 0) s += String.fromCharCode(u8[pos++])
    if (pos < u8.length) pos++
    return s
  }

  const isV5 = mtefVer >= 5

  // Format template slots into clean LaTeX for both MTEF v3 and MTEF v5 selector numbers
  const formatTemplate = (sel, variation, slots) => {
    const s0 = (slots[0] || '').trim()
    const s1 = (slots[1] || '').trim()
    const s2 = (slots[2] || '').trim()
    const wrap = x => (x.length <= 1 ? x : `{${x}}`)
    if (!isV5) {
      // MTEF v3 template selectors (Equation Editor 3.0)
      switch (sel) {
        case 0: return `\\langle ${s0}\\rangle ` // tmANGLE
        case 1: return `(${s0})` // tmPAREN
        case 2: { // tmBRACE (variation=1 left-only -> piecewise cases!)
          if (variation === 1 && s0.includes(' \\\\ ')) return `\\begin{cases} ${s0} \\end{cases}`
          if (variation === 1) return `\\{ ${s0}`
          return `\\{${s0}\\}`
        }
        case 3: return `[${s0}]` // tmBRACK
        case 4: return `|${s0}|` // tmBAR
        case 5: return `\\|${s0}\\|` // tmDBAR
        case 6: return `\\lfloor ${s0}\\rfloor `
        case 7: return `\\lceil ${s0}\\rceil `
        case 13: return s1 ? `\\sqrt[${s1}]{${s0}}` : `\\sqrt{${s0}}` // tmROOT
        case 14: return `\\frac{${s0}}{${s1}}` // tmFRACT
        case 15: { // tmSCRIPT (variation: 1=sub, 2=sup, 3=subsup)
          if (s0 && s1) return `_${wrap(s0)}^${wrap(s1)}`
          if (s0 && variation === 2) return `^${wrap(s0)}`
          if (s0) return `_${wrap(s0)}`
          if (s1) return `^${wrap(s1)}`
          return ''
        }
        case 16: return `\\underline{${s0}}` // tmUBAR
        case 17: return `\\overline{${s0}}` // tmOBAR
        case 18: return `\\vec{${s0}}` // tmARROW
        case 21: return `\\int${s1 ? `_${wrap(s1)}` : ''}${s2 ? `^${wrap(s2)}` : ''} ${s0}` // tmINTEG
        case 22: return `\\sum${s1 ? `_${wrap(s1)}` : ''}${s2 ? `^${wrap(s2)}` : ''} ${s0}` // tmSUM
        case 23: return `\\prod${s1 ? `_${wrap(s1)}` : ''}${s2 ? `^${wrap(s2)}` : ''} ${s0}` // tmPROD
        case 24: return `\\coprod${s1 ? `_${wrap(s1)}` : ''}${s2 ? `^${wrap(s2)}` : ''} ${s0}`
        case 25: return `\\bigcup${s1 ? `_${wrap(s1)}` : ''}${s2 ? `^${wrap(s2)}` : ''} ${s0}`
        case 26: return `\\bigcap${s1 ? `_${wrap(s1)}` : ''}${s2 ? `^${wrap(s2)}` : ''} ${s0}`
        case 27: return `${s0}${s1 ? `_${wrap(s1)}` : ''}` // tmLIM
        case 28: return `\\overline{${s0}}` // tmHBRACE / overbar
        case 29: return `\\underline{${s0}}`
        case 30: return `\\overrightarrow{${s0}}`
        case 31: return `\\overleftarrow{${s0}}`
        case 35: return `\\overline{${s0}}`
        case 36: return `\\hat{${s0}}`
        case 37: return `\\tilde{${s0}}`
        default: return slots.filter(Boolean).join('')
      }
    }
    // MTEF v5 template selectors (MathType 5/6/7)
    switch (sel) {
      case 0: return `\\langle ${s0}\\rangle `
      case 1: return `(${s0})`
      case 2: {
        if (variation === 1 && s0.includes(' \\\\ ')) return `\\begin{cases} ${s0} \\end{cases}`
        return `\\{${s0}\\}`
      }
      case 3: return `[${s0}]`
      case 4: return `|${s0}|`
      case 5: return `\\|${s0}\\|`
      case 6: return `\\lfloor ${s0}\\rfloor `
      case 7: return `\\lceil ${s0}\\rceil `
      case 10: return s1 ? `\\sqrt[${s1}]{${s0}}` : `\\sqrt{${s0}}` // tmROOT
      case 11: return `\\frac{${s0}}{${s1}}` // tmFRACT
      case 12: return `\\underline{${s0}}` // tmUBAR
      case 13: return `\\overline{${s0}}` // tmOBAR
      case 14: return `\\vec{${s0}}` // tmARROW
      case 15: return `\\int${s1 ? `_${wrap(s1)}` : ''}${s2 ? `^${wrap(s2)}` : ''} ${s0}`
      case 16: return `\\sum${s1 ? `_${wrap(s1)}` : ''}${s2 ? `^${wrap(s2)}` : ''} ${s0}`
      case 17: return `\\prod${s1 ? `_${wrap(s1)}` : ''}${s2 ? `^${wrap(s2)}` : ''} ${s0}`
      case 18: return `\\coprod${s1 ? `_${wrap(s1)}` : ''}${s2 ? `^${wrap(s2)}` : ''} ${s0}`
      case 19: return `\\bigcup${s1 ? `_${wrap(s1)}` : ''}${s2 ? `^${wrap(s2)}` : ''} ${s0}`
      case 20: return `\\bigcap${s1 ? `_${wrap(s1)}` : ''}${s2 ? `^${wrap(s2)}` : ''} ${s0}`
      case 27: return `_${wrap(s0)}` // tmSUB
      case 28: return `^${wrap(s0)}` // tmSUP
      case 29: return `_${wrap(s0)}^${wrap(s1)}` // tmSUBSUP
      case 36: return `\\overline{${s0}}`
      case 37: return `\\hat{${s0}}`
      case 38: return `\\tilde{${s0}}`
      default: return slots.filter(Boolean).join('')
    }
  }

  let guard = 0
  const skipMetaRecord = (rawTag) => {
    const recType = isV5 ? (rawTag & 0x7F) : (rawTag & 0x0F)
    if (recType === 7) { const nStops = u8[pos++] || 0; pos += nStops * 3 }
    else if (recType === 8) { if (isV5) pos += 2; else { pos += 2; readCString() } }
    else if (recType === 9) {
      const lsize = u8[pos++] || 0
      if (lsize === 100) pos += 3
      else if (lsize === 101) pos += 2
      else pos += 1
    } else if (recType >= 10 && recType <= 14) { /* no payload */ }
    else if (isV5 && recType === 15) { readVarInt16() }
    else if (isV5 && recType === 16) {
      const opts = u8[pos++] || 0
      pos += ((opts & 0x01) ? 4 : 3) * 2
      if (opts & 0x04) readCString()
    } else if (isV5 && recType === 17) { pos++; readCString() }
    else if (isV5 && recType === 18) {
      pos++
      const skipDim = () => {
        const cnt = u8[pos++] || 0
        for (let k = 0; k < cnt && pos < u8.length; k++) {
          while (pos < u8.length) { const b = u8[pos++]; if ((b & 0x0F) === 0x0F || (b >>> 4) === 0x0F) break }
        }
      }
      skipDim(); skipDim()
      const nStyles = u8[pos++] || 0
      for (let k = 0; k < nStyles && pos < u8.length; k++) { const fn = u8[pos++]; if (fn !== 0) pos++ }
    } else if (isV5 && recType === 19) { readCString() }
  }

  const readCharPayload = (rawTag) => {
    if (isV5) {
      const opts = u8[pos++] || 0
      if (opts & 0x08) readNudge()
      const rawTf = u8[pos++] || 0
      const tf = rawTf >= 128 ? (rawTf - 128) : rawTf
      let chCode = 0
      if (!(opts & 0x10) && pos + 2 <= u8.length) { chCode = u8[pos] | (u8[pos + 1] << 8); pos += 2 }
      if (opts & 0x20) pos += 1
      if (opts & 0x40) pos += 2
      let sym = mtefCharToLatex(chCode, tf)
      if (opts & 0x01) {
        while (pos < u8.length && guard++ < 4000) {
          const et = u8[pos++]
          if ((et & 0x7F) === 0) break
          const eOpts = u8[pos++] || 0
          if (eOpts & 0x08) readNudge()
          const emb = u8[pos++] || 0
          sym = applyMtefEmbell(sym, emb)
        }
      }
      return sym
    }
    const optV3 = rawTag & 0xF0
    if (optV3 & 0x80) readNudge()
    const rawTf = u8[pos++] || 0
    const tf = rawTf >= 128 ? (rawTf - 128) : rawTf
    let chCode = 0
    if (pos + 2 <= u8.length) { chCode = u8[pos] | (u8[pos + 1] << 8); pos += 2 }
    let sym = mtefCharToLatex(chCode, tf)
    if (optV3 & 0x20) { // xfEMBELL in MTEF v3 (0x10 is xfAUTO/spacing, NOT embell!)
      while (pos < u8.length && guard++ < 4000) {
        const et = u8[pos++]
        if ((et & 0x0F) === 0) break
        if (et & 0x80) readNudge()
        const emb = u8[pos++] || 0
        if (pos < u8.length && u8[pos] === 0 && (pos + 1 < u8.length && (u8[pos + 1] === 0 || (u8[pos + 1] & 0x0F) === 6))) {
          pos++
        }
        sym = applyMtefEmbell(sym, emb)
      }
    }
    return sym
  }

  const readPileBody = (rawTag, maxDepth) => {
    const optV3 = isV5 ? 0 : (rawTag & 0xF0)
    if (isV5) {
      const opts = u8[pos++] || 0
      if (opts & 0x08) readNudge()
      pos += 2
    } else {
      if (optV3 & 0x80) readNudge()
      pos += 2
    }
    const rows = []
    while (pos < u8.length && guard++ < 4000) {
      const nextTag = u8[pos]
      const nextType = isV5 ? (nextTag & 0x7F) : (nextTag & 0x0F)
      if (nextType === 0) { pos++; break }
      pos++
      if (nextType === 1) {
        if (isV5) {
          const lOpts = u8[pos++] || 0
          if (lOpts & 0x08) readNudge()
          if (lOpts & 0x04) pos += 2
          rows.push((lOpts & 0x01) ? '' : readRecordList(maxDepth + 1))
        } else {
          const lOptV3 = nextTag & 0xF0
          if (lOptV3 & 0x80) readNudge()
          if (lOptV3 & 0x20) pos += 2
          rows.push((lOptV3 & 0x10) ? '' : readRecordList(maxDepth + 1))
        }
      } else if ((nextType >= 7 && nextType <= 14) || (isV5 && nextType >= 15 && nextType <= 19)) {
        skipMetaRecord(nextTag)
      } else {
        break
      }
    }
    return rows.filter(Boolean).join(' \\\\ ')
  }

  const readMatrixBody = (rawTag, maxDepth) => {
    const optV3 = isV5 ? 0 : (rawTag & 0xF0)
    if (isV5) { const opts = u8[pos++] || 0; if (opts & 0x08) readNudge() }
    else if (optV3 & 0x80) readNudge()
    pos += 4 // valign, h_just, v_just, rows
    const rows = u8[pos - 1] || 1
    const cols = u8[pos++] || 1
    pos += Math.ceil(((rows + 1) * 2) / 8) + Math.ceil(((cols + 1) * 2) / 8)
    const cells = []
    while (pos < u8.length && guard++ < 4000) {
      const nextTag = u8[pos]
      const nextType = isV5 ? (nextTag & 0x7F) : (nextTag & 0x0F)
      if (nextType === 0) { pos++; break }
      pos++
      if (nextType === 1) {
        if (isV5) {
          const lOpts = u8[pos++] || 0
          if (lOpts & 0x08) readNudge()
          if (lOpts & 0x04) pos += 2
          cells.push((lOpts & 0x01) ? '' : readRecordList(maxDepth + 1))
        } else {
          const lOptV3 = nextTag & 0xF0
          if (lOptV3 & 0x80) readNudge()
          if (lOptV3 & 0x20) pos += 2
          cells.push((lOptV3 & 0x10) ? '' : readRecordList(maxDepth + 1))
        }
      } else if ((nextType >= 7 && nextType <= 14) || (isV5 && nextType >= 15 && nextType <= 19)) {
        skipMetaRecord(nextTag)
      } else break
    }
    const matRows = []
    for (let r = 0; r < rows; r++) matRows.push(cells.slice(r * cols, (r + 1) * cols).join(' & '))
    return `\\begin{matrix}${matRows.join(' \\\\ ')}\\end{matrix}`
  }

  const readRecordList = (maxDepth = 0) => {
    if (maxDepth > 24) return ''
    const parts = []
    while (pos < u8.length && guard++ < 4000) {
      const rawTag = u8[pos++]
      const recType = isV5 ? (rawTag & 0x7F) : (rawTag & 0x0F)
      const optV3 = isV5 ? 0 : (rawTag & 0xF0)
      if (recType === 0) break // END

      if (recType === 1) { // LINE
        if (isV5) {
          const opts = u8[pos++] || 0
          if (opts & 0x08) readNudge()
          if (opts & 0x04) pos += 2
          if (!(opts & 0x01)) parts.push(readRecordList(maxDepth + 1))
        } else {
          if (optV3 & 0x80) readNudge()
          if (optV3 & 0x20) pos += 2
          if (!(optV3 & 0x10)) parts.push(readRecordList(maxDepth + 1))
        }
      } else if (recType === 2) { // CHAR
        parts.push(readCharPayload(rawTag))
      } else if (recType === 3) { // TMPL
        if (isV5) { const opts = u8[pos++] || 0; if (opts & 0x08) readNudge() }
        else if (optV3 & 0x80) readNudge()
        const sel = u8[pos++] || 0
        let variation = u8[pos++] || 0
        if (variation & 0x80) { variation = (variation & 0x7F) | ((u8[pos++] || 0) << 8) }
        pos++ // template-specific options byte
        const slots = []
        while (pos < u8.length && guard++ < 4000) {
          const nextTag = u8[pos]
          const nextType = isV5 ? (nextTag & 0x7F) : (nextTag & 0x0F)
          if (nextType === 0) { pos++; break }
          pos++
          if (nextType === 1) { // LINE slot
            if (isV5) {
              const lOpts = u8[pos++] || 0
              if (lOpts & 0x08) readNudge()
              if (lOpts & 0x04) pos += 2
              slots.push((lOpts & 0x01) ? '' : readRecordList(maxDepth + 1))
            } else {
              const lOptV3 = nextTag & 0xF0
              if (lOptV3 & 0x80) readNudge()
              if (lOptV3 & 0x20) pos += 2
              slots.push((lOptV3 & 0x10) ? '' : readRecordList(maxDepth + 1))
            }
          } else if (nextType === 4) { // PILE inside TMPL (e.g. piecewise cases)
            slots.push(readPileBody(nextTag, maxDepth + 1))
          } else if (nextType === 5) { // MATRIX inside TMPL
            slots.push(readMatrixBody(nextTag, maxDepth + 1))
          } else if (nextType === 2) { // Decorative template fence/symbol char - consume without pushing as slot
            readCharPayload(nextTag)
          } else if ((nextType >= 7 && nextType <= 14) || (isV5 && nextType >= 15 && nextType <= 19)) {
            skipMetaRecord(nextTag)
          } else {
            break
          }
        }
        parts.push(formatTemplate(sel, variation, slots))
      } else if (recType === 4) { // PILE
        parts.push(readPileBody(rawTag, maxDepth))
      } else if (recType === 5) { // MATRIX
        parts.push(readMatrixBody(rawTag, maxDepth))
      } else if (recType === 6) { // EMBELL standalone
        if (isV5) { const opts = u8[pos++] || 0; if (opts & 0x08) readNudge() }
        else if (optV3 & 0x80) readNudge()
        pos++
      } else if ((recType >= 7 && recType <= 14) || (isV5 && recType >= 15 && recType <= 19)) {
        skipMetaRecord(rawTag)
      } else {
        break
      }
    }
    return parts.join('')
  }

  try {
    const out = readRecordList(0).replace(/\s{2,}/g, ' ').trim()
    return out
  } catch {
    return ''
  }
}

// ============================================================================
// Pure-JS WMF (`0xF01B` / `.wmf`) & EMF (`0xF01A` / `.emf`) -> Crisp SVG Renderer
// ============================================================================
function xmlEsc(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function rgbHex(u32) {
  const r = u32 & 0xFF, g = (u32 >>> 8) & 0xFF, b = (u32 >>> 16) & 0xFF
  return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('')
}

// Convert a Windows DIB (BITMAPINFOHEADER + pixels) into a valid BMP data URI so raster embeds inside WMF/EMF render cleanly!
function dibToBmpDataUri(dibBytes) {
  if (!dibBytes || dibBytes.length < 40) return ''
  const dv = new DataView(dibBytes.buffer, dibBytes.byteOffset, dibBytes.byteLength)
  const hdrSz = dv.getUint32(0, true)
  if (hdrSz < 40 || hdrSz > 124) return ''
  const bpp = dv.getUint16(14, true)
  const clrUsed = dv.getUint32(32, true)
  const palColors = clrUsed || (bpp <= 8 ? (1 << bpp) : 0)
  const pixelOff = 14 + hdrSz + palColors * 4
  const bmp = new Uint8Array(14 + dibBytes.length)
  bmp[0] = 0x42; bmp[1] = 0x4D // 'BM'
  const bdv = new DataView(bmp.buffer)
  bdv.setUint32(2, bmp.length, true)
  bdv.setUint32(10, Math.min(bmp.length, pixelOff), true)
  bmp.set(dibBytes, 14)
  let bin = ''
  for (let i = 0; i < bmp.length; i += 8192) bin += String.fromCharCode(...bmp.subarray(i, i + 8192))
  return 'data:image/bmp;base64,' + (typeof btoa === 'function' ? btoa(bin) : Buffer.from(bmp).toString('base64'))
}

function decodeGdiText(bytes, fontName, isWide = false) {
  let raw = ''
  if (isWide) {
    raw = new TextDecoder('utf-16le', { fatal: false }).decode(bytes)
  } else {
    const fn = String(fontName || '').toLowerCase()
    if (/symbol|wingding|mt\s*extra/.test(fn)) {
      for (let i = 0; i < bytes.length; i++) raw += decodeSymbolFontChar(fontName, bytes[i], { forSvg: true })
      return raw
    }
    try {
      raw = new TextDecoder('gb18030', { fatal: false }).decode(bytes)
    } catch {
      raw = new TextDecoder('windows-1252', { fatal: false }).decode(bytes)
    }
  }
  const fn = String(fontName || '').toLowerCase()
  if (/symbol|wingding|mt\s*extra/.test(fn)) {
    let mapped = ''
    for (let i = 0; i < raw.length; i++) mapped += decodeSymbolFontChar(fontName, raw.charCodeAt(i), { forSvg: true })
    return mapped
  }
  return raw.replace(/[\x00-\x08\x0b-\x1f]/g, '')
}

function wmfToSvg(u8, opts = {}) {
  if (!u8 || u8.length < 24) return ''
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength)
  let pos = 0, bbox = null
  // Optional 22-byte Aldus Placeable Metafile Header (`0x9AC6CDD7`)
  if (dv.getUint32(0, true) === 0x9AC6CDD7) {
    bbox = {
      x0: dv.getInt16(6, true), y0: dv.getInt16(8, true),
      x1: dv.getInt16(10, true), y1: dv.getInt16(12, true)
    }
    pos = 22
  }
  if (pos + 18 > u8.length) return ''
  const hdrWords = dv.getUint16(pos + 2, true)
  pos += Math.max(18, hdrWords * 2)

  let winOx = bbox ? bbox.x0 : 0, winOy = bbox ? bbox.y0 : 0
  let winEx = bbox ? (bbox.x1 - bbox.x0) : 0, winEy = bbox ? (bbox.y1 - bbox.y0) : 0
  let curX = 0, curY = 0
  let textColor = '#111111', textAlign = 0
  const objects = []
  const allocObj = obj => {
    const idx = objects.indexOf(null)
    if (idx >= 0) { objects[idx] = obj; return idx }
    objects.push(obj); return objects.length - 1
  }
  let pen = { style: 0, width: 1, color: '#111111' }
  let brush = { style: 1, color: 'none' }
  let font = { size: 14, italic: false, bold: false, name: 'Times New Roman' }

  const elems = []
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  const touch = (x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    if (x < minX) minX = x; if (x > maxX) maxX = x
    if (y < minY) minY = y; if (y > maxY) maxY = y
  }
  const strokeAttr = () => pen.style === 5 ? 'stroke="none"' : `stroke="${pen.color}" stroke-width="${Math.max(1, pen.width || 1)}"${pen.style === 1 ? ' stroke-dasharray="4 3"' : pen.style === 2 ? ' stroke-dasharray="2 2"' : ''}`
  const fillAttr = () => brush.style === 1 ? 'fill="none"' : `fill="${brush.color}"`

  let guard = 0
  while (pos + 6 <= u8.length && guard++ < 25000) {
    const rWords = dv.getUint32(pos, true)
    const rFunc = dv.getUint16(pos + 4, true)
    const rBytes = rWords * 2
    if (rBytes < 6 || pos + rBytes > u8.length) break
    const p = pos + 6
    if (rFunc === 0) break

    switch (rFunc) {
      case 0x020B: // META_SETWINDOWORG
        winOy = dv.getInt16(p, true); winOx = dv.getInt16(p + 2, true); break
      case 0x020C: // META_SETWINDOWEXT
        winEy = dv.getInt16(p, true); winEx = dv.getInt16(p + 2, true); break
      case 0x0209: // META_SETTEXTCOLOR
        textColor = rgbHex(dv.getUint32(p, true)); break
      case 0x012E: // META_SETTEXTALIGN
        textAlign = dv.getUint16(p, true); break
      case 0x02FA: // META_CREATEPENINDIRECT
        allocObj({ kind: 'pen', style: dv.getUint16(p, true), width: Math.abs(dv.getInt16(p + 2, true)), color: rgbHex(dv.getUint32(p + 6, true)) }); break
      case 0x02FC: // META_CREATEBRUSHINDIRECT
        allocObj({ kind: 'brush', style: dv.getUint16(p, true), color: rgbHex(dv.getUint32(p + 2, true)) }); break
      case 0x02FB: { // META_CREATEFONTINDIRECT
        const fh = Math.abs(dv.getInt16(p, true)) || 14
        const weight = dv.getInt16(p + 8, true)
        const italic = u8[p + 10] !== 0
        let nm = ''
        for (let k = p + 18; k < pos + rBytes && u8[k] !== 0; k++) nm += String.fromCharCode(u8[k])
        allocObj({ kind: 'font', size: fh, bold: weight >= 600, italic, name: nm.trim() || 'Times New Roman' })
        break
      }
      case 0x012D: { // META_SELECTOBJECT
        const idx = dv.getUint16(p, true)
        const o = objects[idx]
        if (o?.kind === 'pen') pen = o
        else if (o?.kind === 'brush') brush = o
        else if (o?.kind === 'font') font = o
        break
      }
      case 0x01F0: { // META_DELETEOBJECT
        const idx = dv.getUint16(p, true)
        if (idx < objects.length) objects[idx] = null
        break
      }
      case 0x0214: // META_MOVETO
        curY = dv.getInt16(p, true); curX = dv.getInt16(p + 2, true); break
      case 0x0213: { // META_LINETO
        const y = dv.getInt16(p, true), x = dv.getInt16(p + 2, true)
        touch(curX, curY); touch(x, y)
        elems.push(`<line x1="${curX}" y1="${curY}" x2="${x}" y2="${y}" ${strokeAttr()} stroke-linecap="round"/>`)
        curX = x; curY = y
        break
      }
      case 0x0325: // META_POLYLINE
      case 0x0324: { // META_POLYGON
        const cnt = dv.getUint16(p, true)
        const pts = []
        for (let k = 0; k < cnt && p + 2 + (k + 1) * 4 <= pos + rBytes; k++) {
          const x = dv.getInt16(p + 2 + k * 4, true), y = dv.getInt16(p + 4 + k * 4, true)
          touch(x, y); pts.push(`${x},${y}`)
        }
        if (pts.length >= 2) {
          elems.push(rFunc === 0x0324
            ? `<polygon points="${pts.join(' ')}" ${fillAttr()} ${strokeAttr()} stroke-linejoin="round"/>`
            : `<polyline points="${pts.join(' ')}" fill="none" ${strokeAttr()} stroke-linejoin="round" stroke-linecap="round"/>`)
        }
        break
      }
      case 0x0538: { // META_POLYPOLYGON
        const nPolys = dv.getUint16(p, true)
        const counts = []
        let o = p + 2
        for (let k = 0; k < nPolys && o + 2 <= pos + rBytes; k++, o += 2) counts.push(dv.getUint16(o, true))
        let dStr = ''
        for (const cnt of counts) {
          for (let k = 0; k < cnt && o + 4 <= pos + rBytes; k++, o += 4) {
            const x = dv.getInt16(o, true), y = dv.getInt16(o + 2, true)
            touch(x, y); dStr += (k === 0 ? `M${x} ${y}` : ` L${x} ${y}`)
          }
          dStr += ' Z '
        }
        if (dStr) elems.push(`<path d="${dStr.trim()}" ${fillAttr()} ${strokeAttr()} fill-rule="evenodd"/>`)
        break
      }
      case 0x041B: { // META_RECTANGLE
        const b = dv.getInt16(p, true), r = dv.getInt16(p + 2, true), t = dv.getInt16(p + 4, true), l = dv.getInt16(p + 6, true)
        const x = Math.min(l, r), y = Math.min(t, b), w = Math.abs(r - l), h = Math.abs(b - t)
        touch(x, y); touch(x + w, y + h)
        elems.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" ${fillAttr()} ${strokeAttr()}/>`)
        break
      }
      case 0x061C: { // META_ROUNDRECT
        const eh = Math.abs(dv.getInt16(p, true)) / 2, ew = Math.abs(dv.getInt16(p + 2, true)) / 2
        const b = dv.getInt16(p + 4, true), r = dv.getInt16(p + 6, true), t = dv.getInt16(p + 8, true), l = dv.getInt16(p + 10, true)
        const x = Math.min(l, r), y = Math.min(t, b), w = Math.abs(r - l), h = Math.abs(b - t)
        touch(x, y); touch(x + w, y + h)
        elems.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${ew}" ry="${eh}" ${fillAttr()} ${strokeAttr()}/>`)
        break
      }
      case 0x0418: { // META_ELLIPSE
        const b = dv.getInt16(p, true), r = dv.getInt16(p + 2, true), t = dv.getInt16(p + 4, true), l = dv.getInt16(p + 6, true)
        const cx = (l + r) / 2, cy = (t + b) / 2, rx = Math.abs(r - l) / 2, ry = Math.abs(b - t) / 2
        touch(cx - rx, cy - ry); touch(cx + rx, cy + ry)
        elems.push(`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" ${fillAttr()} ${strokeAttr()}/>`)
        break
      }
      case 0x0A32: // META_EXTTEXTOUT
      case 0x0521: { // META_TEXTOUT
        let x = 0, y = 0, strBytes = null
        if (rFunc === 0x0A32) {
          y = dv.getInt16(p, true); x = dv.getInt16(p + 2, true)
          const len = dv.getUint16(p + 4, true), opts = dv.getUint16(p + 6, true)
          const strOff = p + 8 + ((opts & 0x06) ? 8 : 0)
          if (len > 0 && strOff + len <= pos + rBytes) strBytes = u8.subarray(strOff, strOff + len)
        } else {
          const len = dv.getUint16(p, true)
          const padLen = len + (len & 1)
          if (len > 0 && p + 2 + padLen + 4 <= pos + rBytes) {
            strBytes = u8.subarray(p + 2, p + 2 + len)
            y = dv.getInt16(p + 2 + padLen, true); x = dv.getInt16(p + 4 + padLen, true)
          }
        }
        if (strBytes) {
          const txt = decodeGdiText(strBytes, font.name, false)
          if (txt) {
            const fs = Math.max(8, font.size || 14)
            const taAlign = textAlign & 0x06
            const anchor = taAlign === 6 ? 'middle' : taAlign === 2 ? 'end' : 'start'
            const baseAlign = textAlign & 0x18
            const baseline = baseAlign === 24 ? 'alphabetic' : baseAlign === 8 ? 'text-after-edge' : 'hanging'
            touch(x, y - (baseline === 'alphabetic' ? fs * 0.85 : 0))
            touch(x + txt.length * fs * 0.58, y + (baseline === 'hanging' ? fs * 1.05 : fs * 0.25))
            const fam = /times|serif|symbol|mt\s*extra/i.test(font.name) ? 'Times New Roman,STIXGeneral,serif' : 'PingFang SC,Microsoft YaHei,sans-serif'
            elems.push(`<text x="${x}" y="${y}" fill="${textColor}" font-family="${fam}" font-size="${fs}"${font.italic ? ' font-style="italic"' : ''}${font.bold ? ' font-weight="700"' : ''} text-anchor="${anchor}" dominant-baseline="${baseline}">${xmlEsc(txt)}</text>`)
          }
        }
        break
      }
      case 0x0F43: // META_STRETCHDIB
      case 0x0B41: { // META_DIBSTRETCHBLT
        const offDib = rFunc === 0x0F43 ? p + 22 : p + 20
        const dh = dv.getInt16(rFunc === 0x0F43 ? p + 14 : p + 12, true)
        const dw = dv.getInt16(rFunc === 0x0F43 ? p + 16 : p + 14, true)
        const dy = dv.getInt16(rFunc === 0x0F43 ? p + 18 : p + 16, true)
        const dx = dv.getInt16(rFunc === 0x0F43 ? p + 20 : p + 18, true)
        if (offDib + 40 <= pos + rBytes && dw > 0 && dh > 0) {
          const uri = dibToBmpDataUri(u8.subarray(offDib, pos + rBytes))
          if (uri) {
            touch(dx, dy); touch(dx + dw, dy + dh)
            elems.push(`<image x="${dx}" y="${dy}" width="${dw}" height="${dh}" href="${uri}" preserveAspectRatio="none"/>`)
          }
        }
        break
      }
      default: break
    }
    pos += rBytes
  }
  if (!elems.length) return ''
  let vx = winOx, vy = winOy, vw = winEx, vh = winEy
  if (!(vw > 0 && vh > 0)) {
    if (!Number.isFinite(minX)) return ''
    vx = minX; vy = minY; vw = Math.max(10, maxX - minX); vh = Math.max(10, maxY - minY)
  }
  const padX = Math.max(4, vw * 0.03), padY = Math.max(4, vh * 0.04)
  const aspect = (vh + padY * 2) / Math.max(1, vw + padX * 2)
  const prefW = Number(opts.targetW) || 0
  const outW = prefW > 20
    ? Math.max(36, Math.min(900, Math.round(prefW * 1.45)))
    : Math.max(48, Math.min(900, Math.round(vw > 600 ? vw * 0.14 : vw * 1.1)))
  const outH = Math.max(20, Math.round(outW * aspect))
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${outW}" height="${outH}" viewBox="${(vx - padX).toFixed(1)} ${(vy - padY).toFixed(1)} ${(vw + padX * 2).toFixed(1)} ${(vh + padY * 2).toFixed(1)}"><rect x="${(vx - padX).toFixed(1)}" y="${(vy - padY).toFixed(1)}" width="${(vw + padX * 2).toFixed(1)}" height="${(vh + padY * 2).toFixed(1)}" fill="#ffffff"/>${elems.join('')}</svg>`
}

function emfToSvg(u8, opts = {}) {
  if (!u8 || u8.length < 88) return ''
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength)
  if (dv.getUint32(0, true) !== 1) return '' // EMR_HEADER
  const bL = dv.getInt32(8, true), bT = dv.getInt32(12, true), bR = dv.getInt32(16, true), bB = dv.getInt32(20, true)
  let pos = 0

  const objects = new Map()
  const stockObj = ih => {
    switch (ih & 0x7FFFFFFF) {
      case 0: return { kind: 'brush', style: 0, color: '#ffffff' } // WHITE_BRUSH
      case 4: return { kind: 'brush', style: 0, color: '#000000' } // BLACK_BRUSH
      case 5: return { kind: 'brush', style: 1, color: 'none' } // NULL_BRUSH
      case 6: return { kind: 'pen', style: 0, width: 1, color: '#ffffff' } // WHITE_PEN
      case 7: return { kind: 'pen', style: 0, width: 1, color: '#000000' } // BLACK_PEN
      case 8: return { kind: 'pen', style: 5, width: 0, color: 'none' } // NULL_PEN
      default: return null
    }
  }
  const makeState = () => ({
    curX: 0, curY: 0, textColor: '#111111', textAlign: 0,
    pen: { style: 0, width: 1, color: '#111111' },
    brush: { style: 1, color: 'none' },
    font: { size: 16, italic: false, bold: false, name: 'Times New Roman' },
    xform: [1, 0, 0, 1, 0, 0] // [m11, m12, m21, m22, dx, dy]
  })
  let dc = makeState()
  const dcStack = []
  const mulXf = (a, b) => [
    a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3],
    a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3],
    a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]
  ]
  const tx = (x, y) => [dc.xform[0] * x + dc.xform[2] * y + dc.xform[4], dc.xform[1] * x + dc.xform[3] * y + dc.xform[5]]
  const xfScale = () => Math.max(0.05, Math.hypot(dc.xform[0], dc.xform[1]))

  let inPath = false, pathStr = ''
  const elems = []
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  const touch = (x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    if (x < minX) minX = x; if (x > maxX) maxX = x
    if (y < minY) minY = y; if (y > maxY) maxY = y
  }
  const strokeAttr = () => dc.pen.style === 5 ? 'stroke="none"' : `stroke="${dc.pen.color}" stroke-width="${Math.max(1, (dc.pen.width || 1) * xfScale()).toFixed(2)}"${dc.pen.style === 1 ? ' stroke-dasharray="5 3"' : dc.pen.style === 2 ? ' stroke-dasharray="2 2"' : ''}`
  const fillAttr = () => dc.brush.style === 1 ? 'fill="none"' : `fill="${dc.brush.color}"`

  let guard = 0
  while (pos + 8 <= u8.length && guard++ < 35000) {
    const rType = dv.getUint32(pos, true), rSize = dv.getUint32(pos + 4, true)
    if (rSize < 8 || pos + rSize > u8.length) break
    const p = pos + 8
    if (rType === 14) break // EMR_EOF

    switch (rType) {
      case 24: dc.textColor = rgbHex(dv.getUint32(p, true)); break // EMR_SETTEXTCOLOR
      case 22: dc.textAlign = dv.getUint32(p, true); break // EMR_SETTEXTALIGN
      case 33: // EMR_SAVEDC
        dcStack.push({ ...dc, pen: { ...dc.pen }, brush: { ...dc.brush }, font: { ...dc.font }, xform: dc.xform.slice() }); break
      case 34: // EMR_RESTOREDC
        if (dcStack.length) dc = dcStack.pop(); break
      case 35: // EMR_SETWORLDTRANSFORM
        if (rSize >= 32) dc.xform = [dv.getFloat32(p, true), dv.getFloat32(p + 4, true), dv.getFloat32(p + 8, true), dv.getFloat32(p + 12, true), dv.getFloat32(p + 16, true), dv.getFloat32(p + 20, true)]
        break
      case 36: { // EMR_MODIFYWORLDTRANSFORM
        if (rSize >= 36) {
          const m = [dv.getFloat32(p, true), dv.getFloat32(p + 4, true), dv.getFloat32(p + 8, true), dv.getFloat32(p + 12, true), dv.getFloat32(p + 16, true), dv.getFloat32(p + 20, true)]
          const mode = dv.getUint32(p + 24, true)
          if (mode === 1) dc.xform = [1, 0, 0, 1, 0, 0]
          else if (mode === 2) dc.xform = mulXf(m, dc.xform)
          else if (mode === 3) dc.xform = mulXf(dc.xform, m)
          else if (mode === 4) dc.xform = m
        }
        break
      }
      case 38: { // EMR_CREATEPEN
        const ih = dv.getUint32(p, true)
        objects.set(ih, { kind: 'pen', style: dv.getUint32(p + 4, true) & 0x0F, width: Math.abs(dv.getInt32(p + 8, true)), color: rgbHex(dv.getUint32(p + 16, true)) })
        break
      }
      case 95: { // EMR_EXTCREATEPEN
        const ih = dv.getUint32(p, true)
        const style = dv.getUint32(p + 20, true) & 0x0F
        const width = dv.getUint32(p + 24, true)
        const color = rgbHex(dv.getUint32(p + 32, true))
        objects.set(ih, { kind: 'pen', style, width, color })
        break
      }
      case 39: { // EMR_CREATEBRUSHINDIRECT
        const ih = dv.getUint32(p, true)
        objects.set(ih, { kind: 'brush', style: dv.getUint32(p + 4, true), color: rgbHex(dv.getUint32(p + 8, true)) })
        break
      }
      case 82: { // EMR_EXTCREATEFONTINDIRECTW
        const ih = dv.getUint32(p, true)
        const fh = Math.abs(dv.getInt32(p + 4, true)) || 16
        const weight = dv.getInt32(p + 20, true)
        const italic = u8[p + 24] !== 0
        let nm = ''
        for (let k = p + 32; k + 2 <= Math.min(pos + rSize, p + 96); k += 2) {
          const ch = dv.getUint16(k, true); if (!ch) break; nm += String.fromCharCode(ch)
        }
        objects.set(ih, { kind: 'font', size: fh, bold: weight >= 600, italic, name: nm.trim() || 'Times New Roman' })
        break
      }
      case 37: { // EMR_SELECTOBJECT
        const ih = dv.getUint32(p, true)
        const o = (ih & 0x80000000) ? stockObj(ih) : objects.get(ih)
        if (o?.kind === 'pen') dc.pen = o
        else if (o?.kind === 'brush') dc.brush = o
        else if (o?.kind === 'font') dc.font = o
        break
      }
      case 40: objects.delete(dv.getUint32(p, true)); break // EMR_DELETEOBJECT
      case 27: { // EMR_MOVETOEX
        dc.curX = dv.getInt32(p, true); dc.curY = dv.getInt32(p + 4, true)
        if (inPath) { const [x, y] = tx(dc.curX, dc.curY); touch(x, y); pathStr += `M${x.toFixed(1)} ${y.toFixed(1)} ` }
        break
      }
      case 54: { // EMR_LINETO
        const nx = dv.getInt32(p, true), ny = dv.getInt32(p + 4, true)
        const [x0, y0] = tx(dc.curX, dc.curY), [x1, y1] = tx(nx, ny)
        touch(x0, y0); touch(x1, y1)
        if (inPath) pathStr += `L${x1.toFixed(1)} ${y1.toFixed(1)} `
        else elems.push(`<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" ${strokeAttr()} stroke-linecap="round"/>`)
        dc.curX = nx; dc.curY = ny
        break
      }
      case 59: inPath = true; pathStr = ''; break // EMR_BEGINPATH
      case 60: inPath = false; break // EMR_ENDPATH
      case 61: if (inPath) pathStr += 'Z '; break // EMR_CLOSEFIGURE
      case 62: if (pathStr) { elems.push(`<path d="${pathStr.trim()}" ${fillAttr()} stroke="none" fill-rule="evenodd"/>`); pathStr = '' } break
      case 63: if (pathStr) { elems.push(`<path d="${pathStr.trim()}" ${fillAttr()} ${strokeAttr()} fill-rule="evenodd"/>`); pathStr = '' } break
      case 64: if (pathStr) { elems.push(`<path d="${pathStr.trim()}" fill="none" ${strokeAttr()}/>`); pathStr = '' } break
      case 4: case 3: case 6: case 87: case 86: case 89: { // POLYLINE, POLYGON, POLYLINETO, and 16-bit variants
        const is16 = rType >= 80
        const isPoly = rType === 3 || rType === 86
        const isTo = rType === 6 || rType === 89
        const cnt = dv.getUint32(p + 16, true)
        const step = is16 ? 4 : 8
        const pts = []
        if (isTo) { const [sx, sy] = tx(dc.curX, dc.curY); touch(sx, sy); pts.push(`${sx.toFixed(1)},${sy.toFixed(1)}`) }
        for (let k = 0; k < cnt && p + 20 + (k + 1) * step <= pos + rSize; k++) {
          const rx = is16 ? dv.getInt16(p + 20 + k * 4, true) : dv.getInt32(p + 20 + k * 8, true)
          const ry = is16 ? dv.getInt16(p + 22 + k * 4, true) : dv.getInt32(p + 24 + k * 8, true)
          const [x, y] = tx(rx, ry); touch(x, y); pts.push(`${x.toFixed(1)},${y.toFixed(1)}`)
          if (k === cnt - 1) { dc.curX = rx; dc.curY = ry }
        }
        if (pts.length >= 2) {
          if (inPath) pathStr += (isTo ? 'L' : 'M') + pts.join(' L') + (isPoly ? ' Z ' : ' ')
          else elems.push(isPoly
            ? `<polygon points="${pts.join(' ')}" ${fillAttr()} ${strokeAttr()} stroke-linejoin="round"/>`
            : `<polyline points="${pts.join(' ')}" fill="none" ${strokeAttr()} stroke-linejoin="round" stroke-linecap="round"/>`)
        }
        break
      }
      case 7: case 8: case 90: case 91: { // POLYPOLYLINE / POLYPOLYGON (32 & 16)
        const is16 = rType >= 90, isPoly = rType === 8 || rType === 91
        const nP = dv.getUint32(p + 16, true)
        const counts = []
        let o = p + 24
        for (let k = 0; k < nP && o + 4 <= pos + rSize; k++, o += 4) counts.push(dv.getUint32(o, true))
        const step = is16 ? 4 : 8
        let dStr = ''
        for (const cnt of counts) {
          for (let k = 0; k < cnt && o + step <= pos + rSize; k++, o += step) {
            const rx = is16 ? dv.getInt16(o, true) : dv.getInt32(o, true)
            const ry = is16 ? dv.getInt16(o + 2, true) : dv.getInt32(o + 4, true)
            const [x, y] = tx(rx, ry); touch(x, y)
            dStr += (k === 0 ? `M${x.toFixed(1)} ${y.toFixed(1)}` : ` L${x.toFixed(1)} ${y.toFixed(1)}`)
          }
          if (isPoly) dStr += ' Z '
        }
        if (dStr) elems.push(`<path d="${dStr.trim()}" ${isPoly ? fillAttr() : 'fill="none"'} ${strokeAttr()} fill-rule="evenodd"/>`)
        break
      }
      case 2: case 5: case 85: case 88: { // POLYBEZIER / POLYBEZIERTO (32 & 16)
        const is16 = rType >= 80, isTo = rType === 5 || rType === 88
        const cnt = dv.getUint32(p + 16, true), step = is16 ? 4 : 8
        const pts = []
        for (let k = 0; k < cnt && p + 20 + (k + 1) * step <= pos + rSize; k++) {
          const rx = is16 ? dv.getInt16(p + 20 + k * 4, true) : dv.getInt32(p + 20 + k * 8, true)
          const ry = is16 ? dv.getInt16(p + 22 + k * 4, true) : dv.getInt32(p + 24 + k * 8, true)
          const [x, y] = tx(rx, ry); touch(x, y); pts.push([x, y])
          if (k === cnt - 1) { dc.curX = rx; dc.curY = ry }
        }
        let dStr = ''
        let idx = 0
        if (isTo) {
          const [sx, sy] = tx(dc.curX, dc.curY); if (!inPath) dStr = `M${sx.toFixed(1)} ${sy.toFixed(1)}`
        } else if (pts.length) {
          dStr = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`; idx = 1
        }
        for (; idx + 2 < pts.length; idx += 3) {
          dStr += ` C${pts[idx][0].toFixed(1)} ${pts[idx][1].toFixed(1)},${pts[idx + 1][0].toFixed(1)} ${pts[idx + 1][1].toFixed(1)},${pts[idx + 2][0].toFixed(1)} ${pts[idx + 2][1].toFixed(1)}`
        }
        if (dStr) {
          if (inPath) pathStr += dStr + ' '
          else elems.push(`<path d="${dStr}" fill="none" ${strokeAttr()}/>`)
        }
        break
      }
      case 43: { // EMR_RECTANGLE
        const [x0, y0] = tx(dv.getInt32(p, true), dv.getInt32(p + 4, true))
        const [x1, y1] = tx(dv.getInt32(p + 8, true), dv.getInt32(p + 12, true))
        const x = Math.min(x0, x1), y = Math.min(y0, y1), w = Math.abs(x1 - x0), h = Math.abs(y1 - y0)
        touch(x, y); touch(x + w, y + h)
        elems.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" ${fillAttr()} ${strokeAttr()}/>`)
        break
      }
      case 44: { // EMR_ROUNDRECT
        const [x0, y0] = tx(dv.getInt32(p, true), dv.getInt32(p + 4, true))
        const [x1, y1] = tx(dv.getInt32(p + 8, true), dv.getInt32(p + 12, true))
        const rx = Math.abs(dv.getInt32(p + 16, true)) * xfScale() / 2
        const ry = Math.abs(dv.getInt32(p + 20, true)) * xfScale() / 2
        const x = Math.min(x0, x1), y = Math.min(y0, y1), w = Math.abs(x1 - x0), h = Math.abs(y1 - y0)
        touch(x, y); touch(x + w, y + h)
        elems.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" ${fillAttr()} ${strokeAttr()}/>`)
        break
      }
      case 42: { // EMR_ELLIPSE
        const [x0, y0] = tx(dv.getInt32(p, true), dv.getInt32(p + 4, true))
        const [x1, y1] = tx(dv.getInt32(p + 8, true), dv.getInt32(p + 12, true))
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = Math.abs(x1 - x0) / 2, ry = Math.abs(y1 - y0) / 2
        touch(cx - rx, cy - ry); touch(cx + rx, cy + ry)
        elems.push(`<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" ${fillAttr()} ${strokeAttr()}/>`)
        break
      }
      case 84: case 83: { // EMR_EXTTEXTOUTW / EMR_EXTTEXTOUTA
        if (rSize >= 76) {
          const isWide = rType === 84
          const rx = dv.getInt32(p + 28, true), ry = dv.getInt32(p + 32, true)
          const nChars = dv.getUint32(p + 36, true), offStr = dv.getUint32(p + 40, true)
          const byteLen = nChars * (isWide ? 2 : 1)
          if (nChars > 0 && offStr >= 76 && pos + offStr + byteLen <= pos + rSize) {
            const txt = decodeGdiText(u8.subarray(pos + offStr, pos + offStr + byteLen), dc.font.name, isWide)
            if (txt) {
              const [x, y] = tx(rx, ry)
              const fs = Math.max(8, (dc.font.size || 16) * xfScale())
              const taAlign = dc.textAlign & 0x06
              const anchor = taAlign === 6 ? 'middle' : taAlign === 2 ? 'end' : 'start'
              const baseAlign = dc.textAlign & 0x18
              const baseline = baseAlign === 24 ? 'alphabetic' : baseAlign === 8 ? 'text-after-edge' : 'hanging'
              touch(x, y - (baseline === 'alphabetic' ? fs * 0.85 : 0))
              touch(x + txt.length * fs * 0.58, y + (baseline === 'hanging' ? fs * 1.05 : fs * 0.25))
              const fam = /times|serif|symbol|mt\s*extra/i.test(dc.font.name) ? 'Times New Roman,STIXGeneral,serif' : 'PingFang SC,Microsoft YaHei,sans-serif'
              elems.push(`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" fill="${dc.textColor}" font-family="${fam}" font-size="${fs.toFixed(1)}"${dc.font.italic ? ' font-style="italic"' : ''}${dc.font.bold ? ' font-weight="700"' : ''} text-anchor="${anchor}" dominant-baseline="${baseline}">${xmlEsc(txt)}</text>`)
            }
          }
        }
        break
      }
      case 76: { // EMR_BITBLT (with optional embedded DIB)
        if (rSize >= 100) {
          const dx = dv.getInt32(p + 16, true), dy = dv.getInt32(p + 20, true)
          const cx = dv.getInt32(p + 24, true), cy = dv.getInt32(p + 28, true)
          const offBmi = dv.getUint32(p + 76, true), cbBmi = dv.getUint32(p + 80, true)
          const offBits = dv.getUint32(p + 84, true), cbBits = dv.getUint32(p + 88, true)
          if (cbBmi >= 40 && cbBits > 0 && pos + offBmi + cbBmi <= pos + rSize && pos + offBits + cbBits <= pos + rSize) {
            const dib = new Uint8Array(cbBmi + cbBits)
            dib.set(u8.subarray(pos + offBmi, pos + offBmi + cbBmi), 0)
            dib.set(u8.subarray(pos + offBits, pos + offBits + cbBits), cbBmi)
            const uri = dibToBmpDataUri(dib)
            if (uri) {
              const [x0, y0] = tx(dx, dy), [x1, y1] = tx(dx + cx, dy + cy)
              const x = Math.min(x0, x1), y = Math.min(y0, y1), w = Math.abs(x1 - x0), h = Math.abs(y1 - y0)
              touch(x, y); touch(x + w, y + h)
              elems.push(`<image x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" href="${uri}" preserveAspectRatio="none"/>`)
            }
          }
        }
        break
      }
      case 81: { // EMR_STRETCHDIBITS
        if (rSize >= 80) {
          const dx = dv.getInt32(p + 16, true), dy = dv.getInt32(p + 20, true)
          const offBmi = dv.getUint32(p + 40, true), cbBmi = dv.getUint32(p + 44, true)
          const offBits = dv.getUint32(p + 48, true), cbBits = dv.getUint32(p + 52, true)
          const cxDest = dv.getInt32(p + 64, true), cyDest = dv.getInt32(p + 68, true)
          if (cbBmi >= 40 && cbBits > 0 && pos + offBmi + cbBmi <= pos + rSize && pos + offBits + cbBits <= pos + rSize) {
            const dib = new Uint8Array(cbBmi + cbBits)
            dib.set(u8.subarray(pos + offBmi, pos + offBmi + cbBmi), 0)
            dib.set(u8.subarray(pos + offBits, pos + offBits + cbBits), cbBmi)
            const uri = dibToBmpDataUri(dib)
            if (uri) {
              const [x0, y0] = tx(dx, dy), [x1, y1] = tx(dx + cxDest, dy + cyDest)
              const x = Math.min(x0, x1), y = Math.min(y0, y1), w = Math.abs(x1 - x0), h = Math.abs(y1 - y0)
              touch(x, y); touch(x + w, y + h)
              elems.push(`<image x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" href="${uri}" preserveAspectRatio="none"/>`)
            }
          }
        }
        break
      }
      default: break
    }
    pos += rSize
  }
  if (!elems.length) return ''
  let vx = minX, vy = minY, vw = maxX - minX, vh = maxY - minY
  if (!Number.isFinite(vx) || vw <= 1 || vh <= 1) {
    vx = bL; vy = bT; vw = Math.max(10, bR - bL); vh = Math.max(10, bB - bT)
  }
  const padX = Math.max(4, vw * 0.03), padY = Math.max(4, vh * 0.04)
  const aspect = (vh + padY * 2) / Math.max(1, vw + padX * 2)
  const prefW = Number(opts.targetW) || 0
  const outW = prefW > 20
    ? Math.max(48, Math.min(900, Math.round(prefW * 1.45)))
    : Math.max(64, Math.min(900, Math.round(vw > 900 ? 760 : Math.max(vw, 120))))
  const outH = Math.max(20, Math.round(outW * aspect))
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${outW}" height="${outH}" viewBox="${(vx - padX).toFixed(1)} ${(vy - padY).toFixed(1)} ${(vw + padX * 2).toFixed(1)} ${(vh + padY * 2).toFixed(1)}"><rect x="${(vx - padX).toFixed(1)}" y="${(vy - padY).toFixed(1)}" width="${(vw + padX * 2).toFixed(1)}" height="${(vh + padY * 2).toFixed(1)}" fill="#ffffff"/>${elems.join('')}</svg>`
}

export function metafileToSvg(rawBytes, kind = 'auto', opts = {}) {
  if (!rawBytes || rawBytes.length < 24) return ''
  const dv = new DataView(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength)
  const isEmf = kind === 'emf' || (kind === 'auto' && dv.getUint32(0, true) === 1 && rawBytes.length >= 44 && dv.getUint32(40, true) === 0x464D4520)
  return isEmf ? emfToSvg(rawBytes, opts) : wmfToSvg(rawBytes, opts)
}

// Extract inflated WMF/EMF bytes from an OfficeArtBlipEMF (0xF01A) or OfficeArtBlipWMF (0xF01B) record
export function extractMetafileBlipSvg(stream, recOff) {
  if (!stream || recOff + 58 > stream.length) return ''
  const vi = stream[recOff] | (stream[recOff + 1] << 8)
  const rt = stream[recOff + 2] | (stream[recOff + 3] << 8)
  const rl = (stream[recOff + 4] | (stream[recOff + 5] << 8) | (stream[recOff + 6] << 16) | (stream[recOff + 7] << 24)) >>> 0
  if ((rt !== 0xF01A && rt !== 0xF01B) || rl < 50 || recOff + 8 + rl > stream.length) return ''
  const inst = vi >>> 4
  const uidBytes = (rt === 0xF01A && inst === 0x3D5) || (rt === 0xF01B && inst === 0x217) ? 32 : 16
  const hdrOff = recOff + 8 + uidBytes
  if (hdrOff + 34 >= recOff + 8 + rl) return ''
  const dv = new DataView(stream.buffer, stream.byteOffset, stream.byteLength)
  // ptSize at hdrOff + 20 (cx, cy in EMUs; 1px = 9525 EMUs at 96dpi)
  const ptCx = dv.getInt32(hdrOff + 20, true)
  const targetW = ptCx > 95250 ? ptCx / 9525 : 0
  const comp = stream[hdrOff + 32] // 0x00 = deflate/zlib, 0xFE = uncompressed
  const payload = stream.subarray(hdrOff + 34, recOff + 8 + rl)
  let raw = payload
  if (comp === 0x00) {
    try { raw = unzlibSync(payload) } catch {
      try { raw = inflateSync(payload) } catch { return '' }
    }
  }
  return metafileToSvg(raw, rt === 0xF01A ? 'emf' : 'wmf', { targetW })
}

export function extractDibBlipBmp(stream, recOff) {
  if (!stream || recOff + 64 > stream.length) return null
  const vi = stream[recOff] | (stream[recOff + 1] << 8)
  const rt = stream[recOff + 2] | (stream[recOff + 3] << 8)
  const rl = (stream[recOff + 4] | (stream[recOff + 5] << 8) | (stream[recOff + 6] << 16) | (stream[recOff + 7] << 24)) >>> 0
  if (rt !== 0xF01F || rl < 56 || recOff + 8 + rl > stream.length) return null
  const inst = vi >>> 4
  const uidBytes = inst === 0x7A9 ? 32 : 16
  const dibOff = recOff + 8 + uidBytes + 1
  if (dibOff + 40 > recOff + 8 + rl) return null
  const dib = stream.subarray(dibOff, recOff + 8 + rl)
  const dv = new DataView(dib.buffer, dib.byteOffset, dib.byteLength)
  const hdrSz = dv.getUint32(0, true)
  if (hdrSz < 40 || hdrSz > 124) return null
  const bpp = dv.getUint16(14, true), clrUsed = dv.getUint32(32, true)
  const palColors = clrUsed || (bpp <= 8 ? (1 << bpp) : 0)
  const pixelOff = 14 + hdrSz + palColors * 4
  const bmp = new Uint8Array(14 + dib.length)
  bmp[0] = 0x42; bmp[1] = 0x4D
  const bdv = new DataView(bmp.buffer)
  bdv.setUint32(2, bmp.length, true)
  bdv.setUint32(10, Math.min(bmp.length, pixelOff), true)
  bmp.set(dib, 14)
  return bmp
}
