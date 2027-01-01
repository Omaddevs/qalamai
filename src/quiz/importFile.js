// A ready test from a file → the text shared/quizImport.js understands. Read in the browser only.
//  • Word (.docx): paragraphs, Word's own numbered lists (the letters Word draws are added back),
//    a right option written in bold, and HEMIS tables («Savol | Tögri javob | Muqobil javob …»)
//  • Excel (.xlsx): one question a row — «№ | Savol | A | B | C | D | Javob» (the answer a letter or the text)
//  • PDF, PowerPoint, .txt: their lines
import { readDocument } from '../home/docSource.js'
import { LETTERS } from '../../shared/quiz.js'

export const IMPORT_ACCEPT = '.docx,.xlsx,.pdf,.txt,.md,.pptx'

const clean = (s) => String(s ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim()
const OPTION_LINE = /^\s*([*+#✓✅]\s*)?([A-Fa-fА-Еа-е])\s*[).:\-–]\s*(.+)$/u
const RIGHT_HEAD = /tögri|to['‘ʻ’]g['‘ʻ’]ri|to‘g‘ri|правильн|верн|correct|right|ключ|javob/i
const QUESTION_HEAD = /savol|вопрос|question|topşiriq|topshiriq|задани/i
const ANSWER_CELL = /^([A-Fa-fА-Еа-е]|[1-6])$/u

export async function readQuizFile(file) {
  const ext = file.name.split('.').pop().toLowerCase()
  if (ext === 'docx') return readDocx(file)
  if (ext === 'xlsx') return readXlsx(file)
  const doc = await readDocument(file)
  return doc.blocks.map((b) => b.text).join('\n')
}

/** Bold covers (nearly) the whole option text: the teacher's way of marking the right one in Word. */
function boldRight(el, optionText) {
  const bold = clean([...el.querySelectorAll('strong, b')].map((s) => s.textContent).join(' '))
  return bold.length > 0 && bold.length >= optionText.length * 0.8
}

/** One paragraph's line, with «*» before an option written in bold. */
function lineOf(el) {
  const text = clean(ownText(el))
  const m = OPTION_LINE.exec(text)
  if (m && !m[1] && boldRight(el, clean(m[3]))) return `*${text}`
  return text
}

/** The element's text without nested lists. */
function ownText(el) {
  let out = ''
  for (const n of el.childNodes) {
    if (n.nodeType === 3) out += n.textContent
    else if (n.nodeType === 1 && !/^(OL|UL)$/.test(n.tagName)) out += ` ${n.textContent} `
  }
  return out
}

/** HEMIS / OTM table: a header names the question and the right answer; the other columns are wrong ones. */
function tableText(table) {
  const rows = [...table.querySelectorAll('tr')].map((tr) => [...tr.children].map((td) => clean(td.textContent)))
  if (!rows.length) return ''
  const head = rows[0]
  const qCol = head.findIndex((c) => QUESTION_HEAD.test(c))
  const rCol = head.findIndex((c, i) => i !== qCol && RIGHT_HEAD.test(c))
  const out = []
  if (qCol >= 0 && rCol >= 0) {
    for (const r of rows.slice(1)) {
      const q = r[qCol]
      const right = r[rCol]
      const wrong = r.filter((c, i) => i !== qCol && i !== rCol && c && c !== r[rCol] && !/^\d{1,4}\.?$/.test(c))
      if (!q || !right || !wrong.length) continue
      out.push('++++', q, '====', `#${right}`, ...wrong.flatMap((w) => ['====', w]))
    }
    return out.length ? `${out.join('\n')}\n++++` : ''
  }
  // no header: each row «(№) question | options…» with an answer letter at the end when there is one
  return rows.map((r) => rowText(r)).filter(Boolean).join('\n')
}

/** A table or sheet row → «question / A) … / Javoblar» lines. */
function rowText(cells) {
  let c = cells.map(clean).filter(Boolean)
  if (c.length && /^\d{1,4}\.?$/.test(c[0])) c = c.slice(1)
  if (c.length < 3 || (QUESTION_HEAD.test(c[0]) && c.slice(1).every((x) => x.length <= 12))) return ''
  let answer = null
  if (c.length >= 4 && ANSWER_CELL.test(c.at(-1))) {
    const k = c.at(-1)
    answer = /\d/.test(k) ? Number(k) - 1 : Math.max(LETTERS.indexOf(k.toUpperCase()), 'АБВГДЕ'.indexOf(k.toUpperCase())) // i18n-ignore (letters)
    c = c.slice(0, -1)
  }
  const [q, ...opts] = c
  const right = answer ?? -1
  // the answer written as the right option's text
  return [q, ...opts.slice(0, 6).map((o, i) => `${i === right ? '*' : ''}${LETTERS[i]}) ${o.replace(/^[A-Fa-fА-Еа-е]\s*[).]\s*/u, '')}`)].join('\n')
}

async function readDocx(file) {
  const { default: mammoth } = await import('mammoth/mammoth.browser.js')
  const { value } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() })
  const dom = new DOMParser().parseFromString(value, 'text/html')
  const lines = []
  let lastWasQuestion = false

  const list = (el) => {
    const items = [...el.children].filter((x) => x.tagName === 'LI')
    // a list under a question: its options, lettered the way Word showed them
    const asOptions = lastWasQuestion && items.every((li) => !li.querySelector('ol,ul'))
    items.forEach((li, i) => {
      const nested = li.querySelector(':scope > ol, :scope > ul')
      if (nested) {
        lines.push(clean(ownText(li)))
        lastWasQuestion = true
        list(nested)
        return
      }
      const text = clean(li.textContent)
      if (asOptions && i < 6 && !OPTION_LINE.test(text)) {
        lines.push(`${boldRight(li, text) ? '*' : ''}${LETTERS[i]}) ${text}`)
      } else lines.push(lineOf(li))
    })
    lastWasQuestion = false
  }

  for (const el of dom.body.children) {
    if (el.tagName === 'TABLE') {
      lines.push(tableText(el))
      lastWasQuestion = false
    } else if (el.tagName === 'OL' || el.tagName === 'UL') list(el)
    else {
      const line = lineOf(el)
      if (!line) continue
      lines.push(line)
      lastWasQuestion = !OPTION_LINE.test(line.replace(/^\*/, ''))
    }
  }
  return lines.join('\n')
}

async function readXlsx(file) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  const out = []
  wb.eachSheet((ws) => {
    const rows = []
    ws.eachRow((row) => rows.push(row.values.slice(1).map((v) => clean(v?.richText ? v.richText.map((r) => r.text).join('') : (v?.text ?? v?.result ?? v)))))
    if (!rows.length) return
    const head = rows[0]
    const qCol = head.findIndex((c) => QUESTION_HEAD.test(c))
    const rCol = head.findIndex((c, i) => i !== qCol && RIGHT_HEAD.test(c))
    // «Savol | Tögri javob | Muqobil …» like HEMIS, when the right column holds the answer's text
    if (qCol >= 0 && rCol >= 0 && rows.slice(1).some((r) => r[rCol] && !ANSWER_CELL.test(r[rCol]))) {
      const lines = []
      for (const r of rows.slice(1)) {
        const wrong = r.filter((c, i) => i !== qCol && i !== rCol && c && c !== r[rCol] && !/^\d{1,4}\.?$/.test(c))
        if (r[qCol] && r[rCol] && wrong.length) lines.push('++++', r[qCol], '====', `#${r[rCol]}`, ...wrong.flatMap((w) => ['====', w]))
      }
      if (lines.length) out.push(`${lines.join('\n')}\n++++`)
      return
    }
    out.push(rows.map((r) => rowText(r)).filter(Boolean).join('\n'))
  })
  return out.join('\n')
}
