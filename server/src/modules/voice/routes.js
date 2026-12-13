// The presenter's voice («AI taqdimotçi»): text → audio, through one of two services.
//
//   GET  /voice        → { on, langs: ['uz', …], genders: { uz: ['f', 'm'], … } }
//   POST /voice/tts    { text, lang, voice: 'f'|'m', rate } → audio/wav or audio/mpeg
//   POST /voice/track  { lang, voice, rate, duration, parts: [{ text, at }] } → audio/aac (ADTS)
//                      the whole sound track of a narrated video, mixed and encoded here with ffmpeg,
//                      so the video has sound in every browser (Safari has no AAC encoder of its own)
//
// Services, best first for each language:
//   • Aisha (aisha.group, AISHA_API_KEY) — natural Uzbek (built on the Navoiy model). One built-in
//     voice, Gulnoza (a woman); a man's voice is a custom cloned voice (AISHA_MALE_VOICE_ID).
//     Also Russian and English.
//   • QalamAI's own voice (LOCAL_TTS_URL → tts/server.py) — free, no key, Uzbek only: Microsoft's
//     neural Madina / Sardor through edge-tts, falling back to tiny-voca on our CPU.
//   • Azure AI Speech (AZURE_SPEECH_KEY) — neural voices for 23 languages, a woman and a man each.
// Every answer is kept on disk (storage/tts/<hash>.<ext>): the same sentence in the same voice is
// synthesized once, so replaying a presentation costs nothing. New characters count towards a
// daily allowance per account, so the endpoint can't be used as a free TTS service.
// With neither key it answers VOICE_OFF and the player uses the browser's voice.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { AppError } from '../../lib/errors.js'
import { VOICES, spoken, ssml } from './voices.js'
import { speechParts, spokenUz } from '../../../../shared/spokenNotice.js'

const off = () => new AppError(503, 'VOICE_OFF', 'Ovoz xizmati ulanmagan')
const failed = () => new AppError(502, 'VOICE_FAILED', 'Ovoz xizmatidan javob kelmadi — birozdan keyin urinib köring')
export const TEXT_MAX = 900
const TYPES = { mp3: 'audio/mpeg', wav: 'audio/wav' }

/** Azure AI Speech REST: SSML in, MP3 out. */
export function azureTts({ key, endpoint }) {
  return async ({ text, lang, gender, rate }) => {
    const v = VOICES[lang]
    const res = await fetch(`${endpoint}/cognitiveservices/v1`, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': key,
        'content-type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
        'user-agent': 'qalamai-tts',
      },
      body: ssml({ text, locale: v.locale, voice: v[gender], rate }),
      signal: AbortSignal.timeout(30_000),
    })
    if (res.status === 429) throw new AppError(429, 'VOICE_BUSY', 'Ovoz xizmati band — birozdan keyin urinib köring')
    if (!res.ok) throw Object.assign(failed(), { upstream: res.status })
    return { audio: Buffer.from(await res.arrayBuffer()), ext: 'mp3' }
  }
}

/** Languages Aisha speaks (its API's language codes). */
export const AISHA_LANGS = { uz: 'uz', 'uz-cyrl': 'uz', ru: 'ru', en: 'en' }

/**
 * Aisha TTS REST (back.aisha.group): a form in, the address of a WAV file out, then the file.
 * Uzbek: the built-in Gulnoza voice with a mood, or a custom cloned voice (voice_id) for a man.
 */
