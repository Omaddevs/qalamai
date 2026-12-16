// Documents (referat, kurs işi …) written by the AI into the structure the app builds itself.
// prepareDoc marks every piece still to be written — the grey "✎" hints, empty table cells, a sample
// list that follows a hint — and describes it for the AI; fillPiece puts the AI's text in its place.
// The title page and the table of contents are never touched.

const HEAD = /^H[1-3]$/
const SKIP = '.titul, .toc'
const text = (el) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()
const hintText = (el) => text(el).replace(/^✎\s*/, '')
const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const parse = (html) => new DOMParser().parseFromString(`<div id="qai">${html}</div>`, 'text/html').getElementById('qai')

/** A list right after a hint that holds sample items (not hints of its own). */
const sampleList = (el) => {
  const next = el.nextElementSibling
  return next && /^(OL|UL)$/.test(next.tagName) && !next.querySelector('.hint') ? next : null
}

/** The column heading over a table cell, if the table has one. */
function columnOf(td) {
  const table = td.closest('table')
  const idx = [...td.parentElement.children].indexOf(td)
  const head = table?.querySelector('thead tr')
  return text(head?.children[idx]) || ''
}

/**
 * Marks what the AI should write. Returns the marked pages and the task list for /ai/fill.
 * @param {string[]} pages
 */
export function prepareDoc(pages) {
  const tasks = []
  let heading = ''
  const add = (el, page, task) => {
    const id = tasks.length
    el.setAttribute('data-ai', String(id))
    tasks.push({ id, page, h: heading.slice(0, 200), ...task })
  }
  const marked = pages.map((html, page) => {
    const root = parse(html)
    for (const el of root.querySelectorAll('*')) {
      if (el.closest(SKIP)) continue
      if (HEAD.test(el.tagName)) {
        heading = text(el)
        continue
      }
      // a hint that names its piece: a list, a whole section of blocks, or multiple-choice tests
      if (el.matches('p.hint[data-k]')) {
        const k = el.getAttribute('data-k')
        const w = Number(el.getAttribute('data-w')) || 0
        const n = Number(el.getAttribute('data-n')) || 0
        if (k === 'p' || k === 'list' || k === 'blocks' || k === 'tests') {
          // ex: the "Example" word of a section, kept for its continuation (browser only, not sent)
          const ex = el.getAttribute('data-ex')
          add(el, page, { t: k, hint: hintText(el).slice(0, 600), ...(w ? { w: Math.min(400, Math.round(w)) } : {}), ...(n ? { n: Math.min(40, n) } : {}), ...(ex ? { ex } : {}) })
          continue
        }
      }
      if (el.matches('p.hint')) {
        const list = sampleList(el)
        if (list) {
          list.setAttribute('data-ai-list', String(tasks.length))
          add(el, page, { t: 'list', hint: hintText(el).slice(0, 600), items: [...list.children].map(text).filter(Boolean).slice(0, 12).map((x) => x.slice(0, 300)) })
        } else add(el, page, { t: 'p', hint: hintText(el).slice(0, 600) })
        continue
      }
      if (el.matches('span.hint') && !el.closest('p.hint')) {
        const td = el.closest('td')
        if (td) {
          add(el, page, { t: 'cell', row: text(td.parentElement.firstElementChild).slice(0, 160), col: columnOf(td).slice(0, 120), hint: hintText(el) === '…' ? '' : hintText(el).slice(0, 600) })
        } else {
          const lead = text(el.parentElement?.querySelector(':scope > b'))
          add(el, page, { t: 'inline', hint: hintText(el).slice(0, 600), ...(lead ? { lead: lead.slice(0, 120) } : {}) })
        }
        continue
      }
      // a lesson plan's activity cells hold sample sentences: rewritten for this lesson
      if (el.tagName === 'TD' && el.closest('table.plan tbody') && text(el) && !el.querySelector('b')) {
        const idx = [...el.parentElement.children].indexOf(el)
        if (idx >= 2 && idx < el.parentElement.children.length - 1) {
          add(el, page, { t: 'cell', row: text(el.parentElement.children[1]).slice(0, 160), col: columnOf(el).slice(0, 120), hint: `rewrite for this lesson (2–3 sentences); sample: ${text(el)}`.slice(0, 600) })
          continue
        }
      }
      // an empty cell in a table body (numbers and names of business plans, lesson plans …)
      if (el.tagName === 'TD' && !text(el) && !el.children.length && el.closest('tbody')) {
        add(el, page, { t: 'cell', row: text(el.parentElement.firstElementChild).slice(0, 160), col: columnOf(el).slice(0, 120) })
      }
    }
    return root.innerHTML
  })
  return { pages: marked, tasks }
}

