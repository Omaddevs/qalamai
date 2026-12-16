// The document AI's pieces (fill.js): the teaching manual's "blocks" sections and multiple-choice
// tests, and the word budget in the prompt. Pure functions, no model calls.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { FILL_SYSTEM, KIND_NAMES, PART_WORDS, cleanPiece, docBudget, docPrompt, morePrompt, pieceWords, splitTasks } from '../src/modules/ai/fill.js'
import { createAi } from '../src/modules/ai/service.js'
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
    // (15 − 3 − 10 tests / 7) × 215 × 0.92 ≈ 2091 words over the weights 1 + 4 + 3
    assert.match(prompt, /0\. p under "KIRIŞ" \(~261 words = 3 paragraphs\)/)
    assert.match(prompt, /1\. blocks under "NAZARIY QISM" \(~1046 words in all/)
    assert.match(prompt, /2\. blocks under "AMALIY QISM" \(~784 words in all/)
    assert.match(prompt, /LENGTH IS REQUIRED: the user paid for 15 pages/)
    assert.match(prompt, /3\. tests under "TESTLAR": exactly 10 questions/)
    assert.match(prompt, /university \(OTM\) teaching manual/)
  })
})

test('teaching-manual blocks: capital section headings, bold leads and numbered steps survive cleaning', () => {
  const out = cleanPiece({ id: 0, blocks: [{ H: 'Sifatini baholash' }, { b: 'Ishni bajarish tartibi:' }, { ol: ['Plasterni **37 °C** li suvga botiring', ''] }, { p: '**1-masala.** Matn' }] }, tasks({ id: 0, t: 'blocks' }))
  assert.deepEqual(out.blocks, [{ H: 'SIFATINI BAHOLASH' }, { b: 'Ishni bajarish tartibi:' }, { ol: ['Plasterni **37 °C** li suvga botiring'] }, { p: '**1-masala.** Matn' }])
})

/* ───────── the length the user chose ───────── */

const words = (n, w = 'söz') => Array.from({ length: n }, () => w).join(' ')
const para = (n) => words(n, 'matn')
/** `n` words as paragraphs of 100 (one paragraph is cut at 2400 characters). */
const paras = (n) => Array.from({ length: Math.ceil(n / 100) }, () => para(100))

describe('length: budgets, parts, counting', () => {
  test('a 20-page manual gives its prose ~17 pages of words, by weight', () => {
    const tasks = [
      { id: 0, t: 'p', w: 1 },
      { id: 1, t: 'blocks', w: 33 },
      { id: 2, t: 'blocks', w: 18 },
      { id: 3, t: 'tests', n: 20 },
      { id: 4, t: 'list' },
    ]
    const b = docBudget({ pages: 20, tasks })
    const total = [...b.values()].reduce((a, x) => a + x, 0)
    // (20 − 3 − 20/7) × 215 × 0.92 ≈ 2797 words
    assert.ok(Math.abs(total - 2797) < 10, String(total))
    assert.ok(b.get(1) > b.get(2) && b.get(2) > b.get(0))
    assert.equal(b.has(3), false)
  })

  test("the structure's own sheets, as the browser counted them, come off the pages", () => {
    const tasks = [{ id: 0, t: 'p', w: 1 }]
    const total = (b) => [...b.values()].reduce((a, x) => a + x, 0)
    // a kurs işi of 30 pages whose title page, contents, lists and references fill 8 sheets
    assert.ok(Math.abs(total(docBudget({ pages: 30, tasks, base: 8 })) - Math.round(22 * 215 * 0.92)) <= 1)
    // a count that leaves nothing is held to the pages less one
    assert.ok(total(docBudget({ pages: 5, tasks, base: 40 })) >= 300)
  })

  test('hints without a weight use the volume they name; explicit weights win', () => {
    const b = docBudget({ pages: 13, tasks: [{ id: 0, t: 'p', hint: 'Hajmi: taxminan 3 bet.' }, { id: 1, t: 'p', hint: 'short' }, { id: 2, t: 'p', w: 8, hint: 'Hajmi: 1 bet' }] })
    assert.ok(Math.abs(b.get(0) - 3 * b.get(1)) <= 3)
    assert.ok(Math.abs(b.get(2) - 8 * b.get(1)) <= 8)
  })

  test('a long document is cut into parts in order; a huge piece stands alone', () => {
    const tasks = [{ id: 0, t: 'p' }, { id: 1, t: 'p' }, { id: 2, t: 'cell' }, { id: 3, t: 'p' }, { id: 4, t: 'p' }]
    const budget = new Map([[0, 300], [1, 9000], [3, 2000], [4, 3000]])
    const parts = splitTasks(tasks, budget)
    assert.deepEqual(parts.map((p) => p.map((x) => x.id)), [[0], [1], [2, 3], [4]])
    assert.ok(PART_WORDS >= 3000)
  })

  test('words are counted in paragraphs, lists, tables and examples', () => {
    assert.equal(pieceWords({ p: ['bir ikki uç', 'tört'] }), 4)
    assert.equal(pieceWords({ blocks: [{ h: '1. Sarlavha' }, { p: '**Atama** – izoh, oʻzbekça' }, { list: ['a b', 'c'] }, { table: { title: '1-jadval. T', head: ['A'], rows: [['x y']] } }] }), 2 + 3 + 3 + 5)
  })

  test('the paragraph limit no longer cuts a long chapter', () => {
    const piece = cleanPiece({ id: 0, p: Array.from({ length: 40 }, () => 'Matn.') }, tasks({ id: 0, t: 'p' }))
    assert.equal(piece.p.length, 40)
  })

  test('the continuation prompt asks only for new text and keeps the numbering', () => {
    const prompt = morePrompt({
      kind: 'Kurs işi',
      topic: 'Soliq',
      lang: 'uz',
      tables: 2,
      items: [{ task: { id: 4, t: 'blocks', h: 'NAZARIY QISM', hint: 'theory' }, piece: { blocks: [{ h: '1. Tuşunça' }, { p: 'Soliq – davlat daromadi manbai hisoblanadi va …' }] }, add: 900 }],
    })
    assert.match(prompt, /ONLY NEW text/)
    assert.match(prompt, /4\. blocks — add ~900 words/)
    assert.match(prompt, /\[sub-section\] 1\. Tuşunça/)
    assert.match(prompt, /from 3-jadval on/)
  })
})

