// The AI deck's slide checks (deck.js) and picture fallbacks (service.js): pure functions, no model calls.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { SYSTEM, briefPrompt, cleanBrief, cleanCheck, cleanSlide, deckPrompt, jsonLineReader, localize, parseObject } from '../src/modules/ai/deck.js'
import { sniffImage } from '../src/modules/ai/images.js'
import { withoutPicture } from '../src/modules/ai/service.js'
import { CHART_KINDS, SLIDE_ICONS } from '../../shared/slideIcons.js'

describe('cleanSlide: professional layouts', () => {
  test('the prompt offers every layout type, icon and chart kind', () => {
    for (const type of ['statement', 'bignum', 'summary', 'kpi', 'timeline', 'roadmap', 'swot', 'matrix', 'pyramid', 'funnel', 'table', 'problem', 'features', 'chart', 'photo', 'chapter']) {
      assert.ok(SYSTEM.includes(`"type":"${type}"`), type)
    }
    assert.ok(SYSTEM.includes(SLIDE_ICONS.join(', ')))
    for (const k of CHART_KINDS) assert.ok(SYSTEM.includes(`"${k}"`), k)
  })

  test('kpi keeps an optional change only where given', () => {
    const s = cleanSlide({ type: 'kpi', title: 'K', kpis: [{ label: 'Revenue', value: '$2M', delta: '+5%' }, { label: 'Users', value: '10k' }] })
    assert.deepEqual(s.kpis, [{ label: 'Revenue', value: '$2M', delta: '+5%' }, { label: 'Users', value: '10k' }])
  })

  test('a chart without numbers is not drawn as a chart', () => {
    assert.equal(cleanSlide({ type: 'chart', kind: 'line', title: 'T', bars: [{ label: 'a', value: 'many' }, { label: 'b', value: '3' }] }).type, 'content')
    const ok = cleanSlide({ type: 'chart', kind: 'nope', title: 'T', bars: [{ label: 'a', value: '1' }, { label: 'b', value: '3' }] })
    assert.equal(ok.type, 'chart')
    assert.equal(ok.kind, 'bar')
  })

  test('table rows are fitted to the header', () => {
    const s = cleanSlide({ type: 'table', title: 'T', head: ['a', 'b', 'c'], rows: [['1', '2'], ['3', '4', '5', '6'], 'junk'], hi: 7 })
    assert.deepEqual(s.rows, [['1', '2', '—'], ['3', '4', '5']])
    assert.equal(s.hi, undefined)
  })

  test('swot needs all four quadrants', () => {
    assert.equal(cleanSlide({ type: 'swot', title: 'S', quads: [{ title: 'S', items: ['a'] }, { title: 'W', items: ['b'] }, { title: 'O', items: ['c'] }] }).type, 'content')
    const q = (t) => ({ title: t, items: ['x'] })
    assert.equal(cleanSlide({ type: 'swot', title: 'S', quads: [q('S'), q('W'), q('O'), q('T')] }).type, 'swot')
  })

  test('features: unknown icons get one no other card uses', () => {
    const s = cleanSlide({ type: 'features', title: 'F', image: { q: 'tablet app' }, features: [{ icon: 'shield', title: 'a', text: 'b' }, { icon: '??', title: 'c', text: 'd' }, { title: 'e', text: 'f' }] })
    const icons = s.features.map((f) => f.icon)
    assert.equal(icons[0], 'shield')
    assert.equal(new Set(icons).size, 3)
    assert.ok(icons.every((i) => SLIDE_ICONS.includes(i)))
    assert.equal(s._img.q, 'tablet app')
  })

  test('chapter moves the plan number to the numeral', () => {
    const s = cleanSlide({ type: 'chapter', title: '2. Sabablar', text: 'x' })
    assert.equal(s.title, 'Sabablar')
    assert.equal(s.num, 2)
  })

  test('the Uzbek alphabet leaves ids alone', () => {
    const s = localize('uz')({ type: 'features', title: 'Çiziq', features: [{ icon: 'shield', title: "Sho'r choy" }], kind: 'line' })
    assert.equal(s.features[0].icon, 'shield')
    assert.equal(s.kind, 'line')
    assert.equal(s.features[0].title, 'Şör çoy')
  })
})

describe('withoutPicture', () => {
  test('picture pages fall back to layouts without a frame', () => {
    assert.equal(withoutPicture({ type: 'photo', title: 'T', text: 'x' }).type, 'statement')
    assert.deepEqual(withoutPicture({ type: 'chapter', title: 'T', text: 'x', num: 3 }), { type: 'section', title: 'T', subtitle: 'x', num: 3 })
    assert.deepEqual(withoutPicture({ type: 'features', title: 'T', features: [{ icon: 'gear', title: 'a', text: 'b' }] }).cards, [{ title: 'a', text: 'b' }])
    assert.deepEqual(withoutPicture({ type: 'media', title: 'T', text: 'A. B.', bullets: ['c'] }).bullets, ['A.', 'B.', 'c'])
  })
})

