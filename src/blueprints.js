// What every "Nima yaratamiz?" type produces. Structures follow common Uzbek academic and
// business practice (referat/kurs ishi guides, school lesson-plan samples, business-plan
// guides) — see the note on each blueprint. Every builder is pure and cheap, so the hero can
// re-run it on each keystroke for the live preview and the result is exactly what gets created.
//
//   format 'slides' | 'card' → { slides }                     → slide editor
//   format 'doc'             → { name, pages: [html], estPages } → Fayl muharriri (A4)
//
// Every text comes from src/i18n/msg/bp.js, so a document is generated in the interface language
// (titul, headings, hints, examples; ministry/city/phone/currency follow that language's country).
// There is no AI backend yet: documents carry the full structure, topic-aware opening lines and
// grey "✎" hints telling the author what to write where.
import { authorLine, uniOf } from './profile.js'
import { getLang, localeOf, t } from './i18n/index.js'

/* ───────────── helpers ───────────── */

const esc = (s = '') =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const line = (n = 14) => '_'.repeat(n)
// a string, so {year} is never formatted as a number ("2,026")
const year = () => String(new Date().getFullYear())
/** Uzbek number words ("ikki bölim") — only the Uzbek texts spell numbers out. */
const NUM_UZ = ['nol', 'bir', 'ikki', 'uç', 'tört', 'beş', 'olti', 'yetti', 'sakkiz', 'töqqiz', 'ön']
const numWord = (n) => (getLang().startsWith('uz') ? NUM_UZ[n] ?? String(n) : String(n))
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V']
const MONTHS = {
  uz: ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'],
  ru: ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  kk: ['қаңтар', 'ақпан', 'наурыз', 'сәуір', 'мамыр', 'маусым', 'шілде', 'тамыз', 'қыркүйек', 'қазан', 'қараша', 'желтоқсан'],
  ky: ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'],
  tg: ['январ', 'феврал', 'март', 'апрел', 'май', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'],
  'uz-cyrl': ['январ', 'феврал', 'март', 'апрел', 'май', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'],
}
/** Month name for a document date; the world languages take their standalone name from Intl. */
const monthName = (i) => {
  const lang = getLang()
  if (MONTHS[lang]) return MONTHS[lang][i]
  try {
    return new Intl.DateTimeFormat(localeOf(lang), { month: 'long' }).format(new Date(2000, i, 15))
  } catch {
    return MONTHS.en[i]
  }
}

/** Text from src/i18n/msg/bp.js. */
const L = (key, vars) => t(`bp.${key}`, vars)
/** "|"-separated list from src/i18n/msg/bp.js. */
const LL = (key, vars) => L(key, vars).split('|')
const country = () => L('localExp')
const cur = () => L('cur')

const h1 = (s) => `<h1>${s}</h1>`
const h2 = (s) => `<h2>${s}</h2>`
const p = (s) => `<p>${s}</p>`
const lead = (b, s = '') => `<p><b>${b}</b> ${s}</p>`
const hint = (s) => `<p class="hint">✎ ${s}</p>`
const ihint = (s) => `<span class="hint">✎ ${s}</span>`
const ul = (xs) => `<ul>${xs.map((x) => `<li>${x}</li>`).join('')}</ul>`
const ol = (xs) => `<ol>${xs.map((x) => `<li>${x}</li>`).join('')}</ol>`
const table = (head, rows, cls = '') =>
  `<table${cls ? ` class="${cls}"` : ''}>${head ? `<thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>` : ''}<tbody>${rows
    .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`

const title = (s, subtitle) => ({ type: 'title', title: s, subtitle, elements: [] })
const content = (s, bullets) => ({ type: 'content', title: s, bullets, elements: [] })
/** content() from a "Title|bullet|bullet…" list. */
const contentL = (key, vars) => {
  const [head, ...bullets] = LL(key, vars)
  return content(head, bullets)
}

/** Academic title page: ministry → university → faculty · type · topic · author · city–year. */
function titul(type, topic, pr, role) {
  const u = uniOf(pr)
  const has = (k) => String(pr[k] ?? '').trim()
  const fac = L('t.faculty', { name: has('faculty') ? esc(pr.faculty.trim()) : line(16) })
  const dir = has('direction') ? `<p class="t-fac">${L('t.direction', { name: esc(pr.direction.trim()) })}</p>` : ''
  const subj = has('subject') ? `<p class="t-subj">${L('t.subject', { name: esc(pr.subject.trim()) })}</p>` : ''
  const who = L('t.student', { course: esc(pr.course || '__'), group: has('group') ? esc(pr.group.trim()) : '____' })
  return `<div class="titul">
<div class="t-top"><p>${L('ministry')}</p><p>${
    u.name.trim() ? esc(u.name.trim().toUpperCase()) : line(34)
  }</p><p class="t-fac">${fac}</p>${dir}</div>
<div class="t-mid"><p class="t-type">${type}</p>${subj}<p class="t-topic">${L('t.topic', { topic: esc(cap(topic)) })}</p></div>
<div class="t-who"><p><b>${L('t.done')}</b> ${who}<br>${has('fullName') ? esc(pr.fullName.trim()) : line(20)}</p><p><b>${role}:</b><br>${
    has('supervisor') ? esc(pr.supervisor.trim()) : line(20)
  }</p></div>
<p class="t-city">${esc(has('city') ? pr.city.trim() : L('city'))} — ${esc(pr.year || year())}</p>
</div>`
}

/** The title page alone (for the titul editor's live preview), as the document builder draws it. */
export const titulPage = (id, topic, pr) => {
  if (id === QL) return qollanmaTitul(topic, pr)
  const w = WORDS[id] ?? WORDS.Referat
  return titul(L(w.title), topic, pr, L(w.role))
}

/** Table of contents with estimated page numbers. rows: [label, page, level] */
const toc = (rows) =>
  `<table class="toc"><tbody>${rows
    .map(([label, page, level]) => `<tr><td${level === 2 ? ' class="l2"' : ''}>${level === 2 ? label : `<b>${label}</b>`}</td><td class="pg">${page}</td></tr>`)
    .join('')}</tbody></table>`

const refSamples = (normKey) => [L(normKey), ...LL('refSamples', { year: year() })]

/* ───────────── Prezentatsiya ─────────────
 * Title → plan (the N plan items) → each plan item gets its share of the content slides →
 * conclusion → thanks. So the smallest deck for N plan items is N + 4 slides. */
export const PLAN_FIXED = 4
export const PLAN_MAX = 15

/** Content slides per plan item, e.g. 4 plan items in 10 slides → [2, 2, 1, 1]. */
export function planSplit(plans, slides) {
  const content = Math.max(plans, slides - PLAN_FIXED)
  return Array.from({ length: plans }, (_, i) => Math.floor(content / plans) + (i < content % plans ? 1 : 0))
}

/** Plan points for a slide count when none were chosen (editor AI panel: 6 → 2, 10 → 4, 15 → 8). */
const autoPlans = (count) => Math.min(PLAN_MAX, Math.max(1, Math.ceil((count - PLAN_FIXED) / 1.5)))

export function planDeck(topic, { plans: chosen, slides: asked }, pr) {
  const plans = chosen ?? autoPlans(asked)
  const count = Math.max(asked, plans + PLAN_FIXED)
  const pool = Array.from({ length: PLAN_MAX }, (_, i) => LL(`p.main.${i}`, { country: country() }))
  const heads = pool.slice(0, plans)
  const out = [title(cap(topic), authorLine(pr) ?? L('p.subtitle', { year: year() })), content(L('p.agenda'), heads.map(([h]) => h))]
  // extra slides of a plan item borrow the pool items that are not plan items themselves
  let spare = plans
  planSplit(plans, count).forEach((n, i) => {
    const [h, ...b] = heads[i]
    out.push(content(`${i + 1}. ${h}`, b))
    for (let k = 1; k < n; k++) {
      const [eh, ...eb] = pool[spare++ % PLAN_MAX]
      out.push(content(eh, eb))
    }
  })
  out.push(contentL('p.summary'))
  const [thanks, questions] = LL('p.thanks')
  out.push(title(thanks, questions))
  return { slides: out, outline: heads.map(([h]) => h) }
}

/* ───────────── Fayldan taqdimot ─────────────
 * Built from a document read in the browser (src/home/docSource.js): its headings become the plan,
 * each section gets its share of the content slides, and the bullets are the section's own key
 * sentences — so the deck says what the file says. Fixed slide names (Reja, Xulosa …) follow the
 * chosen language; the content stays in the file's language until the AI backend can rewrite it. */
const SENT = /(?<=[.!?…])\s+(?=[\p{Lu}0-9«"“(])/u
const sentences = (text) => text.split(SENT).map((x) => x.trim()).filter((x) => x.length > 2)
/** A bullet: one sentence, cut at a word boundary, without the full stop. */
const bullet = (s, n = 140) => {
  const t = s.replace(/[.;:]$/, '')
  if (t.length <= n) return t
  const cut = t.slice(0, n)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), n * 0.6))}…`
}
const CONCLUSION = /^(xulosa|хулоса|xotima|заключение|выводы?|conclusions?|summary|қорытынды|корутунду)/i

/** Document → sections [{ title, sents }] (headings of the top used level split it). */
function sectionsOf(doc) {
  // a heading that only repeats the document's title is not a section
  const blocks = doc.blocks.filter((b) => !(b.kind === 'h' && doc.title && b.text.toLowerCase() === doc.title.toLowerCase()))
  const heads = blocks.filter((b) => b.kind === 'h')
  const top = heads.length ? Math.min(...heads.map((h) => h.level)) : 0
  // a document title (one top-level heading) is not a section: split by the next level down
  const lone = heads.filter((h) => h.level === top).length === 1 && heads.some((h) => h.level > top)
  const level = lone ? Math.min(...heads.filter((h) => h.level > top).map((h) => h.level)) : top
  const out = []
  let cur = null
  for (const b of blocks) {
    if (b.kind === 'h' && b.level <= level) {
      if (b.level < level) continue
      cur = { title: b.text, sents: [] }
      out.push(cur)
    } else {
      if (!cur) out.push((cur = { title: '', sents: [] }))
      cur.sents.push(...(b.kind === 'h' ? [b.text] : sentences(b.text)))
    }
  }
  const secs = out.filter((x) => x.sents.length || x.title)
  secs.heading = lone ? heads.find((h) => h.level === top).text : null
  return secs
}

/** Sentences of a section without headings → n chunks titled by their first sentence. */
function chunked(sents, n) {
  const per = Math.max(1, Math.ceil(sents.length / n))
  return Array.from({ length: Math.min(n, Math.ceil(sents.length / per)) }, (_, i) => {
    const part = sents.slice(i * per, (i + 1) * per)
    return { title: bullet(part[0], 60), sents: part.slice(1).length ? part.slice(1) : part }
  })
}

export function fileDeck(doc, { slides: asked, topic }, pr) {
  let secs = sectionsOf(doc)
  const heading = secs.heading
  const untitled = secs.filter((x) => !x.title)
  if (secs.length <= 1 || untitled.length === secs.length) secs = chunked(secs.flatMap((x) => x.sents), Math.max(2, Math.min(8, asked - PLAN_FIXED)))
  secs = secs.map((x, i) => ({ ...x, title: x.title || bullet(x.sents[0] ?? `${i + 1}`, 60) }))
  // a "Xulosa" section of the file feeds the conclusion slide
  const concl = secs.length > 2 && CONCLUSION.test(secs.at(-1).title) ? secs.pop() : null
  // more sections than the deck can hold → neighbours merge
  const plans = Math.min(PLAN_MAX, secs.length, Math.max(1, asked - PLAN_FIXED))
  const merged = Array.from({ length: plans }, (_, i) => {
    const from = Math.floor((i * secs.length) / plans)
    const to = Math.floor(((i + 1) * secs.length) / plans)
    const group = secs.slice(from, to)
    return { title: group[0].title, sents: group.flatMap((g) => g.sents) }
  })
  const count = Math.max(asked, plans + PLAN_FIXED)
  const title0 = cap((topic || doc.title || heading || doc.name).trim())
  const out = [title(title0, authorLine(pr) ?? L('p.subtitle', { year: year() })), content(L('p.agenda'), merged.map((m) => bullet(m.title, 80)))]
  planSplit(plans, count).forEach((n, i) => {
    const { title: head, sents } = merged[i]
    const per = Math.max(1, Math.ceil(sents.length / n))
    for (let k = 0; k < n; k++) {
      const part = sents.slice(k * per, (k + 1) * per)
      const picked = (part.length ? part : sents).slice(0, 4).map((x) => bullet(x))
      out.push(content(k === 0 ? `${i + 1}. ${bullet(head, 80)}` : bullet(head, 80), picked.length ? picked : [bullet(head)]))
    }
  })
  const [summaryTitle] = LL('p.summary')
  const finals = concl ? concl.sents.slice(0, 4) : merged.slice(0, 4).map((m) => m.sents[0]).filter(Boolean)
  out.push(content(summaryTitle, finals.map((x) => bullet(x))))
  const [thanks, questions] = LL('p.thanks')
  out.push(title(thanks, questions))
  return { slides: out, outline: merged.map((m) => bullet(m.title, 80)) }
}
/* ───────────── Hisobot ─────────────
 * Executive summary → KPIs (plan vs fact) → analysis → risks → next-period targets → actions. */
export const PERIODS = ['Oylik', 'Çoraklik', 'Yillik']
const periodLabel = (id) => L(`r.period.${id}`)

function report(topic, { count, period }) {
  const d = new Date()
  const y = year()
  const when =
    period === 'Oylik'
      ? L('r.whenMonth', { year: y, month: monthName(d.getMonth()) })
      : period === 'Yillik'
        ? L('year', { y })
        : L('r.whenQuarter', { year: y, q: ROMAN[Math.floor(d.getMonth() / 3) + 1] })
  const next = L(`r.next.${PERIODS.includes(period) ? period : 'Çoraklik'}`)
  // most important first, then restore the logical order
  const pick = [0, 1, 4, 5, 2, 3, 6, 7, 8, 9].slice(0, Math.max(2, count - 2)).sort((a, b) => a - b)
  return {
    slides: [
      title(cap(topic), L('r.sub', { period: periodLabel(period), when })),
      ...pick.map((i) => contentL(`r.pool.${i}`, { next })),
      contentL('r.final'),
    ],
  }
}

/* ───────────── Portfolio ─────────────
 * Cover → about → skills → best work as case studies (problem → process → result) → proof → contact. */
function portfolio(topic, { count }, pr) {
  const name = String(pr.fullName ?? '').trim()
  const slides = [
    title(cap(topic), name ? L('pf.sub', { name, year: year() }) : L('pf.subNo', { year: year() })),
    contentL('pf.about'),
    contentL('pf.skills'),
  ]
  for (let i = 1; i <= count; i++) slides.push(contentL('pf.project', { n: i }))
  slides.push(
    contentL('pf.exp'),
    contentL('pf.reviews'),
    title(L('pf.contact'), [String(pr.phone ?? '').trim() || L('phone'), 'Telegram', 'e-mail'].join(' · ')),
  )
  return { slides }
}

/* ───────────── Taklifnoma ─────────────
 * Two-sided card: front (names + occasion) and the invitation text with date, time, venue, RSVP.
 * Keys are stable ids stored in options; texts come from bp.ev* in the dictionary. */
const EVENT_KEYS = {
  'Nikoh töyi': ['wedding', 'family'],
  'Fotiha töyi': ['fotiha', 'family'],
  'Beşik töyi': ['beshik', 'family'],
  'Sunnat töyi': ['sunnat', 'family'],
  'Tuğilgan kun': ['birthday', ''],
  Yubiley: ['jubilee', 'family'],
  'Bitiruv keçasi': ['graduation', 'grads'],
  'Korporativ tadbir': ['corporate', 'org'],
}
export const EVENTS = Object.keys(EVENT_KEYS)
const eventLabel = (id) => L(`ev.${(EVENT_KEYS[id] ?? EVENT_KEYS['Nikoh töyi'])[0]}`)

function invitation(topic, { event }, pr) {
  const id = EVENT_KEYS[event] ? event : 'Nikoh töyi'
  const [key, hostKey] = EVENT_KEYS[id]
  const host = hostKey ? L(`evHost.${hostKey}`) : ''
  return {
    slides: [
      title(cap(topic), `${eventLabel(id)} · ${year()}`),
      content(L('inv.dear'), [
        L(`evText.${key}`),
        L('inv.date'),
        L('inv.place'),
        L('inv.regards', { host }).replace(/\s+/g, ' ').trim(),
        L('inv.rsvp', { phone: String(pr.phone ?? '').trim() || L('phone') }),
      ]),
    ],
  }
}

/* ───────────── Referat ─────────────
 * Titul → Reja → Kirish (dolzarblik, maqsad, vazifalar, tuzilish) → 2–4 boʻlim → Xulosa →
 * Foydalanilgan adabiyotlar. A4, Times New Roman 14, 1.5 interval. */
/* Words that name the document; Mustaqil iş reuses the referat structure with its own title page
 * and sentences. Keys are type ids. */
const WORDS = {
  Referat: { title: 't.referat', role: 't.accepted', k: 'ref', name: 'ref.name' },
  'Mustaqil iş': { title: 't.mustaqil', role: 't.accepted', k: 'mi', name: 'mi.name' }, // i18n-ignore (type id)
  'Kurs işi': { title: 't.kurs', role: 't.supervisor', k: 'ki', name: 'ki.name' }, // i18n-ignore (type id)
  // Diplom işi and Dissertatsiya: the kurs işi structure with their own title page and sentences
  'Diplom işi': { title: 't.diplom', role: 't.supervisor', k: 'ki', name: 'dp.name', own: { structLead: 'mi.structLead', struct: 'th.struct', conclText: 'th.conclText' } }, // i18n-ignore (type id)
  Dissertatsiya: { title: 't.diss', role: 't.supervisor', k: 'ki', name: 'ds.name', own: { structLead: 'mi.structLead', struct: 'th.struct', conclText: 'th.conclText' } },
  // Maqola: the referat structure, worded for an article
  Maqola: { title: 't.maqola', role: 't.accepted', k: 'mi', name: 'mq.name', own: { goal: 'mq.goal' } },
}
/** The type's own sentence for `key` when it has one ('mi.struct'), else the base type's ('ref.struct'). */
const own = (w, base, key) => w.own?.[key] ?? (w.k !== base ? `${w.k}.${key}` : `${base}.${key}`)

function referat(topic, { count }, pr, w = WORDS.Referat) {
  const T = esc(cap(topic))
  const n = count <= 6 ? 2 : count <= 12 ? 3 : 4
  const all = [0, 1, 2, 3].map((i) => LL(`ref.sec.${i}`, { T, country: country() }))
  const [altTitle, altTip] = LL('ref.sec2alt', { T })
  const sections = n === 2 ? [all[0], [altTitle, all[2][1], altTip]] : all.slice(0, n)
  const per = Math.max(1, Math.round((count - 5) / n))
  const pages = [
    titul(L(w.title), topic, pr, L(w.role)),
    h1(L('H.plan')) + ol([L('intro'), ...sections.map(([s]) => s), L('conclusion'), L('refs')]),
    h1(L('H.intro')) +
      lead(L('relevance'), L('relevanceText', { T })) +
      phint(L('ref.relHint'), 1) +
      lead(L(own(w, 'ref', 'goal')), L('ref.goalText', { T })) +
      lead(L(own(w, 'ref', 'tasksLead'))) +
      ul(LL('ref.tasks')) +
      lead(L(own(w, 'ref', 'structLead')), L(own(w, 'ref', 'struct'), { n, nw: numWord(n) })),
    // weights in quarter pages: each section gets its pages of the words, the short hints a quarter
    sections.map(([s, first, tip], i) => h2(`${i + 1}. ${s}`) + p(first) + phint(`${tip} ${L('volume', { n: per })}`, per * 4)).join(''),
    h1(L('H.concl')) +
      p(L('ref.conclText', { T })) +
      ol(sections.map((_, i) => ihint(L('ref.conclItem', { i: i + 1 })))) +
      phint(L('ref.conclHint'), 1),
    h1(L('H.refs')) + hint(L('ref.refsHint')) + ol(refSamples('ref.normDoc')),
  ]
  return { name: L(w.name, { topic: cap(topic) }), pages, estPages: count }
}

/* ───────────── Kurs ishi ─────────────
 * Titul → Mundarija (bet raqamlari bilan) → Kirish (dolzarblik, oʻrganilganlik darajasi, maqsad,
 * vazifalar, obyekt, predmet, metodlar, ahamiyat, tuzilish) → 2–3 bob × 2 paragraf (+ bob xulosasi)
 * → Xulosa va takliflar → Adabiyotlar (15+, alifbo tartibida) → Ilovalar. */
function kursIshi(topic, { count, chapters }, pr, w = WORDS['Kurs işi']) { // i18n-ignore (type id)
  const T = esc(cap(topic))
  const C = chapters
  const v = { T, country: country() }
  const para = (k) => LL(`ki.p.${k}`, v)
  const plan =
    C === 3
      ? [
          [L('ki.ch.theory', v), [para('concepts'), para('study')]],
          [L('ki.ch.state', v), [para('current'), para('problems')]],
          [L('ki.ch.improve', v), [para('foreign'), para('proposals')]],
        ]
      : [
          [L('ki.ch.theoryMeth', v), [para('concepts'), para('study')]],
          [L('ki.ch.practice', v), [para('current2'), para('foreign2')]],
        ]

  // page plan: titul 1, contents 2, introduction from 3; tail = conclusion 2 + references 2 pages
  const intro = count >= 30 ? 3 : 2
  const body = Math.max(C * 4, count - 2 - intro - 4)
  const perPara = body / (C * 2)
  const chapterTitle = (c, s) => L('ki.chapter', { r: ROMAN[c + 1], t: s })
  const rows = [[L('H.intro'), 3, 1]]
  let pg = 3 + intro
  plan.forEach(([s, paras], c) => {
    rows.push([chapterTitle(c, s), Math.round(pg), 1])
    paras.forEach(([pt], i) => {
      rows.push([`${c + 1}.${i + 1}. ${pt}`, Math.round(pg), 2])
      pg += perPara
    })
  })
  pg = Math.round(pg)
  rows.push([L('H.conclProp'), pg, 1], [L('H.refsList'), pg + 2, 1], [L('H.appx'), pg + 4, 1])

  const [t1, t2, t3] = LL('ki.tasks')
  const tasks = [t1, t2, ...(C === 3 ? [L('ki.taskForeign')] : []), t3]

  const pages = [
    titul(L(w.title), topic, pr, L(w.role)),
    h1(L('H.toc')) + toc(rows),
    h1(L('H.intro')) +
      lead(L('relevance'), L('relevanceText', { T })) +
      phint(L('ki.relHint'), 3) +
      lead(L('ki.studied'), ihint(L('ki.studiedHint'))) +
      lead(L('ki.goal'), L('ki.goalText', { T })) +
      lead(L('ki.tasksLead')) +
      ul(tasks) +
      lead(L('ki.object'), ihint(L('ki.objectHint'))) +
      lead(L('ki.subject'), ihint(L('ki.subjectHint'))) +
      lead(L('ki.methods'), L('ki.methodsText')) +
      lead(L('ki.value'), ihint(L('ki.valueHint'))) +
      lead(L(own(w, 'ki', 'structLead')), L(own(w, 'ki', 'struct'), { n: C, nw: numWord(C), count })),
    ...plan.map(
      ([s, paras], c) =>
        h1(chapterTitle(c, s)) +
        paras.map(([pt, first, tip], i) => h2(`${c + 1}.${i + 1}. ${pt}`) + p(first) + phint(`${tip} ${L('volume', { n: Math.max(2, Math.round(perPara)) })}`, Math.max(8, Math.round(perPara * 4)))).join('') +
        lead(L('ki.chapterSum', { r: ROMAN[c + 1] }), ihint(L('ki.chapterSumHint'))),
    ),
    h1(L('H.conclProp')) +
      p(L(own(w, 'ki', 'conclText'), { T })) +
      ol(plan.map((_, c) => ihint(L('ki.conclItem', { r: ROMAN[c + 1] })))) +
      // the conclusion is ~2 pages (the page plan keeps 2 for it): a summing-up text of 8 quarter pages
      phint(L('ki.conclHint'), 8) +
      lead(L('ki.props')) +
      ul(LL('ki.propItems').map(ihint)) +
      h1(L('H.refsList')) +
      hint(L('ki.refsHint')) +
      ol(refSamples('ki.normDoc')) +
      h1(L('H.appx')) +
      phint(L('ki.appxHint'), 1),
  ]
  return { name: L(w.name, { topic: cap(topic) }), pages, estPages: count }
}

/* ───────────── Dars ishlanma ─────────────
 * Header (fan, sinf, mavzu, oʻqituvchi) → maqsad: taʼlimiy · tarbiyaviy · rivojlantiruvchi →
 * kompetensiyalar → dars turi, metodlar, jihozlar → texnologik xarita (bosqich, faoliyat, daqiqa)
 * → uyga vazifa, baholash. 45 daqiqa: 5 + 10 + 15 + 10 + 5. */
const STAGES = {
  45: [5, 10, 15, 10, 5],
  80: [5, 15, 30, 20, 10],
}
const gradeLabel = (v) => (v === 'OTM' ? L('d.uni') : L('d.gradeN', { n: v }))

function darsIshlanma(topic, { grade, minutes }, pr) {
  const T = esc(cap(topic))
  const otm = grade === 'OTM'
  const who = otm ? L('d.studentUni') : L('d.student')
  const whom = otm ? L('d.studentsUni') : L('d.students')
  const m = STAGES[minutes] ?? STAGES[45]
  const teacher = String(pr.fullName ?? '').trim()
  const steps = [0, 1, 2, 3, 4].map((i) => LL(`d.step.${i}`, { T, whom }))
  const pages = [
    h1(L('d.title')) +
      table(null, [
        [`<b>${L('d.subject')}</b>`, ihint(L('d.subjectHint'))],
        [`<b>${L('d.grade')}</b>`, otm ? L('d.uniCourse') : gradeLabel(grade)],
        [`<b>${L('d.topic')}</b>`, `«${T}»`],
        [`<b>${L('d.teacher')}</b>`, teacher ? esc(teacher) : line(20)],
        [`<b>${L('d.date')}</b>`, `__.__.${year()}`],
        [`<b>${L('d.duration')}</b>`, L('d.minutes', { n: minutes })],
      ], 'info') +
      h2(L('d.goals')) +
      lead(L('d.goalEdu'), L('d.goalEduText', { whom, T })) +
      lead(L('d.goalUp'), L('d.goalUpText', { whom })) +
      lead(L('d.goalDev'), L('d.goalDevText')) +
      h2(L('d.comp')) +
      lead(L('d.compCore'), L('d.compCoreText')) +
      lead(L('d.compSubj'), ihint(L('d.compSubjHint'))) +
      lead(L('d.type'), L('d.typeText')) +
      lead(L('d.methods'), L('d.methodsText')) +
      lead(L('d.equip'), L('d.equipText')),
    h2(L('d.flow')) +
      table(['№', L('d.colStage'), L('d.colTeacher'), L('d.colStudent', { who }), L('d.colTime')], steps.map(([s, a, b], i) => [i + 1, `<b>${s}</b>`, a, b, `${m[i]}&nbsp;${L('d.min')}`]), 'plan') +
      lead(L('d.homework'), ihint(L('d.homeworkHint'))) +
      lead(L('d.criteria')) +
      ul(LL('d.criteriaItems')) +
      p(`<b>${L('d.teacher')}:</b> ${teacher ? esc(teacher) : line(20)} ${line(10)} ${L('d.sign')}`),
  ]
  return { name: L('d.name', { topic: cap(topic) }), pages, estPages: 2 }
}

/* ───────────── Biznes reja ─────────────
 * Rezyume → mahsulot va biznes modeli → bozor va raqobat (SWOT) → mijozlar → marketing va sotuv →
 * operatsion reja → xodimlar → moliyaviy reja (investitsiya + N yillik prognoz, ehtiyotkor
 * ssenariy) → xatarlar → yoʻl xaritasi. */
function biznesReja(topic, { years }, pr) {
  const T = esc(cap(topic))
  const has = (k) => String(pr[k] ?? '').trim()
  const y0 = new Date().getFullYear()
  const SECTIONS = LL('b.sections')
  const cols = Array.from({ length: years }, (_, i) => L('year', { y: String(y0 + i) }))
  const money = (label) => [label, ...cols.map(() => '')]
  const sec = (i, html) => h2(`${i + 1}. ${SECTIONS[i]}`) + html
  const total = `<b>${L('b.total')}</b>`
  const [sw1, sw2, sw3, sw4] = LL('b.swotHead')
  const [inv1, inv2, inv3, inv4, inv5] = LL('b.investRows')
  const [fRev, fCost, fTax, fNet] = LL('b.forecastRows')
  const road = LL('b.road')
  const month = (m) => L('b.month', { m })
  const pages = [
    `<div class="titul biz">
<div class="t-top"><p>${has('company') ? esc(pr.company.trim()) : L('b.company', { name: line(14) })}</p></div>
<div class="t-mid"><p class="t-type">${L('b.title')}</p><p class="t-topic">${L('b.project', { T })}</p></div>
<div class="t-who"><p><b>${L('b.founder')}</b><br>${has('fullName') ? esc(pr.fullName.trim()) : line(20)}</p><p><b>${L('b.contact')}</b> ${
      has('phone') ? esc(pr.phone.trim()) : L('phone')
    }</p><p><b>${L('b.horizon')}</b> ${L('b.years', { n: years })}</p></div>
<p class="t-city">${esc(has('city') ? pr.city.trim() : L('city'))} — ${y0}</p>
</div>`,
    h1(L('H.toc')) + ol(SECTIONS),
    sec(
      0,
      p(L('b.summaryText', { T })) +
        table(null, [
          [`<b>${L('b.essence')}</b>`, ihint(L('b.sentences'))],
          [`<b>${L('b.funds')}</b>`, `${line(10)} ${cur()}`],
          [`<b>${L('b.source')}</b>`, L('b.sourceText')],
          [`<b>${L('b.payback')}</b>`, L('b.months')],
          [`<b>${L('b.jobs')}</b>`, L('b.count')],
        ], 'info') +
        hint(L('b.summaryHint')),
    ) +
      sec(1, ul(LL('b.product').map(ihint))),
    sec(
      2,
      ul(LL('b.market').map(ihint)) +
        lead(L('b.swot')) +
        table([sw1, sw2], [[ihint('…'), ihint('…')]], 'swot') +
        table([sw3, sw4], [[ihint('…'), ihint('…')]], 'swot'),
    ) +
      sec(3, ul(LL('b.customers').map(ihint))) +
      sec(4, ul(LL('b.marketing', { blank: line(8), cur: cur() }).map(ihint))) +
      sec(5, ul(LL('b.ops').map(ihint))),
    sec(6, table(LL('b.staffHead', { cur: cur() }), [[L('b.manager'), '1', '', ''], ['', '', '', ''], ['', '', '', ''], [total, '', '', '']])) +
      sec(
        7,
        lead(L('b.invest')) +
          table(LL('b.investHead', { cur: cur() }), [[inv1, ''], [inv2, ''], [inv3, ''], [inv4, ''], [inv5, ''], [total, '']]) +
          lead(L('b.forecast')) +
          table([L('b.indicator'), ...cols], [money(fRev), money(fCost), money(fTax), money(`<b>${fNet}</b>`)]) +
          hint(L('b.forecastHint')),
      ) +
      sec(8, table(LL('b.riskHead'), LL('b.risks').map((r) => [r, '', '', '']))) +
      sec(
        9,
        table(LL('b.roadHead'), [
          [road[0], month(1), ''],
          [road[1], month('1–2'), ''],
          [road[2], month(2), ''],
          [road[3], month(3), ''],
          [road[4], month('4–12'), ''],
        ]),
      ),
  ]
  return { name: L('b.name', { topic: cap(topic) }), pages, estPages: 10 }
}

/* ───────────── Öquv qöllanma (OTM öquv-uslubiy qöllanma) ─────────────
 * Follows the layout of OTM teaching manuals for one class (sample: a pharmacy department's manual,
 * 2026): titul with «TASDIQLAYMAN», kafedra, fan, mavzu and the classifier codes → tuzuvçi,
 * taqrizçilar, annotatsiya, kafedra / uslubiy kengaş approval → mundarija → kiriş (maqsad, vazifalar,
 * what the student must know and be able to do, equipment, technological map) → nazariy qism
 * (sub-sections, tables, formulas) → amaliy / laboratoriya qism (methods, formulas, worked examples,
 * steps, cases) → glossariy → test savollari with the answer key → nazorat savollari → interaktiv
 * metodlar → adabiyotlar and internet saytlari.
 * The big sections are "rich" hints: the AI writes them as blocks (aiDoc.js), the short ones as lists. */
export const QL = 'Öquv qöllanma' // i18n-ignore (type id)
export const LESSONS = ['amaliy', 'laboratoriya', 'seminar', 'maruza']
/** Minutes per stage of an 80-minute class (2 academic hours). */
const QL_STAGES = {
  amaliy: [5, 15, 20, 30, 10],
  laboratoriya: [5, 15, 15, 35, 10],
  seminar: [5, 20, 25, 20, 10],
  maruza: [5, 10, 50, 5, 10],
}
const Q = (key, vars) => L(`ql.${key}`, vars)
const lessonLabel = (v) => Q(`lesson.${v}`)
/** A paragraph hint with its share of the words (weights: 4 = about a page of text). */
const phint = (s, w) => `<p class="hint" data-k="p" data-w="${w}">✎ ${s}</p>`
/** A hint the AI answers with a list (numbered when `ol`). */
const lhint = (s, ol = false) => `<p class="hint" data-k="list"${ol ? ' data-ol="1"' : ''}>✎ ${s}</p>`
/** A hint the AI answers with a whole section: sub-headings, paragraphs, tables, formulas, examples. */
const bhint = (s, w) => `<p class="hint rich" data-k="blocks" data-w="${w}" data-ex="${esc(Q('example'))}">✎ ${s}</p>`
/** Multiple-choice tests; the answer key is written under them. */
const thint = (s, n) => `<p class="hint rich" data-k="tests" data-n="${n}" data-ans="${esc(Q('answers'))}">✎ ${s}</p>`

function qollanmaTitul(topic, pr) {
  const u = uniOf(pr)
  const has = (k) => String(pr[k] ?? '').trim()
  const val = (k, n = 20) => (has(k) ? esc(pr[k].trim()) : line(n))
  const y = esc(pr.year || year())
  const codes = [['know', 'knowArea'], ['edu', 'eduArea'], ['dir', 'direction']]
  return `<div class="titul ql">
<div class="t-top"><p>${L('ministry')}</p><p>${u.name.trim() ? esc(u.name.trim().toUpperCase()) : line(34)}</p><p>${Q('t.dept', { name: val('department', 16) })}</p></div>
<div class="t-ok"><p><b>${Q('t.approve')}</b></p><p>${has('approverRole') ? esc(pr.approverRole.trim()) : Q('t.approverRole')}</p><p>${val('approver')} ${line(10)}</p><p>${Q('t.date', { year: y })}</p></div>
<div class="t-mid"><p class="t-type">${has('subject') ? Q('t.subjType', { name: esc(pr.subject.trim().toLocaleUpperCase()) }) : Q('t.type')}</p><p class="t-topic">${L('t.topic', { topic: esc(cap(topic)) })}</p></div>
<table class="codes"><tbody>${codes.map(([k, f]) => `<tr><td><b>${Q(`t.${k}`)}</b></td><td>${val(f, 30)}</td></tr>`).join('')}</tbody></table>
<p class="t-city">${esc(has('city') ? pr.city.trim() : L('city'))} — ${y}</p>
</div>`
}

function qollanma(topic, { lesson, count, tests }, pr) {
  const T = esc(cap(topic))
  const has = (k) => String(pr[k] ?? '').trim()
  const kind = LESSONS.includes(lesson) ? lesson : 'amaliy'
  const u = uniOf(pr).name.trim()
  const up = (s) => s.toLocaleUpperCase()
  // the share of the words each section gets (the AI's budget follows these weights; 4 ≈ a page)
  const body = Math.max(4, count - 3 - Math.ceil(tests / 8))
  const wTheory = Math.max(8, Math.round(body * 0.55 * 4))
  const wPractice = Math.max(5, Math.round(body * 0.3 * 4))
  // Laid out like an approved departmental manual: the title page alone, then one continuous text —
  // reviewers and author, the class («1-LABORATORIYA MAŞĞULOTI»), its aim and outcomes, theory,
  // the practical part with its tasks, cases, tests, review questions and references.
  const pages = [
    qollanmaTitul(topic, pr),
    `<div class="ql-front">` +
      lead(Q('reviewers')) +
      p(has('reviewers') ? esc(pr.reviewers.trim()) : line(40)) +
      lead(Q('author'), `${has('fullName') ? esc(pr.fullName.trim()) : line(20)}${has('position') ? ` — ${esc(pr.position.trim())}` : ''}`) +
      p(Q('approved', { dept: has('department') ? esc(pr.department.trim()) : line(16), uni: u ? esc(u) : line(24), year: esc(pr.year || year()) })) +
      `</div>` +
      `<h1 class="ql-lesson">${up(lessonLabel(kind))}</h1>` +
      `<p class="ql-topic"><b>${L('t.topic', { topic: T })}</b></p>` +
      lead(Q('goal')) +
      phint(Q('goalHint'), 1) +
      lead(Q('know')) +
      lhint(Q('knowHint'), true) +
      lead(Q('can')) +
      lhint(Q('canHint'), true) +
      lead(Q('equip')) +
      phint(Q(kind === 'laboratoriya' ? 'equipLabHint' : 'equipHint'), 1) +
      h1(Q('H.theory')) +
      bhint(Q('theoryHint', { T }), wTheory) +
      h1(Q(`H.practice.${kind === 'laboratoriya' ? 'amaliy' : kind}`)) +
      bhint(Q(`practiceHint.${kind}`), wPractice) +
      h1(up(Q('cases'))) +
      bhint(Q('casesHint'), 2) +
      h1(Q('H.tests')) +
      thint(Q('testsHint', { n: tests }), tests) +
      `<h2 class="ql-center">${Q('H.control')}</h2>` +
      lhint(Q('controlHint'), true) +
      phint(`${Q('methods')} ${Q('methodsHint')}`, 1) +
      lead(`${cap(L('H.refs').toLocaleLowerCase())}:`) +
      lhint(Q('refsHint'), true) +
      lead(Q('sites')) +
      lhint(Q('sitesHint'), true),
  ]
  return { name: Q('name', { topic: cap(topic) }), pages, estPages: count }
}

/* ───────────── registry (keyed by CREATE ids) ─────────────
 * Display texts are getters so they follow the interface language. */

const stepper = (key, options, unitKey) => ({ key, kind: 'stepper', options, get unit() { return L(`unit.${unitKey}`) } })
const choice = (key, options, format = (v) => v) => ({ key, kind: 'choice', options, format })
/** Adds label / placeholder / examples getters (spreading would freeze them in one language). */
const withTexts = (bp, prefix, label = 'topicLabel') =>
  Object.defineProperties(bp, {
    label: { get: () => L(label), enumerable: true },
    placeholder: { get: () => L(`${prefix}.ph`), enumerable: true },
    examples: { get: () => LL(`${prefix}.ex`), enumerable: true },
  })

export const BLUEPRINTS = {
  Prezentatsiya: withTexts(
    {
      format: 'slides',
      controls: [
        stepper('plans', Array.from({ length: PLAN_MAX }, (_, i) => i + 1), 'plan'),
        Object.assign(stepper('count', Array.from({ length: 26 }, (_, i) => i + 5), 'slide'), { min: (o) => o.plans + PLAN_FIXED }),
      ],
      defaults: { plans: 4, count: 10 },
      lang: true, // the presentation can be written in another language than the interface
      outline: (o) => L('ui.presentation.outline', { agenda: L('ui.agendaArrow'), n: o.plans }),
      build: (topic, o, pr) => planDeck(topic, { plans: o.plans, slides: o.count }, pr),
    },
    'ui.presentation',
  ),
  Referat: withTexts(
    {
      format: 'doc',
      // presets plus any number the user types (3–60 pages)
      controls: [Object.assign(stepper('count', [5, 10, 15, 20, 25, 30], 'page'), { kind: 'pages', low: 3, high: 60 })],
      defaults: { count: 10 },
      lang: true,
      titul: true,
      outline: (o) => L('ui.referat.outline', { n: o.count <= 6 ? 2 : o.count <= 12 ? 3 : 4 }),
      meta: (o) => L('ui.referat.meta', { n: o.count }),
      build: referat,
    },
    'ui.referat',
  ),
  'Kurs işi': withTexts(
    {
      format: 'doc',
      controls: [Object.assign(stepper('count', [20, 25, 30, 35, 40, 50], 'page'), { kind: 'pages', low: 10, high: 100 }), choice('chapters', [2, 3], (v) => L('ui.kurs.chapters', { n: v }))],
      defaults: { count: 30, chapters: 2 },
      lang: true,
      titul: true,
      outline: (o) => L('ui.kurs.outline', { ch: L('ui.kurs.chapters', { n: o.chapters }) }),
      meta: (o) => `A4 · ${L('ui.kurs.chapters', { n: o.chapters })} · ${L('pages', { n: o.count })}`,
      build: kursIshi,
    },
    'ui.kurs',
  ),
  'Mustaqil iş': withTexts( // i18n-ignore (type id)
    {
      format: 'doc',
      controls: [Object.assign(stepper('count', [5, 10, 15, 20, 25, 30], 'page'), { kind: 'pages', low: 5, high: 30 })],
      defaults: { count: 10 },
      lang: true,
      titul: true,
      outline: (o) => L('ui.referat.outline', { n: o.count <= 6 ? 2 : o.count <= 12 ? 3 : 4 }),
      meta: (o) => L('ui.referat.meta', { n: o.count }),
      build: (topic, o, pr) => referat(topic, o, pr, WORDS['Mustaqil iş']), // i18n-ignore (type id)
    },
    'ui.mi',
  ),
  'Diplom işi': withTexts( // i18n-ignore (type id)
    {
      format: 'doc',
      controls: [Object.assign(stepper('count', [50, 60, 70, 80, 90, 100], 'page'), { kind: 'pages', low: 40, high: 120 }), choice('chapters', [2, 3], (v) => L('ui.kurs.chapters', { n: v }))],
      defaults: { count: 70, chapters: 3 },
      lang: true,
      titul: true,
      outline: (o) => L('ui.kurs.outline', { ch: L('ui.kurs.chapters', { n: o.chapters }) }),
      meta: (o) => `A4 · ${L('ui.kurs.chapters', { n: o.chapters })} · ${L('pages', { n: o.count })}`,
      build: (topic, o, pr) => kursIshi(topic, o, pr, WORDS['Diplom işi']), // i18n-ignore (type id)
    },
    'ui.kurs',
  ),
  Dissertatsiya: withTexts(
    {
      format: 'doc',
      controls: [Object.assign(stepper('count', [80, 90, 100, 110, 120], 'page'), { kind: 'pages', low: 60, high: 120 }), choice('chapters', [2, 3], (v) => L('ui.kurs.chapters', { n: v }))],
      defaults: { count: 100, chapters: 3 },
      lang: true,
      titul: true,
      outline: (o) => L('ui.kurs.outline', { ch: L('ui.kurs.chapters', { n: o.chapters }) }),
      meta: (o) => `A4 · ${L('ui.kurs.chapters', { n: o.chapters })} · ${L('pages', { n: o.count })}`,
      build: (topic, o, pr) => kursIshi(topic, o, pr, WORDS.Dissertatsiya),
    },
    'ui.kurs',
  ),
  Maqola: withTexts(
    {
      format: 'doc',
      controls: [Object.assign(stepper('count', [3, 5, 8, 10, 15], 'page'), { kind: 'pages', low: 3, high: 20 })],
      defaults: { count: 5 },
      lang: true,
      titul: true,
      outline: (o) => L('ui.referat.outline', { n: o.count <= 6 ? 2 : o.count <= 12 ? 3 : 4 }),
      meta: (o) => L('ui.referat.meta', { n: o.count }),
      build: (topic, o, pr) => referat(topic, o, pr, WORDS.Maqola),
    },
    'ui.referat',
  ),
  'Dars işlanma': withTexts(
    {
      format: 'doc',
      controls: [
        choice('grade', ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', 'OTM'], gradeLabel),
        choice('minutes', [45, 80], (v) => L('d.minutes', { n: v })),
      ],
      defaults: { grade: '5', minutes: 45 },
      outline: () => L('ui.dars.outline'),
      meta: (o) => L('ui.dars.meta', { grade: gradeLabel(o.grade), minutes: L('d.minutes', { n: o.minutes }) }),
      build: darsIshlanma,
    },
    'ui.dars', 'ui.dars.label',
  ),
  [QL]: withTexts(
    {
      format: 'doc',
      controls: [
        choice('lesson', LESSONS, lessonLabel),
        Object.assign(stepper('count', [10, 15, 20, 25, 30, 40], 'page'), { kind: 'pages', low: 8, high: 60 }),
        choice('tests', [5, 10, 15, 20, 30], (v) => Q('testsN', { n: v })),
      ],
      defaults: { lesson: 'amaliy', count: 15, tests: 10 },
      lang: true,
      titul: true,
      outline: () => Q('ui.outline'),
      meta: (o) => `${lessonLabel(o.lesson)} · ${Q('testsN', { n: o.tests })} · ${L('pages', { n: o.count })}`,
      build: qollanma,
    },
    'ql.ui', 'ql.ui.label',
  ),
  'Biznes reja': withTexts(
    {
      format: 'doc',
      controls: [choice('years', [1, 3, 5], (v) => L('b.yearsForecast', { n: v }))],
      defaults: { years: 3 },
      outline: () => L('ui.biz.outline'),
      meta: (o) => L('ui.biz.meta', { f: L('b.yearsForecast', { n: o.years }) }),
      build: biznesReja,
    },
    'ui.biz', 'ui.biz.label',
  ),
  Hisobot: withTexts(
    {
      format: 'slides',
      controls: [stepper('count', [6, 8, 10, 12], 'slide'), choice('period', PERIODS, periodLabel)],
      defaults: { count: 8, period: 'Çoraklik' },
      outline: () => L('ui.report.outline'),
      build: report,
    },
    'ui.report', 'ui.report.label',
  ),
  Taklifnoma: withTexts(
    {
      format: 'card',
      controls: [choice('event', EVENTS, eventLabel)],
      defaults: { event: 'Nikoh töyi' },
      outline: () => L('ui.invite.outline'),
      build: invitation,
    },
    'ui.invite', 'ui.invite.label',
  ),
  Portfolio: withTexts(
    {
      format: 'slides',
      controls: [stepper('count', [2, 3, 4, 5, 6, 8], 'project')],
      defaults: { count: 4 },
      outline: (o) => L('ui.portfolio.outline', { n: o.count }),
      build: portfolio,
    },
    'ui.portfolio', 'ui.portfolio.label',
  ),
}

export const blueprintOf = (id) => BLUEPRINTS[id] ?? BLUEPRINTS.Prezentatsiya

/** Page break used between document pages (editor shows a divider; print/Word start a new page). */
export const PAGE_BREAK = '<hr class="pb">'
export const docHtml = (pages) => pages.join(PAGE_BREAK)
