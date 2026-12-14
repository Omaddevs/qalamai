// Shows a Word model (docxModel.js) as an editable page that looks like the file: styles, fonts, sizes, colours,
// alignment, indents, spacing, numbering, tables, pictures, text boxes, headers, footers and footnotes.
// Each paragraph is its own editing host whose text spans point at their <w:t> nodes, so the edits go back into
// exactly the runs they were made in. Browser only.
import { W_NS, elems, inlineItems, isW, onOff, pictureOf, wAttr, wChild } from './docxModel.js'

const A_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const tw = (v) => (v == null || v === '' ? undefined : Number(v) / 15) // twips → px
const truthy = (v) => v === '1' || v === 'true' || v === 'on'
const num = (v) => (v == null || v === '' ? undefined : Number(v))

/* ───────────── styles ───────────── */

function extractP(pPr, o) {
  if (!pPr) return o
  const jc = wAttr(wChild(pPr, 'jc'))
  if (jc) o.jc = jc
  const ind = wChild(pPr, 'ind')
  if (ind) {
    const l = wAttr(ind, 'left') ?? wAttr(ind, 'start')
    const r = wAttr(ind, 'right') ?? wAttr(ind, 'end')
    if (l != null) o.indL = tw(l)
    if (r != null) o.indR = tw(r)
    if (wAttr(ind, 'hanging') != null) o.first = -tw(wAttr(ind, 'hanging'))
    else if (wAttr(ind, 'firstLine') != null) o.first = tw(wAttr(ind, 'firstLine'))
  }
  const sp = wChild(pPr, 'spacing')
  if (sp) {
    if (wAttr(sp, 'before') != null) o.before = tw(wAttr(sp, 'before'))
    if (wAttr(sp, 'after') != null) o.after = tw(wAttr(sp, 'after'))
    if (truthy(wAttr(sp, 'beforeAutospacing'))) o.before = 14 * (4 / 3)
    if (truthy(wAttr(sp, 'afterAutospacing'))) o.after = 14 * (4 / 3)
    if (wAttr(sp, 'line') != null) {
      o.line = num(wAttr(sp, 'line'))
      o.lineRule = wAttr(sp, 'lineRule') || 'auto'
    }
  }
  const shd = wAttr(wChild(pPr, 'shd'), 'fill')
  if (shd) o.shd = shd
  const numPr = wChild(pPr, 'numPr')
  if (numPr) {
    const id = wAttr(wChild(numPr, 'numId'))
    const lvl = wAttr(wChild(numPr, 'ilvl'))
    if (id != null) o.numId = id
    if (lvl != null) o.ilvl = Number(lvl)
  }
  const pbb = wChild(pPr, 'pageBreakBefore')
  if (pbb) o.pageBreak = onOff(pbb)
  const cs = wChild(pPr, 'contextualSpacing')
  if (cs) o.contextual = onOff(cs)
  const bdr = wChild(pPr, 'pBdr')
  if (bdr) for (const side of ['top', 'bottom', 'left', 'right']) {
    const b = wChild(bdr, side)
    if (b) o[`bdr_${side}`] = borderCss(b)
  }
  return o
}

function extractR(rPr, o, theme) {
  if (!rPr) return o
  for (const k of ['b', 'i', 'strike', 'dstrike', 'caps', 'smallCaps', 'vanish']) {
    const el = wChild(rPr, k)
    if (el) o[k] = onOff(el)
  }
  const u = wChild(rPr, 'u')
  if (u) o.u = (wAttr(u) || 'single') !== 'none'
  const sz = wAttr(wChild(rPr, 'sz'))
  if (sz) o.sz = Number(sz) / 2
  const color = wAttr(wChild(rPr, 'color'))
  if (color && color !== 'auto') o.color = `#${color}`
  const f = wChild(rPr, 'rFonts')
  if (f) {
    const name = wAttr(f, 'ascii') || wAttr(f, 'hAnsi')
    const th = wAttr(f, 'asciiTheme') || wAttr(f, 'hAnsiTheme')
    if (name) o.font = name
    else if (th && theme) o.font = /^major/.test(th) ? theme.major : theme.minor
  }
  const hl = wAttr(wChild(rPr, 'highlight'))
  if (hl && hl !== 'none') o.hl = HIGHLIGHT[hl] || hl
  const shd = wAttr(wChild(rPr, 'shd'), 'fill')
  if (shd && shd !== 'auto') o.shd = `#${shd}`
  const va = wAttr(wChild(rPr, 'vertAlign'))
  if (va) o.va = va
  const spc = wAttr(wChild(rPr, 'spacing'))
  if (spc) o.spacing = tw(spc)
  return o
}

