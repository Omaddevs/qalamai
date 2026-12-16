// How many A4 sheets a document fills in Word: the page the .docx export (src/lib/docxExport.js)
// builds — A4, margins 2 / 1.5 / 2 / 3 cm, Times New Roman 14 pt, Word's «1.5 lines» spacing (1.5 ×
// the font's own single line, 1.15 em for Times New Roman). The document is laid out in a hidden
// frame with those metrics and cut into sheets the way Word does: a page break starts a new sheet,
// a paragraph splits between lines (never leaving a single line behind), a heading stays with the
// text after it, a table row never splits.
import { PAGE_CSS } from '../docs.js'

/** Text height of one A4 sheet at 96 dpi: 29.7 cm less 2 + 2 cm of margins. */
export const SHEET_PX = ((29.7 - 4) / 2.54) * 96
/** Text width: 21 cm less 3 + 1.5 cm. */
const WIDTH_PX = Math.round(((21 - 3 - 1.5) / 2.54) * 96)
/** Word's single line for Times New Roman is 1.15 em; «1.5 lines» is 1.5 times that. */
export const WORD_LINE = 1.15 * 1.5

// spacing as the .docx export sets it (twips → px: ÷ 15); padding, not margins: Word adds the space
// after a paragraph to the space before the next one, it does not overlap them
const WORD_CSS = `
html,body{margin:0;padding:0;background:#fff}
body{width:${WIDTH_PX}px;line-height:${WORD_LINE};font-family:'Times New Roman',Tinos,'Liberation Serif',serif}
*{margin-top:0!important;margin-bottom:0!important}
h1{font-size:21.33px;padding:0 0 8px}
h1.ql-lesson{padding:13.33px 0 8px}
h2,h3,h4,h5,h6{padding:13.33px 0 5.33px}
h2.sec,h2.ql-center{padding:13.33px 0 8px}
p.formula{padding:8px 0}
p.tcap{padding:10.67px 0 4px}
ul,ol{padding:0 0 0 47px}
ul.dash li{padding-left:0;text-indent:0}
ol.tests li{padding-bottom:5.33px}
table{table-layout:fixed;width:100%;margin-bottom:21.47px!important}
td,th{padding:0 7.2px;line-height:1.15}
table.grid td,table.grid th,table.map td,table.map th,table.info td,table.info th{font-size:16px}
table.toc td,table.codes td{line-height:${WORD_LINE}}
.titul{min-height:0}
hr,.pb{height:0;border:0;padding:0;margin:0}
img{max-width:100%}
`

const TINOS = 'https://fonts.googleapis.com/css2?family=Tinos:ital,wght@0,400;0,700;1,400;1,700&display=block'

let frame = null
let ready = null
/** The hidden frame's document (made once; scripts never run in it). */
function sheetDoc() {
  if (frame?.isConnected && frame.contentDocument?.body) return frame.contentDocument
  frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.setAttribute('sandbox', 'allow-same-origin')
  frame.tabIndex = -1
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:700px;height:200px;border:0;visibility:hidden;pointer-events:none'
  document.body.appendChild(frame)
  const d = frame.contentDocument
  d.open()
  // Tinos has Times New Roman's metrics: phones without Times New Roman (Android) count with it; where
  // Times New Roman is installed the browser never downloads it
  d.write(`<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${TINOS}"><style>${PAGE_CSS}${WORD_CSS}</style></head><body></body></html>`)
  d.close()
  return d
}

const BLOCK = /^(P|H[1-6]|UL|OL|TABLE|DIV|SECTION|BLOCKQUOTE|HR|FIGURE|PRE)$/

/**
 * The document's flow in order: what Word places one after another. The same walk over the editor's
 * own page gives the same list, so a sheet's start can be shown there too.
 * @returns {{ k: 'break' | 'sheet' | 'head' | 'text' | 'table' | 'block', el: Element }[]}
 */
export function flowItems(root) {
  const out = []
  const walk = (el) => {
    for (const c of el.children) {
      const tag = c.tagName
      if (tag === 'HR' || c.classList.contains('pb')) out.push({ k: 'break', el: c })
      else if (c.classList.contains('titul')) out.push({ k: 'sheet', el: c })
      else if (/^H[1-6]$/.test(tag) || c.classList.contains('tcap')) out.push({ k: 'head', el: c })
      else if (tag === 'UL' || tag === 'OL') for (const li of c.children) out.push({ k: 'text', el: li })
      else if (tag === 'TABLE') out.push({ k: 'table', el: c })
      else if (/^(DIV|SECTION|BLOCKQUOTE)$/.test(tag) && [...c.children].some((x) => BLOCK.test(x.tagName))) walk(c)
      else if (c.querySelector('img,table,svg')) out.push({ k: 'block', el: c })
      else out.push({ k: 'text', el: c })
    }
  }
  walk(root)
  return out
}

const countWords = (s) => (String(s ?? '').match(/[\p{L}\p{N}]+/gu) ?? []).length
export const headingKey = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLocaleLowerCase()

/**
 * Lays `root`'s flow out on sheets (root must be laid out: in the frame or the editor).
 * @returns {{ pages: number, breaks: { i: number, frac: number }[], segs: { first: number, last: number, used: number }[],
 *   headings: Map<string, number>, wordsPerLine: number }}
 *   breaks: where each sheet after the first starts (item index, share of that item's height);
 *   segs: each part between page breaks — its first and last sheet and how full its last sheet is (px).
 */
