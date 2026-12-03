// Scripted designs (shared/deckScripts.js → «Moviy biznes»): the prompt plan, the page checks and
// pictures at nested places. Pure functions, no model calls.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanSlide, deckPrompt, localize, scriptLines } from '../src/modules/ai/deck.js'
import { setPath } from '../src/modules/ai/service.js'
import { SCRIPTS, scriptPages } from '../../shared/deckScripts.js'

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