const HIGHLIGHT = {
  yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000',
  darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000',
  darkYellow: '#808000', darkGray: '#808080', lightGray: '#c0c0c0', black: '#000000', white: '#ffffff',
}

function borderCss(b) {
  const v = wAttr(b) || 'none'
  if (v === 'nil' || v === 'none') return 'none'
  const size = Math.max(1, Math.round((Number(wAttr(b, 'sz') || 4) / 8) * (4 / 3)))
  const c = wAttr(b, 'color')
  const color = c && c !== 'auto' ? `#${c}` : '#000'
  const style = /double/.test(v) ? 'double' : /dash/.test(v) ? 'dashed' : /dot/.test(v) ? 'dotted' : 'solid'
  return `${style === 'double' ? Math.max(3, size) : size}px ${style} ${color}`
}

function makeStyles(model) {
  const S = model.styles
  const byId = new Map()
  const defaults = { p: null, r: null }
  let defaultPara = null
  let defaultTable = null
  const theme = { minor: '', major: '' }
  if (model.theme) {
    for (const [key, tag] of [['minor', 'minorFont'], ['major', 'majorFont']]) {
      const f = model.theme.getElementsByTagNameNS(A_NS, tag)[0]
      const latin = f && elems(f).find((c) => c.localName === 'latin')
      if (latin) theme[key] = latin.getAttribute('typeface') || ''
    }
  }
  if (S) {
    const dd = S.getElementsByTagNameNS(W_NS, 'docDefaults')[0]
    if (dd) {
      defaults.r = wChild(wChild(dd, 'rPrDefault'), 'rPr')
      defaults.p = wChild(wChild(dd, 'pPrDefault'), 'pPr')
    }
    for (const s of Array.from(S.getElementsByTagNameNS(W_NS, 'style'))) {
      const id = wAttr(s, 'styleId')
      const type = wAttr(s, 'type')
      const st = {
        id,
        type,
        basedOn: wAttr(wChild(s, 'basedOn')),
        next: wAttr(wChild(s, 'next')),
        pPr: wChild(s, 'pPr'),
        rPr: wChild(s, 'rPr'),
        tblPr: wChild(s, 'tblPr'),
      }
      byId.set(id, st)
      if (truthy(wAttr(s, 'default'))) {
        if (type === 'paragraph') defaultPara = id
        if (type === 'table') defaultTable = id
      }
    }
  }
  const chain = (id) => {
    const out = []
    const seen = new Set()
    for (let s = id && byId.get(id); s && !seen.has(s.id); s = s.basedOn && byId.get(s.basedOn)) {
      seen.add(s.id)
      out.unshift(s)
    }
    return out
  }
  const pCache = new Map()
  const rCache = new Map()
  const paraStyle = (pPr) => wAttr(wChild(pPr, 'pStyle')) || defaultPara
  return {
    theme,
    paraStyle,
    defaultTable,
    next: (id) => byId.get(id)?.next || null,
    /** paragraph props: defaults → style chain → numbering level → direct */
    para(pPr, numbering) {
      const sid = paraStyle(pPr)
      let base = pCache.get(sid)
      if (!base) {
        base = extractP(defaults.p, {})
        for (const s of chain(sid)) extractP(s.pPr, base)
        pCache.set(sid, base)
      }
      const o = { ...base }
      const direct = extractP(pPr, {})
      const numId = direct.numId ?? o.numId
      const ilvl = direct.ilvl ?? o.ilvl ?? 0
      if (numId != null && numId !== '0' && numbering) {
        const lvl = numbering.level(numId, ilvl)
        if (lvl?.pPr) extractP(lvl.pPr, o)
      }
      Object.assign(o, direct)
      o.styleId = sid
      return o
    },
    /** run props: defaults → paragraph style → character style → direct */
    run(pStyleId, rPr) {
      const rs = wAttr(wChild(rPr, 'rStyle'))
      const key = `${pStyleId}|${rs}`
      let base = rCache.get(key)
      if (!base) {
        base = extractR(defaults.r, {}, theme)
        for (const s of chain(pStyleId)) extractR(s.rPr, base, theme)
        for (const s of chain(rs)) extractR(s.rPr, base, theme)
        if (!base.font) base.font = theme.minor || undefined
        rCache.set(key, base)
      }
      return extractR(rPr, { ...base }, theme)
    },
    tableBorders(tblPr) {
      const sid = wAttr(wChild(tblPr, 'tblStyle')) || defaultTable
      const o = {}
      const take = (pr) => {
        const b = wChild(pr, 'tblBorders')
        if (b) for (const c of elems(b)) o[c.localName === 'start' ? 'left' : c.localName === 'end' ? 'right' : c.localName] = borderCss(c)
      }
      for (const s of chain(sid)) take(s.tblPr)
      take(tblPr)
      return o
    },
  }
}

