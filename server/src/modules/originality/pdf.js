// The PDF of a report: summary numbers, sources with links, the text with the found sentences
// coloured (plagiarism) or the paragraphs with their AI estimate. Drawn with pdf-lib and Noto Sans
// (Latin with ö ğ ş ç, Cyrillic). Labels follow the report's language (uz / ru / en, others English).
import { readFile } from 'node:fs/promises'
import { PDFDocument, PDFName, PDFString, rgb } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'

const FONT_DIR = new URL('../../../assets/fonts/', import.meta.url)
let fonts = null
const loadFonts = async () => (fonts ??= Promise.all([readFile(new URL('NotoSans-Regular.ttf', FONT_DIR)), readFile(new URL('NotoSans-Bold.ttf', FONT_DIR))]))

// i18n-ignore-start (PDF labels per report language)
const L = {
  uz: {
    title: { plagiarism: 'Plagiat tekşiruvi hisoboti', ai: 'AI matn tahlili hisoboti', humanize: 'Qalam Humanizer natijasi' },
    doc: 'Hujjat', date: 'Sana', words: 'Sözlar', id: 'Hisobot ID',
    similarity: 'Öxşaşlik', original: 'Original', sources: 'Topilgan manbalar', text: 'Matn',
    match: 'Köçirilgan', partial: 'Qisman öxşaş', excluded: 'Hisobga olinmagan (iqtibos / adabiyotlar)', none: 'Internetda mos manba topilmadi.',
    searched: 'Tekşirilgan iboralar: {n} · öqilgan sahifalar: {p} · qidiruv: {s}',
    aiProb: 'AI ehtimoli', humanProb: 'Inson yozgan ehtimoli', paragraphs: 'Paragraflar böyiça', summary: 'Xulosa',
    stats: 'Yoziş körsatkiçlari', avg: 'Örtaça gap uzunligi', burst: 'Gap uzunligi xilma-xilligi', lexical: 'Lug‘at boyligi', repeats: 'Takroriy iboralar',
    band: { ai: 'AI yozgan bölişi ehtimoli yuqori', human: 'Inson yozgan bölişi ehtimoli yuqori', mixed: 'Aniq emas / aralaş' },
    aiNote: 'Diqqat: AI detektorlari xato qilişi mumkin. Bu natija taxminiy baho, isbot emas — uni heç kimni ayblaş uçun yagona asos qilib olmang.',
    plagNote: 'Natija faqat internetda oçiq bölgan va qidiruv tizimi topgan sahifalar bilan solişitirilgan. Yopiq bazalar va boşqa talabalarning işlari tekşirilmagan.',
    rewrite: 'Qayta yozilgan matn', lost: 'Diqqat: quyidagilar yangi matnda topilmadi, tekşiring:', style: 'Uslub', page: 'Bet',
  },
  ru: {
    title: { plagiarism: 'Отчёт о проверке на плагиат', ai: 'Отчёт об анализе ИИ-текста', humanize: 'Результат Qalam Humanizer' },
    doc: 'Документ', date: 'Дата', words: 'Слов', id: 'ID отчёта',
    similarity: 'Сходство', original: 'Оригинальность', sources: 'Найденные источники', text: 'Текст',
    match: 'Скопировано', partial: 'Частично похоже', excluded: 'Не учтено (цитаты / литература)', none: 'Совпадающих источников в интернете не найдено.',
    searched: 'Проверено фраз: {n} · прочитано страниц: {p} · поиск: {s}',
    aiProb: 'Вероятность ИИ', humanProb: 'Вероятность, что писал человек', paragraphs: 'По абзацам', summary: 'Вывод',
    stats: 'Показатели текста', avg: 'Средняя длина предложения', burst: 'Разнообразие длины предложений', lexical: 'Богатство словаря', repeats: 'Повторяющиеся фразы',
    band: { ai: 'Вероятно, написано ИИ', human: 'Вероятно, написано человеком', mixed: 'Неясно / смешанный' },
    aiNote: 'Внимание: детекторы ИИ ошибаются. Это приблизительная оценка, а не доказательство — не используйте её как единственное основание для обвинений.',
    plagNote: 'Текст сравнивался только с открытыми страницами, найденными поисковой системой. Закрытые базы и работы других студентов не проверялись.',
    rewrite: 'Переписанный текст', lost: 'Внимание: в новом тексте не найдено, проверьте:', style: 'Стиль', page: 'Стр.',
  },
  en: {
    title: { plagiarism: 'Plagiarism check report', ai: 'AI writing analysis report', humanize: 'Qalam Humanizer result' },
    doc: 'Document', date: 'Date', words: 'Words', id: 'Report ID',
    similarity: 'Similarity', original: 'Original', sources: 'Sources found', text: 'Text',
    match: 'Copied', partial: 'Partly similar', excluded: 'Not counted (quotations / references)', none: 'No matching sources were found on the web.',
    searched: 'Phrases checked: {n} · pages read: {p} · search: {s}',
    aiProb: 'AI probability', humanProb: 'Human-written probability', paragraphs: 'By paragraph', summary: 'Summary',
    stats: 'Writing measures', avg: 'Average sentence length', burst: 'Sentence length variety', lexical: 'Vocabulary richness', repeats: 'Repeated phrases',
    band: { ai: 'Likely AI-generated', human: 'Likely human-written', mixed: 'Unclear / mixed' },
    aiNote: 'Note: AI detectors make mistakes. This is an estimate, not proof — never use it as the only basis for accusing anyone.',
    plagNote: 'The text was compared only with public web pages a search engine found. Closed databases and other students’ papers were not checked.',
    rewrite: 'Rewritten text', lost: 'Note: these were not found in the new text, please check:', style: 'Style', page: 'Page',
  },
}
// i18n-ignore-end