/** Escaped text where **term** becomes bold (the AI marks key terms that way in sections and lists). */
const rich = (s = '') => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')

/**
 * A section written as blocks → HTML:
 *   { H } a section heading in capitals · { h } sub-heading · { b } a bold lead line ("Procedure:") ·
 *   { p } paragraph · { list } dash list · { ol } numbered list · { table: { title, head, rows } } · { f } formula ·
 *   { where } what a formula's letters mean · { ex } a worked example (led by `exLabel`, e.g. "Misol.")
 */
export function blocksHtml(blocks, exLabel = '') {
  return blocks
    .map((b) => {
      if (b.H) return `<h2 class="sec">${esc(b.H)}</h2>`
      if (b.h) return `<h2>${esc(b.h)}</h2>`
      if (b.b) return `<p class="lead"><b>${esc(b.b)}</b></p>`
      if (b.p) return `<p>${rich(b.p)}</p>`
      if (b.list) return `<ul class="dash">${b.list.map((x) => `<li>${rich(x)}</li>`).join('')}</ul>`
      if (b.ol) return `<ol>${b.ol.map((x) => `<li>${rich(x)}</li>`).join('')}</ol>`
      if (b.f) return `<p class="formula">${esc(b.f)}</p>`
      if (b.where) return `<p class="where">${rich(b.where)}</p>`
      if (b.ex) return `<p>${exLabel ? `<b>${esc(exLabel)}</b> ` : ''}${rich(b.ex)}</p>`
      if (b.table) {
        const { title = '', head = [], rows = [] } = b.table
        const cols = Math.max(head.length, ...rows.map((r) => r.length), 1)
        const pad = (r) => [...r, ...Array(Math.max(0, cols - r.length)).fill('')]
        return (
          (title ? `<p class="tcap">${rich(title)}</p>` : '') +
          `<table class="grid">${head.length ? `<thead><tr>${pad(head).map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>` : ''}<tbody>${rows
            .map((r) => `<tr>${pad(r).map((c) => `<td>${rich(c)}</td>`).join('')}</tr>`)
            .join('')}</tbody></table>`
        )
      }
      return ''
    })
    .join('')
}

const LETTERS = 'ABCDEFGH'

/** Multiple-choice tests [{ q, a: [options], k: index of the right one }] → numbered list + answer key. */
export function testsHtml(tests, ansLabel = '') {
  const list = tests
    .map((x) => `<li><b>${esc(x.q)}</b><br>${x.a.map((o, i) => `${LETTERS[i]}) ${esc(String(o).replace(/[.;,\s]+$/, ''))}`).join('; ')}.</li>`)
    .join('')
  const key = tests.map((x, i) => `${i + 1} – ${LETTERS[x.k] ?? '?'}`).join('; ')
  return `<ol class="tests">${list}</ol><p class="answers"><i>${ansLabel ? `${esc(ansLabel)} ` : ''}${key}.</i></p>`
}

/** The mark left after a written piece: continuations of that piece go in before it. */
const endMark = (id) => `<!--ai-end:${id}-->`