/* ───────────── numbering ───────────── */

function makeNumbering(dom) {
  if (!dom) return null
  const abstract = new Map()
  for (const a of Array.from(dom.getElementsByTagNameNS(W_NS, 'abstractNum'))) {
    const lvls = []
    for (const l of elems(a).filter((c) => isW(c, 'lvl'))) {
      lvls[Number(wAttr(l, 'ilvl'))] = {
        fmt: wAttr(wChild(l, 'numFmt')) || 'decimal',
        text: wAttr(wChild(l, 'lvlText')) ?? '',
        start: Number(wAttr(wChild(l, 'start')) ?? 1),
        pPr: wChild(l, 'pPr'),
        rPr: wChild(l, 'rPr'),
        suff: wAttr(wChild(l, 'suff')) || 'tab',
      }
    }
    abstract.set(wAttr(a, 'abstractNumId'), { lvls, link: wAttr(wChild(a, 'numStyleLink')) })
  }
  const nums = new Map()
  for (const n of Array.from(dom.getElementsByTagNameNS(W_NS, 'num'))) {
    const starts = {}
    for (const o of elems(n).filter((c) => isW(c, 'lvlOverride'))) {
      const s = wAttr(wChild(o, 'startOverride'))
      if (s != null) starts[Number(wAttr(o, 'ilvl'))] = Number(s)
    }
    nums.set(wAttr(n, 'numId'), { abs: wAttr(wChild(n, 'abstractNumId')), starts })
  }
  const counters = new Map()
  const level = (numId, ilvl) => abstract.get(nums.get(numId)?.abs)?.lvls[ilvl] || null
  return {
    level,
    reset: () => counters.clear(),
    /** The marker text for the next paragraph of this list level (advances the counters). */
    next(numId, ilvl) {
      const n = nums.get(numId)
      const abs = n && abstract.get(n.abs)
      const lvl = abs?.lvls[ilvl]
      if (!lvl) return null
      const key = Object.keys(n.starts).length ? `n${numId}` : `a${n.abs}`
      let c = counters.get(key)
      if (!c) counters.set(key, (c = []))
      const startOf = (i) => n.starts[i] ?? abs.lvls[i]?.start ?? 1
      c[ilvl] = c[ilvl] == null ? startOf(ilvl) : c[ilvl] + 1
      for (let i = ilvl + 1; i < 9; i++) c[i] = undefined
      if (lvl.fmt === 'none') return { text: '', lvl }
      if (lvl.fmt === 'bullet') return { text: bulletChar(lvl.text), lvl }
      const text = lvl.text.replace(/%(\d)/g, (_, d) => {
        const i = Number(d) - 1
        const v = c[i] ?? startOf(i)
        return fmtNum(v, abs.lvls[i]?.fmt || 'decimal')
      })
      return { text, lvl }
    },
  }
}

function bulletChar(s) {
  const c = s.codePointAt(0) || 0x2022
  if (c >= 0xf000) return { 0xf0b7: '•', 0xf0a7: '▪', 0xf0d8: '➢', 0xf076: '❖', 0xf0fc: '✓', 0xf06e: '■', 0xf071: '❑', 0xf0a8: '◆' }[c] || '•'
  if (s === '·') return '•'
  return s || '•'
}

function fmtNum(n, fmt) {
  switch (fmt) {
    case 'lowerLetter':
    case 'upperLetter': {
      let s = ''
      for (let v = n; v > 0; v = Math.floor((v - 1) / 26)) s = String.fromCharCode(97 + ((v - 1) % 26)) + s
      return fmt === 'upperLetter' ? s.toUpperCase() : s
    }
    case 'russianLower':
    case 'russianUpper': {
      const abc = 'абвгдежзиклмнопрстуфхцчшщэюя'
      const s = abc[(n - 1) % abc.length] || String(n)
      return fmt === 'russianUpper' ? s.toUpperCase() : s
    }
    case 'lowerRoman':
    case 'upperRoman': {
      const r = roman(n)
      return fmt === 'lowerRoman' ? r.toLowerCase() : r
    }
    case 'decimalZero':
      return String(n).padStart(2, '0')
    default:
      return String(n)
  }
}
function roman(n) {
  const map = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]
  let s = ''
  for (const [v, r] of map) for (; n >= v; n -= v) s += r
  return s
}

