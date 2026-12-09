// QalamCoin wallet. The balance lives on users.coins; every change is one transaction that
// moves the balance and appends a coin_ledger row, so the history always adds up.
import { and, countDistinct, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm'
import { schema } from '../../db/index.js'
import { AppError, badRequest } from '../../lib/errors.js'
import { ID_PREFIX, newId } from '../../lib/ids.js'
import { sha256 } from '../../lib/crypto.js'
import { COIN_PACKS, SIGNUP_BONUS, costOf, tierOf } from '../../../../shared/coins.js'

const { users, coinLedger, signupDevices } = schema

/** The welcome bonus is per device: the same fingerprint on the same IP counts as one for this long. */
const FP_WINDOW_MS = 30 * 86400_000
/** At most this many welcome bonuses from one IP a day (mobile operators share addresses, so not 1). */
const IP_DAILY = 3
/** The cookie src/track.js keeps the browser fingerprint hash in. */
export const FP_COOKIE = 'qalam_fp'
const VID_RE = /^[A-Za-z0-9_-]{8,64}$/
const FP_RE = /^[a-f0-9]{16,64}$/

/**
 * The keys of the device a request came from: { vid, fpip, ip }, each null when unknown.
 * @param {{ vid?: string|null, fp?: string|null, ip?: string|null }} d
 */
export function deviceKeys(d = {}) {
  const vid = d.vid && VID_RE.test(d.vid) ? d.vid : null
  // loopback (development, tests) is no real address to limit
  const ip = d.ip && !/^(127\.|::1$|::ffff:127\.)/.test(String(d.ip)) ? String(d.ip).slice(0, 64) : null
  const fp = d.fp && FP_RE.test(d.fp) ? d.fp : null
  return { vid, ip, fpip: fp && ip ? sha256(`${fp}|${ip}`) : null }
}

export const notEnoughCoins = (need, balance) =>
  new AppError(402, 'NOT_ENOUGH_COINS', `Coin yetmaydi: kerak ${need}, sizda ${balance}. Coin sotib oling.`, { need, balance })

const isUniqueViolation = (err) => String(err.code ?? err.cause?.code) === '23505' || /unique/i.test(err.message)

export function createCoinService({ db, notifier = null }) {
  /** Add (delta > 0) or take (delta < 0) coins. Taking never drives the balance below zero. */
  async function move(userId, delta, reason, { item = null, ref = null, meta = {}, purchased = false } = {}) {
    return db.transaction(async (tx) => {
      if (ref) {
        const [seen] = await tx.select().from(coinLedger).where(and(eq(coinLedger.userId, userId), eq(coinLedger.ref, ref))).limit(1)
        if (seen) return { entry: seen, balance: seen.balance, repeated: true }
      }
      const set = { coins: sql`${users.coins} + ${delta}` }
      if (purchased) set.coinsPurchasedAt = sql`coalesce(${users.coinsPurchasedAt}, now())`
      const where = delta < 0 ? and(eq(users.id, userId), gte(users.coins, -delta)) : eq(users.id, userId)
      const [u] = await tx.update(users).set(set).where(where).returning({ coins: users.coins })
      if (!u) {
        const [cur] = await tx.select({ coins: users.coins }).from(users).where(eq(users.id, userId)).limit(1)
        throw notEnoughCoins(-delta, cur?.coins ?? 0)
      }
      const [entry] = await tx
        .insert(coinLedger)
        .values({ id: newId(ID_PREFIX.coin), userId, delta, balance: u.coins, reason, item, ref, meta })
        .returning()
      return { entry, balance: u.coins, repeated: false }
    })
  }

  /** Same ref twice in parallel: the loser hits the unique index — answer with the winner's row. */
  async function moveOnce(userId, delta, reason, opts) {
    try {
      return await move(userId, delta, reason, opts)
    } catch (err) {
      if (!opts?.ref || !isUniqueViolation(err)) throw err
      const [seen] = await db.select().from(coinLedger).where(and(eq(coinLedger.userId, userId), eq(coinLedger.ref, opts.ref))).limit(1)
      return { entry: seen, balance: seen.balance, repeated: true }
    }
  }

  /** Why this device gets no welcome bonus, or null when it may have one. */
  async function withheldFor(userId, { vid, fpip, ip }) {
    if (vid) {
      const [seen] = await db
        .select({ id: signupDevices.id })
        .from(signupDevices)
        .where(and(eq(signupDevices.kind, 'vid'), eq(signupDevices.key, vid), ne(signupDevices.userId, userId)))
        .limit(1)
      if (seen) return 'device'
      // accounts made before this table existed: their sign-up browser id is on users.visitor_id
      const [old] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.visitorId, vid), ne(users.id, userId), eq(users.isGuest, false)))
        .limit(1)
      if (old) return 'device'
    }
    if (fpip) {
      const [seen] = await db
        .select({ id: signupDevices.id })
        .from(signupDevices)
        .where(
          and(
            eq(signupDevices.kind, 'fpip'),
            eq(signupDevices.key, fpip),
            ne(signupDevices.userId, userId),
            gte(signupDevices.createdAt, new Date(Date.now() - FP_WINDOW_MS)),
          ),
        )
        .limit(1)
      if (seen) return 'device'
    }
    if (ip) {
      const [{ n }] = await db
        .select({ n: countDistinct(signupDevices.userId) })
        .from(signupDevices)
        .where(
          and(
            eq(signupDevices.kind, 'ip'),
            eq(signupDevices.key, ip),
            eq(signupDevices.bonus, true),
            ne(signupDevices.userId, userId),
            gte(signupDevices.createdAt, new Date(Date.now() - 86400_000)),
          ),
        )
      if (Number(n) >= IP_DAILY) return 'ip'
    }
    return null
  }

  async function rememberKeys(userId, keys, { bonus, ip, fpip }) {
    const rows = []
    if (keys.vid) rows.push({ kind: 'vid', key: keys.vid, userId, bonus })
    if (fpip && keys.fpip) rows.push({ kind: 'fpip', key: keys.fpip, userId, bonus })
    if (ip && keys.ip) rows.push({ kind: 'ip', key: keys.ip, userId, bonus })
    if (rows.length) await db.insert(signupDevices).values(rows).onConflictDoNothing()
  }

  return {
    async balance(userId) {
      const [u] = await db.select({ coins: users.coins, purchasedAt: users.coinsPurchasedAt }).from(users).where(eq(users.id, userId)).limit(1)
      return { balance: u?.coins ?? 0, premium: Boolean(u?.purchasedAt) }
    },

    history: (userId, limit = 50) =>
      db.select().from(coinLedger).where(eq(coinLedger.userId, userId)).orderBy(desc(coinLedger.createdAt)).limit(limit),

    /** Charge for an AI action. `ref` (e.g. a client request id) makes retries free. */
    // `price`: a cost set elsewhere (the admin panel's Originality prices) instead of shared/coins.js
    async spend(user, action, { qty = 1, ref = null, meta = {}, price = null } = {}) {
      if (user.isGuest) throw new AppError(403, 'REGISTER_REQUIRED', `AI imkoniyatlari uçun röyxatdan öting — sovğa sifatida ${SIGNUP_BONUS} coin beriladi.`)
      const cost = price != null && Number.isInteger(price) && price > 0 ? price : costOf(action, qty)
      if (cost == null) throw badRequest('Bunday amal yöq', { action })
      const r = await moveOnce(user.id, -cost, 'spend', { item: action, ref, meta: { ...meta, qty } })
      return { ...r, cost }
    },

    /** Give back what a failed generation took. Refunding the same spend twice does nothing. */
    async refund(user, spendRef) {
      const [spent] = await db
        .select()
        .from(coinLedger)
        .where(and(eq(coinLedger.userId, user.id), eq(coinLedger.ref, spendRef), eq(coinLedger.reason, 'spend')))
        .limit(1)
      if (!spent) throw badRequest('Bunday yeçiş topilmadi')
      return moveOnce(user.id, -spent.delta, 'refund', { item: spent.item, ref: `refund:${spendRef}` })
    },

    /** Start / Pro / Max — from the packs the account has bought; null when it bought none. */
    async tier(userId) {
      // a cancelled purchase (reversal) no longer counts
      const rows = await db
        .select({ item: coinLedger.item, reason: coinLedger.reason })
        .from(coinLedger)
        .where(and(eq(coinLedger.userId, userId), inArray(coinLedger.reason, ['purchase', 'reversal'])))
      const n = {}
      for (const r of rows) n[r.item] = (n[r.item] ?? 0) + (r.reason === 'purchase' ? 1 : -1)
      return tierOf(Object.keys(n).filter((k) => n[k] > 0))
    },
    /**
     * The welcome bonus: once per account and once per device. A device that already brought an
     * account its bonus (same browser id; same fingerprint on the same IP within 30 days; or the
     * IP's daily cap reached) gets the account signed up without coins — the ledger keeps a 0 row
     * with the reason, so the admin panel shows why. Bought coins are never limited.
     * @param {{ vid?: string|null, fp?: string|null, ip?: string|null }} [device] null: not checked (Telegram bot)
     */
    async signupBonus(userId, device = null) {
      const [done] = await db.select().from(coinLedger).where(and(eq(coinLedger.userId, userId), eq(coinLedger.ref, 'signup'))).limit(1)
      if (done) return { entry: done, balance: done.balance, repeated: true, withheld: done.delta === 0 ? done.meta?.withheld ?? 'device' : null }

      const keys = deviceKeys(device ?? {})
      const withheld = device ? await withheldFor(userId, keys) : null
      const res = await moveOnce(userId, withheld ? 0 : SIGNUP_BONUS, 'signup', { ref: 'signup', meta: withheld ? { withheld } : {} })
      if (!res.repeated) {
        await rememberKeys(userId, keys, { bonus: !withheld, ip: true, fpip: true })
        await notifier?.send(userId, withheld ? 'welcome.withheld' : 'welcome', { coins: SIGNUP_BONUS })
      }
      return { ...res, withheld }
    },

    /** A registered account signed in here: this browser counts as one that had an account. */
    async rememberDevice(userId, device) {
      await rememberKeys(userId, deviceKeys(device ?? {}), { bonus: false, ip: false, fpip: false }).catch(() => {})
    },

    /** Credit a paid pack. `ref` is the payment provider's transaction id. */
    async purchase(userId, packId, ref, meta = {}) {
      const pack = COIN_PACKS.find((p) => p.id === packId)
      if (!pack) throw badRequest('Bunday paket yöq', { pack: packId })
      const res = await moveOnce(userId, pack.coins, 'purchase', { item: pack.id, ref, meta: { ...meta, price: pack.price }, purchased: true })
      if (!res.repeated) await notifier?.send(userId, 'coins.purchase', { coins: pack.coins, balance: res.balance })
      return res
    },

    /**
     * Credit coins that were paid for by any other way than a pack id (a checked card transfer).
     * `ref` (the payment's id) makes it one-time: approving the same payment twice adds nothing.
     */
    async credit(userId, amount, { item, ref, meta = {} }) {
      const res = await moveOnce(userId, amount, 'purchase', { item, ref, meta, purchased: true })
      // a checked card payment says so: the notice congratulates on the approved payment
      // …and one approved for less than it asked says what arrived and what was asked (35 000 of 99 000)
      if (!res.repeated) {
        await notifier?.send(userId, 'coins.purchase', {
          coins: amount,
          balance: res.balance,
          ...(meta.payment ? { payment: meta.payment } : {}),
          ...(meta.partial ? { paid: meta.partial.paid, expected: meta.partial.expected, ordered: meta.partial.coins } : {}),
        })
      }
      return res
    },

    /**
     * Take back the coins of a purchase that is cancelled afterwards (a test or a mistaken approval).
     * Takes what the balance still holds (never below zero) and, when no purchase is left, ends the
     * premium the purchase opened. `ref` makes it one-time.
     */
    async reverse(userId, amount, { item, ref, meta = {} }) {
      return db.transaction(async (tx) => {
        const [seen] = await tx.select().from(coinLedger).where(and(eq(coinLedger.userId, userId), eq(coinLedger.ref, ref))).limit(1)
        if (seen) return { taken: -seen.delta, balance: seen.balance, repeated: true }
        const [cur] = await tx.select({ coins: users.coins }).from(users).where(eq(users.id, userId)).limit(1)
        const take = Math.max(0, Math.min(amount, cur?.coins ?? 0))
        const [u] = await tx.update(users).set({ coins: sql`${users.coins} - ${take}` }).where(eq(users.id, userId)).returning({ coins: users.coins })
        await tx.insert(coinLedger).values({ id: newId(ID_PREFIX.coin), userId, delta: -take, balance: u.coins, reason: 'reversal', item, ref, meta: { ...meta, wanted: amount } })
        const rows = await tx.select({ reason: coinLedger.reason }).from(coinLedger).where(and(eq(coinLedger.userId, userId), inArray(coinLedger.reason, ['purchase', 'reversal'])))
        const left = rows.filter((r) => r.reason === 'purchase').length - rows.filter((r) => r.reason === 'reversal').length
        if (left <= 0) await tx.update(users).set({ coinsPurchasedAt: null }).where(eq(users.id, userId))
        return { taken: take, balance: u.coins, repeated: false }
      })
    },

    /**
     * Free coins from a promotion (reason 'promo' — Juma sovğasi — or 'referral'). `ref` makes it
     * one-time (friday:<date>, ref:<friend id> …); the caller sends its own notice.
     */
    award: (userId, amount, reason, { item, ref, meta = {} }) => moveOnce(userId, amount, reason, { item, ref, meta }),

    async grant(userId, amount, by, note) {
      const res = await moveOnce(userId, amount, 'grant', { meta: { by, note } })
      if (amount > 0) await notifier?.send(userId, 'coins.grant', { coins: amount, balance: res.balance })
      return res
    },
  }
}
