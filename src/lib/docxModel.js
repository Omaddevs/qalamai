// The Word file itself is the document being edited: its XML parts are kept as DOMs, and only the text of <w:t>
// nodes changes (plus paragraph splits / joins made with Enter / Backspace, which copy the paragraph's own
// properties). Fonts, styles, numbering, tables, pictures, headers, footers and page settings are never rebuilt,
// so the file keeps its template exactly. Pure XML code: works with the browser DOM and with @xmldom in tests.

export const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const XML_NS = 'http://www.w3.org/XML/1998/namespace'
const MC_NS = 'http://schemas.openxmlformats.org/markup-compatibility/2006'
const M_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/math'
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const A_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const W14_NS = 'http://schemas.microsoft.com/office/word/2010/wordml'
const REL_HEADER = /\/header$/
const REL_FOOTER = /\/footer$/

/* ───────────── small XML helpers ───────────── */

export const isW = (n, name) => !!n && n.nodeType === 1 && n.namespaceURI === W_NS && (!name || n.localName === name)
export const elems = (n) => (n ? Array.from(n.childNodes).filter((c) => c.nodeType === 1) : [])
export const wChild = (n, name) => elems(n).find((c) => isW(c, name)) || null
export const wAttr = (n, name = 'val') => (n && n.hasAttributeNS(W_NS, name) ? n.getAttributeNS(W_NS, name) : null)
const descW = (n, name) => (n ? Array.from(n.getElementsByTagNameNS(W_NS, name)) : [])

export function parseXml(xml) {
  const dom = new DOMParser().parseFromString(xml, 'application/xml')
  if (dom.getElementsByTagName('parsererror').length) throw new Error('xml')
  return dom
}

// XMLSerializer drops the <?xml … standalone="yes"?> declaration; Word expects it, so the original one goes back.
export function serializeXml(dom, original) {
  const decl = original.match(/^﻿?<\?xml[^>]*\?>/)
  const body = new XMLSerializer().serializeToString(dom)
  return decl && !body.startsWith('<?xml') ? `${decl[0].replace(/^﻿/, '')}\r\n${body}` : body
}

/** Sets a <w:t>'s text, keeping spaces at its ends (Word drops them without xml:space="preserve"). */
export function setText(t, text) {
  if (t.textContent === text) return false
  t.textContent = text
  if (/^\s|\s$|\s\s|\t/.test(text)) t.setAttributeNS(XML_NS, 'xml:space', 'preserve')
  return true
}

/* ───────────── what a paragraph shows ───────────── */

const TOGGLE_OFF = new Set(['0', 'false', 'off', 'none'])
/** A toggle property (<w:b/>, <w:vanish/>…) is on when present without val="0/false/off". */
export const onOff = (el) => (el ? !TOGGLE_OFF.has(wAttr(el) ?? 'true') : undefined)

// Containers inside a paragraph whose runs are shown as ordinary text.
const INLINE_WRAPPERS = new Set(['hyperlink', 'ins', 'smartTag', 'customXml', 'fldSimple', 'moveTo', 'dir', 'bdo'])

/**
 * The visible pieces of a paragraph, in order: { kind, node, run } where kind is
 * 't' (editable text) or an atom: 'tab', 'br', 'page', 'sym', 'hyph', 'img', 'box', 'math', 'noteRef', 'noteMark'.
 * `node` is what gets removed when an atom is deleted. Hidden runs (<w:vanish/>) and field codes are not shown and
 * stay untouched. The editor's view and the XML edits both read this one list, so offsets always agree.
 */
