// Scripted designs (shared/deckScripts.js → «Moviy biznes»): the prompt plan, the page checks and
// pictures at nested places. Pure functions, no model calls.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanSlide, deckPrompt, localize, scriptLines, scriptOwners } from '../src/modules/ai/deck.js'
import { setPath } from '../src/modules/ai/service.js'
import { SCRIPTS, scriptPages } from '../../shared/deckScripts.js'
import { SLIDE_ICONS } from '../../shared/slideIcons.js'

const IMG = { q: 'judo throw competition', alt: 'judoka throw tatami', kind: 'real' }

describe('scripted deck plan', () => {
  test('ten pages are the template exactly; longer decks repeat the body', () => {
    assert.deepEqual(scriptPages('azure', 10), ['title', ...SCRIPTS.azure.body, 'end'])
    const long = scriptPages('azure', 13)
    assert.equal(long.length, 13)
    assert.deepEqual(long.slice(9, 12), SCRIPTS.azure.body.slice(0, 3))
    assert.equal(scriptPages('nope', 10), null)
  })

  test('the prompt asks for exactly the script pages and spreads them over the plan items', () => {
    const lines = scriptLines('azure', 3, 10)
    assert.equal(lines.length, 10)
    assert.match(lines[0], /^1\. the cover — \{"type":"title"/)
    assert.match(lines[1], /"type":"mosaic"/)
    assert.match(lines[4], /"type":"overlay".*exactly 2/)
    assert.match(lines[7], /"type":"overlay".*exactly 3/)
    assert.match(lines[9], /closing page — \{"type":"end"/)
    // 8 body pages over 3 plan items: 3 + 3 + 2, each first page names its item
    assert.equal(lines.filter((l) => l.includes('its first page')).length, 3)
    assert.match(lines[4], /plan item 2 \(its first page/)
    const prompt = deckPrompt({ topic: 'Dzyudo tarixi', plans: 3, slides: 10, lang: 'uz', script: 'azure', prefer: ['kpi'] })
    assert.match(prompt, /FIXED DESIGN/)
    assert.match(prompt, /Slides: exactly 10/)
    assert.doesNotMatch(prompt, /"agenda"/)
    assert.doesNotMatch(prompt, /chosen design is made for/)
  })
})

describe('cleanSlide: scripted pages', () => {
  test('a mosaic keeps two cards and asks for two pictures at their places', () => {
    const s = cleanSlide({ type: 'mosaic', title: 'Kelib çiqiş', tag: 'Tarix', lead: 'L', text: 'T', cards: [{ title: 'a', text: 'b' }, { title: 'c', text: 'd' }, { title: 'x', text: 'y' }], images: [IMG, { ...IMG, q: 'Kano Jigoro portrait' }] })
    assert.equal(s.type, 'mosaic')
    assert.equal(s.cards.length, 2)
    assert.deepEqual(s.images, [null, null])
    assert.deepEqual(s._imgs.map((x) => x.path), ['images.0', 'images.1'])
  })

  test('rows ask one picture per row, named after the row', () => {
    const items = ['Nage-waza', 'Katame-waza', 'Kata', 'Randori'].map((title) => ({ title, text: 't', image: IMG }))
    const s = cleanSlide({ type: 'rows', title: 'Texnika', tag: 'x', text: 'y', items })
    assert.equal(s.items.length, 4)
    assert.ok(s.items.every((x) => x.image === null))
    assert.deepEqual(s._imgs.map((x) => [x.path, x.about]), items.map((x, i) => [`items.${i}.image`, x.title]))
  })

  test('the cover keeps its field and fact card; the closing page its lines and picture', () => {
    const c = cleanSlide({ type: 'title', title: 'Dzyudo', subtitle: 's', kicker: 'Sport tarixi', badge: { title: 'Bilasizmi?', text: 'Dzyudo 1964-yildan Olimpiya sporti.' }, image: IMG })
    assert.equal(c.kicker, 'Sport tarixi')
    assert.equal(c.badge.title, 'Bilasizmi?')
    const e = cleanSlide({ type: 'end', title: 'Rahmat!', subtitle: '', points: ['a', 'b'], image: IMG })
    assert.deepEqual(e.points, ['a', 'b'])
    assert.equal(e.image, null)
    assert.ok(e._img)
    // an ordinary closing page stays as it was
    assert.deepEqual(cleanSlide({ type: 'end', title: 'Rahmat!', subtitle: 'Savollar?' }), { type: 'end', title: 'Rahmat!', subtitle: 'Savollar?' })
  })

  test('every scripted type is drawn; a page with too few items falls back to bullets', () => {
    const ok = [
      { type: 'valuegrid', title: 'T', tag: 'x', image: IMG, stats: [1, 2, 3, 4].map((n) => ({ value: `${n}0%`, label: 'l', text: 't', points: ['a', 'b', 'c'] })) },
      { type: 'segments', title: 'T', sub: 's', cards: [1, 2, 3, 4, 5].map(() => ({ title: 'a', text: 'b' })) },
      { type: 'overlay', title: 'T', tag: 'x', text: 'y', stat: { value: '1882', label: 'founded' }, note: 'n', cards: [1, 2, 3].map(() => ({ title: 'a', text: 'b' })), image: IMG },
      { type: 'resources', title: 'T', sub: 's', lead: 'l', subhead: 'h', text: 't', stats: [1, 2].map(() => ({ value: '1964', title: 'a', text: 'b' })), image: IMG },
      { type: 'showcase', title: 'T', tag: 'x', image: IMG, cards: [1, 2, 3].map(() => ({ title: 'a', text: 'b' })) },
    ]
    for (const raw of ok) assert.equal(cleanSlide(raw).type, raw.type, raw.type)
    assert.equal(cleanSlide(ok[0]).stats[0].points.length, 2)
    assert.equal(cleanSlide({ type: 'segments', title: 'T', cards: [{ title: 'a', text: 'b' }] }).type, 'content')
  })

  test('picture addresses are not run through the Uzbek alphabet', () => {
    const s = localize('uz')({ ...cleanSlide({ type: 'mosaic', title: 'Shahar', tag: 'x', lead: 'l', text: 't', cards: [{ title: 'a', text: 'b' }, { title: 'c', text: 'd' }], images: [IMG] }), images: ['https://x/shahar.jpg', null] })
    assert.equal(s.title, 'Şahar')
    assert.equal(s.images[0], 'https://x/shahar.jpg')
  })
})

test('setPath puts a picture at a nested place and keeps its credit', () => {
  const s = { type: 'rows', items: [{ title: 'a', image: null }, { title: 'b', image: null }] }
  const out = setPath(s, 'items.1.image', 'https://x/b.jpg', 'Wikimedia')
  assert.equal(out.items[1].image, 'https://x/b.jpg')
  assert.equal(out.items[0].image, null)
  assert.deepEqual(out.imageCredits, { 'items.1.image': 'Wikimedia' })
  assert.equal(s.items[1].image, null) // the original is untouched
})

describe('«Qizil innovatsiya» (crimson): pages from shapes', () => {
  test('every page shape becomes a prompt line, and the contents lists exactly the plan items', () => {
    const lines = scriptLines('crimson', 3, 10)
    assert.equal(lines.length, 10)
    assert.match(lines[1], /the contents page: .*"type":"contents".*exactly 3\]/)
    assert.match(lines[2], /plan item 1 \(its first page.*"type":"opener"/)
    assert.match(lines[9], /"type":"end"/)
    for (const kind of SCRIPTS.crimson.body) assert.ok(scriptPages('crimson', 19).includes(kind), kind)
  })

  test('a page is checked against its shape: texts cut, icons from the list, pictures at their places', () => {
    const IMG2 = { q: 'judo throw', kind: 'real' }
    const s = cleanSlide({ type: 'trio', cards: ['Kano', 'Kodokan', 'Olimpiya'].map((title) => ({ label: 'x', title, text: 't'.repeat(300), icon: 'nope', image: IMG2 })), label: 'L', note: 'n' }, 'crimson')
    assert.equal(s.cards.length, 3)
    assert.ok(s.cards[0].text.length <= 91)
    assert.ok(SLIDE_ICONS.includes(s.cards[0].icon))
    assert.deepEqual(s._imgs.map((x) => [x.path, x.about]), [['cards.0.image', 'Kano'], ['cards.1.image', 'Kodokan'], ['cards.2.image', 'Olimpiya']])
    const d = cleanSlide({ type: 'dashboard', title: 'T', sub: 's', items: [1, 2, 3].map(() => ({ title: 'a', text: 'b', icon: 'star' })), pair: { caption: 'c', stats: [{ value: '60%', label: 'x' }, { value: '40%', label: 'y' }] }, bars: { caption: 'b', items: [1, 2, 3, 4, 5].map((i) => ({ label: `${2000 + i}`, value: `${i * 3}` })) }, donut: { caption: 'd', value: '62%', label: 'l', text: 't' } }, 'crimson')
    assert.equal(d.donut.value, 62)
    assert.equal(d.bars.items.length, 5)
    // a list far too short: the page falls back to bullets
    assert.equal(cleanSlide({ type: 'trio', cards: [{ title: 'a', text: 'b' }] }, 'crimson').type, 'content')
    // the cover follows its own shape in this design (figures and a pill), and the cover picture is asked for
    const c = cleanSlide({ type: 'title', kicker: 'Sport', title: 'Dzyudo', subtitle: 's', text: 't', tag: '1882', stats: [{ label: 'a', value: '1' }, { label: 'b', value: '2' }], image: IMG2 }, 'crimson')
    assert.equal(c.stats.length, 2)
    assert.deepEqual(c._imgs.map((x) => x.path), ['image'])
  })
})

describe('«Qizil tun» (ember)', () => {
  test('the script: cover, three body pages, the closing page; pages checked against their shapes', () => {
    assert.deepEqual(scriptPages('ember', 5), ['title', 'fields', 'compete', 'voices', 'end'])
    const lines = scriptLines('ember', 3, 5)
    assert.match(lines[0], /"type":"title","corners"/)
    assert.match(lines[4], /"type":"end".*"scan"/)
    const IMG3 = { q: 'judo', kind: 'real' }
    const c = cleanSlide({ type: 'compete', title: 'Dzyudo', title2: 'Tarixi', sub: 's', cards: ['Kodokan', 'IJF', 'Olimpiya'].map((title) => ({ title, meta: 'm', bold: 'b', text: 't', image: IMG3 })), tabs: ['a', 'b', 'c'] }, 'ember')
    assert.equal(c.cards.length, 3)
    assert.deepEqual(c._imgs.map((x) => x.path), ['cards.0.image', 'cards.1.image', 'cards.2.image'])
    const v = cleanSlide({ type: 'voices', title: 'a', title2: 'b', cards: [1, 2, 3, 4].map(() => ({ title: 'x', text: 'y' })), images: [IMG3, IMG3] }, 'ember')
    assert.deepEqual(v._imgs.map((x) => x.path), ['images.0', 'images.1'])
    const e = cleanSlide({ type: 'end', title: 'a', title2: 'b', intro: 'i', cols: [{ title: 'x', text: 'y' }, { title: 'x', text: 'y' }], join: { title: 'Bizga qöşiling', lines: [1, 2, 3].map(() => ({ bold: 'a', text: 'b' })), text: 't' }, scan: { title: 'Boşla', text: 't' }, image: IMG3 }, 'ember')
    assert.equal(e.join.lines.length, 3)
    assert.deepEqual(e._imgs.map((x) => x.path), ['image'])
  })
})

describe('«Nebula»', () => {
  test('the script and its page checks', () => {
    const pages = scriptPages('nebula', 12)
    assert.deepEqual(pages, ['title', ...SCRIPTS.nebula.body, 'end'])
    const m = cleanSlide({ type: 'nbmatrix', title: 'a', title2: 'b', text: 't', axes: { top: 'a', bottom: 'b', left: 'c', right: 'd' }, items: ['Kodokan', 'IJF', 'EJU', 'Olimpiya'].map((name, i) => ({ name, icon: 'star', x: `${i * 30}%`, y: 120 })) }, 'nebula')
    assert.deepEqual(m.items.map((x) => x.x), [0, 30, 60, 90])
    assert.equal(m.items[0].y, 100)
    const r = cleanSlide({ type: 'nbroadmap', kicker: 'k', title: 'Hozir', here: '3', items: [1, 2, 3, 4].map((i) => ({ code: `${1880 + i * 20}`, title: 't', text: 'x' })) }, 'nebula')
    assert.equal(r.here, '3')
    const c = cleanSlide({ type: 'title', kicker: 'Sport', title: 'Dzyudo', title2: 'tarixi', text: 't', image: { q: 'judo', kind: 'real' } }, 'nebula')
    assert.deepEqual(c._imgs.map((x) => x.path), ['image'])
  })
})

describe('«Qizil tölqin» (redwave)', () => {
  test('sixteen pages; pictures asked at their places', () => {
    assert.deepEqual(scriptPages('redwave', 16), ['title', ...SCRIPTS.redwave.body, 'end'])
    const IMG4 = { q: 'judo', kind: 'real' }
    const g = cleanSlide({ type: 'rwgallery', title: 't', text: 'x', images: [IMG4, IMG4, IMG4, IMG4, IMG4] }, 'redwave')
    assert.deepEqual(g._imgs.map((x) => x.path), ['images.0', 'images.1', 'images.2', 'images.3', 'images.4'])
    const p = cleanSlide({ type: 'rwpanel', title: 't', text: 'x', icon: 'star', cards: ['Kano', 'Kodokan', 'IJF'].map((title) => ({ title, text: 'y', image: IMG4 })) }, 'redwave')
    assert.deepEqual(p._imgs.map((x) => [x.path, x.about]), [['cards.0.image', 'Kano'], ['cards.1.image', 'Kodokan'], ['cards.2.image', 'IJF']])
  })
})

describe('«Kobalt» (cobalt)', () => {
  test('thirteen pages; pictures at their places', () => {
    assert.deepEqual(scriptPages('cobalt', 13), ['title', ...SCRIPTS.cobalt.body, 'end'])
    const IMG5 = { q: 'judo', kind: 'real' }
    const c = cleanSlide({ type: 'title', kicker: 'Dzyudo', title: 't', text: 'x', button: 'b', images: [IMG5, IMG5, IMG5] }, 'cobalt')
    assert.deepEqual(c._imgs.map((x) => x.path), ['images.0', 'images.1', 'images.2'])
    const d = cleanSlide({ type: 'cbdata', kicker: 'k', title: 't', text: 'x', items: [{ title: 'a', text: 'b' }, { title: 'c', text: 'd' }], tag: 'g', note: 'n', value: '1964', images: [IMG5, IMG5, IMG5] }, 'cobalt')
    assert.equal(d.value, '1964')
  })
})

describe('«Qizil korporativ» (scarlet)', () => {
  test('twelve pages; pictures at their places; each page knows its plan item', () => {
    assert.deepEqual(scriptPages('scarlet', 12), ['title', ...SCRIPTS.scarlet.body, 'end'])
    const IMG6 = { q: 'judo', kind: 'real' }
    const c = cleanSlide({ type: 'sccolumns', cols: ['Kano', 'Kodokan', 'IJF'].map((title) => ({ title, text: 'y', image: IMG6 })) }, 'scarlet')
    assert.deepEqual(c._imgs.map((x) => [x.path, x.about]), [['cols.0.image', 'Kano'], ['cols.1.image', 'Kodokan'], ['cols.2.image', 'IJF']])
    const d = cleanSlide({ type: 'scdivisions', items: Array.from({ length: 6 }, (_, i) => ({ title: `t${i}`, text: 'x' })), images: [IMG6, IMG6] }, 'scarlet')
    assert.equal(d.items.length, 6)
    assert.deepEqual(scriptOwners('scarlet', 5, 12), [0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 0])
  })
})
