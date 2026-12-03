// The document AI's pieces (fill.js): the teaching manual's "blocks" sections and multiple-choice
// tests, and the word budget in the prompt. Pure functions, no model calls.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { FILL_SYSTEM, KIND_NAMES, cleanPiece, docPrompt } from '../src/modules/ai/fill.js'
import { localize } from '../src/modules/ai/deck.js'
import { ACTION_BY_TYPE, COIN_COSTS } from '../../shared/coins.js'
import { creationKind } from '../../shared/creations.js'

const tasks = (...xs) => new Map(xs.map((x) => [x.id, x]))

describe('öquv qöllanma: a type of its own', () => {
  test('it is priced, named for the model and counted in the admin panel', () => {
    assert.equal(ACTION_BY_TYPE['Öquv qöllanma'], 'oquv-qollanma')
    assert.ok(COIN_COSTS['oquv-qollanma'].cost > 0)
    assert.match(KIND_NAMES['Öquv qöllanma'], /teaching manual/)
    assert.equal(creationKind('Öquv qöllanma', 'document'), 'oquv-qollanma')
    assert.equal(creationKind("O'quv qo'llanma", 'document'), 'oquv-qollanma')
  })

  test('the system prompt explains blocks and tests', () => {
    assert.match(FILL_SYSTEM, /"blocks"/)
    assert.match(FILL_SYSTEM, /"tests"/)
    assert.match(FILL_SYSTEM, /"where"/)
  })
})

describe('cleanPiece: blocks', () => {
  const t = tasks({ id: 3, t: 'blocks' })

  test('keeps headings, paragraphs with bold terms, tables, formulas and examples in order', () => {
    const piece = cleanPiece(
      {
        id: 3,
        blocks: [
          { h: '1. Aerozollar haqida <b>umumiy</b> tushuncha' },
          { p: '**Aerozollar** – germetik ballondagi dori shakli. # Not a heading' },
          { table: { title: '1-jadval. Qismlar', head: ['Qismi', 'Vazifasi'], rows: [['Ballon', 'Saqlash'], ['', ''], 'bad', ['Klapan', 'Dozalash', 'x']] } },
          { f: 'X = (m₁ – m₂) / (m₁ – m₃) × 100 %' },
          { where: 'bu yerda m₁ – to‘la ballon massasi, g' },
          { ex: 'Ballon massasi 18,5400 g …' },
          { list: ['bir', '', 'ikki'] },
          { nonsense: true },
          'text',
        ],
      },
      t,
    )
    assert.deepEqual(piece.blocks.map((b) => Object.keys(b)[0]), ['h', 'p', 'table', 'f', 'where', 'ex', 'list'])
    assert.equal(piece.blocks[0].h, '1. Aerozollar haqida umumiy tushuncha')
    assert.equal(piece.blocks[1].p, '**Aerozollar** – germetik ballondagi dori shakli. Not a heading')
    assert.deepEqual(piece.blocks[2].table.rows, [['Ballon', 'Saqlash'], ['Klapan', 'Dozalash', 'x']])
    assert.equal(piece.blocks[3].f, 'X = (m₁ – m₂) / (m₁ – m₃) × 100 %')
    assert.deepEqual(piece.blocks[6].list, ['bir', 'ikki'])
  })

  test('an answer without blocks is dropped', () => {
    assert.equal(cleanPiece({ id: 3, blocks: [] }, t), null)
    assert.equal(cleanPiece({ id: 3, p: ['text'] }, t), null)
  })

  test('Uzbek blocks come out in the new alphabet, the formula letters too', () => {
    const local = localize('uz')
    const piece = local(cleanPiece({ id: 3, blocks: [{ h: 'Oʻlchash usuli' }, { p: '**Shisha** ballon' }] }, t))
    assert.equal(piece.blocks[0].h, 'Ölçaş usuli')
    assert.equal(piece.blocks[1].p, '**Şişa** ballon')
  })
})

describe('cleanPiece: tests', () => {
  const t = tasks({ id: 5, t: 'tests', n: 3 })

  test('keeps questions with a valid answer index only', () => {
    const piece = cleanPiece(
      {
        id: 5,
        tests: [
          { q: 'Ozon qatlamiga zarar yetkazmaydigan propellent?', a: ['freon-12', 'HFA-134a', 'freon-11', 'xlorform'], k: 1 },
          { q: 'No answer', a: ['a', 'b'], k: 4 },
          { q: '', a: ['a', 'b'], k: 0 },
          { q: 'One option', a: ['a'], k: 0 },
          { q: 'Germetiklik qaysi usulda tekshiriladi?', a: ['issiq suv hammomida', 'sentrifugada'], k: '0' },
        ],
      },
      t,
    )
    assert.equal(piece.tests.length, 2)
    assert.deepEqual(piece.tests[0], { q: 'Ozon qatlamiga zarar yetkazmaydigan propellent?', a: ['freon-12', 'HFA-134a', 'freon-11', 'xlorform'], k: 1 })
    assert.equal(piece.tests[1].k, 0)
  })
})

describe('docPrompt: the manual', () => {
  test('blocks get their weighted share of the words, tests their number', () => {
    const prompt = docPrompt({
      kind: 'Öquv qöllanma',
      topic: 'Aerozollar',
      lang: 'uz',
      pages: 15,
      tasks: [
        { id: 0, t: 'p', h: 'KIRIŞ', hint: 'intro' },
        { id: 1, t: 'blocks', h: 'NAZARIY QISM', hint: 'theory', w: 4 },
        { id: 2, t: 'blocks', h: 'AMALIY QISM', hint: 'practice', w: 3 },
        { id: 3, t: 'tests', h: 'TESTLAR', hint: 'tests', n: 10 },
        { id: 4, t: 'list', h: 'Nazorat', hint: '10 questions' },
      ],
    })
    // (15 − 3) × 260 = 3120 words over the weights 1 + 4 + 3
    assert.match(prompt, /0\. p under "KIRIŞ" \(~390 words\)/)
    assert.match(prompt, /1\. blocks under "NAZARIY QISM" \(~1560 words in all\)/)
    assert.match(prompt, /2\. blocks under "AMALIY QISM" \(~1170 words in all\)/)
    assert.match(prompt, /3\. tests under "TESTLAR": exactly 10 questions/)
    assert.match(prompt, /university \(OTM\) teaching manual/)
  })
})

test('teaching-manual blocks: capital section headings, bold leads and numbered steps survive cleaning', () => {
  const out = cleanPiece({ id: 0, blocks: [{ H: 'Sifatini baholash' }, { b: 'Ishni bajarish tartibi:' }, { ol: ['Plasterni **37 °C** li suvga botiring', ''] }, { p: '**1-masala.** Matn' }] }, tasks({ id: 0, t: 'blocks' }))
  assert.deepEqual(out.blocks, [{ H: 'SIFATINI BAHOLASH' }, { b: 'Ishni bajarish tartibi:' }, { ol: ['Plasterni **37 °C** li suvga botiring'] }, { p: '**1-masala.** Matn' }])
})
