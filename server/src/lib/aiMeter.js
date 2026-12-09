// What our Claude API calls cost, call by call. Anthropic has no endpoint for the prepaid credit
// left, so the admin panel shows: the balance the admin read in the Console at some moment, minus
// what every call since then cost by this price table. Each call is written to ai_usage as it ends,
// so the number moves in real time.
//
// Prices are USD per million tokens (platform.claude.com pricing, 2026-11). Cache writes cost
// 1.25× input (5-minute) or 2× input (1-hour); cache reads have their own price.
import { AsyncLocalStorage } from 'node:async_hooks'
import { EventEmitter } from 'node:events'
import { schema } from '../db/index.js'

export const PRICES = {
  'claude-fable-5-2': { in: 8, out: 40, read: 0.2 },
  'claude-mythos-5-2': { in: 8, out: 40, read: 0.2 },
  'claude-fable-5-1': { in: 10, out: 50, read: 1 },
  'claude-mythos-5-1': { in: 10, out: 50, read: 1 },
  'claude-fable-5': { in: 10, out: 50, read: 1 },
  'claude-opus-5-5': { in: 4, out: 20, read: 0.2 },
  'claude-opus-5': { in: 5, out: 25, read: 0.5 },
  'claude-opus-4-8': { in: 5, out: 25, read: 0.5 },
  'claude-opus-4-7': { in: 5, out: 25, read: 0.5 },
  'claude-opus-4-6': { in: 5, out: 25, read: 0.5 },
  'claude-sonnet-5-5': { in: 2, out: 10, read: 0.1 },
  'claude-sonnet-5': { in: 2, out: 10, read: 0.2 },
  'claude-sonnet-4-6': { in: 3, out: 15, read: 0.3 },
  // Haiku 5.5: prompts over 100K tokens cost $0.50 / $2.50
  'claude-haiku-5-5': { in: 0.1, out: 0.5, read: 0.01, long: { above: 100_000, in: 0.5, out: 2.5, read: 0.05 } },
  'claude-haiku-4-5': { in: 1, out: 5, read: 0.1 },
}

/** The price row of a model id (an id with a date or other suffix finds its family). */
export function priceOf(model) {
  const m = String(model ?? '')
  if (PRICES[m]) return PRICES[m]
  const key = Object.keys(PRICES)
    .filter((k) => m.startsWith(k))
    .sort((a, b) => b.length - a.length)[0]
  return key ? PRICES[key] : null
}

/** Tokens and micro-USD of one usage object (a message's usage or one of its iterations). */
export function costOfUsage(model, u = {}) {
  const input = u.input_tokens ?? 0
  const output = u.output_tokens ?? 0
  const read = u.cache_read_input_tokens ?? 0
  const write = u.cache_creation_input_tokens ?? 0
  const w1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0
  const w5m = Math.max(0, write - w1h)
  let p = priceOf(model)
  if (!p) return { input, output, read, write, micros: 0, known: false }
  if (p.long && input + read + write > p.long.above) p = { ...p, ...p.long }
  const usd = (input * p.in + w5m * p.in * 1.25 + w1h * p.in * 2 + read * p.read + output * p.out) / 1e6
  return { input, output, read, write, micros: Math.round(usd * 1e6), known: true }
}

/**
 * One response → its cost. With server-side fallbacks, usage.iterations lists every model that ran
 * (each billed at its own price); otherwise the top-level usage is the whole call.
 */
export function costOfMessage(msg, fallbackModel) {
  const model = msg?.model ?? fallbackModel
  const its = Array.isArray(msg?.usage?.iterations) ? msg.usage.iterations.filter((x) => x && typeof x === 'object') : []
  if (its.length) {
    const sum = { input: 0, output: 0, read: 0, write: 0, micros: 0, known: true }
    for (const it of its) {
      const c = costOfUsage(it.model ?? model, it)
      sum.input += c.input
      sum.output += c.output
      sum.read += c.read
      sum.write += c.write
      sum.micros += c.micros
      sum.known &&= c.known
    }
    return { model, ...sum }
  }
  return { model, ...costOfUsage(model, msg?.usage ?? {}) }
}

/** @param {{ db: any, log?: any }} o */
export function createAiMeter({ db, log }) {
  const als = new AsyncLocalStorage()
  const events = new EventEmitter()
  events.setMaxListeners(100)

  async function record(source, msg, { ok = true, model: asked } = {}) {
    const c = costOfMessage(msg, asked)
    if (!c.input && !c.output && !c.read && !c.write) return
    if (!c.known) log?.warn({ model: c.model }, 'ai meter: no price for this model')
    const row = {
      source,
      model: String(c.model ?? 'unknown'),
      inputTokens: c.input,
      outputTokens: c.output,
      cacheReadTokens: c.read,
      cacheWriteTokens: c.write,
      costMicros: c.micros,
      ok,
    }
    try {
      const [saved] = await db.insert(schema.aiUsage).values(row).returning()
      events.emit('usage', saved)
    } catch (err) {
      log?.warn({ err }, 'ai meter: could not save a call')
    }
  }

  /** Records a stream when it ends — the whole message, or the part that ran before an abort or error. */
  function watch(stream, source, model) {
    let final = null
    let partial = null
    let done = false
    stream.on('streamEvent', (_ev, snapshot) => {
      partial = snapshot
    })
    stream.on('finalMessage', (m) => {
      final = m
    })
    stream.on('end', () => {
      if (done) return
      done = true
      const m = final ?? partial
      if (m) record(source, m, { ok: Boolean(final), model }).catch(() => {})
    })
    return stream
  }

  function wrap(ns, fallbackSource) {
    if (!ns || ns.__metered) return
    const stream = ns.stream?.bind(ns)
    const create = ns.create?.bind(ns)
    if (stream) ns.stream = (params, opts) => watch(stream(params, opts), als.getStore() ?? fallbackSource, params?.model)
    if (create)
      ns.create = (params, opts) => {
        const source = als.getStore() ?? fallbackSource
        const p = create(params, opts)
        if (params?.stream) return p
        return p.then((res) => {
          record(source, res, { model: params?.model }).catch(() => {})
          return res
        })
      }
    ns.__metered = true
  }

  return {
    events,
    record,
    /** Makes every messages.create / messages.stream of this client (beta too) count. */
    client(client, source) {
      wrap(client.messages, source)
      wrap(client.beta?.messages, source)
      return client
    },
    /** fn with its calls labelled `source` (deck, doc, humanize …). */
    tag(source, fn) {
      return (...args) => als.run(source, () => fn(...args))
    },
  }
}