describe('brief: reading the task before the deck', () => {
  test('the analysis is checked and trimmed', () => {
    const b = cleanBrief({ kind: 'nope', summary: 'x'.repeat(400), topic: 'Iqlim', topics: ['a', 'b', 'c', 'd'], slides: '45', outline: Array(20).fill('Bölim'), needs: ['Manbalar royxati', 7], audience: '' })
    assert.equal(b.kind, 'brief')
    assert.ok(b.summary.length <= 221)
    assert.deepEqual(b.topics, ['a', 'b', 'c'])
    assert.equal(b.slides, 30)
    assert.equal(b.outline.length, 15)
    assert.deepEqual(b.needs, ['Manbalar royxati', '7'])
    assert.equal(cleanBrief({ slides: null }).slides, null)
    assert.equal(cleanBrief({ slides: 3 }).slides, 5)
    assert.equal(cleanBrief([1]), null)
    assert.equal(cleanBrief({ kind: 'proposal' }).kind, 'proposal')
    // the app adds the conclusion itself
    assert.deepEqual(cleanBrief({ outline: ['Kiriş', 'Sabablari', 'Xulosa', '7. Conclusion', 'Заключение', '结论', 'Xulosa va takliflar', 'Xulosalar tahlili', 'Manbalar'] }).outline, ['Kiriş', 'Sabablari', 'Xulosalar tahlili', 'Manbalar'])
  })

  test('the answer object is found inside a fence or a sentence', () => {
    assert.deepEqual(parseObject('Here:\n```json\n{"kind":"brief"}\n```'), { kind: 'brief' })
    assert.equal(parseObject('no json'), null)
    assert.equal(parseObject('{broken'), null)
  })

  test('the prompt carries the language and cuts a long brief', () => {
    const p = briefPrompt({ text: 'a'.repeat(60_000), lang: 'ru' })
    assert.ok(p.includes('Russian'))
    assert.ok(p.length < 41_000)
  })

  test('a brief deck fulfils the task and ends with a check line', () => {
    const p = deckPrompt({ topic: '', plans: 3, slides: 8, lang: 'en', source: { name: 'Task', text: 'Make a talk', role: 'brief', outline: ['A', 'B', 'C'], needs: ['Cite 5 sources'] } })
    assert.ok(p.includes('<brief name="Task">'))
    assert.ok(p.includes('- Cite 5 sources'))
    assert.ok(p.includes('"check"'))
    assert.ok(p.includes('Take the presentation topic from the brief'))
    const m = deckPrompt({ topic: 'X', plans: 3, slides: 8, lang: 'en', source: { name: 'Doc', text: 'Body' } })
    assert.ok(m.includes('<document name="Doc">'))
    assert.ok(!m.includes('"check"'))
    assert.ok(deckPrompt({ topic: 'X', plans: 3, slides: 8, lang: 'en', source: { name: 'P', text: 'Body', role: 'proposal' } }).includes('project proposal'))
  })

  test('the closing check keeps real slide numbers only', () => {
    const c = cleanCheck({ check: [{ need: 'Sources', ok: true, slide: 9 }, { need: 'Survey', ok: false, slide: 40 }, { ok: true }] }, 10)
    assert.deepEqual(c, [{ need: 'Sources', ok: true, slide: 9 }, { need: 'Survey', ok: false }])
    assert.equal(cleanCheck({ check: [] }, 10), null)
    assert.equal(cleanCheck({}, 10), null)
  })
})

describe('model output and pictures', () => {
  test('a JSON line the model broke in two is joined, not dropped', () => {
    const got = []
    const bad = []
    const r = jsonLineReader((j) => got.push(j), (l) => bad.push(l))
    r.push('{"a":1}\n{"type":"overlay","text":"Judo jiu\njitsu"}\n{"b":2}\n{"broken\n{"c":3}\n')
    r.end()
    assert.deepEqual(got, [{ a: 1 }, { type: 'overlay', text: 'Judo jiu jitsu' }, { b: 2 }, { c: 3 }])
    assert.deepEqual(bad, ['{"broken'])
  })

  test('the picture type is read from its bytes', () => {
    assert.equal(sniffImage(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a])), 'image/png')
    assert.equal(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg')
    assert.equal(sniffImage(Buffer.from('hello world!')), null)
  })
})