export function inlineItems(p, isHidden = () => false) {
  const out = []
  const walk = (node) => {
    for (const c of elems(node)) {
      if (isW(c, 'r')) run(c)
      else if (c.namespaceURI === W_NS && INLINE_WRAPPERS.has(c.localName)) walk(c)
      else if (isW(c, 'sdt')) walk(wChild(c, 'sdtContent'))
      else if (c.namespaceURI === M_NS && (c.localName === 'oMath' || c.localName === 'oMathPara')) {
        out.push({ kind: 'math', node: c, run: null })
      } else if (c.namespaceURI === MC_NS && c.localName === 'AlternateContent') walk(chooseAlt(c))
    }
  }
  const run = (r) => {
    if (isHidden(r)) return
    const parts = (n, removeAs) => {
      for (const c of elems(n)) {
        const rm = removeAs || c
        if (c.namespaceURI === MC_NS && c.localName === 'AlternateContent') {
          parts(chooseAlt(c), c)
          continue
        }
        if (c.namespaceURI !== W_NS) continue
        switch (c.localName) {
          case 't':
            out.push({ kind: 't', node: c, run: r })
            break
          case 'tab':
          case 'ptab':
            out.push({ kind: 'tab', node: rm, run: r })
            break
          case 'br':
          case 'cr':
            out.push({ kind: wAttr(c, 'type') === 'page' ? 'page' : 'br', node: rm, run: r, el: c })
            break
          case 'noBreakHyphen':
            out.push({ kind: 'hyph', node: rm, run: r })
            break
          case 'sym':
            out.push({ kind: 'sym', node: rm, run: r, el: c })
            break
          case 'drawing':
          case 'pict':
          case 'object': {
            const box = descW(c, 'txbxContent')[0]
            out.push(box ? { kind: 'box', node: rm, run: r, el: c, content: box } : { kind: 'img', node: rm, run: r, el: c })
            break
          }
          case 'footnoteReference':
          case 'endnoteReference':
            out.push({ kind: 'noteRef', node: rm, run: r, el: c })
            break
          case 'footnoteRef':
          case 'endnoteRef':
            out.push({ kind: 'noteMark', node: rm, run: r, el: c })
            break
          default:
        }
      }
    }
    parts(r, null)
  }
  walk(p)
  return out
}

// mc:AlternateContent: Word shows the first Choice; LibreOffice and old Word the Fallback. The editor edits the
// Choice and the Fallback is refreshed from it on save.
export function chooseAlt(ac) {
  const kids = elems(ac)
  return kids.find((c) => c.localName === 'Choice') || kids.find((c) => c.localName === 'Fallback') || null
}

export const itemLength = (it) => (it.kind === 't' ? it.node.textContent.length : 1)
export const paraText = (items) => items.map((it) => (it.kind === 't' ? it.node.textContent : '￼')).join('')

/* ───────────── Enter / Backspace / Delete ───────────── */

const NOT_BLOCKS = new Set(['bookmarkStart', 'bookmarkEnd', 'proofErr', 'permStart', 'permEnd', 'commentRangeStart', 'commentRangeEnd', 'moveFromRangeStart', 'moveFromRangeEnd', 'moveToRangeStart', 'moveToRangeEnd'])
const sibling = (n, dir) => {
  for (let s = dir < 0 ? n.previousSibling : n.nextSibling; s; s = dir < 0 ? s.previousSibling : s.nextSibling) {
    if (s.nodeType !== 1) continue
    if (s.namespaceURI === W_NS && NOT_BLOCKS.has(s.localName)) continue
    return s
  }
  return null
}
/** The paragraph right before / after p in the same container (body, cell, text box), or null. */
export const prevPara = (p) => (isW(sibling(p, -1), 'p') ? sibling(p, -1) : null)
export const nextPara = (p) => (isW(sibling(p, 1), 'p') ? sibling(p, 1) : null)
const isBlock = (n) => isW(n, 'p') || isW(n, 'tbl') || isW(n, 'sdt') || isW(n, 'customXml')
export const nextBlock = (p) => (isBlock(sibling(p, 1)) ? sibling(p, 1) : null)

const sectOf = (p) => wChild(wChild(p, 'pPr'), 'sectPr')

/**
 * Splits paragraph p at a text offset (atoms count 1), like Enter in Word: the new paragraph gets the same
 * paragraph properties, and runs cut in two keep their formatting on both sides. Returns the new paragraph.
 * `nextStyle(styleId)` gives the style a new empty paragraph should get after a heading (Word's "next" style).
 */