/* ───────────── rendering ───────────── */

const h = (tag, cls) => {
  const el = document.createElement(tag)
  if (cls) el.className = cls
  return el
}

function runCss(el, o) {
  const s = el.style
  if (o.b) s.fontWeight = '700'
  if (o.i) s.fontStyle = 'italic'
  const deco = [o.u && 'underline', (o.strike || o.dstrike) && 'line-through'].filter(Boolean)
  if (deco.length) s.textDecoration = deco.join(' ')
  const small = o.va === 'superscript' || o.va === 'subscript'
  if (o.sz) s.fontSize = `${small ? o.sz * 0.66 : o.sz}pt`
  if (o.va === 'superscript') s.verticalAlign = 'super'
  if (o.va === 'subscript') s.verticalAlign = 'sub'
  if (small) s.lineHeight = '0' // like Word: a raised digit doesn't push its line down
  if (o.color) s.color = o.color
  if (o.font) s.fontFamily = `"${o.font}"`
  if (o.hl || o.shd) s.backgroundColor = o.hl || o.shd
  if (o.caps) s.textTransform = 'uppercase'
  if (o.smallCaps) s.fontVariant = 'small-caps'
  if (o.spacing) s.letterSpacing = `${o.spacing}px`
}

/**
 * Renders the model into a page element. Paragraph hosts carry __p (the <w:p>) and __part; text spans carry __t;
 * atoms (tabs, breaks, pictures…) carry __x (the XML node removed when the atom is deleted).
 */
export function renderDocx(model, labels) {
  const styles = model.__styles || (model.__styles = makeStyles(model))
  const numbering = model.__numbering !== undefined ? model.__numbering : (model.__numbering = makeNumbering(model.numbering))
  numbering?.reset()
  const urls = model.__urls || (model.__urls = new Map())
  const isHidden = hiddenTest(model)
  const notes = { footnote: new Map(), endnote: new Map() }

  const body = model.parts[model.main].dom.getElementsByTagNameNS(W_NS, 'body')[0]
  const sects = Array.from(body.getElementsByTagNameNS(W_NS, 'sectPr'))
  const sect = elems(body).filter((c) => isW(c, 'sectPr')).pop() || sects[sects.length - 1] || null
  const pgSz = wChild(sect, 'pgSz')
  const pgMar = wChild(sect, 'pgMar')
  const page = h('div', 'dxe-page')
  page.style.width = `${tw(wAttr(pgSz, 'w')) || 794}px`
  page.style.minHeight = `${tw(wAttr(pgSz, 'h')) || 1123}px`
  const mar = (k, d) => Math.max(0, tw(wAttr(pgMar, k)) ?? d)
  page.style.padding = `${mar('top', 96)}px ${mar('right', 96)}px ${mar('bottom', 96)}px ${mar('left', 96)}px`

  const ctx = { part: model.main, styles, numbering, urls, isHidden, notes, model, labels, noteNo: 0 }

  // headers / footers of every section, default ones first, each part once
  const hf = (kind) => {
    const ids = []
    for (const s of sects) {
      const refs = elems(s).filter((c) => isW(c, `${kind}Reference`))
      refs.sort((a, b) => (wAttr(a, 'type') === 'default' ? -1 : 0) - (wAttr(b, 'type') === 'default' ? -1 : 0))
      for (const r of refs) ids.push(r.getAttributeNS(R_NS, 'id'))
    }
    const list = kind === 'header' ? model.headers : model.footers
    const parts = [...new Set(ids.map((id) => list.find((x) => x.id === id)?.part).filter(Boolean))]
    return parts.filter((p) => model.parts[p] && hasText(model.parts[p].dom))
  }
  const zone = (kind, parts) => {
    if (!parts.length) return null
    const z = h('div', `dxe-hf dxe-${kind}`)
    z.dataset.label = labels[kind]
    for (const part of parts) {
      const root = model.parts[part].dom.documentElement
      renderBlocks(root, z, { ...ctx, part })
    }
    return z
  }

  const head = zone('header', hf('header'))
  if (head) page.appendChild(head)
  const main = h('div', 'dxe-body')
  renderBlocks(body, main, ctx)
  page.appendChild(main)

  for (const kind of ['footnote', 'endnote']) {
    const partName = model[`${kind}s`]
    if (!partName || !notes[kind].size || !model.parts[partName]) continue
    const z = h('div', 'dxe-notes')
    z.dataset.label = labels[`${kind}s`]
    const all = Array.from(model.parts[partName].dom.getElementsByTagNameNS(W_NS, kind))
    for (const [id, no] of notes[kind]) {
      const note = all.find((n) => wAttr(n, 'id') === id)
      if (note) renderBlocks(note, z, { ...ctx, part: partName, noteNo: no })
    }
    page.appendChild(z)
  }
  const foot = zone('footer', hf('footer'))
  if (foot) page.appendChild(foot)
  return page
}

