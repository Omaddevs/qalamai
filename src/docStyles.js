// Document templates of the A4 types (referat, kurs işi, dars işlanma …): five designs of the title
// page / lesson-plan head. The body never changes — every design keeps the university standard
// (A4, Times New Roman 14, 1.5 spacing, margins 2 / 1.5 / 2 / 3 cm) — so all of them are accepted
// wherever the classic one is. A design is only classes on the existing blocks (`ds-<id>`) plus, for
// "Rasmiy", the approval / grade lines real departments print; the editor (fileeditor.css), the
// home preview (hero.css), print / Word (docs.js PAGE_CSS) and .docx (lib/docxExport.js) draw them.
//
// The design chosen for a type is remembered in this browser, so the composer builds the next
// document of that type in it; the file editor can switch a document's design later.
import { t } from './i18n/index.js'
import { BLUEPRINTS, PAGE_BREAK } from './blueprints.js'
import { docStyleCss } from './docStylesCss.js'

// the designs' CSS for the editor sheet and the preview pages, added once
if (typeof document !== 'undefined' && !document.getElementById('qai-doc-styles')) {
  const el = document.createElement('style')
  el.id = 'qai-doc-styles'
  el.textContent = docStyleCss(':is(.fe-page,.mp)')
  document.head.append(el)
}

export const DOC_STYLES = ['classic', 'frame', 'lines', 'official', 'modern'].map((id) => ({
  id,
  get label() {
    return t(`ds.${id}`)
  },
  get desc() {
    return t(`ds.${id}.d`)
  },
}))
export const DOC_STYLE_IDS = DOC_STYLES.map((s) => s.id)
export const docStyleOf = (id) => DOC_STYLES.find((s) => s.id === id) ?? DOC_STYLES[0]

/** Types written as an A4 document. */
export const isDocType = (type) => BLUEPRINTS[type]?.format === 'doc'

// title pages that get "approved for defence" (theses) or a grade line (assignments)
const THESIS = new Set(['Kurs işi', 'Diplom işi', 'Dissertatsiya']) // i18n-ignore (type ids)
const ASSIGNMENT = new Set(['Referat', 'Mustaqil iş', 'Maqola']) // i18n-ignore (type ids)

/* ───────────── The chosen template of each type (this browser) ───────────── */

const PREF_KEY = 'qalamai.typeTemplate.v1'
const readPrefs = () => {
  try {
    return JSON.parse(localStorage.getItem(PREF_KEY)) || {}
  } catch {
    return {}
  }
}
/** Template picked for a type: a document design id, or a slide template id for slide types. */
export const typeTemplate = (type) => readPrefs()[type] ?? null
export function setTypeTemplate(type, id) {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify({ ...readPrefs(), [type]: id }))
  } catch {
    /* private mode: the choice lasts until the page closes */
  }
  window.dispatchEvent(new CustomEvent('qalam:type-template', { detail: { type, id } }))
}
/** Document design of a type: the picked one, else the classic one. */
export const docStyleFor = (type) => {
  const id = typeTemplate(type)
  return DOC_STYLE_IDS.includes(id) ? id : 'classic'
}

/* ───────────── Applying a design ───────────── */

const L = (key, vars) => t(`bp.${key}`, vars)
const blank = (n) => '_'.repeat(n)
const year = () => String(new Date().getFullYear())

/** «TASDIQLAYMAN» / «Himoyaga ruxsat etildi» block: heading, role, signature line, date. */
const okBlock = (head, role, extra = '', cls = 't-ok ds-x') =>
  `<div class="${cls}"><p><b>${head}</b></p><p>${role}</p><p>${blank(12)} ${blank(14)}</p>${extra}<p>${L('ql.t.date', { year: year() })}</p></div>`

/**
 * The document's HTML in design `style`. Works on the whole document (pages joined by PAGE_BREAK)
 * and can be run again on its own output — the previous design and its added lines go first.
 */
export function styleDoc(html, type, style = 'classic') {
  if (typeof DOMParser !== 'function' || !html) return html
  const id = DOC_STYLE_IDS.includes(style) ? style : 'classic'
  const root = new DOMParser().parseFromString(`<div id="ds-root">${html}</div>`, 'text/html').getElementById('ds-root')
  root.querySelectorAll('.ds-x').forEach((el) => el.remove())
  root.querySelectorAll('[class*="ds-"]').forEach((el) => {
    ;[...el.classList].filter((c) => c.startsWith('ds-')).forEach((c) => el.classList.remove(c))
    if (!el.classList.length) el.removeAttribute('class')
  })

  const titul = root.querySelector('.titul')
  if (titul) {
    titul.classList.add(`ds-${id}`)
    if (id === 'official') {
      const top = titul.querySelector(':scope > .t-top')
      const add = (markup) => (top ? top.insertAdjacentHTML('afterend', markup) : titul.insertAdjacentHTML('afterbegin', markup))
      if (THESIS.has(type)) {
        const [head, role] = L('ds.defense').split('|')
        add(okBlock(head, role))
      } else if (titul.classList.contains('biz')) {
        const [role, seal] = L('ds.bizRole').split('|')
        add(okBlock(L('ql.t.approve'), role, `<p>${seal}</p>`))
      }
      // assignments and theses: the teacher's grade and signature under the supervisor
      if (ASSIGNMENT.has(type) || THESIS.has(type)) {
        const [grade, sign] = L('ds.grade').split('|')
        titul.querySelector(':scope > .t-who')?.insertAdjacentHTML('beforeend', `<p class="t-grade ds-x"><b>${grade}</b> ${blank(8)}&nbsp;&nbsp;<b>${sign}</b> ${blank(10)}</p>`)
      }
    }
  } else {
    // a lesson plan: its heading and the lesson card carry the design
    const head = root.querySelector('h1')
    const info = root.querySelector('table.info')
    head?.classList.add('ds-h', `ds-${id}`)
    info?.classList.add(`ds-${id}`)
    if (id === 'official' && head) {
      head.insertAdjacentHTML('beforebegin', okBlock(L('ql.t.approve'), L('ds.schoolRole'), '', 'ds-approve ds-x'))
    }
  }
  return root.innerHTML
}

/** Pages of a built document in design `style` (the split keeps the page count). */
export function stylePages(pages, type, style) {
  if (!pages?.length || (style === 'classic' && !pages.some((p) => p.includes('ds-')))) return pages
  return styleDoc(pages.join(PAGE_BREAK), type, style).split(PAGE_BREAK)
}

/** A blueprint's build output in the type's chosen design (slides pass through untouched). */
export const withDocStyle = (out, type, style = docStyleFor(type)) => (out?.pages ? { ...out, pages: stylePages(out.pages, type, style) } : out)

/** The design a document's HTML is in (for the editor's picker). */
export const styleOfHtml = (html) => /\bds-(classic|frame|lines|official|modern)\b/.exec(html ?? '')?.[1] ?? 'classic'

/** Sample first page of a type in a design (template cards). */
export function samplePage(type, style, topic, profile = {}) {
  const bp = BLUEPRINTS[type]
  if (!bp || bp.format !== 'doc') return ''
  const out = bp.build(topic, { ...bp.defaults }, profile)
  return stylePages(out.pages.slice(0, 1), type, style)[0]
}