export function splitParagraph(p, offset, { isHidden, nextStyle } = {}) {
  const items = inlineItems(p, isHidden)
  let parent = p
  let ref = null
  let acc = 0
  let found = false
  let seedRun = items.find((it) => it.kind === 't')?.run || null // formatting for an empty side
  for (const it of items) {
    const len = itemLength(it)
    if (it.kind === 't' && acc <= offset) seedRun = it.run
    if (it.kind === 't' && offset >= acc && offset <= acc + len) {
      const t = it.node
      const k = offset - acc
      parent = t.parentNode
      if (k === 0) ref = t
      else if (k === len) ref = t.nextSibling
      else {
        const text = t.textContent
        const t2 = t.cloneNode(false)
        setText(t, text.slice(0, k))
        setText(t2, text.slice(k))
        parent.insertBefore(t2, t.nextSibling)
        ref = t2
      }
      found = true
      break
    }
    if (it.kind !== 't' && offset === acc) {
      parent = it.node.parentNode
      ref = it.node
      found = true
      break
    }
    acc += len
  }
  const atEnd = offset >= items.reduce((s, it) => s + itemLength(it), 0)
  if (!found) {
    parent = p
    ref = null
  }

  // cut every container between the point and the paragraph
  while (parent !== p) {
    if (ref) {
      const clone = parent.cloneNode(false)
      for (const c of elems(parent)) if (isW(c, 'rPr') || isW(c, 'sdtPr')) clone.appendChild(c.cloneNode(true))
      moveFrom(ref, clone)
      parent.parentNode.insertBefore(clone, parent.nextSibling)
      ref = clone
    } else ref = parent.nextSibling
    parent = parent.parentNode
  }

  const p2 = p.cloneNode(false)
  for (const a of ['paraId', 'textId']) if (p2.hasAttributeNS(W14_NS, a)) p2.removeAttributeNS(W14_NS, a)
  const pPr = wChild(p, 'pPr')
  if (pPr) {
    const pPr2 = pPr.cloneNode(true)
    // a section break belongs to the section's last paragraph: that is now the new one
    const sect = wChild(pPr, 'sectPr')
    if (sect) pPr.removeChild(sect)
    for (const c of elems(pPr2)) if (isW(c, 'rPr')) for (const x of elems(c)) if (isW(x, 'ins') || isW(x, 'del')) c.removeChild(x)
    p2.appendChild(pPr2)
    if (atEnd && nextStyle) {
      const st = wChild(pPr2, 'pStyle')
      const next = st && nextStyle(wAttr(st))
      if (next && next !== wAttr(st)) st.setAttributeNS(W_NS, 'w:val', next)
    }
  }
  if (ref && ref.parentNode === p) moveFrom(ref, p2)
  p.parentNode.insertBefore(p2, p.nextSibling)
  // a side left without text gets an empty run formatted like the text at the cut, so typing there continues it
  for (const side of [p, p2]) {
    if (!seedRun || inlineItems(side, isHidden).some((it) => it.kind === 't')) continue
    const r = seedRun.cloneNode(false)
    const rPr = wChild(seedRun, 'rPr')
    if (rPr) r.appendChild(rPr.cloneNode(true))
    r.appendChild(p.ownerDocument.createElementNS(W_NS, 'w:t'))
    side.appendChild(r)
  }
  return p2
}

function moveFrom(ref, target) {
  for (let n = ref; n; ) {
    const next = n.nextSibling
    target.appendChild(n)
    n = next
  }
}

/**
 * Joins paragraph `p` onto the end of `prev` (Backspace at p's start). Returns the offset where they meet, or -1
 * when they can't join (a section break sits between them).
 */
export function mergeParagraphs(prev, p, isHidden) {
  if (sectOf(prev)) return -1
  const at = inlineItems(prev, isHidden).reduce((s, it) => s + itemLength(it), 0)
  const sect = sectOf(p)
  if (sect) {
    let pPr = wChild(prev, 'pPr')
    if (!pPr) {
      pPr = prev.ownerDocument.createElementNS(W_NS, 'w:pPr')
      prev.insertBefore(pPr, prev.firstChild)
    }
    pPr.appendChild(sect)
  }
  for (const c of Array.from(p.childNodes)) if (!isW(c, 'pPr')) prev.appendChild(c)
  p.parentNode.removeChild(p)
  return at
}

/** Removes an empty paragraph when another block follows it (a cell and the body must keep a last paragraph). */
export function removeEmptyParagraph(p, isHidden) {
  if (inlineItems(p, isHidden).some((it) => itemLength(it) > 0)) return false
  if (sectOf(p) || !nextBlock(p)) return false
  p.parentNode.removeChild(p)
  return true
}