const hasText = (dom) => Array.from(dom.getElementsByTagNameNS(W_NS, 't')).some((t) => t.textContent.trim())

/** Hidden runs (<w:vanish/> directly or from their character style) are left out of the view and the edits. */
export function hiddenTest(model) {
  if (model.__hidden) return model.__hidden
  const styles = model.__styles || (model.__styles = makeStyles(model))
  const cache = new Map()
  model.__hidden = (r) => {
    const rPr = wChild(r, 'rPr')
    const v = wChild(rPr, 'vanish')
    if (v) return onOff(v)
    const rs = wAttr(wChild(rPr, 'rStyle'))
    if (!rs) return false
    if (!cache.has(rs)) cache.set(rs, !!styles.run(null, rPr).vanish)
    return cache.get(rs)
  }
  return model.__hidden
}

export const nextStyleFn = (model) => (id) => (model.__styles || (model.__styles = makeStyles(model))).next(id)

function renderBlocks(container, parentEl, ctx) {
  let prev = null
  for (const c of elems(container)) {
    if (isW(c, 'p')) {
      const el = renderPara(c, ctx)
      if (prev && prev.__pp?.contextual && el.__pp.contextual && prev.__pp.styleId === el.__pp.styleId) {
        prev.style.marginBottom = '0px'
        el.style.marginTop = '0px'
      }
      if (el.__pp.pageBreak) parentEl.appendChild(h('div', 'dxe-pb'))
      parentEl.appendChild(el)
      if (wChild(wChild(c, 'pPr'), 'sectPr')) parentEl.appendChild(h('div', 'dxe-sect'))
      prev = el
    } else if (isW(c, 'tbl')) {
      parentEl.appendChild(renderTable(c, ctx))
      prev = null
    } else if (isW(c, 'sdt')) renderBlocks(wChild(c, 'sdtContent'), parentEl, ctx)
    else if (isW(c, 'customXml')) renderBlocks(c, parentEl, ctx)
  }
}

function renderPara(p, ctx) {
  const { styles, numbering } = ctx
  const pPr = wChild(p, 'pPr')
  const pp = styles.para(pPr, numbering)
  const el = h('div', 'dxe-p')
  el.contentEditable = 'true'
  el.spellcheck = false
  el.__p = p
  el.__part = ctx.part
  el.__pp = pp
  const s = el.style
  const jc = { both: 'justify', distribute: 'justify', center: 'center', right: 'right', end: 'right', left: 'left', start: 'left' }[pp.jc]
  if (jc) s.textAlign = jc
  if (pp.indL) s.marginLeft = `${pp.indL}px`
  if (pp.indR) s.marginRight = `${pp.indR}px`
  if (pp.first) s.textIndent = `${pp.first}px`
  s.marginTop = `${pp.before || 0}px`
  s.marginBottom = `${pp.after || 0}px`
  if (pp.shd && pp.shd !== 'auto') s.backgroundColor = `#${pp.shd}`
  for (const side of ['top', 'bottom', 'left', 'right']) {
    const b = pp[`bdr_${side}`]
    if (b && b !== 'none') {
      s[`border${side[0].toUpperCase()}${side.slice(1)}`] = b
      s[`padding${side[0].toUpperCase()}${side.slice(1)}`] = '1px'
    }
  }
  // the paragraph mark's font sets the empty line's height and the default for typed text
  const mark = styles.run(pp.styleId, wChild(pPr, 'rPr'))
  runCss(el, { sz: mark.sz || 10, font: mark.font, color: mark.color })
  const size = mark.sz || 10
  if (pp.lineRule === 'exact' || pp.lineRule === 'atLeast') s.lineHeight = `${Math.max(tw(pp.line) || 0, pp.lineRule === 'atLeast' ? size * 1.15 * (4 / 3) : 0)}px`
  else s.lineHeight = String(((pp.line || 240) / 240) * 1.15)
  s.minHeight = `${size * 1.15 * (4 / 3)}px`

  // list marker
  if (pp.numId != null && pp.numId !== '0' && numbering) {
    const m = numbering.next(pp.numId, pp.ilvl ?? 0)
    if (m && m.text) {
      const mk = h('span', 'dxe-num')
      mk.contentEditable = 'false'
      mk.textContent = m.text
      const mo = styles.run(pp.styleId, m.lvl.rPr)
      runCss(mk, { ...mo, font: /symbol|wingdings/i.test(mo.font || '') ? undefined : mo.font, u: false })
      const hang = pp.first < 0 ? -pp.first : 0
      if (m.lvl.suff !== 'nothing') mk.style.minWidth = `${hang || 24}px`
      if (m.lvl.suff === 'space') mk.style.paddingRight = '0.3em'
      el.appendChild(mk)
    }
  }

  const items = inlineItems(p, ctx.isHidden)
  el.__items = items
  for (const it of items) el.appendChild(renderItem(it, pp, ctx))
  return el
}

