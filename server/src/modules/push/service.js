// Web Push: a notice reaches the phone or computer even when no QalamAI tab is open — with the
// system's own sound and vibration — until the account signs out on that browser.
// Keys: generated once and kept in admin_settings ('webPush'); WEB_PUSH_* in server.env may set them.
import { eq, inArray } from 'drizzle-orm'
import { schema } from '../../db/index.js'
import { ID_PREFIX, newId } from '../../lib/ids.js'
import { generateVapidKeys, sendPush } from '../../lib/webpush.js'
import { DEFAULT_LANG, isLang, translate } from '../../../../shared/i18n.js'
import dict from '../../i18n/msg/push.js'

const { adminSettings, pushSubscriptions: subs } = schema
const KEY = 'webPush'
const BODY_MAX = 600

const num = (v) => Math.max(0, Math.round(Number(v) || 0)).toLocaleString('ru-RU').replace(/ /g, ' ')
const clip = (s, n = BODY_MAX) => {
  const x = String(s ?? '').replace(/\s+/g, ' ').trim()
  return x.length > n ? `${x.slice(0, n - 1)}…` : x
}

/** Title and body of a stored notice, in `lang` — null for notices that are not pushed. */
export function pushWords(row, lang) {
  const L = isLang(lang) ? lang : DEFAULT_LANG
  const tr = (key, vars = {}) => translate(dict, key, vars, L)
  const d = row.data ?? {}
  const v = { coins: num(d.coins), balance: num(d.balance), taken: num(d.taken), reason: d.reason ?? '', name: d.name ?? '' }
  switch (row.kind) {
    case 'coins.purchase':
      return d.payment ? { title: tr('push.payment.approved.title'), body: tr('push.payment.approved.body', v) } : { title: tr('push.coins.purchase.title', v), body: tr('push.coins.purchase.body', v) }
    case 'coins.grant':
      return { title: tr('push.coins.grant.title', v), body: tr('push.coins.grant.body', v) }
    case 'payment.rejected':
      return { title: tr('push.payment.rejected.title'), body: tr('push.payment.rejected.body', v) }
    case 'payment.cancelled':
      return { title: tr('push.payment.cancelled.title'), body: tr(d.taken ? 'push.payment.cancelled.body' : 'push.payment.cancelled.bodyNone', v) }
    case 'support.done':
      return { title: tr('push.support.done.title'), body: '' }
    case 'support.reply':
      return { title: tr('push.support.reply.title'), body: clip(d.reply) }
    case 'promo.friday':
      return { title: tr('push.promo.friday.title', v), body: tr('push.promo.friday.body', v) }
    case 'referral.reward':
      return { title: tr('push.referral.reward.title', v), body: tr(d.name ? 'push.referral.reward.body' : 'push.referral.reward.bodyNoName', v) }
    case 'leaders.prize':
      return { title: tr('push.leaders.prize.title', { ...v, place: num(d.place) }), body: tr('push.leaders.prize.body', v) }
    case 'donation.reply':
      // the team's own thank-you words, as written in the admin panel
      return { title: tr('push.donation.reply.title'), body: clip(d.reply) }
    case 'announce':
      return { title: clip(row.title, 120) || tr('push.new'), body: clip(row.body) }
    default:
      return null // welcome, referral.welcome: the person is on the site at that moment
  }
}

/** @param {{ db: any, log: any, config: any, fetchImpl?: typeof fetch }} deps */
export function createPush({ db, log, config, fetchImpl = fetch }) {
  let vapid = null
  // Apple's push service insists on a reachable contact in the key's claims
  const subject = config.webPush?.subject || 'mailto:support@qalamai.uz'

  async function keys() {
    if (vapid) return vapid
    if (config.webPush?.publicKey && config.webPush?.privateKey) {
      const [x, y] = [Buffer.from(config.webPush.publicKey, 'base64url').subarray(1, 33), Buffer.from(config.webPush.publicKey, 'base64url').subarray(33)]
      vapid = { publicKey: config.webPush.publicKey, privateKey: { d: config.webPush.privateKey, x: x.toString('base64url'), y: y.toString('base64url') }, subject }
      return vapid
    }
    const [row] = await db.select().from(adminSettings).where(eq(adminSettings.key, KEY)).limit(1)
    let value = row?.value
    if (!value?.publicKey) {
      value = generateVapidKeys()
      // two processes starting at once: whoever wrote first wins, the other reads it back
      await db.insert(adminSettings).values({ key: KEY, value }).onConflictDoNothing()
      const [again] = await db.select().from(adminSettings).where(eq(adminSettings.key, KEY)).limit(1)
      value = again?.value ?? value
    }
    vapid = { ...value, subject }
    return vapid
  }

  async function subscribe(userId, sub, { lang, ua } = {}) {
    const row = {
      userId,
      endpoint: sub.endpoint,
      p256dh: sub.keys.p256dh,
      auth: sub.keys.auth,
      lang: isLang(lang) ? lang : DEFAULT_LANG,
      ua: ua ? String(ua).slice(0, 300) : null,
    }
    // the same browser signing in to another account moves the subscription to it
    await db
      .insert(subs)
      .values({ id: newId(ID_PREFIX.push), ...row })
      .onConflictDoUpdate({ target: subs.endpoint, set: row })
  }

  const unsubscribe = (endpoint) => db.delete(subs).where(eq(subs.endpoint, endpoint))

  /** Sends one payload to the given subscription rows; dead ones are removed. */
  async function deliver(rows, payloadFor) {
    if (!rows.length) return { sent: 0, gone: 0 }
    const v = await keys()
    const dead = []
    const ok = []
    let i = 0
    // a few at a time: an announcement goes to every browser
    const worker = async () => {
      while (i < rows.length) {
        const r = rows[i++]
        const payload = payloadFor(r)
        if (!payload) continue
        try {
          const res = await sendPush({ endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth }, payload, v, { topic: payload.tag, fetchImpl })
          if (res.gone) dead.push(r.id)
          else if (res.ok) ok.push(r.id)
          else log?.warn?.({ status: res.status, host: new URL(r.endpoint).host }, 'web push refused')
        } catch (err) {
          log?.warn?.({ err: err.message, host: new URL(r.endpoint).host }, 'web push failed')
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(16, rows.length) }, worker))
    if (dead.length) await db.delete(subs).where(inArray(subs.id, dead))
    if (ok.length) await db.update(subs).set({ lastOkAt: new Date() }).where(inArray(subs.id, ok))
    return { sent: ok.length, gone: dead.length }
  }

  /** The notification the service worker shows for a stored notice. */
  const payloadOf = (row, lang) => {
    const w = pushWords(row, lang)
    if (!w) return null
    return { id: row.id, kind: row.kind, title: w.title, body: w.body, tag: row.id, url: '/#/' }
  }

  return {
    publicKey: async () => (await keys()).publicKey,
    subscribe,
    unsubscribe,
    payloadOf,
    /** A notice for one account → every browser it subscribed on. */
    async toUser(userId, row) {
      const rows = await db.select().from(subs).where(eq(subs.userId, userId))
      return deliver(rows, (r) => payloadOf(row, r.lang))
    },
    /** An announcement → every subscribed browser. */
    async toAll(row) {
      const rows = await db.select().from(subs)
      return deliver(rows, (r) => payloadOf(row, r.lang))
    },
  }
}