/**
 * Writes a paragraph's edited text back: `texts` maps each shown <w:t> to its new text, `removed` lists atoms the
 * user deleted, `inserts` is text typed where no run was — { text, before: atom } / { text, after: atom|null } —
 * it gets a new run formatted like the run of that atom (or the paragraph mark). Returns { changed, structural }.
 */
export function applyParagraph(p, { texts, removed = [], inserts = [] }) {
  let changed = false
  let structural = false
  for (const [t, text] of texts) if (setText(t, text)) changed = true
  // new runs first: their anchors may be atoms that are about to go
  for (const ins of inserts) {
    if (!ins.text) continue
    const doc = p.ownerDocument
    const atom = ins.before || ins.after
    const anchor = atom && atom.parentNode ? runOf(atom, p) : null
    const r = doc.createElementNS(W_NS, 'w:r')
    const src = anchor && isW(anchor, 'r') ? wChild(anchor, 'rPr') : wChild(wChild(p, 'pPr'), 'rPr')
    if (src) {
      const rPr = doc.createElementNS(W_NS, 'w:rPr')
      for (const c of elems(src)) if (!['ins', 'del', 'moveFrom', 'moveTo', 'rPrChange'].includes(c.localName)) rPr.appendChild(c.cloneNode(true))
      if (rPr.firstChild) r.appendChild(rPr)
    }
    const t = doc.createElementNS(W_NS, 'w:t')
    setText(t, ins.text)
    r.appendChild(t)
    if (anchor && ins.before) anchor.parentNode.insertBefore(r, anchor)
    else if (anchor) anchor.parentNode.insertBefore(r, anchor.nextSibling)
    else p.appendChild(r)
    changed = structural = true
  }
  for (const node of removed) {
    if (!node.parentNode) continue
    node.parentNode.removeChild(node)
    changed = structural = true
  }
  return { changed, structural }
}

// the run holding an atom (or the atom itself when it sits right in the paragraph, like math)
function runOf(node, p) {
  for (let n = node; n && n !== p; n = n.parentNode) if (isW(n, 'r')) return n
  return node
}

/** Text boxes have their text twice (Choice and Fallback): the Fallback gets a copy of the edited Choice. */
export function refreshFallbacks(dom) {
  for (const ac of Array.from(dom.getElementsByTagNameNS(MC_NS, 'AlternateContent'))) {
    const kids = elems(ac)
    const choice = kids.find((c) => c.localName === 'Choice')
    const fallback = kids.find((c) => c.localName === 'Fallback')
    if (!choice || !fallback) continue
    const a = descW(choice, 'txbxContent')
    const b = descW(fallback, 'txbxContent')
    if (a.length !== b.length) continue
    a.forEach((src, i) => {
      const dst = b[i]
      while (dst.firstChild) dst.removeChild(dst.firstChild)
      for (const c of Array.from(src.childNodes)) dst.appendChild(c.cloneNode(true))
    })
  }
}

/* ───────────── the package ───────────── */

const relsName = (part) => part.replace(/([^/]+)$/, '_rels/$1.rels')
const resolveTarget = (part, target) => {
  if (target.startsWith('/')) return target.slice(1)
  const parts = part.split('/').slice(0, -1)
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop()
    else if (seg && seg !== '.') parts.push(seg)
  }
  return parts.join('/')
}

/** Relationship id → { type, target (package path), external } for one part. */
export function readRels(files, part, strFromU8) {
  const raw = files[relsName(part)]
  const map = new Map()
  if (!raw) return map
  const dom = parseXml(strFromU8(raw))
  for (const rel of Array.from(dom.getElementsByTagName('Relationship'))) {
    const external = rel.getAttribute('TargetMode') === 'External'
    const target = rel.getAttribute('Target') || ''
    map.set(rel.getAttribute('Id'), { type: rel.getAttribute('Type') || '', target: external ? target : resolveTarget(part, target), external })
  }
  return map
}

