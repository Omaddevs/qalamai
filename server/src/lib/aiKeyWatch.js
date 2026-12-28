// The Anthropic API key and credit, watched. When Anthropic refuses the key (revoked, deleted,
// expired) or the prepaid credit / spend limit runs out, every AI feature fails for everyone. On 2026-12-25 that went on for 2½ days (564 failed calls) before
// anyone noticed. Now the bot's admins hear at once, again every 3 hours while it lasts, and once
// more when the key works again — also when it was fixed by restarting the server, because the
// state is kept in admin_settings ("aiKey"). The server also checks the key when it starts.
//
// Every Anthropic client made with ANTHROPIC_API_KEY passes `fetch: aiKeyWatch.fetch`, so each
// answer from api.anthropic.com is seen here: 401 means the key is refused, a 400 that says the
// credit is too low (or the spend limit is reached) means the money ran out, a 2xx that it works.
// (403 is left out: it can mean a single feature is not allowed, not that the key is dead.)

/** How often the admins are reminded while the key is still refused. */
export const REMIND_MS = 3 * 3600_000

export const KEY_ALARM_TEXT = [
  '🚨 <b>QalamAI: AI ishlamayapti — Anthropic API kaliti rad etildi</b>',
  '',
  'Saytdagi barcha AI funksiyalari (chat, taqdimot, dizayn, originallik, chek tekshiruvi) ishlamayapti.',
  '',
  'Tuzatish:',
  '1. console.anthropic.com → API keys: yangi kalit yarating (billing va muddatini ham tekshiring).',
  '2. Serverda /opt/qalamai/deploy/server.env: ANTHROPIC_API_KEY ni almashtiring (oldin nusxa oling).',
  '3. cd /opt/qalamai/deploy &amp;&amp; docker compose up -d --no-build --no-deps api',
].join('\n')

export const CREDIT_ALARM_TEXT = [
  '🚨 <b>QalamAI: AI ishlamayapti — Anthropic balansi tugadi</b> (yoki oylik sarf limitiga yetildi)',
  '',
  'Saytdagi barcha AI funksiyalari (chat, taqdimot, dizayn, originallik, chek tekshiruvi) ishlamayapti.',
  '',
  'Tuzatish:',
  '1. console.anthropic.com/settings/billing: balansni toʻldiring.',
  '2. Limit boʻlsa: console.anthropic.com/settings/limits → sarf limitini oshiring.',
  'Serverda hech narsa qilish shart emas: balans toʻlgach, AI oʻzi ishlay boshlaydi va bu yerga ✅ xabari keladi.',
].join('\n')

export const KEY_OK_TEXT = '✅ <b>QalamAI: AI yana ishlayapti</b> — Anthropic soʻrovlarni qabul qilyapti.'

/** Anthropic's words when the prepaid credit or the organization's spend limit ran out (HTTP 400). */
const CREDIT_WORDS = /credit balance is too low|reached your specified API usage limits|spend limit|purchase credits/i

export const isCreditMessage = (text) => typeof text === 'string' && CREDIT_WORDS.test(text)

const urlOf = (input) => {
  try {
    return new URL(String(input?.url ?? input))
  } catch {
    return null
  }
}
const isAnthropic = (input) => urlOf(input)?.hostname === 'api.anthropic.com'
/** Listing models works without credit: it says the key is good, nothing about the money. */
const isModels = (input) => (urlOf(input)?.pathname ?? '').startsWith('/v1/models')

/**
 * @param {{ notify?: ((text: string) => unknown) | null, store?: { load(): Promise<any>, save(state: any): Promise<unknown> } | null, now?: () => number }} [o]
 */
export function createAiKeyWatch({ notify = null, store = null, now = Date.now } = {}) {
  const w = {
    /** What is wrong now: 'key' (refused), 'credit' (ran out) or null. */
    problem: null,
    /** Whether the last answer from Anthropic refused the key. */
    get refused() {
      return w.problem === 'key'
    },
    lastAlarm: 0,
    notify,
    store,

    /** Who is told and where the state is kept; loads the state a restart left. */
    async init(o = {}) {
      if ('notify' in o) w.notify = o.notify
      if ('store' in o) w.store = o.store
      try {
        const saved = await w.store?.load()
        if (saved && typeof saved === 'object') {
          w.problem = saved.problem === 'key' || saved.problem === 'credit' ? saved.problem : saved.refused === true ? 'key' : null
          w.lastAlarm = Number.isFinite(saved.alarmedAt) ? saved.alarmedAt : 0
        }
      } catch {
        // unreadable state: start fresh
      }
    },

    save() {
      Promise.resolve()
        .then(() => w.store?.save({ refused: w.problem === 'key', alarmedAt: w.lastAlarm, problem: w.problem }))
        .catch(() => {})
    },

    tell(text) {
      Promise.resolve()
        .then(() => w.notify?.(text))
        .catch(() => {})
    },

    /** Anthropic turned a request away for this reason. The same one is repeated every 3 hours; a new one at once. */
    down(problem) {
      const was = w.problem
      w.problem = problem
      const t = now()
      if (was === problem && w.lastAlarm && t - w.lastAlarm < REMIND_MS) return
      w.lastAlarm = t
      w.save()
      w.tell(problem === 'key' ? KEY_ALARM_TEXT : CREDIT_ALARM_TEXT)
    },

    /** Anthropic refused the key. */
    rejected() {
      w.down('key')
    },

    /** Anthropic says the credit or the spend limit ran out. */
    outOfCredit() {
      w.down('credit')
    },

    /**
     * Anthropic took a request. only = 'key' (listing models, which works without credit) clears a
     * refused key but says nothing about the credit.
     */
    accepted(only) {
      if (!w.problem) return
      if (only === 'key' && w.problem !== 'key') return
      w.problem = null
      w.lastAlarm = 0
      w.save()
      w.tell(KEY_OK_TEXT)
    },

    /** fetch for the Anthropic SDK: sees every answer from api.anthropic.com. */
    fetch: async (input, init) => {
      const res = await globalThis.fetch(input, init)
      if (isAnthropic(input)) {
        if (res.status === 401) w.rejected()
        else if (res.status === 400 || res.status === 402) {
          // read a copy: the SDK still gets the whole answer
          const text = await res.clone().text().catch(() => '')
          if (isCreditMessage(text)) w.outOfCredit()
        } else if (res.ok) w.accepted(isModels(input) ? 'key' : undefined)
      }
      return res
    },

    /** Ask Anthropic whether the key works (listing models costs nothing, and works without credit); network trouble says nothing. */
    async check(apiKey, fetchImpl = globalThis.fetch) {
      try {
        const res = await fetchImpl('https://api.anthropic.com/v1/models?limit=1', {
          headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
          signal: AbortSignal.timeout(15_000),
        })
        if (res.status === 401) {
          w.rejected()
          return 'refused'
        }
        if (res.ok) {
          w.accepted('key')
          return 'ok'
        }
        return 'unknown'
      } catch {
        return 'unknown'
      }
    },
  }
  return w
}

/** One watch for the whole server: the chat AI, originality and the receipt reader share the key. */
export const aiKeyWatch = createAiKeyWatch()