export function aishaTts({ key, url, maleVoiceId = null, mood = 'Neutral' }) {
  return async ({ text, lang, gender, rate }) => {
    const language = AISHA_LANGS[lang]
    const form = new FormData()
    // Aisha's Uzbek is written with the plain apostrophe (oʻ → o')
    form.set('transcript', language === 'uz' ? text.replace(/[ʻʼ‘’`]/g, "'") : text)
    form.set('language', language)
    if (language === 'uz') {
      if (gender === 'm' && maleVoiceId) form.set('voice_id', String(maleVoiceId))
      else {
        form.set('model', 'Gulnoza')
        form.set('mood', mood)
      }
      form.set('speed', String(rate))
    }
    const headers = { 'X-Api-Key': key, 'Accept-Language': 'en', 'user-agent': 'qalamai-tts' }
    const res = await fetch(`${url}/api/v1/tts/post/`, { method: 'POST', headers, body: form, signal: AbortSignal.timeout(60_000) })
    if (res.status === 402) throw Object.assign(new AppError(503, 'VOICE_BALANCE', 'Ovoz xizmatida balans tugagan'), { upstream: 402 })
    if (res.status === 429) throw new AppError(429, 'VOICE_BUSY', 'Ovoz xizmati band — birozdan keyin urinib köring')
    if (!res.ok) throw Object.assign(failed(), { upstream: res.status })
    const { audio_path: path } = await res.json().catch(() => ({}))
    if (!path) throw Object.assign(failed(), { upstream: 'no audio_path' })
    const file = await fetch(new URL(path, url), { headers, signal: AbortSignal.timeout(60_000) })
    if (!file.ok) throw Object.assign(failed(), { upstream: `audio ${file.status}` })
    const type = file.headers.get('content-type') ?? ''
    return { audio: Buffer.from(await file.arrayBuffer()), ext: /mpeg|mp3/.test(type) ? 'mp3' : 'wav' }
  }
}

/** QalamAI's own Uzbek voice (tts/server.py): JSON in, WAV out. */
export function localTts({ url }) {
  return async ({ text, gender, rate }) => {
    const res = await fetch(`${url}/speak`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      // the model reads the current Latin spelling with the plain apostrophe (oʻ → o')
      body: JSON.stringify({ text: text.replace(/[ʻʼ‘’`]/g, "'"), voice: gender, speed: rate }),
      signal: AbortSignal.timeout(60_000),
    })
    if (!res.ok) throw Object.assign(failed(), { upstream: `local ${res.status}` })
    const mp3 = /mpeg|mp3/.test(res.headers.get('content-type') ?? '')
    // the fallback engine answered: fine for now, but not kept under the better engine's name
    return { audio: Buffer.from(await res.arrayBuffer()), ext: mp3 ? 'mp3' : 'wav', fallback: res.headers.get('x-engine') === 'tiny' }
  }
}