/** Opens a .docx (bytes) as an editable model. */
export async function openDocx(bytes) {
  const { unzipSync, strFromU8 } = await import('fflate')
  const files = unzipSync(bytes)
  const main = 'word/document.xml'
  if (!files[main]) throw new Error('read')
  const xml = (name) => (files[name] ? parseXml(strFromU8(files[name])) : null)

  const rels = { [main]: readRels(files, main, strFromU8) }
  const parts = {}
  const addPart = (name) => {
    if (parts[name] || !files[name]) return
    const src = strFromU8(files[name])
    const dom = parseXml(src)
    // what an untouched part serializes to: a part that still gives this is saved as its original bytes
    parts[name] = { src, dom, initial: new XMLSerializer().serializeToString(dom) }
    if (!rels[name]) rels[name] = readRels(files, name, strFromU8)
  }
  addPart(main)
  const headers = []
  const footers = []
  for (const [id, rel] of rels[main]) {
    if (rel.external) continue
    if (REL_HEADER.test(rel.type)) headers.push({ id, part: rel.target })
    else if (REL_FOOTER.test(rel.type)) footers.push({ id, part: rel.target })
    else if (/\/footnotes$/.test(rel.type)) rels.footnotes = rel.target
    else if (/\/endnotes$/.test(rel.type)) rels.endnotes = rel.target
    else if (/\/styles$/.test(rel.type)) rels.styles = rel.target
    else if (/\/numbering$/.test(rel.type)) rels.numbering = rel.target
    else if (/\/theme$/.test(rel.type)) rels.theme = rel.target
    else continue
    if (REL_HEADER.test(rel.type) || REL_FOOTER.test(rel.type) || /\/(foot|end)notes$/.test(rel.type)) addPart(rel.target)
  }

  return {
    files,
    main,
    parts,
    rels,
    headers,
    footers,
    footnotes: rels.footnotes || null,
    endnotes: rels.endnotes || null,
    styles: xml(rels.styles || 'word/styles.xml'),
    numbering: xml(rels.numbering || 'word/numbering.xml'),
    theme: xml(rels.theme || 'word/theme/theme1.xml'),
  }
}

/** The parts' current XML, for undo. */
export const snapshot = (model) => Object.fromEntries(Object.entries(model.parts).map(([name, p]) => [name, new XMLSerializer().serializeToString(p.dom)]))
export function restore(model, snap) {
  for (const [name, xml] of Object.entries(snap)) model.parts[name].dom = parseXml(xml)
}

/** The edited file: changed parts re-serialized, every other file byte-for-byte as it was. */
export async function saveDocx(model) {
  const { zipSync, strToU8 } = await import('fflate')
  const out = { ...model.files }
  for (const [name, part] of Object.entries(model.parts)) {
    if (new XMLSerializer().serializeToString(part.dom) === part.initial) continue
    refreshFallbacks(part.dom)
    out[name] = strToU8(serializeXml(part.dom, part.src))
  }
  return new Blob([zipSync(out, { level: 6 })], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
}

/** A picture's bytes and size (px) for an img atom: DrawingML blip or VML imagedata. */
export function pictureOf(model, part, el) {
  const blip = el.getElementsByTagNameNS(A_NS, 'blip')[0]
  let id = blip ? blip.getAttributeNS(R_NS, 'embed') || blip.getAttributeNS(R_NS, 'link') : null
  if (!id) {
    const im = Array.from(el.getElementsByTagName('*')).find((n) => n.localName === 'imagedata')
    id = im ? im.getAttributeNS(R_NS, 'id') : null
  }
  const rel = id ? model.rels[part]?.get(id) : null
  const bytes = rel && !rel.external ? model.files[rel.target] : null
  let w = 0
  let h = 0
  const ext = Array.from(el.getElementsByTagName('*')).find((n) => n.localName === 'extent' && n.hasAttribute('cx'))
  if (ext) {
    w = Number(ext.getAttribute('cx')) / 9525
    h = Number(ext.getAttribute('cy')) / 9525
  } else {
    const shape = Array.from(el.getElementsByTagName('*')).find((n) => /^(shape|rect|image)$/.test(n.localName) && n.getAttribute('style'))
    const style = shape?.getAttribute('style') || ''
    const pt = (k) => {
      const m = style.match(new RegExp(`(?:^|;)\\s*${k}:\\s*([\\d.]+)(pt|in|px)?`))
      if (!m) return 0
      return Number(m[1]) * (m[2] === 'in' ? 96 : m[2] === 'px' ? 1 : 4 / 3)
    }
    w = pt('width')
    h = pt('height')
  }
  return { bytes, name: rel?.target || '', w, h }
}
