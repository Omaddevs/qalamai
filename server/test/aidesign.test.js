// «AI dizayn», several documents for one deck, and the anti-plagiarism rule: pure functions, no model calls.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { AI_BACKDROPS, AI_TYPES, cleanDesign, contrast, decodeDesign, encodeDesign, isAiDesignId } from '../../shared/aiDesign.js'
import { ORIGINAL_RULE, briefPrompt, deckPrompt } from '../src/modules/ai/deck.js'
import { STUDIO } from '../../src/editor/studio.js'
import { originality, sourcePhrases } from '../../src/home/originality.js'

describe('AI design', () => {
  test('every type pairing and backdrop is a real studio design', () => {
    const ids = new Set(STUDIO.map((d) => d.id))
    for (const [id] of [...AI_TYPES, ...AI_BACKDROPS]) assert.ok(ids.has(id), id)
  })

  test('a design survives the trip through a template id of at most 60 characters', () => {
    const spec = cleanDesign({ bg: '#F7F3EA', text: '#1d2a44', accent: '#1f4e9a', accent2: '#c9a227', type: 'doctoral', backdrop: 'estate', cover: 'center', frame: 'arch', cards: 'outline', rules: 'double', heads: 'italic', kicker: 'line', photo: 'warm', upper: false })
    const id = encodeDesign(spec)
    assert.ok(id.length <= 60, id)
    assert.ok(isAiDesignId(id))
    assert.deepEqual(decodeDesign(id), spec)
    assert.equal(decodeDesign('ai-nonsense'), null)
    assert.equal(decodeDesign('executive'), null)
  })

  test('unreadable colours are fixed and unknown parts fall back', () => {
    const s = cleanDesign({ bg: '#ffffff', text: '#eeeeee', accent: '#fffbe0', accent2: 'red', type: 'comic-sans', backdrop: '??', cover: 'diagonal' })
    assert.ok(contrast(s.text, s.bg) >= 7)
    assert.ok(contrast(s.accent, s.bg) >= 3)
    assert.ok(contrast(s.accent2, s.bg) >= 3)
    assert.equal(s.type, 'product')
    assert.equal(s.backdrop, 'product')
    assert.equal(s.cover, 'left')
    assert.equal(cleanDesign({ bg: 'not a colour' }), null)
  })
})

describe('deck prompt: brief + proposal + material, AI design, originality', () => {
  const sources = [
    { name: 'U3004_Brief.docx', text: 'Assessment brief. '.repeat(10), role: 'brief' },
    { name: 'My proposal.docx', text: 'Project proposal. '.repeat(10), role: 'proposal' },
    { name: 'Notes.pdf', text: 'Lecture notes. '.repeat(10), role: 'material' },
  ]
  const p = deckPrompt({ topic: '', plans: 3, slides: 8, lang: 'en', sources, outline: ['Context', 'Method', 'Budget'], needs: ['Include a Gantt chart'], design: true, original: true })

  test('every document is there with its role, and the deck is told how they relate', () => {
    assert.match(p, /<brief name="U3004_Brief.docx">/)
    assert.match(p, /<proposal name="My proposal.docx">/)
    assert.match(p, /<document name="Notes.pdf">/)
    assert.match(p, /presentation of the proposal's project that fulfils the brief/)
    assert.match(p, /supporting material/)
    assert.match(p, /- Include a Gantt chart/)
    assert.match(p, /"Context"; "Method"; "Budget"/)
    assert.match(p, /\{"check":/, 'a brief gets the closing check')
  })

  test('the design line comes first, and the originality rule is added', () => {
    assert.match(p, /starts with the design line, then the outline line/)
    assert.match(p, /"type":TYPE/)
    assert.ok(p.includes(ORIGINAL_RULE))
    assert.doesNotMatch(deckPrompt({ topic: 'Judo', plans: 2, slides: 6, lang: 'en' }), /ORIGINALITY|DESIGN/)
  })

  test('a single source keeps the old prompt', () => {
    const one = deckPrompt({ topic: '', plans: 2, slides: 6, lang: 'en', sources: [sources[0]], outline: ['A', 'B'] })
    assert.match(one, /The document above is the assignment brief/)
  })

  test('the brief analysis reads the documents together', () => {
    const b = briefPrompt({ docs: sources.slice(0, 2), lang: 'uz' })
    assert.match(b, /<brief name=/)
    assert.match(b, /<proposal name=/)
    assert.match(b, /ONE presentation/)
  })
})

describe('originality', () => {
  test('copied phrases lower the score, own wording keeps it', () => {
    const src = 'Aerosols are pharmaceutical forms in which the drug is dispersed in a gas under pressure inside a sealed container'
    const phrases = sourcePhrases([src])
    const copied = originality([{ type: 'content', title: 'Aerosols', bullets: [src] }], phrases)
    const own = originality([{ type: 'content', title: 'What is an aerosol', bullets: ['A sealed can keeps the medicine under gas pressure and releases a fine mist when the valve is pressed by the patient'] }], phrases)
    assert.ok(copied.pct < 30, JSON.stringify(copied))
    assert.equal(own.pct, 100)
  })
})