const C = {
  ink: rgb(0.07, 0.08, 0.1),
  mute: rgb(0.42, 0.45, 0.5),
  line: rgb(0.88, 0.89, 0.91),
  lime: rgb(0.776, 0.957, 0.196), // #C6F432 brand
  red: rgb(0.99, 0.82, 0.82),
  redInk: rgb(0.75, 0.1, 0.1),
  amber: rgb(1, 0.92, 0.7),
  amberInk: rgb(0.62, 0.4, 0),
  green: rgb(0.1, 0.55, 0.3),
  gray: rgb(0.93, 0.94, 0.95),
}

const fill = (s, vars) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ''))

/** Characters Noto Sans can't draw (emoji, rare symbols) become spaces. */
const safe = (font, s) => {
  const set = font.getCharacterSet?.()
  const ok = set ? new Set(set) : null
  return [...String(s ?? '').replace(/[\t\r]/g, ' ')].map((ch) => (ok && !ok.has(ch.codePointAt(0)) && ch !== '\n' ? ' ' : ch)).join('')
}

export async function reportPdf(row) {
  const t = L[row.lang] ?? L[String(row.lang).startsWith('uz') ? 'uz' : 'en'] ?? L.en
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const [reg, bold] = await loadFonts()
  const F = await doc.embedFont(reg, { subset: true })
  const B = await doc.embedFont(bold, { subset: true })
  doc.setTitle(`${t.title[row.kind]} — ${row.title || row.id}`)
  doc.setProducer('QalamAI Originality Suite')
  doc.setCreator('qalamai.uz')

  const W = 595.28
  const H = 841.89
  const M = 48
  let page
  let y
  const newPage = () => {
    page = doc.addPage([W, H])
    y = H - M
  }
  newPage()
  const need = (h) => {
    if (y - h < M + 20) newPage()
  }

  /** Wrapped text; `runs` = [{ text, bg?, color?, font? }] flowing together. */
  function flow(runs, { size = 10.5, lead = 1.5, x0 = M, width = W - 2 * M } = {}) {
    const lh = size * lead
    const tokens = []
    for (const r of runs) {
      const font = r.font ?? F
      for (const part of safe(font, r.text).split(/(\s+)/)) if (part) tokens.push({ ...r, font, text: part })
    }
    let line = []
    let lw = 0
    const flush = () => {
      need(lh)
      let x = x0
      // trailing spaces are not drawn
      while (line.length && /^\s+$/.test(line[line.length - 1].text)) line.pop()
      for (const tk of line) {
        const w = tk.font.widthOfTextAtSize(tk.text, size)
        if (tk.bg) page.drawRectangle({ x, y: y - size * 0.32, width: w, height: size * 1.32, color: tk.bg })
        if (!/^\s+$/.test(tk.text)) page.drawText(tk.text, { x, y, size, font: tk.font, color: tk.color ?? C.ink })
        x += w
      }
      y -= lh
      line = []
      lw = 0
    }
    for (const tk of tokens) {
      if (tk.text.includes('\n')) {
        flush()
        continue
      }
      let w = tk.font.widthOfTextAtSize(tk.text, size)
      if (/^\s+$/.test(tk.text)) {
        if (!line.length) continue
        tk.text = ' '
        w = tk.font.widthOfTextAtSize(' ', size)
      }
      if (lw + w > width && line.length) flush()
      // a single word wider than the line is cut by characters
      if (w > width) {
        let piece = ''
        for (const ch of tk.text) {
          if (tk.font.widthOfTextAtSize(piece + ch, size) > width) {
            line.push({ ...tk, text: piece })
            flush()
            piece = ''
          }
          piece += ch
        }
        tk.text = piece
        w = tk.font.widthOfTextAtSize(piece, size)
      }
      line.push(tk)
      lw += w
    }
    if (line.length) flush()
  }

  const heading = (s, size = 13) => {
    need(size * 2.4)
    y -= size * 0.6
    page.drawText(safe(B, s), { x: M, y, size, font: B, color: C.ink })
    y -= size * 1.1
  }
  const rule = () => {
    need(12)
    page.drawLine({ start: { x: M, y: y + 4 }, end: { x: W - M, y: y + 4 }, thickness: 0.7, color: C.line })
    y -= 8
  }
  function link(url, label, size = 9) {
    const text = safe(F, label).slice(0, 110)
    need(size * 1.5)
    page.drawText(text, { x: M + 18, y, size, font: F, color: rgb(0.1, 0.3, 0.75) })
    const w = F.widthOfTextAtSize(text, size)
    const annot = doc.context.obj({
      Type: 'Annot', Subtype: 'Link', Rect: [M + 18, y - 2, M + 18 + w, y + size], Border: [0, 0, 0],
      A: { Type: 'Action', S: 'URI', URI: PDFString.of(url) },
    })
    const ref = doc.context.register(annot)
    const annots = page.node.lookup(PDFName.of('Annots'))
    if (annots) annots.push(ref)
    else page.node.set(PDFName.of('Annots'), doc.context.obj([ref]))
    y -= size * 1.5
  }
  function bigNumber(label, value, color, x) {
    page.drawText(safe(F, label), { x, y, size: 9.5, font: F, color: C.mute })
    page.drawText(`${value}%`, { x, y: y - 30, size: 28, font: B, color })
  }

  /* ── header ── */
  page.drawRectangle({ x: 0, y: H - 6, width: W, height: 6, color: C.lime })
  page.drawText('qalam ai', { x: M, y, size: 15, font: B, color: C.ink })
  page.drawText('Originality Suite', { x: M + B.widthOfTextAtSize('qalam ai ', 15), y, size: 10, font: F, color: C.mute })
  y -= 34
  page.drawText(safe(B, t.title[row.kind]), { x: M, y, size: 19, font: B, color: C.ink })
  y -= 24
  const meta = [
    [t.doc, row.title || '—'],
    [t.date, new Date(row.finishedAt ?? row.createdAt).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'],
    [t.words, String(row.words)],
    [t.id, row.id],
  ]
  for (const [k, v] of meta) {
    page.drawText(safe(F, `${k}:`), { x: M, y, size: 9.5, font: F, color: C.mute })
    page.drawText(safe(F, v).slice(0, 90), { x: M + 80, y, size: 9.5, font: F, color: C.ink })
    y -= 14
  }
  y -= 10
  rule()

  const r = row.result ?? {}
  if (row.kind === 'plagiarism') {
    y -= 8
    bigNumber(t.similarity, r.similarity ?? 0, (r.similarity ?? 0) >= 30 ? C.redInk : (r.similarity ?? 0) >= 15 ? C.amberInk : C.green, M)
    bigNumber(t.original, Math.round((100 - (r.similarity ?? 0)) * 10) / 10, C.green, M + 170)
    y -= 48
    flow([{ text: fill(t.searched, { n: r.searched ?? 0, p: r.pagesRead ?? 0, s: r.provider ?? '—' }), color: C.mute }], { size: 9 })
    // legend
    need(16)
    let lx = M
    for (const [bg, label] of [[C.red, t.match], [C.amber, t.partial], [C.gray, t.excluded]]) {
      page.drawRectangle({ x: lx, y: y - 2, width: 10, height: 10, color: bg })
      page.drawText(safe(F, label), { x: lx + 14, y, size: 8.5, font: F, color: C.mute })
      lx += 26 + F.widthOfTextAtSize(safe(F, label), 8.5)
    }
    y -= 18

    heading(t.sources)
    if (!r.sources?.length) flow([{ text: t.none, color: C.mute }], { size: 10 })
    ;(r.sources ?? []).forEach((s, i) => {
      need(30)
      flow([{ text: `${i + 1}. `, font: B }, { text: `${s.title || s.url}  —  `, font: B }, { text: `${s.pct}%`, font: B, color: C.redInk }], { size: 10 })
      link(s.url, s.url)
    })

    heading(t.text)
    let para = -1
    let runs = []
    const out = () => {
      if (runs.length) flow(runs, { size: 10.5 })
      y -= 4
      runs = []
    }
    for (const s of r.sentences ?? []) {
      if (s.p !== para) {
        out()
        para = s.p
      }
      const bg = s.m === 'match' ? C.red : s.m === 'partial' ? C.amber : s.biblio || s.quoted ? C.gray : null
      runs.push({ text: s.t, bg })
      if (s.s != null) runs.push({ text: ` [${s.s + 1}]`, font: B, color: s.m === 'match' ? C.redInk : C.amberInk })
      runs.push({ text: ' ' })
    }
    out()
    y -= 6
    rule()
    flow([{ text: t.plagNote, color: C.mute }], { size: 8.5 })
  } else if (row.kind === 'ai') {
    y -= 8
    bigNumber(t.aiProb, r.ai ?? 0, (r.ai ?? 0) >= 70 ? C.redInk : (r.ai ?? 0) <= 30 ? C.green : C.amberInk, M)
    bigNumber(t.humanProb, r.human ?? 0, C.green, M + 170)
    y -= 48
    flow([{ text: t.band[r.band] ?? '', font: B }], { size: 11 })
    y -= 4
    need(40)
    page.drawRectangle({ x: M, y: y - 26, width: W - 2 * M, height: 38, color: C.amber })
    const keep = y
    y -= 2
    flow([{ text: t.aiNote, color: C.ink }], { size: 9, x0: M + 8, width: W - 2 * M - 16 })
    y = Math.min(y, keep - 34)
    if (r.summary) {
      heading(t.summary)
      flow([{ text: r.summary }], { size: 10.5 })
    }
    if (r.signals?.length) flow(r.signals.map((s) => ({ text: `•  ${s}\n` })), { size: 10 })
    if (r.stats) {
      heading(t.stats)
      for (const [k, v] of [[t.avg, r.stats.avgSentence], [t.burst, r.stats.burstiness], [t.lexical, r.stats.lexical], [t.repeats, r.stats.repeats]]) flow([{ text: `${k}: `, color: C.mute }, { text: String(v), font: B }], { size: 10 })
    }
    heading(t.paragraphs)
    ;(r.paragraphs ?? []).forEach((p, i) => {
      const bg = p.ai == null ? null : p.ai >= 70 ? C.red : p.ai >= 40 ? C.amber : null
      need(40)
      flow([{ text: `${i + 1}.  `, font: B }, { text: p.ai == null ? '—' : `AI ${p.ai}%`, font: B, color: p.ai >= 70 ? C.redInk : p.ai >= 40 ? C.amberInk : C.green }, { text: p.why ? `  —  ${p.why}` : '', color: C.mute }], { size: 9.5 })
      flow([{ text: p.t, bg }], { size: 10 })
      y -= 6
    })
  } else {
    if (r.style) flow([{ text: `${t.style}: `, color: C.mute }, { text: r.style, font: B }], { size: 10 })
    if (r.lost?.length) {
      y -= 4
      flow([{ text: t.lost, font: B, color: C.amberInk }], { size: 9.5 })
      flow([{ text: r.lost.join('  ·  '), color: C.amberInk }], { size: 9.5 })
    }
    heading(t.rewrite)
    for (const p of String(r.text ?? '').split(/\n\s*\n/)) {
      flow([{ text: p.replace(/\n/g, ' ') }], { size: 10.5 })
      y -= 6
    }
  }

  // page numbers
  const pages = doc.getPages()
  pages.forEach((p, i) => {
    const s = `${t.page} ${i + 1} / ${pages.length}  ·  qalamai.uz`
    p.drawText(s, { x: W - M - F.widthOfTextAtSize(s, 8), y: 24, size: 8, font: F, color: C.mute })
  })
  return Buffer.from(await doc.save())
}
