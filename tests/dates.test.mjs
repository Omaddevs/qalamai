// Dates in the languages browsers lack month names for (Chrome writes «2027 M01 1» for Uzbek).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatDate } from '../shared/i18n.js'

const d = new Date(2027, 0, 1, 22, 5)

test('uz / uz-cyrl / kk / ky / tg never lean on the browser', () => {
  const real = Intl.DateTimeFormat
  Intl.DateTimeFormat = function () { throw new Error('Intl used') }
  try {
    for (const lang of ['uz', 'uz-cyrl', 'kk', 'ky', 'tg'])
      for (const o of [{ dateStyle: 'medium', timeStyle: 'short' }, { dateStyle: 'long' }, { day: 'numeric', month: 'long' }, { hour: '2-digit', minute: '2-digit' }])
        assert.match(formatDate(d, lang, o), 'hour' in o ? /^22:05$/ : /^1 \p{L}{3,}/u)
    assert.equal(formatDate(d, 'uz', { dateStyle: 'medium', timeStyle: 'short' }), '1 yan 2027, 22:05')
    assert.equal(formatDate(d, 'uz', { dateStyle: 'long' }), '1 yanvar 2027')
    assert.equal(formatDate(d, 'uz', { dateStyle: 'short' }), '01.01.2027')
    assert.equal(formatDate(d, 'uz', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }), '1 yanvar 2027, 22:05')
  } finally {
    Intl.DateTimeFormat = real
  }
})

test('June and July stay apart when shortened', () => {
  const short = (m) => formatDate(new Date(2027, m, 5), 'uz', { day: 'numeric', month: 'short' })
  assert.deepEqual([short(5), short(6), short(8)], ['5 iyun', '5 iyul', '5 sen'])
})

test('other languages still come from Intl', () => {
  assert.match(formatDate(d, 'en', { dateStyle: 'long' }), /January 1, 2027/)
})
