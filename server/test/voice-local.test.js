// QalamAI's own Uzbek voice (tts/server.py), against a stand-in for that service.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { existsSync } from 'node:fs'
import { client, startServer } from './helpers.js'

/** A real (tiny) WAV: 0.4 s of a tone at 24 kHz, 16-bit mono — what tts/server.py answers. */
function wav(seconds = 0.4, rate = 24000) {
  const n = Math.round(seconds * rate)
  const b = Buffer.alloc(44 + n * 2)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12)
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24)
  b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((i / rate) * 2 * Math.PI * 220) * 9000), 44 + i * 2)
  return b
}
// ffmpeg for the sound-track test: FFMPEG_PATH, else the system one (the test is skipped without it)
const FFMPEG = process.env.FFMPEG_PATH || ['/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/opt/homebrew/bin/ffmpeg'].find(existsSync)

const calls = []
const fake = createServer((req, res) => {
  let body = ''
  req.on('data', (c) => (body += c))
  req.on('end', () => {
    if (req.method === 'POST' && req.url === '/speak') {
      const json = JSON.parse(body)
      calls.push(json)
      if (json.text.includes('BUZUQ')) {
        res.writeHead(422, { 'content-type': 'application/json' })
        return res.end('{"error":"NothingToPronounce"}')
      }
      // "ZAXIRA": the first-choice engine failed and tiny-voca answered
      res.writeHead(200, { 'content-type': 'audio/wav', 'x-voice': json.voice, 'x-engine': json.text.includes('ZAXIRA') ? 'tiny' : 'edge' })
      return res.end(wav())
    }
    res.writeHead(404)
    res.end()
  })
})

let srv
before(async () => {
  await new Promise((r) => fake.listen(0, '127.0.0.1', r))
  process.env.LOCAL_TTS_URL = `http://127.0.0.1:${fake.address().port}`
  srv = await startServer()
})
after(async () => {
  delete process.env.LOCAL_TTS_URL
  await srv?.close()
  fake.close()
})

describe('own Uzbek voice', () => {
  test('Uzbek has a man’s and a woman’s voice; other languages have none here', async () => {
    const c = client(srv.base)
    await c.req('POST', '/api/v1/auth/guest')
    const info = await c.req('GET', '/api/v1/voice')
    assert.equal(info.body.on, true)
    assert.deepEqual(info.body.langs.sort(), ['uz', 'uz-cyrl'])
    assert.deepEqual(info.body.genders.uz, ['f', 'm'])
    const ru = await c.req('POST', '/api/v1/voice/tts', { json: { text: 'Привет', lang: 'ru' } })
    assert.equal(ru.status, 503)
    assert.equal(ru.body.error.code, 'VOICE_OFF')
  })

  test('speaks the current Latin spelling with the plain apostrophe, in the asked voice', async () => {
    const c = client(srv.base)
    await c.req('POST', '/api/v1/auth/guest')
    const m = await c.req('POST', '/api/v1/voice/tts', { json: { text: 'Özbekiston — ğalaba!', lang: 'uz', voice: 'm', rate: 1.2 } })
    assert.equal(m.status, 200)
    assert.equal(m.headers.get('content-type'), 'audio/wav')
    assert.equal(m.body.subarray(0, 4).toString(), 'RIFF')
    assert.deepEqual(calls.at(-1), { text: "O'zbekiston — g'alaba!", voice: 'm', speed: 1.2 })
    const f = await c.req('POST', '/api/v1/voice/tts', { json: { text: 'Ўзбекистон', lang: 'uz-cyrl', voice: 'f' } })
    assert.equal(calls.at(-1).voice, 'f')
    assert.equal(calls.at(-1).text, "O'zbekiston")
  })

  test('the sound track of a video: the parts at their times, as AAC (ADTS)', { skip: !FFMPEG && 'no ffmpeg here' }, async () => {
    const c = client(srv.base)
    await c.req('POST', '/api/v1/auth/guest')
    const r = await c.req('POST', '/api/v1/voice/track', { json: { lang: 'uz', voice: 'm', duration: 3, parts: [{ text: 'Birinçi gap', at: 0.5 }, { text: 'Ikkinçi gap', at: 1.8 }] } })
    assert.equal(r.status, 200, JSON.stringify(r.body).slice(0, 300))
    assert.equal(r.headers.get('content-type'), 'audio/aac')
    // ADTS frames: sync word 0xFFF, AAC-LC, 48 kHz, mono; 3 s ≈ 141 frames of 1024 samples
    const b = r.body
    assert.equal(b[0], 0xff)
    assert.equal(b[1] & 0xf0, 0xf0)
    assert.equal(((b[2] >> 2) & 0xf), 3) // 48 kHz
    let frames = 0
    for (let i = 0; i + 7 <= b.length; ) {
      assert.equal(b[i], 0xff)
      frames++
      i += ((b[i + 3] & 0x03) << 11) | (b[i + 4] << 3) | (b[i + 5] >> 5)
    }
    assert.ok(frames >= 138 && frames <= 145, `frames ${frames}`)
  })

  test('an answer of the fallback engine is not cached: the better voice is asked again next time', async () => {
    const c = client(srv.base)
    await c.req('POST', '/api/v1/auth/guest')
    const before = calls.length
    for (let i = 0; i < 2; i++) assert.equal((await c.req('POST', '/api/v1/voice/tts', { json: { text: 'ZAXIRA gap', lang: 'uz' } })).status, 200)
    assert.equal(calls.length, before + 2)
    for (let i = 0; i < 2; i++) assert.equal((await c.req('POST', '/api/v1/voice/tts', { json: { text: 'Asosiy gap', lang: 'uz' } })).status, 200)
    assert.equal(calls.length, before + 3)
  })

  test('a sentence the model can’t read is an error, not a crash', async () => {
    const c = client(srv.base)
    await c.req('POST', '/api/v1/auth/guest')
    const r = await c.req('POST', '/api/v1/voice/tts', { json: { text: 'BUZUQ', lang: 'uz' } })
    assert.equal(r.status, 502)
    assert.equal(r.body.error.code, 'VOICE_FAILED')
  })
})