/** @param {import('fastify').FastifyInstance} app */
export default async function voiceRoutes(app) {
  const { config } = app.ctx
  const aisha = config.aisha ? { run: aishaTts(config.aisha), cfg: config.aisha } : null
  const azure = config.tts ? { run: azureTts(config.tts) } : null
  const local = config.localTts ? { run: localTts(config.localTts) } : null
  const daily = config.aisha?.dailyChars ?? config.localTts?.dailyChars ?? config.tts?.dailyChars ?? 60_000
  const dir = join(config.storageDir, 'tts')
  await mkdir(dir, { recursive: true })

  /**
   * Who speaks `lang` in `gender`: { run, voice (a cache name), gender }. Uzbek goes to Aisha first,
   * then to our own voice; Azure takes the languages they don't speak (and Russian/English, where it
   * has two voices). A man's voice Aisha doesn't have yet is spoken by our own voice or Azure if they
   * can, else by Gulnoza.
   */
  function pick(lang, gender) {
    const uz = AISHA_LANGS[lang] === 'uz'
    if (aisha && uz) {
      const male = gender === 'm' && aisha.cfg.maleVoiceId
      if (gender === 'm' && !male && local) return { run: local.run, voice: 'local:edge:m', gender: 'm' }
      if (gender === 'm' && !male && azure) return { run: azure.run, voice: `azure:${VOICES[lang].m}`, gender: 'm' }
      return { run: aisha.run, voice: male ? `aisha:v${aisha.cfg.maleVoiceId}` : `aisha:Gulnoza:${aisha.cfg.mood}`, gender: male ? 'm' : 'f' }
    }
    if (local && uz) return { run: local.run, voice: `local:edge:${gender}`, gender }
    if (azure && VOICES[lang]) return { run: azure.run, voice: `azure:${VOICES[lang][gender]}`, gender }
    if (aisha && AISHA_LANGS[lang]) return { run: aisha.run, voice: `aisha:${AISHA_LANGS[lang]}`, gender }
    return null
  }
  const langs = Object.keys(VOICES).filter((l) => pick(l, 'f'))
  const genders = Object.fromEntries(langs.map((l) => [l, [...new Set(['f', 'm'].map((g) => pick(l, g).gender))]]))

  // characters synthesized today, per account (kept in memory: a restart only resets the day early)
  let day = ''
  const used = new Map()
  const spend = (userId, n) => {
    const today = new Date().toISOString().slice(0, 10)
    if (today !== day) {
      day = today
      used.clear()
    }
    const now = (used.get(userId) ?? 0) + n
    if (now > daily) throw new AppError(429, 'VOICE_LIMIT', 'Bugungi ovoz limiti tugadi — ertaga yana davom etadi')
    used.set(userId, now)
  }

  /**
   * The audio of one sentence: from the cache, or synthesized now (counted against the day's
   * allowance). → { audio, ext, file }
   */
  async function audioFor(req, { lang, gender, rate: asked, text: raw }) {
    const who = pick(lang, gender)
    if (!who) throw off()
    const rate = Math.round((asked ?? 1) * 20) / 20
    const text = spoken(raw, lang)
    if (!text) throw new AppError(400, 'BAD_REQUEST', 'Matn böş')
    const hash = createHash('sha256').update(`${who.voice}|${rate}|${text}`).digest('hex').slice(0, 40)
    for (const ext of ['mp3', 'wav']) {
      const file = join(dir, `${hash}.${ext}`)
      const audio = await readFile(file).catch(() => null)
      if (audio) return { audio, ext, file }
    }
    // the same words asked for at once (an announcement reaching every open tab): made once
    const running = inflight.get(hash)
    if (running) return running
    const log = req?.log ?? app.log
    const userId = req?.user?.id ?? null // null: the server itself, warming the cache (not counted)
    if (userId) spend(userId, text.length)
    const job = (async () => {
      let hit
      try {
        hit = await who.run({ text, lang, gender: who.gender, rate })
      } catch (err) {
        if (userId) used.set(userId, Math.max(0, (used.get(userId) ?? 0) - text.length))
        if (err instanceof AppError) {
          if (err.upstream) log.warn({ status: err.upstream, voice: who.voice }, 'tts upstream failed')
          throw err
        }
        log.warn({ err }, 'tts failed')
        throw failed()
      }
      // a fallback answer is written aside (the sound track needs a file) and asked for again next time
      const file = join(dir, `${hash}${hit.fallback ? '.fallback' : ''}.${hit.ext}`)
      const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
      await writeFile(tmp, hit.audio).then(() => rename(tmp, file)).catch((err) => log.warn({ err }, 'tts cache write failed'))
      return { ...hit, file }
    })().finally(() => inflight.delete(hash))
    inflight.set(hash, job)
    return job
  }
  const inflight = new Map()

  // A notice's spoken words (shared/spokenNotice.js) are made while the notice travels, so the open tab
  // finds them in the cache and speaks at once (synthesis takes seconds). Uzbek man's voice, as the tab asks.
  app.ctx.speech = {
    warmNotice(notice) {
      if (!pick('uz', 'm')) return
      const parts = speechParts(spokenUz(notice))
      for (const text of parts) audioFor(null, { lang: 'uz', gender: 'm', rate: 1, text }).catch(() => {})
    },
    /** The admin panel's spoken alerts (new receipt, new donation): the same Uzbek man's voice, not counted. */
    async say(text) {
      const hit = await audioFor(null, { lang: 'uz', gender: 'm', rate: 1, text })
      return { audio: hit.audio, type: TYPES[hit.ext] }
    },
  }

  app.addHook('preHandler', app.authenticate)

  app.get('/', { schema: { tags: ['voice'], summary: 'Qaysi tillarda server ovozi bor' } }, async () => ({ on: langs.length > 0, langs, genders }))

  app.post(
    '/tts',
    {
      config: { rateLimit: { max: 120, timeWindow: '1 minute' } },
      schema: {
        tags: ['voice'],
        summary: 'Matndan ovoz, taqdimotçi uçun',
        body: {
          type: 'object',
          required: ['text', 'lang'],
          additionalProperties: false,
          properties: {
            text: { type: 'string', minLength: 1, maxLength: TEXT_MAX },
            lang: { type: 'string', enum: Object.keys(VOICES) },
            voice: { type: 'string', enum: ['f', 'm'] },
            rate: { type: 'number', minimum: 0.7, maximum: 1.4 },
          },
        },
      },
    },
    async (req, reply) => {
      const { lang, voice: g = 'f' } = req.body
      const hit = await audioFor(req, { lang, gender: g, rate: req.body.rate, text: req.body.text })
      return reply.header('content-type', TYPES[hit.ext]).header('cache-control', 'private, max-age=31536000, immutable').send(hit.audio)
    },
  )

  app.post(
    '/track',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        tags: ['voice'],
        summary: 'Videoning butun ovoz yöli (AAC), taqdimotçi videosi uçun',
        body: {
          type: 'object',
          required: ['lang', 'parts', 'duration'],
          additionalProperties: false,
          properties: {
            lang: { type: 'string', enum: Object.keys(VOICES) },
            voice: { type: 'string', enum: ['f', 'm'] },
            rate: { type: 'number', minimum: 0.7, maximum: 1.4 },
            duration: { type: 'number', minimum: 0.5, maximum: TRACK_MAX_SECONDS },
            parts: {
              type: 'array',
              minItems: 1,
              maxItems: TRACK_MAX_PARTS,
              items: {
                type: 'object',
                required: ['text', 'at'],
                additionalProperties: false,
                properties: { text: { type: 'string', minLength: 1, maxLength: TEXT_MAX }, at: { type: 'number', minimum: 0, maximum: TRACK_MAX_SECONDS } },
              },
            },
          },
        },
      },
    },
    async (req, reply) => {
      const { lang, voice: g = 'f', rate, duration, parts } = req.body
      const files = []
      for (const p of parts) files.push({ at: p.at, file: (await audioFor(req, { lang, gender: g, rate, text: p.text })).file })
      const aac = await mixTrack(config.ffmpeg, files, duration).catch((err) => {
        req.log.warn({ err: String(err).slice(0, 400) }, 'voice track failed')
        throw new AppError(500, 'TRACK_FAILED', 'Ovoz yölini tayyorlab bölmadi')
      })
      return reply.header('content-type', 'audio/aac').header('cache-control', 'no-store').send(aac)
    },
  )
}