function renderItem(it, pp, ctx) {
  const o = it.run ? ctx.styles.run(pp.styleId, wChild(it.run, 'rPr')) : {}
  if (it.kind === 't') {
    const span = h('span', 'dxe-t')
    span.__t = it.node
    runCss(span, o)
    span.textContent = it.node.textContent
    return span
  }
  let el
  switch (it.kind) {
    case 'tab':
      el = h('span', 'dxe-tab')
      el.textContent = ' '
      break
    case 'br':
      el = h('span', 'dxe-br')
      break
    case 'page':
      el = h('span', 'dxe-pbr')
      break
    case 'hyph':
      el = h('span')
      el.textContent = '‑'
      break
    case 'sym': {
      el = h('span')
      const code = parseInt(wAttr(it.el, 'char') || '0', 16)
      const font = wAttr(it.el, 'font') || ''
      el.textContent = /symbol|wingdings/i.test(font) ? bulletChar(String.fromCodePoint(code >= 0xf000 ? code : 0xf000 + code)) : String.fromCodePoint(code >= 0xf000 ? code - 0xf000 : code)
      break
    }
    case 'math':
      el = h('span', 'dxe-math')
      el.textContent = it.node.textContent
      break
    case 'noteRef':
    case 'noteMark': {
      el = h('sup', 'dxe-note')
      const kind = /^endnote/.test(it.el.localName) ? 'endnote' : 'footnote'
      if (it.kind === 'noteRef') {
        const id = wAttr(it.el, 'id')
        const map = ctx.notes[kind]
        if (!map.has(id)) map.set(id, map.size + 1)
        el.textContent = kind === 'endnote' ? roman(map.get(id)).toLowerCase() : String(map.get(id))
      } else el.textContent = kind === 'endnote' ? roman(ctx.noteNo).toLowerCase() : String(ctx.noteNo || '')
      break
    }
    case 'img': {
      el = h('span', 'dxe-img')
      const pic = pictureOf(ctx.model, ctx.part, it.el)
      if (pic.bytes) {
        let url = ctx.urls.get(pic.name)
        if (!url) {
          const ext = (pic.name.split('.').pop() || '').toLowerCase()
          const type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', webp: 'image/webp' }[ext] || ''
          url = URL.createObjectURL(new Blob([pic.bytes], type ? { type } : undefined))
          ctx.urls.set(pic.name, url)
        }
        const img = h('img')
        img.src = url
        img.alt = ''
        img.draggable = false
        if (pic.w) img.style.width = `${pic.w}px`
        if (pic.h) img.style.height = `${pic.h}px`
        el.appendChild(img)
      } else el.classList.add('dxe-shape')
      break
    }
    case 'box': {
      el = h('span', 'dxe-box')
      const pic = pictureOf(ctx.model, ctx.part, it.el)
      if (pic.w) el.style.width = `${pic.w}px`
      renderBlocks(it.content, el, ctx)
      break
    }
    default:
      el = h('span')
  }
  el.contentEditable = 'false'
  el.__x = it.node
  if (it.kind !== 'box' && it.kind !== 'img') runCss(el, { sz: o.sz, font: it.kind === 'sym' ? undefined : o.font, color: o.color })
  return el
}

