// A document of the file editor (HTML) → a real Word file (.docx, Office Open XML), in the browser.
// The page follows the university standard the editor draws: A4, margins 2 / 1.5 / 2 / 3 cm,
// Times New Roman 14 pt, 1.5 line spacing, a 1.25 cm first-line indent, justified text, page
// numbers at the bottom from page 2 (the title page has none). Headings are Word headings (so the
// navigation pane and an inserted table of contents work), lists are Word lists, tables are Word
// tables, and the generated documents' own blocks (title page, «TASDIQLAYMAN», formulas, table
// captions, tests) keep their layout.
import {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, Footer, HeadingLevel, ImageRun, LevelFormat, Packer, PageBorderDisplay,
  PageBorderOffsetFrom, PageBreak, PageNumber, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, VerticalAlign, WidthType,
} from 'docx'

const FONT = 'Times New Roman'
const CM = (n) => Math.round(n * 567) // twips
const SIZE = 28 // half-points: 14 pt
const LINE = 360 // 1.5 lines
const INDENT = CM(1.25)
const CONTENT_PX = Math.round(((21 - 3 - 1.5) / 2.54) * 96) // text width at 96 dpi

const ALIGN = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED, start: AlignmentType.LEFT, end: AlignmentType.RIGHT }
const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
const LINE_BORDER = { style: BorderStyle.SINGLE, size: 4, color: '000000' }
const has = (el, cls) => el.classList?.contains(cls)
/** Document design of an element (src/docStyles.js: ds-frame, ds-lines …), or null. */
const dsOf = (el) => /\bds-(classic|frame|lines|official|modern)\b/.exec(el?.getAttribute?.('class') ?? '')?.[1] ?? null
const rule = (style, size) => ({ style, size, color: '000000', space: 6 })
const THICK = rule(BorderStyle.DOUBLE, 12)
const THIN = rule(BorderStyle.SINGLE, 6)
const BAR = { style: BorderStyle.SINGLE, size: 36, color: '000000', space: 10 }

/** Picture of an <img> (data: address) → PNG bytes and its size, or null when it cannot be read. */
async function readImage(src) {
  try {
    const img = new Image()
    img.src = src
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    canvas.getContext('2d').drawImage(img, 0, 0)
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'))
    if (!blob) return null
    return { data: new Uint8Array(await blob.arrayBuffer()), w: img.naturalWidth, h: img.naturalHeight }
  } catch {
    return null
  }
}

/**
 * @param {string} html the editor's document (pages split by <hr class="pb">)
 * @param {{ title?: string }} [o]
 * @returns {Promise<Blob>}
 */