/* ───────── doc(): parts, a missing piece, short sections continued — with a stand-in model ───────── */

describe('doc(): the document gets the pages the user chose', () => {
  let respond = () => ''
  const asked = []
  const fake = createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      const json = JSON.parse(body)
      asked.push(json)
      const answer = respond(json.messages.at(-1).content)
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
      ev('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-test', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } })
      ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } })
      for (let i = 0; i < answer.length; i += 50) ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: answer.slice(i, i + 50) } })
      ev('content_block_stop', { index: 0 })
      ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 20 } })
      ev('message_stop', {})
      res.end()
    })
  })
  let ai
  const saved = {}
  test('setup', async () => {
    await new Promise((r) => fake.listen(0, '127.0.0.1', r))
    saved.url = process.env.ANTHROPIC_BASE_URL
    process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${fake.address().port}`
    ai = createAi({ key: 'test-key', model: 'claude-test', effort: 'low' })
  })

  test('short sections are continued until they reach the budget; a dropped piece is asked again', async () => {
    // a 20-page manual: the model at first writes ~5 pages and forgets the practical part
    const tasks = [
      { id: 0, t: 'p', w: 1, h: 'Maqsad', hint: 'aim' },
      { id: 1, t: 'blocks', w: 33, h: 'NAZARIY QISM', hint: 'theory' },
      { id: 2, t: 'blocks', w: 18, h: 'AMALIY QISM', hint: 'practice' },
      { id: 3, t: 'tests', n: 5, h: 'TESTLAR', hint: 'tests' },
    ]
    let firstPass = true
    respond = (user) => {
      if (/came out shorter/.test(user)) {
        const ids = [...user.matchAll(/^(\d+)\. (p|blocks) — add/gm)].map((m) => [Number(m[1]), m[2]])
        return ids.map(([id, k]) => JSON.stringify(k === 'p' ? { id, p: [para(120)] } : { id, blocks: [{ h: '9. Qöşimça' }, { p: para(700) }, { p: para(700) }] })).join('\n')
      }
      const lines = []
      if (/^0\. p/m.test(user)) lines.push({ id: 0, p: [para(80)] })
      if (/^1\. blocks/m.test(user)) lines.push({ id: 1, blocks: [{ h: '1. Tuşunça' }, { p: para(600) }] })
      if (/^2\. blocks/m.test(user) && !firstPass) lines.push({ id: 2, blocks: [{ h: '1-topşiriq' }, { p: para(300) }] })
      if (/^3\. tests/m.test(user)) lines.push({ id: 3, tests: [{ q: 'Savol?', a: ['a', 'b', 'c', 'd'], k: 2 }] })
      firstPass = false
      return lines.map((x) => JSON.stringify(x)).join('\n')
    }
    const events = []
    const res = await ai.doc({ kind: 'Öquv qöllanma', topic: 'Aerozollar', lang: 'uz', pages: 20, tasks }, { emit: (e) => events.push(e), signal: new AbortController().signal })
    const fills = events.filter((e) => e.type === 'fill').map((e) => e.id).sort()
    assert.deepEqual(fills, [0, 1, 2, 3])
    assert.ok(events.some((e) => e.type === 'more' && e.id === 1), 'theory continued')
    assert.ok(events.some((e) => e.type === 'more' && e.id === 2), 'practice continued')
    assert.ok(res.words >= res.want * 0.85, `${res.words} of ${res.want}`)
    // the system prompt is cached between the parts
    assert.equal(asked.at(-1).system[0].cache_control.type, 'ephemeral')
  })

  test("the browser's count of real sheets leads more text until the chosen pages are reached", async () => {
    asked.length = 0
    const tasks = [
      { id: 0, t: 'p', w: 3, h: 'Kirish', hint: 'intro' },
      { id: 1, t: 'p', w: 24, h: '1.1. Tuşunça', hint: 'theory' },
    ]
    respond = (user) => {
      if (/came out shorter/.test(user)) {
        const add = Number(/~(\d+) words/.exec(user)?.[1] ?? 0)
        return JSON.stringify({ id: 1, p: paras(add) })
      }
      // the budget is met by word count, so only the sheet count asks for more
      return [JSON.stringify({ id: 0, p: paras(800) }), JSON.stringify({ id: 1, p: paras(6300) })].join('\n')
    }
    const events = []
    const asks = []
    // the browser says: 26 sheets, then 29, then 30
    const counts = [26, 29, 30]
    const measure = async (round) => {
      asks.push(round)
      return { pages: counts[round], add: counts[round] < 30 ? [{ id: 1, words: (30 - counts[round]) * 260 }, { id: 99, words: 500 }] : [] }
    }
    await ai.doc({ kind: 'Kurs işi', topic: 'Bank', lang: 'uz', pages: 30, tasks }, { emit: (e) => events.push(e), signal: new AbortController().signal, measure })
    assert.deepEqual(asks, [0, 1, 2])
    const more = events.filter((e) => e.type === 'more')
    assert.equal(more.length, 2)
    assert.ok(more.every((e) => e.id === 1), 'only the sections the browser named (and that exist)')
    // the asks follow the missing sheets
    const words = asked.filter((x) => /came out shorter/.test(x.messages[0].content)).map((x) => Number(/~(\d+) words/.exec(x.messages[0].content)[1]))
    assert.deepEqual(words, [1040, 260])
  })

  test('without an answer from the browser the document finishes as it is', async () => {
    const events = []
    respond = () => [JSON.stringify({ id: 0, p: [para(400)] })].join('\n')
    const res = await ai.doc({ kind: 'Referat', topic: 'Bank', lang: 'uz', pages: 4, tasks: [{ id: 0, t: 'p', w: 4, hint: 'x' }] }, { emit: (e) => events.push(e), signal: new AbortController().signal, measure: async () => null })
    assert.equal(res.filled, 1)
  })

  test('a deck the model stopped early is continued to the number of slides chosen', async () => {
    asked.length = 0
    const slide = (i) => JSON.stringify({ type: 'content', title: `Slayd ${i}`, bullets: ['bir ikki uç', 'tört beş olti', 'yetti sakkiz'] })
    let total = 0
    respond = (user) => {
      const stopped = /You stopped after slide (\d+)/.exec(user)
      if (stopped) return Array.from({ length: total - Number(stopped[1]) }, (_, i) => slide(Number(stopped[1]) + i + 1)).join('\n')
      total = Number(/Slides: exactly (\d+)/.exec(user)[1])
      return [JSON.stringify({ outline: ['Kirish'] }), slide(1), slide(2), slide(3)].join('\n')
    }
    const events = []
    const res = await ai.deck({ topic: 'Bank', plans: 1, slides: 8, lang: 'uz' }, { emit: (e) => events.push(e), signal: new AbortController().signal })
    assert.ok(total >= 5)
    assert.equal(res.slides.length, total)
    assert.equal(asked.length, 2)
    // the second turn carries what was written, then asks only for the rest
    assert.equal(asked[1].messages[1].role, 'assistant')
    assert.match(asked[1].messages[2].content, /slides 4–/)
  })

  test('a document type whose length is not chosen is not stretched', async () => {
    asked.length = 0
    respond = () => JSON.stringify({ id: 0, p: [para(50)] })
    const events = []
    await ai.doc({ kind: 'Biznes reja', topic: 'Non', lang: 'uz', pages: 10, tasks: [{ id: 0, t: 'p', hint: 'summary' }] }, { emit: (e) => events.push(e), signal: new AbortController().signal })
    assert.equal(asked.length, 1)
    assert.equal(events.filter((e) => e.type === 'more').length, 0)
  })

  test('teardown', () => {
    if (saved.url === undefined) delete process.env.ANTHROPIC_BASE_URL
    else process.env.ANTHROPIC_BASE_URL = saved.url
    fake.close()
  })
})
