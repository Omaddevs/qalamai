// A written document holds exactly the pages the user chose, counted as Word counts them
// (src/lib/pageCount.js). While the AI writes, the server asks how many sheets the text fills
// (event 'measure'); planMore answers with the words each section still needs, aimed at the middle of
// the last sheet. A document that came out longer loses continuation text from its end (trimToPages).
import { docHtml } from '../blueprints.js'
import { SHEET_PX, WORD_LINE, measureHtml } from '../lib/pageCount.js'

const LINE_PX = 18.67 * WORD_LINE
const endMark = (id) => `<!--ai-end:${id}-->`
const countWords = (s) => (String(s ?? '').match(/[\p{L}\p{N}]+/gu) ?? []).length

/** The Word sheets of the pages being written (marks and grey hints included), or null without a DOM. */
export const measurePages = (pages) => measureHtml(docHtml(pages))

/**
 * Sheets the structure fills before any prose is written (title page, contents, lists, tables,
 * references): the server takes them off the pages when it shares the words out.
 */
export function structureSheets(pages, tasks) {
  const drop = new Set(tasks.filter((x) => x.t === 'p' || x.t === 'blocks' || x.t === 'tests').map((x) => String(x.id)))
  const bare = pages.map((html) => {
    const root = parse(html)
    for (const el of root.querySelectorAll('[data-ai]')) if (drop.has(el.getAttribute('data-ai'))) el.remove()
    return root.innerHTML
  })
  return measurePages(bare)?.pages ?? null
}

/** Shares `n` whole units by weights (largest remainder). */
function share(n, weights) {
  const sum = weights.reduce((a, w) => a + w, 0) || 1
  const raw = weights.map((w) => (n * w) / sum)
  const out = raw.map(Math.floor)
  let left = n - out.reduce((a, x) => a + x, 0)
  raw
    .map((x, i) => [x - Math.floor(x), i])
    .sort((a, b) => b[0] - a[0])
    .forEach(([, i]) => {
      if (left > 0) {
        out[i]++
        left--
      }
    })
  return out
}

/**
 * How many sheets the document fills now and, when that is fewer than `target`, the words to add to
 * which written sections: each part (between page breaks) gets its share of the missing sheets by its
 * sections' weights, filling its last sheet and ending halfway down the new last one.
 * @param {string[]} pages the structure pages with the AI's text so far
 * @param {{ id: number, page: number, t: string, w?: number }[]} tasks
 * @returns {{ pages: number, add: { id: number, words: number }[] } | null}
 */
export function planMore(pages, tasks, target, m = measurePages(pages)) {
  if (!m) return null
  const missing = target - m.pages
  if (missing <= 0) return { pages: m.pages, add: [] }
  const written = tasks.filter((x) => (x.t === 'p' || x.t === 'blocks') && pages[x.page]?.includes(endMark(x.id)))
  // the big sections (a page or more of the plan) carry the length; the short ones keep their size
  const big = written.filter((x) => (x.w ?? 0) >= 4)
  const use = big.length ? big : written
  if (!use.length) return { pages: m.pages, add: [] }
  const parts = [...new Set(use.map((x) => x.page))].map((page) => ({ page, tasks: use.filter((x) => x.page === page) }))
  const weight = (x) => x.w || 4
  const sheets = share(missing, parts.map((p) => p.tasks.reduce((a, x) => a + weight(x), 0)))
  const perPx = (m.wordsPerLine || 9) / LINE_PX
  const add = []
  parts.forEach((part, i) => {
    if (!sheets[i]) return
    const used = m.segs[part.page]?.used ?? SHEET_PX / 2
    const px = SHEET_PX - used + (sheets[i] - 0.5) * SHEET_PX
    const words = Math.round(px * perPx)
    const split = share(words, part.tasks.map(weight))
    part.tasks.forEach((x, j) => {
      if (split[j] >= 40) add.push({ id: x.id, words: split[j] })
    })
    // too little for one section each: all of it to the biggest
    if (!add.some((a) => part.tasks.some((x) => x.id === a.id)) && words >= 40) {
      const top = part.tasks.reduce((a, x) => (weight(x) > weight(a) ? x : a))
      add.push({ id: top.id, words })
    }
  })
  return { pages: m.pages, add }
}

const parse = (html) => new DOMParser().parseFromString(`<div id="qai">${html}</div>`, 'text/html').getElementById('qai')
// a heading, caption or bold lead left last in a section with nothing after it goes too
const leadOnly = (el) => /^H[1-6]$/.test(el.tagName) || el.classList.contains('tcap') || el.classList.contains('lead')

/**
 * Takes continuation text (data-more) off the end of the parts whose last sheet is least full, until
 * the document fills `target` sheets; then, if still longer, inner paragraphs of long sections
 * (data-tail) — never a section's opening or closing paragraph.
 */
export function trimToPages(pages, target) {
  let cur = pages
  for (let round = 0; round < 40; round++) {
    const m = measurePages(cur)
    if (!m || m.pages <= target) return cur
    // continuation text first; without it, the inner paragraphs of long sections
    const attr = cur.some((html) => html.includes('data-more')) ? 'data-more' : 'data-tail'
    const order = cur
      .map((html, page) => ({ page, used: m.segs[page]?.used ?? SHEET_PX, has: html.includes(attr) }))
      .filter((x) => x.has)
      .sort((a, b) => a.used - b.used)
    if (!order.length) return cur
    const { page, used } = order[0]
    // about the words on that last sheet (and on whole sheets beyond the first one too many), so it
    // empties; another round follows if it does not
    const wpl = m.wordsPerLine || 9
    const want = Math.max(10, Math.ceil(used / LINE_PX) * wpl + Math.floor(((m.pages - target - 1) * SHEET_PX * 0.9) / LINE_PX) * wpl)
    const root = parse(cur[page])
    const more = [...root.querySelectorAll(`[${attr}]`)]
    let gone = 0
    while (more.length && gone < want) {
      const el = more.pop()
      gone += countWords(el.textContent) || 5
      el.remove()
    }
    if (attr === 'data-more') while (more.length && leadOnly(more.at(-1))) more.pop().remove()
    const next = [...cur]
    next[page] = root.innerHTML
    cur = next
  }
  return cur
}
