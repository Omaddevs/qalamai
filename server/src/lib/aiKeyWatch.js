// The Anthropic API key, watched. When Anthropic refuses it (revoked, deleted, expired), every AI
// feature fails for everyone. On 2026-12-25 that went on for 2½ days (564 failed calls) before
// anyone noticed. Now the bot's admins hear at once, again every 3 hours while it lasts, and once
// more when the key works again — also when it was fixed by restarting the server, because the
// state is kept in admin_settings ("aiKey"). The server also checks the key when it starts.
//
// Every Anthropic client made with ANTHROPIC_API_KEY passes `fetch: aiKeyWatch.fetch`, so each
// answer from api.anthropic.com is seen here: 401 means the key is refused, a 2xx that it works.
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

export const KEY_OK_TEXT = '✅ <b>QalamAI: AI yana ishlayapti</b> — Anthropic API kaliti qabul qilindi.'

const isAnthropic = (url) => {
  try {
    return new URL(String(url?.url ?? url)).hostname === 'api.anthropic.com'
  } catch {
    return false
  }
}

/**
 * @param {{ notify?: ((text: string) => unknown) | null, store?: { load(): Promise<any>, save(state: any): Promise<unknown> } | null, now?: () => number }} [o]
 */
export function createAiKeyWatch({ notify = null, store = null, now = Date.now } = {}) {
  const w = {
    /** Whether the last answer from Anthropic refused the key. */
    refused: false,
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
          w.refused = saved.refused === true
          w.lastAlarm = Number.isFinite(saved.alarmedAt) ? saved.alarmedAt : 0
        }
      } catch {
        // unreadable state: start fresh
      }
    },

    save() {
      Promise.resolve()
        .then(() => w.store?.save({ refused: w.refused, alarmedAt: w.lastAlarm }))
        .catch(() => {})
    },

    tell(text) {
      Promise.resolve()
        .then(() => w.notify?.(text))
        .catch(() => {})
    },

    /** Anthropic refused the key. */
    rejected() {
      const was = w.refused
      w.refused = true
      const t = now()
      if (w.lastAlarm && t - w.lastAlarm < REMIND_MS) {
        if (!was) w.save()
        return
      }
      w.lastAlarm = t
      w.save()
      w.tell(KEY_ALARM_TEXT)
    },

    /** A call went through: the key works (again). */
    accepted() {
      if (!w.refused) return
      w.refused = false
      w.lastAlarm = 0
      w.save()
      w.tell(KEY_OK_TEXT)
    },

    /** fetch for the Anthropic SDK: sees every answer from api.anthropic.com. */
    fetch: async (input, init) => {
      const res = await globalThis.fetch(input, init)
      if (isAnthropic(input)) {
        if (res.status === 401) w.rejected()
        else if (res.ok) w.accepted()
      }
      return res
    },

    /** Ask Anthropic whether the key works (listing models costs nothing); network trouble says nothing. */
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
          w.accepted()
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
