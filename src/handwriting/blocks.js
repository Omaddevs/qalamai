// «Qöl yozuvi → Word»: the document blocks the AI reads from the photos
// (server/src/modules/ai/handwriting.js) → HTML for the preview, the document editor and the
// Word file (src/lib/docxExport.js). Inline marks the model may use: **bold**, *italic*,
// x^{2}, a_{1}, and ⟦word⟧ for a word it could not read with confidence.
import { convert, detectScript } from '../lib/alifbo.js'

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * One line of text → inline HTML. `unsure`: 'mark' wraps unsure words in <mark class="hw-unsure">
 * (the preview), 'plain' leaves just the word (the document).
 */
export function inline(text, { unsure = 'plain' } = {}) {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*])\*(?!\s)([^*]+?)\*(?!\*)/g, '$1<i>$2</i>')
    .replace(/\^\{([^}]*)\}/g, '<sup>$1</sup>')
    .replace(/_\{([^}]*)\}/g, '<sub>$1</sub>')
    .replace(/⟦([^⟧]*)⟧/g, unsure === 'mark' ? '<mark class="hw-unsure">$1</mark>' : '$1')
}

/** Every piece of text in a block (for counting and changing the alphabet). */
const textsOf = (b) => (b.t === 'table' ? b.x.flat() : Array.isArray(b.x) ? b.x : typeof b.x === 'string' ? [b.x] : [])

/** Plain text of the whole document (to copy or to detect the alphabet). */
export function plainText(blocks) {
  return blocks
    .map((b) => {
      const strip = (s) => s.replace(/\*\*|⟦|⟧/g, '').replace(/(^|[^*])\*([^*]+?)\*/g, '$1$2').replace(/\^\{([^}]*)\}/g, '^$1').replace(/_\{([^}]*)\}/g, '$1')
      if (b.t === 'ul') return b.x.map((x) => `• ${strip(x)}`).join('\n')
      if (b.t === 'ol') return b.x.map((x, i) => `${(b.start ?? 1) + i}. ${strip(x)}`).join('\n')
      if (b.t === 'table') return b.x.map((r) => r.map(strip).join('\t')).join('\n')
      return textsOf(b).map(strip).join('\n')
    })
    .filter(Boolean)
    .join('\n\n')
}

/** How many words are marked as unsure. */
export const unsureCount = (blocks) => blocks.reduce((n, b) => n + textsOf(b).reduce((m, s) => m + (s.match(/⟦[^⟧]*⟧/g)?.length ?? 0), 0), 0)

/** Is this Uzbek (Latin or Cyrillic)? Only then can the alphabet be changed. */
export const isUzbek = (lang) => /^uz/i.test(lang ?? '')

/** The script the Uzbek text was written in: 'old' | 'new' | 'cyr'. */
export const scriptOf = (blocks) => detectScript(plainText(blocks))

/** The blocks with their Uzbek text moved to another alphabet ('old' | 'new' | 'cyr'). */
export function toScript(blocks, to) {
  const from = scriptOf(blocks)
  if (!to || to === from) return blocks
  const c = (s) => convert(s, from, to)
  return blocks.map((b) => {
    if (b.t === 'table') return { ...b, x: b.x.map((r) => r.map(c)) }
    if (Array.isArray(b.x)) return { ...b, x: b.x.map(c) }
    if (typeof b.x === 'string') return { ...b, x: c(b.x) }
    return b
  })
}

/**
 * Blocks → HTML. `preview`: unsure words marked and a thin divider where the next photo starts;
 * otherwise the clean document for the editor and Word.
 */
export function toHtml(blocks, { preview = false, pageLabel = (n) => String(n) } = {}) {
  const ln = (s) => inline(s, { unsure: preview ? 'mark' : 'plain' })
  const out = []
  for (const b of blocks) {
    switch (b.t) {
      case 'h1':
      case 'h2':
      case 'h3':
        out.push(`<${b.t}>${ln(b.x)}</${b.t}>`)
        break
      case 'p':
        out.push(b.a ? `<p style="text-align: ${b.a};">${ln(b.x)}</p>` : `<p>${ln(b.x)}</p>`)
        break
      case 'math':
        out.push(`<p style="text-align: center;">${ln(b.x)}</p>`)
        break
      case 'quote':
        out.push(`<blockquote><p>${ln(b.x)}</p></blockquote>`)
        break
      case 'ul':
        out.push(`<ul>${b.x.map((x) => `<li>${ln(x)}</li>`).join('')}</ul>`)
        break
      case 'ol':
        out.push(`<ol${b.start ? ` start="${b.start}"` : ''}>${b.x.map((x) => `<li>${ln(x)}</li>`).join('')}</ol>`)
        break
      case 'table': {
        const [head, ...rest] = b.x
        const row = (r, tag) => `<tr>${r.map((c) => `<${tag}>${ln(c)}</${tag}>`).join('')}</tr>`
        out.push(`<table><thead>${row(head, 'th')}</thead><tbody>${rest.map((r) => row(r, 'td')).join('')}</tbody></table>`)
        break
      }
      case 'page':
        if (preview) out.push(`<div class="hw-pagemark"><span>${esc(pageLabel(b.n))}</span></div>`)
        break
      default:
    }
  }
  return out.join('\n')
}