export function layoutSheets(root, H = SHEET_PX) {
  const items = flowItems(root)
  const win = root.ownerDocument.defaultView
  const box = (el) => el.getBoundingClientRect()
  let page = 1
  let used = 0
  const breaks = []
  const segs = [{ first: 1, last: 1, used: 0 }]
  const headings = new Map()
  let lines = 0
  let words = 0
  const newPage = (i, frac = 0) => {
    page++
    used = 0
    breaks.push({ i, frac })
  }
  const style = (el) => win.getComputedStyle(el)
  const lineOf = (el) => parseFloat(style(el).lineHeight) || 32.2
  /** Lines of a text item and its spacing before and after. */
  const textOf = (el) => {
    const cs = style(el)
    const pt = parseFloat(cs.paddingTop) || 0
    const pb = parseFloat(cs.paddingBottom) || 0
    const lh = lineOf(el)
    const h = box(el).height
    return { h, pt, pb, lh, n: Math.max(1, Math.round((h - pt - pb) / lh)) }
  }
  /** Height the next item needs on the same sheet as a heading (Word: keep with next). */
  const firstOf = (it) => {
    if (!it) return 0
    if (it.k === 'text') {
      const t = textOf(it.el)
      return t.pt + Math.min(2, t.n) * t.lh
    }
    if (it.k === 'table') return box(it.el.rows?.[0] ?? it.el).height + (it.el.rows?.[1] ? box(it.el.rows[1]).height : 0)
    if (it.k === 'head' || it.k === 'block') return box(it.el).height
    return 0
  }

  items.forEach((it, i) => {
    const { k, el } = it
    if (k === 'break') {
      segs[segs.length - 1].used = used
      if (used > 0) newPage(i + 1)
      segs.push({ first: page, last: page, used: 0 })
      return
    }
    if (k === 'sheet') {
      if (used > 0) newPage(i)
      used = H
    } else if (k === 'head') {
      const h = box(el).height
      if (used > 0 && used + h + firstOf(items[i + 1]) > H) newPage(i)
      used += h
      if (/^H[1-3]$/.test(el.tagName)) {
        const key = headingKey(el.textContent)
        if (key && !headings.has(key)) headings.set(key, page)
      }
    } else if (k === 'text') {
      const t = textOf(el)
      lines += t.n
      words += countWords(el.textContent)
      if (used + t.h <= H) used += t.h
      else {
        let fit = Math.floor((H - used - t.pt) / t.lh)
        // widow and orphan control: two lines at least on each side of the cut
        if (t.n - fit < 2) fit = t.n - 2
        if (fit < 2 || t.n < 4) {
          if (used > 0) newPage(i)
          fit = 0
        } else newPage(i, (t.pt + fit * t.lh) / t.h)
        let rest = t.n - fit
        const per = Math.max(1, Math.floor(H / t.lh))
        while (rest > per) {
          rest -= per
          newPage(i, Math.min(1, (t.pt + (t.n - rest) * t.lh) / t.h))
        }
        used = (fit ? 0 : t.pt) + rest * t.lh + t.pb
      }
    } else if (k === 'table') {
      const rows = [...el.rows]
      const headRows = rows.filter((r) => r.parentElement?.tagName === 'THEAD')
      const headH = headRows.reduce((a, r) => a + box(r).height, 0)
      const tableTop = box(el).top
      const tableH = box(el).height || 1
      rows.forEach((r, ri) => {
        const h = box(r).height
        if (used > 0 && used + h > H) {
          newPage(i, (box(r).top - tableTop) / tableH)
          if (!headRows.includes(r)) used += headH // Word repeats the header row
        }
        used += h
        if (used > H) used %= H
      })
      used += parseFloat(style(el).marginBottom) || 0
      if (used > H) newPage(i + 1)
    } else {
      const h = box(el).height
      if (used > 0 && used + h > H) newPage(i)
      used += h
      while (used > H) {
        used -= H
        newPage(i, 1 - used / h)
      }
    }
    segs[segs.length - 1].last = page
  })
  segs[segs.length - 1].used = used
  // a last part that holds nothing (a break at the very end) is not a sheet
  if (used === 0 && page > 1 && breaks.at(-1)?.i >= items.length) {
    page--
    breaks.pop()
  }
  return { pages: page, breaks, segs, headings, wordsPerLine: lines ? words / lines : 9 }
}

/**
 * Resolves when the frame's fonts are there (a phone without Times New Roman loads Tinos first);
 * call it once before measureHtml. Never waits more than a few seconds.
 */
export function sheetsReady() {
  if (typeof document === 'undefined') return Promise.resolve()
  if (ready && frame?.isConnected) return ready
  const d = sheetDoc()
  d.body.innerHTML = '<p>Aa <b>Bb</b> <i>Cc</i> <b><i>Dd</i></b></p>'
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  // the stylesheet itself loads first, then the faces the probe asks for
  ready = Promise.race([wait(150).then(() => d.fonts?.ready), wait(5000)])
    .catch(() => {})
    .then(() => {
      d.body.innerHTML = ''
    })
  return ready
}

/**
 * The Word sheets of a document's HTML (the editor's, pages joined by <hr class="pb">).
 * Null where there is no layout (no DOM).
 */
export function measureHtml(html) {
  if (typeof document === 'undefined') return null
  const d = sheetDoc()
  d.body.innerHTML = html
  const out = layoutSheets(d.body)
  d.body.innerHTML = ''
  return out
}