export async function htmlToDocx(html, { title = '' } = {}) {
  const root = new DOMParser().parseFromString(`<div id="qai-docx">${html}</div>`, 'text/html').getElementById('qai-docx')

  // pictures are read first (decoding is asynchronous); the walk below is synchronous
  const images = new Map()
  for (const img of root.querySelectorAll('img[src^="data:image/"]')) {
    if (!images.has(img.src)) images.set(img.src, await readImage(img.src))
  }

  let listInstance = 0
  const out = []
  // a page break starts the next top-level paragraph on a new page (an empty paragraph holding the
  // break would leave a blank line at the top of that page)
  let pageBreak = false
  const brk = (ctx) => {
    if (!pageBreak || ctx.cell) return {}
    pageBreak = false
    return { pageBreakBefore: true }
  }

  /* ───── inline text ───── */

  /** Runs of an element's inline content; `f` carries bold / italics / … down the tree. */
  function runs(node, f = {}) {
    const list = []
    for (const n of node.childNodes) {
      if (n.nodeType === 3) {
        let text = n.textContent.replace(/[\t\n\r ]+/g, ' ')
        if (f.upper) text = text.toLocaleUpperCase()
        if (text) list.push(new TextRun({ text, bold: f.bold, italics: f.italics, underline: f.underline ? {} : undefined, strike: f.strike, subScript: f.sub, superScript: f.sup, color: f.color, size: f.size, font: FONT }))
        continue
      }
      if (n.nodeType !== 1) continue
      const tag = n.tagName
      if (tag === 'BR') {
        list.push(new TextRun({ break: 1 }))
        continue
      }
      if (tag === 'IMG') {
        const pic = images.get(n.src)
        if (pic) {
          const w = Math.min(pic.w, CONTENT_PX)
          list.push(new ImageRun({ type: 'png', data: pic.data, transformation: { width: w, height: Math.round((pic.h * w) / pic.w) } }))
        }
        continue
      }
      if (/^(UL|OL|TABLE|P|H[1-6]|DIV|BLOCKQUOTE|HR)$/.test(tag)) continue // blocks are handled by the caller
      const g = { ...f }
      if (tag === 'B' || tag === 'STRONG') g.bold = true
      if (tag === 'I' || tag === 'EM') g.italics = true
      if (tag === 'U') g.underline = true
      if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') g.strike = true
      if (tag === 'SUB') g.sub = true
      if (tag === 'SUP') g.sup = true
      if (has(n, 'hint')) {
        g.color = '6B7280'
        g.italics = true
      }
      if (tag === 'A' && /^(https?:|mailto:)/i.test(n.getAttribute('href') ?? '')) {
        list.push(new ExternalHyperlink({ link: n.getAttribute('href'), children: runs(n, { ...g, color: '1D4ED8', underline: true }) }))
        continue
      }
      list.push(...runs(n, g))
    }
    return list
  }

  /** Inline children up to the first block child, and the block children (for <li> and <td>). */
  const blockChildren = (el) => [...el.children].filter((c) => /^(UL|OL|TABLE|P|H[1-6]|DIV|BLOCKQUOTE)$/.test(c.tagName))

  /* ───── paragraphs ───── */

  /** Paragraph settings for an element in its context (title page, table cell …). */
  function paraOf(el, ctx) {
    const style = el.getAttribute?.('style') ?? ''
    const align = /text-align:\s*(\w+)/i.exec(style)?.[1]
    const o = { alignment: ALIGN.justify, indent: { firstLine: INDENT }, spacing: { line: LINE, before: 0, after: 0 }, f: {} }
    if (ctx.cell) {
      o.alignment = ALIGN.left
      o.indent = undefined
      o.spacing = { line: 240, before: 0, after: 0 }
      o.f.size = ctx.small ? 24 : SIZE
    }
    if (ctx.titul) {
      o.alignment = ctx.ds === 'modern' ? ALIGN.left : ALIGN.center
      o.indent = undefined
      if (ctx.top) {
        o.f.bold = true
        o.f.upper = true
      }
      if (ctx.ok) {
        o.indent = { left: CM(8) }
        if (!ctx.manual) o.alignment = ALIGN.left
      }
      if (ctx.who) {
        o.alignment = ALIGN.left
        o.indent = { left: CM(8) }
        o.spacing.before = 160
      }
      if (has(el, 't-fac')) {
        o.f.bold = false
        o.f.upper = false
        o.spacing.before = 120
      }
      if (has(el, 't-type')) {
        o.f.bold = true
        o.f.size = ctx.manual ? 32 : 56
        // an approval block above it already takes part of the room
        if (!ctx.manual) o.spacing.before = ctx.hasOk ? 1200 : 3000
      }
      if (has(el, 't-subj')) {
        if (ctx.manual) {
          o.f.bold = true
          o.f.upper = true
        } else o.f.italics = true
      }
      if (has(el, 't-topic')) {
        o.f.bold = true
        o.spacing.before = ctx.manual ? 160 : 360
      }
      if (has(el, 't-city')) {
        o.f.bold = true
        o.spacing.before = ctx.manual ? 2400 : 1600
      }
      // designs: rules between the blocks (Akademik), a bold bar beside the title (Zamonaviy)
      if (ctx.ds === 'lines') {
        if (ctx.top && !el.nextElementSibling) o.border = { bottom: THICK }
        if (ctx.mid && !el.previousElementSibling) o.border = { ...o.border, top: THIN }
        if (ctx.mid && !el.nextElementSibling) o.border = { ...o.border, bottom: THIN }
        if (has(el, 't-city')) o.border = { top: THICK }
      }
      if (ctx.ds === 'modern' && ctx.mid) {
        o.border = { left: BAR }
        o.indent = { left: CM(0.5) }
      }
    } else if (ctx.ok) {
      // a lesson plan's «TASDIQLAYMAN» block, on the right half of the page
      o.alignment = ALIGN.left
      o.indent = { left: CM(9) }
    }
    if (has(el, 'hint')) {
      o.indent = undefined
      o.alignment = ALIGN.left
      o.f.italics = true
      o.f.color = '6B7280'
    }
    if (has(el, 'formula')) {
      o.alignment = ALIGN.center
      o.indent = undefined
      o.f.italics = true
      o.spacing = { line: LINE, before: 120, after: 120 }
    }
    if (has(el, 'where')) o.f.italics = true
    if (has(el, 'tcap')) {
      o.alignment = ALIGN.center
      o.indent = undefined
      o.f.bold = true
      o.spacing = { line: LINE, before: 160, after: 60 }
      o.keepNext = true
    }
    if (has(el, 'answers')) o.indent = undefined
    if (has(el, 'ql-topic')) {
      o.alignment = ALIGN.center
      o.indent = undefined
    }
    if (ctx.quote) {
      o.indent = { left: CM(1) }
      o.f.italics = true
    }
    if (align && ALIGN[align.toLowerCase()]) o.alignment = ALIGN[align.toLowerCase()]
    return o
  }

  function paragraph(el, ctx, extra = {}) {
    const { f, ...o } = paraOf(el, ctx)
    const children = runs(el, { ...f, ...(ctx.bold ? { bold: true } : {}) })
    return new Paragraph({ ...o, ...extra, ...brk(ctx), children: children.length ? children : [new TextRun({ text: '', font: FONT })] })
  }

  /* ───── blocks ───── */

  function heading(el, ctx) {
    const level = Number(el.tagName[1])
    if (ctx.cell) return paragraph(el, { ...ctx, bold: true })
    // a section heading in capitals inside a text (teaching manuals) or a centred sub-heading
    const centred = has(el, 'sec') || has(el, 'ql-center')
    const base = { keepNext: true, keepLines: true, ...brk(ctx), children: runs(el, { bold: true, upper: level === 1 || has(el, 'sec'), italics: level >= 3 }) }
    // a lesson plan's heading in a design (src/docStyles.js)
    const ds = level === 1 ? dsOf(el) : null
    if (ds === 'frame') base.border = { top: THICK, bottom: THICK, left: THICK, right: THICK }
    if (ds === 'lines') base.border = { top: THICK, bottom: THIN }
    if (ds === 'modern') return new Paragraph({ ...base, heading: HeadingLevel.HEADING_1, alignment: ALIGN.left, border: { left: BAR }, indent: { left: CM(0.4) }, spacing: { line: LINE, before: 0, after: 120 } })
    if (level === 1 || centred) return new Paragraph({ ...base, heading: level === 1 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2, alignment: ALIGN.center, spacing: { line: LINE, before: level === 1 && !has(el, 'ql-lesson') ? 0 : 200, after: 120 } })
    return new Paragraph({ ...base, heading: level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3, alignment: ALIGN.justify, indent: { firstLine: INDENT }, spacing: { line: LINE, before: 200, after: 80 } })
  }

  function list(el, ctx, level, sink) {
    const ordered = el.tagName === 'OL'
    const instance = ++listInstance
    for (const li of el.children) {
      if (li.tagName !== 'LI') continue
      const blocks = blockChildren(li)
      const lead = blocks.filter((b) => b.tagName === 'P')
      // <li><p>…</p></li> (Word imports) reads the paragraph; otherwise the li's own inline text
      const source = lead.length && !runs(li).length ? lead[0] : li
      sink.push(
        new Paragraph({
          ...brk(ctx),
          numbering: { reference: ordered ? 'num' : 'dot', level: Math.min(level, 2), instance },
          alignment: ctx.cell ? ALIGN.left : ALIGN.justify,
          spacing: { line: ctx.cell ? 240 : LINE, before: 0, after: ctx.tests ? 80 : 0 },
          children: runs(source, ctx.cell && ctx.small ? { size: 24 } : {}),
        }),
      )
      for (const b of blocks) {
        if (b === source) continue
        if (b.tagName === 'UL' || b.tagName === 'OL') list(b, ctx, level + 1, sink)
        else block(b, ctx, sink)
      }
    }
  }

  function table(el, ctx, sink) {
    if (has(el, 'codes') || (pageBreak && !ctx.cell)) sink.push(new Paragraph({ ...brk(ctx), spacing: { before: has(el, 'codes') ? 600 : 0, after: 0 }, children: [] }))
    const plain = has(el, 'toc') || has(el, 'codes')
    const small = has(el, 'grid') || has(el, 'map') || has(el, 'info') || ctx.small
    const rows = [...el.querySelectorAll(':scope > thead > tr, :scope > tbody > tr, :scope > tr, :scope > tfoot > tr')]
    if (!rows.length) return
    const cols = Math.max(1, ...rows.map((r) => [...r.children].reduce((a, c) => a + (Number(c.getAttribute('colspan')) || 1), 0)))
    const border = plain ? NONE : LINE_BORDER
    const total = 9638 // twips of text width (16.5 cm … rounded to Word's own)
    sink.push(
      new Table({
        width: has(el, 'codes') ? { size: 0, type: WidthType.AUTO } : { size: total, type: WidthType.DXA },
        columnWidths: has(el, 'codes') ? undefined : Array(cols).fill(Math.round(total / cols)),
        ...(has(el, 'codes') ? { indent: { size: CM(2), type: WidthType.DXA } } : {}),
        borders: { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border },
        rows: rows.map((tr) => {
          const head = tr.parentElement.tagName === 'THEAD'
          return new TableRow({
            tableHeader: head,
            cantSplit: true,
            children: [...tr.children].map((cell, ci) => {
              const th = cell.tagName === 'TH' || head
              const cctx = { ...ctx, cell: true, small, bold: th }
              const kids = []
              const blocks = blockChildren(cell)
              const inline = runs(cell, { bold: th || undefined, ...(small ? { size: 24 } : {}) })
              if (inline.length || !blocks.length) {
                const tocPage = has(el, 'toc') && ci === tr.children.length - 1 && ci > 0
                kids.push(
                  new Paragraph({
                    alignment: th ? ALIGN.center : tocPage ? ALIGN.right : ALIGN.left,
                    indent: has(cell, 'l2') ? { left: CM(1) } : undefined,
                    spacing: { line: plain ? LINE : 240, before: 0, after: 0 },
                    children: inline.length ? inline : [new TextRun({ text: '', font: FONT })],
                  }),
                )
              }
              for (const b of blocks) block(b, cctx, kids)
              return new TableCell({
                children: kids,
                columnSpan: Number(cell.getAttribute('colspan')) || undefined,
                rowSpan: Number(cell.getAttribute('rowspan')) || undefined,
                verticalAlign: th ? VerticalAlign.CENTER : VerticalAlign.TOP,
                margins: plain ? { top: 0, bottom: 0, left: 0, right: 120 } : { top: 40, bottom: 40, left: 100, right: 100 },
                shading: th && !plain ? { type: ShadingType.CLEAR, color: 'auto', fill: 'DBE5F1' } : undefined,
              })
            }),
          })
        }),
      }),
    )
    // Word joins two tables that touch; an empty line keeps them apart
    sink.push(new Paragraph({ spacing: { line: 240, before: 0, after: 0 }, children: [] }))
  }

  /** One block element → paragraphs / tables pushed onto `sink`. */
  function block(el, ctx, sink) {
    const tag = el.tagName
    if (tag === 'HR' || has(el, 'pb')) {
      if (ctx.cell) sink.push(new Paragraph({ children: [new PageBreak()] }))
      else pageBreak = true
      return
    }
    if (/^H[1-6]$/.test(tag)) return sink.push(heading(el, ctx))
    if (tag === 'P') return sink.push(paragraph(el, ctx))
    if (tag === 'UL' || tag === 'OL') return list(el, { ...ctx, tests: has(el, 'tests') }, 0, sink)
    if (tag === 'TABLE') return table(el, ctx, sink)
    if (tag === 'BLOCKQUOTE') return container(el, { ...ctx, quote: true }, sink)
    if (tag === 'DIV' || tag === 'SECTION') {
      const next = { ...ctx }
      if (has(el, 'titul')) {
        next.titul = true
        next.manual = has(el, 'ql')
        next.ds = dsOf(el)
        next.hasOk = Boolean(el.querySelector(':scope > .t-ok'))
      }
      if (has(el, 't-top')) next.top = true
      if (has(el, 't-mid')) next.mid = true
      if (has(el, 'ds-approve')) next.ok = true
      if (has(el, 't-ok')) next.ok = true
      if (has(el, 't-who')) next.who = true
      // a teaching manual's title page: room above «TASDIQLAYMAN» and above the subject line
      if (ctx.manual && (has(el, 't-ok') || has(el, 't-mid'))) sink.push(new Paragraph({ ...brk(ctx), spacing: { before: has(el, 't-ok') ? 600 : 1500, after: 0 }, children: [] }))
      return container(el, next, sink)
    }
    // anything else (a span or text at block level): one paragraph
    if (el.textContent.trim() || el.querySelector?.('img')) sink.push(paragraph(el, ctx))
  }

  /** A container's children: block elements as blocks, loose inline content gathered into paragraphs. */
  function container(el, ctx, sink) {
    let loose = null
    const flush = () => {
      if (loose && (loose.textContent.trim() || loose.querySelector('img'))) sink.push(paragraph(loose, ctx))
      loose = null
    }
    for (const n of [...el.childNodes]) {
      if (n.nodeType === 1 && /^(P|H[1-6]|UL|OL|TABLE|DIV|SECTION|BLOCKQUOTE|HR)$/.test(n.tagName)) {
        flush()
        block(n, ctx, sink)
      } else if (n.nodeType === 1 || (n.nodeType === 3 && n.textContent.trim())) {
        loose ??= root.ownerDocument.createElement('p')
        loose.appendChild(n.cloneNode(true))
      }
    }
    flush()
  }

  container(root, {}, out)
  // a framed title page (the teaching manual's own, or the Ramkali / Rasmiy designs): a border on the first page
  const titul = root.querySelector('.titul')
  const ds = dsOf(titul)
  const framed = titul && (ds === 'frame' || ds === 'official' || (has(titul, 'ql') && ds !== 'lines' && ds !== 'modern'))
  const frame = ds === 'official' ? { style: BorderStyle.THICK_THIN_SMALL_GAP, size: 24, color: '000000', space: 24 } : { style: BorderStyle.DOUBLE, size: 12, color: '000000', space: 24 }
  const borders = framed
    ? { pageBorders: { display: PageBorderDisplay.FIRST_PAGE, offsetFrom: PageBorderOffsetFrom.PAGE }, pageBorderTop: frame, pageBorderBottom: frame, pageBorderLeft: frame, pageBorderRight: frame }
    : undefined

  const levels = (ordered) =>
    [0, 1, 2].map((level) => ({
      level,
      format: ordered ? [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN][level] : LevelFormat.BULLET,
      text: ordered ? (level === 0 ? '%1.' : level === 1 ? '%2)' : '%3.') : ['–', '•', '◦'][level],
      alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: CM(1.25 + level * 0.75), hanging: CM(0.6) } }, run: { font: FONT } },
    }))

  const doc = new Document({
    creator: 'QalamAI',
    title,
    styles: {
      default: {
        document: { run: { font: FONT, size: SIZE, color: '000000' }, paragraph: { spacing: { line: LINE } } },
        heading1: { run: { font: FONT, size: 32, bold: true, color: '000000' } },
        heading2: { run: { font: FONT, size: SIZE, bold: true, color: '000000' } },
        heading3: { run: { font: FONT, size: SIZE, bold: true, italics: true, color: '000000' } },
      },
    },
    numbering: { config: [{ reference: 'num', levels: levels(true) }, { reference: 'dot', levels: levels(false) }] },
    sections: [
      {
        properties: {
          titlePage: true,
          page: { size: { width: 11906, height: 16838 }, margin: { top: CM(2), right: CM(1.5), bottom: CM(2), left: CM(3), footer: CM(1) }, borders },
        },
        footers: {
          default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 24 })] })] }),
          first: new Footer({ children: [new Paragraph({ children: [] })] }),
        },
        children: out.length ? out : [new Paragraph({ children: [] })],
      },
    ],
  })
  return Packer.toBlob(doc)
}
