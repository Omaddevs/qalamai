// Word (.docx) alphabet conversion, done entirely in the browser: the file is never uploaded.
// Only the text inside <w:t> runs changes, so fonts, styles, tables, pictures and page layout stay as they were.
import { WORD, convert, detectScript } from './alifbo.js'

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const XML_NS = 'http://www.w3.org/XML/1998/namespace'
// body, headers, footers, footnotes, endnotes and comments
const TEXT_PARTS = /^word\/(document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/

const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

export const MAX_DOCX_BYTES = 50 * 1024 * 1024

export class DocxError extends Error {
  constructor(code) {
    super(code)
    this.code = code // 'type' | 'size' | 'read'
  }
}

/** Reads the file once; the result can be converted many times (switching the target script is instant). */
export async function readDocx(file) {
  if (!/\.docx$/i.test(file.name)) throw new DocxError('type')
  if (file.size > MAX_DOCX_BYTES) throw new DocxError('size')
  const { unzipSync, strFromU8 } = await import('fflate')
  let files
  const bytes = new Uint8Array(await file.arrayBuffer())
  try {
    files = unzipSync(bytes)
  } catch {
    throw new DocxError('read')
  }
  if (!files['word/document.xml']) throw new DocxError('read')

  const parts = {}
  for (const name of Object.keys(files)) if (TEXT_PARTS.test(name)) parts[name] = strFromU8(files[name])

  // Script detection looks at the main body text only.
  const body = parse(parts['word/document.xml'])
  const sample = Array.from(body.getElementsByTagNameNS(W_NS, 't')).map((n) => n.textContent).join(' ')
  return { name: file.name, bytes, files, parts, detected: detectScript(sample) }
}

/** Returns { blob, fileName, words } — words is how many words actually changed. */
export async function convertDocx(doc, from, to, label) {
  // nothing to convert: the file goes back byte for byte, under its own name
  // (an edited file keeps the name it was saved under: doc.savedName)
  if (from === to) return { blob: new Blob([doc.bytes], { type: DOCX_TYPE }), fileName: doc.savedName || doc.name, words: 0 }
  const { zipSync, strToU8 } = await import('fflate')
  const out = { ...doc.files }
  let words = 0
  for (const [name, xml] of Object.entries(doc.parts)) {
    const dom = parse(xml)
    const changed = convertDom(dom, from, to)
    if (!changed) continue
    words += changed
    out[name] = strToU8(serialize(dom, xml))
  }
  if (!words) return { blob: new Blob([doc.bytes], { type: DOCX_TYPE }), fileName: doc.savedName || doc.name, words: 0 }
  const bytes = zipSync(out, { level: 6 })
  const blob = new Blob([bytes], { type: DOCX_TYPE })
  return { blob, fileName: outName(doc.name, from, to, label), words }
}

function parse(xml) {
  const dom = new DOMParser().parseFromString(xml, 'application/xml')
  if (dom.getElementsByTagName('parsererror').length) throw new DocxError('read')
  return dom
}

// XMLSerializer drops the <?xml … standalone="yes"?> declaration; Word expects it, so put the original back.
function serialize(dom, original) {
  const decl = original.match(/^﻿?<\?xml[^>]*\?>/)
  const body = new XMLSerializer().serializeToString(dom)
  return decl && !body.startsWith('<?xml') ? `${decl[0].replace(/^﻿/, '')}\r\n${body}` : body
}

/**
 * Word often splits one word across several runs (spell-check marks, revision ids, or a bold part): "To" + "shkent".
 * Converting each run alone would miss "sh"/"ch"/"oʻ", so the text of a whole paragraph is converted word by word,
 * and each converted word is cut back at the run borders, so a bold or coloured part stays that part.
 */
function convertDom(dom, from, to) {
  const groups = new Map()
  for (const t of Array.from(dom.getElementsByTagNameNS(W_NS, 't'))) {
    const p = closestParagraph(t)
    if (!groups.has(p)) groups.set(p, [])
    groups.get(p).push(t)
  }
  let words = 0
  for (const nodes of groups.values()) words += convertRuns(nodes, from, to)
  return words
}

function closestParagraph(node) {
  for (let n = node.parentNode; n; n = n.parentNode) if (n.namespaceURI === W_NS && n.localName === 'p') return n
  return null
}

function convertRuns(nodes, from, to) {
  const texts = nodes.map((n) => n.textContent)
  const full = texts.join('')
  if (!full) return 0
  const owner = new Array(full.length)
  let k = 0
  texts.forEach((s, i) => {
    for (let j = 0; j < s.length; j++) owner[k++] = i
  })

  const res = texts.map(() => '')
  let pos = 0
  let words = 0
  for (const m of full.matchAll(new RegExp(WORD.source, WORD.flags))) {
    for (; pos < m.index; pos++) res[owner[pos]] += full[pos]
    const word = m[0]
    const conv = convert(word, from, to)
    if (conv !== word) words++
    // run borders inside the word
    const cuts = []
    for (let j = 1; j < word.length; j++) if (owner[m.index + j] !== owner[m.index + j - 1]) cuts.push(j)
    let at = 0 // position in conv
    let run = owner[m.index]
    for (const cut of cuts) {
      const c = alignCut(word, conv, cut, from, to)
      if (c < at) continue
      res[run] += conv.slice(at, c)
      at = c
      run = owner[m.index + cut]
    }
    res[run] += conv.slice(at)
    pos = m.index + word.length
  }
  for (; pos < full.length; pos++) res[owner[pos]] += full[pos]

  nodes.forEach((n, i) => {
    if (res[i] === texts[i]) return
    n.textContent = res[i]
    if (/^\s|\s$/.test(res[i])) n.setAttributeNS(XML_NS, 'xml:space', 'preserve')
    keepFont(n.parentNode)
  })
  return words
}

/**
 * Where a run border inside a word lands in the converted word: the longest start of the word (up to the border)
 * whose conversion is the start of the converted word. "s|h" can't be cut (it becomes one "ş"), so that border
 * moves to one side of the pair. Returns the position in the converted word.
 */
function alignCut(word, conv, cut, from, to) {
  const lower = conv.toLowerCase()
  const fits = (j) => {
    const head = convert(word.slice(0, j), from, to).toLowerCase()
    return lower.startsWith(head) ? head.length : -1
  }
  let back = null
  for (let j = cut; j >= 0 && !back; j--) if (fits(j) >= 0) back = [j, fits(j)]
  if (back[0] === cut) return back[1]
  let fwd = null
  for (let j = cut + 1; j <= word.length && !fwd; j++) if (fits(j) >= 0) fwd = [j, fits(j)]
  // a cut inside "sh", "ch", "oʻ"…: the letter goes to the nearer run; on a tie, to the later one (s|hahar → şahar)
  return !fwd || cut - back[0] <= fwd[0] - cut ? back[1] : fwd[1]
}

/**
 * Word draws ş ç ğ ö and Cyrillic letters with the run's hAnsi font, plain a–z with the ascii font. A run that
 * names only an ascii font would show the new letters in another font, so hAnsi gets the same font.
 */
function keepFont(run) {
  if (!run || run.localName !== 'r') return
  const rPr = Array.from(run.childNodes).find((c) => c.localName === 'rPr')
  const f = rPr && Array.from(rPr.childNodes).find((c) => c.localName === 'rFonts')
  if (!f) return
  const get = (a) => (f.hasAttributeNS(W_NS, a) ? f.getAttributeNS(W_NS, a) : null)
  if (get('ascii') && !get('hAnsi') && !get('hAnsiTheme')) f.setAttributeNS(W_NS, 'w:hAnsi', get('ascii'))
  if (get('asciiTheme') && !get('hAnsiTheme') && !get('hAnsi')) f.setAttributeNS(W_NS, 'w:hAnsiTheme', get('asciiTheme').replace(/Ascii$/, 'HAnsi'))
}

// The file name is converted too; if it has nothing to convert, the target script's name is added instead.
function outName(name, from, to, label) {
  if (from === to) return name
  const base = name.replace(/\.docx$/i, '')
  const conv = convert(base, from, to)
  return `${conv === base ? `${base} (${label})` : conv}.docx`
}