function renderTable(tbl, ctx) {
  const wrap = h('div', 'dxe-tblwrap')
  const table = h('table', 'dxe-tbl')
  const tblPr = wChild(tbl, 'tblPr')
  const B = ctx.styles.tableBorders(tblPr)
  const jc = wAttr(wChild(tblPr, 'jc'))
  if (jc === 'center') table.style.margin = '0 auto'
  else if (jc === 'right' || jc === 'end') table.style.marginLeft = 'auto'
  const ind = tw(wAttr(wChild(tblPr, 'tblInd'), 'w'))
  if (ind && jc !== 'center') table.style.marginLeft = `${ind}px`
  const grid = elems(wChild(tbl, 'tblGrid')).filter((c) => isW(c, 'gridCol')).map((g) => tw(wAttr(g, 'w')) || 0)
  if (grid.length) {
    const cg = h('colgroup')
    for (const w of grid) {
      const col = h('col')
      if (w) col.style.width = `${w}px`
      cg.appendChild(col)
    }
    table.appendChild(cg)
    const total = grid.reduce((a, b) => a + b, 0)
    if (total) table.style.width = `${total}px`
  }
  const rows = []
  const collect = (n) => {
    for (const c of elems(n)) {
      if (isW(c, 'tr')) rows.push(c)
      else if (isW(c, 'sdt')) collect(wChild(c, 'sdtContent'))
      else if (isW(c, 'customXml')) collect(c)
    }
  }
  collect(tbl)
  // cells with their grid column, so vertical merges can find the cells below
  const cellsOf = (tr) => {
    const out = []
    let col = Number(wAttr(wChild(wChild(tr, 'trPr'), 'gridBefore')) || 0)
    const walk = (n) => {
      for (const c of elems(n)) {
        if (isW(c, 'tc')) {
          const tcPr = wChild(c, 'tcPr')
          const span = Number(wAttr(wChild(tcPr, 'gridSpan')) || 1)
          const vm = wChild(tcPr, 'vMerge')
          out.push({ tc: c, tcPr, col, span, vm: vm ? wAttr(vm) || 'continue' : null })
          col += span
        } else if (isW(c, 'sdt')) walk(wChild(c, 'sdtContent'))
        else if (isW(c, 'customXml')) walk(c)
      }
    }
    walk(tr)
    return out
  }
  const all = rows.map(cellsOf)
  const lastCol = grid.length || Math.max(1, ...all.map((r) => r.reduce((a, c) => a + c.span, 0)))
  all.forEach((cells, ri) => {
    const tr = h('tr')
    const trH = wChild(wChild(rows[ri], 'trPr'), 'trHeight')
    if (trH) tr.style.height = `${tw(wAttr(trH)) || 0}px`
    for (const cell of cells) {
      if (cell.vm === 'continue') continue
      const td = h('td')
      if (cell.span > 1) td.colSpan = cell.span
      if (cell.vm === 'restart') {
        let n = 1
        for (let r = ri + 1; r < all.length; r++) {
          const below = all[r].find((c) => c.col === cell.col)
          if (below?.vm === 'continue') n++
          else break
        }
        if (n > 1) td.rowSpan = n
      }
      const tcPr = cell.tcPr
      const fill = wAttr(wChild(tcPr, 'shd'), 'fill')
      if (fill && fill !== 'auto') td.style.backgroundColor = `#${fill}`
      const va = wAttr(wChild(tcPr, 'vAlign'))
      td.style.verticalAlign = va === 'center' ? 'middle' : va === 'bottom' ? 'bottom' : 'top'
      const lastRow = ri + (td.rowSpan || 1) - 1 >= all.length - 1
      const side = {
        top: ri === 0 ? B.top : B.insideH,
        bottom: lastRow ? B.bottom : B.insideH,
        left: cell.col === 0 ? B.left : B.insideV,
        right: cell.col + cell.span >= lastCol ? B.right : B.insideV,
      }
      const own = wChild(tcPr, 'tcBorders')
      if (own) for (const c of elems(own)) {
        const k = c.localName === 'start' ? 'left' : c.localName === 'end' ? 'right' : c.localName
        if (k in side) side[k] = borderCss(c)
      }
      for (const [k, v] of Object.entries(side)) {
        const prop = `border${k[0].toUpperCase()}${k.slice(1)}`
        if (v && v !== 'none') td.style[prop] = v
        else td.classList.add(`dxe-nb-${k}`)
      }
      renderBlocks(cell.tc, td, ctx)
      tr.appendChild(td)
    }
    table.appendChild(tr)
  })
  wrap.appendChild(table)
  return wrap
}