export const TRACK_MAX_PARTS = 400
export const TRACK_MAX_SECONDS = 3600

/**
 * The parts placed at their times and mixed into one mono 48 kHz track of `duration` seconds,
 * encoded as AAC-LC in ADTS frames (what an MP4 muxer takes chunk by chunk).
 */
export function mixTrack(ffmpeg, files, duration) {
  const args = ['-hide_banner', '-loglevel', 'error', '-nostdin']
  for (const f of files) args.push('-i', f.file)
  const chains = files.map((f, i) => `[${i}:a]aresample=48000,aformat=channel_layouts=mono,adelay=${Math.round(f.at * 1000)}:all=1[a${i}]`)
  const inputs = files.map((_, i) => `[a${i}]`).join('')
  const filter = `${chains.join(';')};${inputs}amix=inputs=${files.length}:normalize=0:dropout_transition=0,apad[out]`
  args.push('-filter_complex', filter, '-map', '[out]', '-t', duration.toFixed(3), '-ac', '1', '-ar', '48000', '-c:a', 'aac', '-b:a', '128k', '-f', 'adts', 'pipe:1')
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    const out = []
    let err = ''
    child.stdout.on('data', (d) => out.push(d))
    child.stderr.on('data', (d) => (err += d))
    child.on('error', reject)
    const timer = setTimeout(() => child.kill('SIGKILL'), 120_000)
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) resolve(Buffer.concat(out))
      else reject(new Error(`ffmpeg ${code}: ${err.slice(0, 300)}`))
    })
  })
}
