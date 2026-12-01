// Uzbek numbers, dates and percentages written out as words before a voice reads them.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { cardinal, ordinal, uzSpoken } from '../../shared/uzSpoken.js'
import { spoken } from '../src/modules/voice/voices.js'

describe('uzSpoken', () => {
  test('numbers as words', () => {
    assert.equal(cardinal(0), 'nol')
    assert.equal(cardinal(1000), 'ming')
    assert.equal(cardinal(1_250_000), 'bir million ikki yuz ellik ming')
    assert.equal(ordinal(2), 'ikkinchi')
    assert.equal(ordinal(2026), 'ikki ming yigirma oltinchi')
  })

  const cases = [
    ['2026-yil 15-dekabr', 'ikki ming yigirma oltinchi yil oʻn beshinchi dekabr'],
    ['soat 14:30 da, 9:00-da', 'soat oʻn toʻrt oʻttiz da, toʻqqizda'],
    ['sotuv 45% ga oʻsdi', 'sotuv qirq besh foizga oʻsdi'],
    ['12,5% va 20%ning', 'oʻn ikki butun oʻndan besh foiz va yigirma foizning'],
    ['1 250 000 soʻm', 'bir million ikki yuz ellik ming soʻm'],
    ['3,5 km yoʻl', 'uch butun oʻndan besh kilometr yoʻl'],
    ['12 mln. soʻm', 'oʻn ikki million soʻm'],
    ['XXI asrda, II jahon urushi', 'yigirma birinchi asrda, ikkinchi jahon urushi'],
    ['Sana: 15.12.2026.', 'Sana: oʻn beshinchi dekabr, ikki ming yigirma oltinchi yil.'],
    ['Narxi $100', 'Narxi yuz dollar'],
    ['7ta kitob, 5 ta daftar, 4.5 ball', 'yettita kitob, besh ta daftar, toʻrt butun oʻndan besh ball'],
    ['harorat -5 daraja', 'harorat minus besh daraja'],
    ['10–15 kishi', 'oʻn – oʻn besh kishi'],
    ['6-sinfga', 'oltinchi sinfga'],
    ['oʻn ikki raqamsiz gap', 'oʻn ikki raqamsiz gap'],
  ]
  for (const [from, to] of cases) test(from, () => assert.equal(uzSpoken(from), to))

  test('the voice gets words in the current Latin spelling, whatever the script', () => {
    assert.equal(spoken('2026-yilda 45% ösdi', 'uz'), 'ikki ming yigirma oltinchi yilda qirq besh foiz oʻsdi')
    assert.equal(spoken('2026-йилда', 'uz'), 'ikki ming yigirma oltinchi yilda')
    assert.equal(spoken('In 2026, 45%', 'en'), 'In 2026, 45%')
  })
})
