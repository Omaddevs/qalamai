// «Qöl yozuvi → Word»: the AI's blocks → the preview / document HTML, and changing the Uzbek alphabet.
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { inline, plainText, toHtml, toScript, unsureCount, isUzbek, scriptOf } = await import('../src/handwriting/blocks.js')

const blocks = [
  { t: 'h1', x: '1-maʼruza' },
  { t: 'p', x: '**Iqtisodiyot** — xöjalik ⟦tizimi⟧, x^{2} + a_{1} < 5 & *muhim*' },
  { t: 'page', n: 2 },
  { t: 'ol', x: ['Talab', 'Taklif'], start: 3 },
  { t: 'table', x: [['Yil', 'Soni'], ['2024', '12']] },
  { t: 'math', x: 'S = πr^{2}' },
  { t: 'p', x: 'Imzo', a: 'right' },
]

test('inline marks become HTML and the text is escaped', () => {
  assert.equal(inline('**a** *b* x^{2} a_{1} <i> ⟦c⟧'), '<b>a</b> <i>b</i> x<sup>2</sup> a<sub>1</sub> &lt;i&gt; c')
  assert.equal(inline('⟦c⟧', { unsure: 'mark' }), '<mark class="hw-unsure">c</mark>')
  assert.equal(inline('2 * 3 * 4'), '2 * 3 * 4')
})

test('the document HTML has no unsure marks or page dividers; the preview has both', () => {
  const doc = toHtml(blocks)
  assert.ok(doc.startsWith('<h1>1-maʼruza</h1>'))
  assert.ok(!doc.includes('hw-unsure') && !doc.includes('hw-pagemark'))
  assert.match(doc, /<ol start="3"><li>Talab<\/li><li>Taklif<\/li><\/ol>/)
  assert.match(doc, /<thead><tr><th>Yil<\/th><th>Soni<\/th><\/tr><\/thead><tbody><tr><td>2024<\/td><td>12<\/td><\/tr><\/tbody>/)
  assert.match(doc, /<p style="text-align: center;">S = πr<sup>2<\/sup><\/p>/)
  assert.match(doc, /<p style="text-align: right;">Imzo<\/p>/)
  const pre = toHtml(blocks, { preview: true, pageLabel: (n) => `${n}-sahifa` })
  assert.match(pre, /<mark class="hw-unsure">tizimi<\/mark>/)
  assert.match(pre, /<div class="hw-pagemark"><span>2-sahifa<\/span><\/div>/)
})

test('plain text, unsure count, language', () => {
  const txt = plainText(blocks)
  assert.match(txt, /^1-maʼruza\n\nIqtisodiyot — xöjalik tizimi/)
  assert.match(txt, /3\. Talab\n4\. Taklif/)
  assert.equal(unsureCount(blocks), 1)
  assert.ok(isUzbek('uz') && isUzbek('uz-cyrl') && !isUzbek('ru'))
})

test('the Uzbek alphabet can be changed after reading', () => {
  const old = [{ t: 'p', x: 'Oʻzbekiston — choʻl va shahar' }]
  assert.equal(scriptOf(old), 'old')
  assert.equal(toScript(old, 'new')[0].x, 'Özbekiston — çöl va şahar')
  assert.equal(toScript(old, 'cyr')[0].x, 'Ўзбекистон — чўл ва шаҳар')
  assert.equal(toScript(old, 'old'), old)
})