/** Puts one AI piece ({ id, p | items | text | blocks | tests }) into the marked pages; returns the new pages array. */
export function fillPiece(pages, task, piece) {
  const root = parse(pages[task.page])
  const el = root.querySelector(`[data-ai="${task.id}"]`)
  if (!el) return pages
  if (piece.blocks) {
    el.outerHTML = blocksHtml(piece.blocks, el.getAttribute('data-ex') || '') + endMark(task.id)
  } else if (piece.tests) {
    el.outerHTML = testsHtml(piece.tests, el.getAttribute('data-ans') || '')
  } else if (piece.items) {
    const list = root.querySelector(`[data-ai-list="${task.id}"]`)
    const tag = el.hasAttribute('data-ol') ? 'ol' : 'ul'
    if (list) {
      list.innerHTML = piece.items.map((x) => `<li>${rich(x)}</li>`).join('')
      list.removeAttribute('data-ai-list')
      el.remove()
    } else el.outerHTML = `<${tag}>${piece.items.map((x) => `<li>${rich(x)}</li>`).join('')}</${tag}>`
  } else if (piece.p) {
    // a long section's inner paragraphs (not its first two, not its last) may go if the whole
    // document came out longer than chosen and there is no continuation text to take (docLength.js)
    const n = piece.p.length
    el.outerHTML = piece.p.map((x, i) => `<p${n >= 5 && i >= 2 && i < n - 1 ? ' data-tail="1"' : ''}>${esc(x)}</p>`).join('') + endMark(task.id)
  } else if (piece.text != null) {
    if (el.tagName === 'TD') el.textContent = piece.text
    else el.replaceWith(root.ownerDocument.createTextNode(piece.text))
  }
  const next = [...pages]
  next[task.page] = root.innerHTML
  return next
}

/**
 * Adds a continuation of a written piece ({ id, p | blocks }) right after what it already holds, so a
 * section that came out short reaches its length. Returns the new pages array.
 */
export function appendPiece(pages, task, piece) {
  const html = pages[task.page]
  const mark = endMark(task.id)
  if (!html?.includes(mark) || !(piece.blocks?.length || piece.p?.length)) return pages
  const html0 = piece.blocks ? blocksHtml(piece.blocks, task.ex || '') : (piece.p ?? []).map((x) => `<p>${esc(x)}</p>`).join('')
  // continuation text is marked: a document that came out longer than chosen loses it first (docLength.js)
  const box = parse(html0)
  for (const el of box.children) el.setAttribute('data-more', '1')
  const add = box.innerHTML
  const next = [...pages]
  // a function, not a string: «$&», «$'» or «$$» in the AI's text must stay text
  next[task.page] = html.replace(mark, () => add + mark)
  return next
}

/** The finished pages: marks removed (pieces the AI didn't write keep their grey hint). */
export const cleanPages = (pages) => pages.map((html) => html.replace(/\sdata-(?:ai(?:-list)?="\d+"|more="1"|tail="1")/g, '').replace(/<!--ai-end:\d+-->/g, ''))

/** The headings of the document, for the progress screen. */
export const docHeadings = (pages) =>
  pages.flatMap((html) => [...html.matchAll(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/g)].map((m) => m[1].replace(/<[^>]+>/g, '').trim())).filter(Boolean)

/** Words on one A4 page (Times New Roman 14, 1.5 spacing) — the same measure the AI's budget uses. */
const WORDS_PAGE = 260
const words = (s) => (s.match(/[\p{L}\p{N}]+/gu) ?? []).length
const key = (s) => s.replace(/\s+/g, ' ').trim().toLocaleLowerCase()

/**
 * The contents' page numbers counted from the text that was really written: each page of the
 * structure starts a new sheet, and a heading is on the sheet its preceding words reach. The numbers
 * the structure was built with are only a plan; the AI's text moves them. `measured` (heading key →
 * sheet, from src/lib/pageCount.js) gives Word's own sheets instead. Returns the new pages array.
 */
export function numberToc(pages, measured = null) {
  if (!pages.some((html) => html.includes('class="toc"'))) return pages
  // the sheets Word lays the text on (src/lib/pageCount.js), when the browser could lay it out
  const at = measured ?? new Map()
  let sheet = 1
  for (const html of measured ? [] : pages) {
    const root = parse(html)
    let n = 0
    for (const el of root.children) {
      if (/^H[1-3]$/.test(el.tagName)) {
        const k = key(text(el))
        if (k && !at.has(k)) at.set(k, sheet + Math.floor(n / WORDS_PAGE))
        n += 15 // a heading takes about two lines
      } else n += Math.max(words(text(el)), el.tagName === 'TABLE' ? el.querySelectorAll('tr').length * 8 : 0)
    }
    sheet += Math.max(1, Math.ceil(n / WORDS_PAGE))
  }
  return pages.map((html) => {
    if (!html.includes('class="toc"')) return html
    const root = parse(html)
    for (const tr of root.querySelectorAll('table.toc tr')) {
      const pg = tr.querySelector('td.pg')
      const page = at.get(key(text(tr.firstElementChild)))
      if (pg && page) pg.textContent = String(page)
    }
    return root.innerHTML
  })
}
