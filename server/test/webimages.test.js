// Web pictures for AI decks (webImages.js): stock and social sites skipped, the picture read and
// kept as a JPEG on our disk; the picture gate. No real search or model calls.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { createStorage } from '../src/lib/storage.js'
import { createWebImages, picKey } from '../src/modules/ai/webImages.js'
import { gate } from '../src/modules/ai/service.js'

const result = (over) => ({ title: 'Boxing', imageUrl: 'https://example.org/a.jpg', imageWidth: 1600, imageHeight: 1000, domain: 'example.org', link: 'https://example.org/page', ...over })

describe('web pictures', () => {
  test('find keeps big pictures from ordinary sites only', async () => {
    const fetchImpl = async () => ({
      ok: true,
      json: async () => ({
        images: [
          result({}),
          result({ imageUrl: 'https://image.shutterstock.com/b.jpg' }),
          result({ imageUrl: 'https://i.pinimg.com/c.jpg' }),
          result({ imageUrl: 'https://example.org/small.jpg', imageWidth: 300, imageHeight: 200 }),
          result({ imageUrl: 'https://example.org/strip.jpg', imageWidth: 3000, imageHeight: 500 }),
          result({ imageUrl: 'https://cdn.site.uz/d.png', link: 'https://www.instagram.com/p/x' }),
          result({ imageUrl: 'https://news.uz/e.jpg', domain: 'news.uz' }),
        ],
      }),
    })
    const web = createWebImages({ key: 'k', storage: null, fetchImpl })
    const found = await web.find('uzbek boxing')
    assert.deepEqual(found.map((x) => x.src), ['https://example.org/a.jpg', 'https://news.uz/e.jpg'])
    assert.match(found[0].url, /^\/api\/v1\/ai\/pic\/[0-9a-f]{32}\.jpg$/)
    assert.equal(found[1].credit.source, 'news.uz')
  })

  test('load reads the picture, keep stores it once as a JPEG', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'qai-pic-'))
    try {
      const storage = createStorage(dir)
      await storage.init()
      const png = await sharp({ create: { width: 2400, height: 1500, channels: 3, background: '#a3161f' } }).png().toBuffer()
      const web = createWebImages({ key: 'k', storage, load: async () => ({ type: 'image/png', body: png }) })
      const c = await web.load({ id: 'a'.repeat(32), src: 'https://example.org/a.png', url: '/api/v1/ai/pic/x.jpg', credit: {} })
      assert.equal(c.media, 'image/jpeg')
      assert.ok(c.data.length > 100)
      const meta = await sharp(c.full).metadata()
      assert.equal(meta.format, 'jpeg')
      assert.equal(meta.width, 1600)
      await web.keep(c)
      assert.ok(await storage.exists(picKey('a'.repeat(32))))
      // too small to fill a frame: refused
      const tiny = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#fff' } }).png().toBuffer()
      const small = createWebImages({ key: 'k', storage, load: async () => ({ type: 'image/png', body: tiny }) })
      assert.equal(await small.load({ id: 'b'.repeat(32), src: 'https://example.org/b.png' }), null)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  test('gate runs at most n jobs at once', async () => {
    const run = gate(2)
    let now = 0
    let most = 0
    const job = () => run(async () => {
      most = Math.max(most, ++now)
      await new Promise((r) => setTimeout(r, 10))
      now--
      return 1
    })
    const all = await Promise.all(Array.from({ length: 7 }, job))
    assert.equal(all.length, 7)
    assert.equal(most, 2)
  })
})

test('a Serper account without credits is not asked again for a while', async () => {
  const { createWebImages } = await import('../src/modules/ai/webImages.js')
  let calls = 0
  const warns = []
  const fetchImpl = async () => {
    calls++
    return new Response(JSON.stringify({ message: 'Not enough credits' }), { status: 400 })
  }
  const web = createWebImages({ key: 'k', storage: {}, log: { warn: (o, m) => warns.push(m) }, fetchImpl })
  assert.deepEqual(await web.find('a'), [])
  assert.deepEqual(await web.find('b'), [])
  assert.deepEqual(await web.find('c'), [])
  assert.equal(calls, 1)
  assert.deepEqual(warns, ['image source paused'])
})