/* ───────────── reading the edits back ───────────── */

/**
 * What the user changed in one paragraph host: each shown <w:t>'s new text, deleted atoms, and text typed outside
 * every span. Such text joins the span right before it, or the span right after it; next to a picture or tab with
 * no span around, it becomes a new run there (`inserts`), so it stays exactly where it was typed.
 */
export function readParagraph(el) {
  const texts = new Map()
  for (const it of el.__items || []) if (it.kind === 't') texts.set(it.node, '')
  const present = new Set()
  const inserts = []
  let owner = null
  let pend = ''
  let lastAtom = null
  let loose = false // text outside its span: the view should be drawn again to show it in the run's format
  const walk = (node, inside) => {
    for (const c of Array.from(node.childNodes)) {
      if (c.nodeType === 3) {
        const text = c.data.replace(/\u200b/g, '')
        if (!text) continue
        const t = inside || owner
        if (t) texts.set(t, texts.get(t) + text)
        else pend += text
        if (!inside) loose = true
      } else if (c.nodeType === 1) {
        if (c.__p && c !== el) continue
        if (c.classList?.contains('dxe-num')) continue
        if (c.__x) {
          present.add(c.__x)
          if (pend) inserts.push({ text: pend, before: c.__x })
          pend = ''
          owner = null
          lastAtom = c.__x
          continue
        }
        if (c.__t) {
          if (pend) {
            texts.set(c.__t, pend + texts.get(c.__t))
            loose = true
          }
          pend = ''
          owner = c.__t
          walk(c, c.__t)
        } else walk(c, inside)
      }
    }
  }
  walk(el, null)
  if (pend) inserts.push({ text: pend, after: lastAtom })
  const removed = (el.__items || []).filter((it) => it.kind !== 't' && !present.has(it.node)).map((it) => it.node)
  return { texts, removed, inserts, loose }
}

/* ───────────── caret as a text offset (atoms count 1) ───────────── */

function units(el) {
  const out = []
  const walk = (node) => {
    for (const c of Array.from(node.childNodes)) {
      if (c.nodeType === 3) out.push(c)
      else if (c.nodeType === 1) {
        if (c.__p && c !== el) continue
        if (c.classList?.contains('dxe-num')) continue
        if (c.__x) out.push(c)
        else walk(c)
      }
    }
  }
  walk(el)
  return out
}

export function caretOffset(el) {
  const sel = document.getSelection()
  if (!sel?.rangeCount || !el.contains(sel.focusNode)) return -1
  const pre = document.createRange()
  pre.setStart(el, 0)
  pre.setEnd(sel.focusNode, sel.focusOffset)
  let acc = 0
  for (const u of units(el)) {
    if (u.nodeType === 3) {
      if (u === sel.focusNode) return acc + sel.focusOffset
      if (pre.comparePoint(u, u.length) === 0 && pre.intersectsNode(u)) acc += u.length
    } else if (pre.comparePoint(u.parentNode, Array.prototype.indexOf.call(u.parentNode.childNodes, u) + 1) === 0) acc += 1
  }
  return acc
}

export const textLength = (el) => units(el).reduce((s, u) => s + (u.nodeType === 3 ? u.length : 1), 0)

export function setCaret(el, offset) {
  const sel = document.getSelection()
  const range = document.createRange()
  let left = Math.max(0, offset)
  let placed = false
  let lastText = null
  for (const u of units(el)) {
    if (u.nodeType === 3) {
      lastText = u
      if (left <= u.length) {
        range.setStart(u, left)
        placed = true
        break
      }
      left -= u.length
    } else {
      if (left === 0) {
        range.setStartBefore(u)
        placed = true
        break
      }
      left -= 1
    }
  }
  if (!placed) {
    if (lastText) range.setStart(lastText, lastText.length)
    else {
      // an empty paragraph: put the caret inside its first span, so typing takes that run's formatting
      const span = el.querySelector('.dxe-t')
      range.setStart(span || el, span ? span.childNodes.length : el.childNodes.length)
    }
  }
  range.collapse(true)
  el.focus({ preventScroll: true })
  sel.removeAllRanges()
  sel.addRange(range)
}
