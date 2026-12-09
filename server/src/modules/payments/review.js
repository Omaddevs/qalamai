// Checking a card payment, the same from every place an admin can do it (the web panel at
// /admin#payments and the Telegram bot): approve (the coins arrive once), reject with a reason
// (the buyer is told why). Every change is announced to the listeners, so the bot's receipt
// messages show who decided and the buttons go away wherever the decision was made.
import { and, eq, sql } from 'drizzle-orm'
import { readFile } from 'node:fs/promises'
import { schema } from '../../db/index.js'
import { AppError, notFound } from '../../lib/errors.js'
import { R2_MARK, privateR2 } from '../../lib/r2.js'
import { coinsForSom, packForCoins } from '../../../../shared/coins.js'

const { paymentOrders: po } = schema

export function createPaymentReview({ db, coins, notifier, promoCodes, storage, config, log }) {
  const vault = privateR2(config.r2)
  const listeners = new Set()

  /** `by`: { via: 'web' | 'bot' | 'auto' | 'check', name? } — who made the change (shown in the bot). */
  function changed(row, by) {
    for (const fn of listeners) Promise.resolve().then(() => fn(row, by)).catch((err) => log?.warn({ err }, 'payments: change listener failed'))
  }

  /**
   * What approving with `paid` söm credits: the whole order when the sum covers it, else the coins
   * that sum buys at the site's prices (35 000 söm for the 99 000 pack → 301 coins, no Max tier).
   */
  function plan(o, paid) {
    if (paid == null || paid >= o.amount) return { coins: o.coins, amount: o.amount, pack: o.pack, partial: false }
    const n = coinsForSom(paid, o.discount ?? 0)
    // a sum that buys exactly a pack (34 900 → 300) counts as that pack, tier included
    return { coins: n, amount: paid, pack: packForCoins(n), partial: true }
  }

  return {
    plan,
    onChange(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    changed,

    /**
     * Credits the coins once. `paid`: the söm that arrived as the approver confirmed it (typed in the
     * panel or the bot, or read by the AI check); less than the order → the coins that sum buys.
     * `by`: { via: 'web' | 'bot' | 'auto', name? }.
     */
    async approve(id, by = { via: 'web' }, { paid = null } = {}) {
      const [o] = await db.select().from(po).where(eq(po.id, id)).limit(1)
      if (!o) throw notFound('Tölov topilmadi')
      if (o.status === 'rejected') throw new AppError(409, 'ALREADY_REJECTED', 'Bu tölov rad etilgan')
      if (o.status === 'cancelled') throw new AppError(409, 'ALREADY_CANCELLED', 'Bu tölov öçirilgan')
      if (paid != null) {
        paid = Math.round(Number(paid))
        if (!Number.isFinite(paid) || paid < 1 || paid > 100_000_000) throw new AppError(400, 'PAID_RANGE', 'Tuşgan summani söm bilan yozing')
      }
      if (o.status === 'approved') {
        // a second click: the same credit, nothing new
        const res = await coins.credit(o.userId, o.coins, { item: o.pack ?? 'custom', ref: `pay:${o.id}`, meta: { payment: o.id } })
        return { row: o, balance: res.balance, repeated: true }
      }
      const p = plan(o, paid)
      if (p.coins < 1) throw new AppError(400, 'PAID_TOO_LOW', 'Bu summaga coin tegmaydi — tölovni rad eting')
      const partial = p.partial ? { paid, expected: o.payAmount ?? o.amount, coins: o.coins } : null
      // the credit is keyed by the payment id: a double click or a retry adds the coins once
      const res = await coins.credit(o.userId, p.coins, {
        item: p.pack ?? 'custom',
        ref: `pay:${o.id}`,
        meta: { payment: o.id, amount: p.amount, method: o.method, ...(partial ? { partial } : {}), ...(by.via === 'auto' ? { auto: true } : {}) },
      })
      if (res.repeated) {
        // approved at the same moment elsewhere (the bot and the AI check): that one counts
        const [now] = await db.select().from(po).where(eq(po.id, o.id)).limit(1)
        return { row: now, balance: res.balance, repeated: true }
      }
      const [row] = await db
        .update(po)
        .set({
          status: 'approved',
          reviewedAt: sql`coalesce(${po.reviewedAt}, now())`,
          reason: null,
          paid: paid ?? o.paid,
          decidedBy: by.via === 'auto' ? 'auto' : by.via === 'bot' ? `bot:${String(by.name ?? '').slice(0, 60)}` : 'web',
          ...(p.partial
            ? { ordered: { coins: o.coins, amount: o.amount, pack: o.pack, listAmount: o.listAmount ?? o.amount }, coins: p.coins, amount: p.amount, pack: p.pack, listAmount: o.discount ? Math.round((paid * 100) / (100 - o.discount)) : paid }
            : {}),
        })
        .where(and(eq(po.id, o.id), sql`${po.status} <> 'cancelled'`))
        .returning()
      if (!row) throw new AppError(409, 'ALREADY_CANCELLED', 'Bu tölov öçirilgan')
      changed(row, by)
      return { row, balance: res.balance, repeated: false, partial: Boolean(partial) }
    },

    /**
     * Removes a payment with a comment (kept under «Öçirilgan»). An approved one's coins are taken
     * back (what the balance still holds) — also the undo of an AI auto-approval.
     */
    async cancel(id, reason, by = { via: 'web' }, { notify = true } = {}) {
      reason = String(reason ?? '').trim().slice(0, 300)
      if (reason.length < 2) throw new AppError(400, 'BAD_REQUEST', 'Izoh yozing')
      const [o] = await db.select().from(po).where(eq(po.id, id)).limit(1)
      if (!o) throw notFound('Tölov topilmadi')
      if (o.status === 'cancelled') throw new AppError(409, 'ALREADY_CANCELLED', 'Bu tölov allaqaçon öçirilgan')
      // claim it first, so two clicks can't both take the coins back
      const [row] = await db
        .update(po)
        .set({ status: 'cancelled', reason, cancelledAt: new Date(), reviewedAt: sql`coalesce(${po.reviewedAt}, now())` })
        .where(and(eq(po.id, o.id), eq(po.status, o.status)))
        .returning()
      if (!row) throw new AppError(409, 'CHANGED', 'Tölov holati özgardi — sahifani yangilang')
      await promoCodes?.releaseDiscount(o.id)
      let taken = 0
      let balance = null
      let out = row
      if (o.status === 'approved') {
        const r = await coins.reverse(o.userId, o.coins, { item: o.pack ?? 'custom', ref: `void:pay:${o.id}`, meta: { payment: o.id, reason } })
        taken = r.taken
        balance = r.balance
        ;[out] = await db.update(po).set({ revertedCoins: taken }).where(eq(po.id, o.id)).returning()
        if (notify) await notifier.send(o.userId, 'payment.cancelled', { coins: o.coins, taken, reason, balance }, '#/')
      }
      changed(out, by)
      return { row: out, was: o.status, taken: o.status === 'approved' ? taken : null, balance }
    },

    async reject(id, reason, by = { via: 'web' }) {
      reason = String(reason ?? '').trim().slice(0, 300)
      if (reason.length < 2) throw new AppError(400, 'BAD_REQUEST', 'Sababini yozing')
      const [row] = await db
        .update(po)
        .set({ status: 'rejected', reason, reviewedAt: new Date() })
        .where(and(eq(po.id, id), eq(po.status, 'pending')))
        .returning()
      if (!row) {
        const [o] = await db.select({ status: po.status }).from(po).where(eq(po.id, id)).limit(1)
        if (!o) throw notFound('Tölov topilmadi')
        throw new AppError(409, 'NOT_PENDING', o.status === 'approved' ? 'Bu tölov allaqaçon tasdiqlangan' : o.status === 'cancelled' ? 'Bu tölov öçirilgan' : 'Bu tölov allaqaçon rad etilgan')
      }
      await promoCodes?.releaseDiscount(row.id) // a one-time promo discount can be used again
      await notifier.send(row.userId, 'payment.rejected', { coins: row.coins, amount: row.amount, reason }, '#/')
      changed(row, by)
      return row
    },

    /** The receipt file: { bytes, mime, ext } or null when it is gone. */
    async receipt(id) {
      const [o] = await db.select({ key: po.receiptKey, mime: po.receiptMime }).from(po).where(eq(po.id, id)).limit(1)
      if (!o) return null
      const ext = o.key.split('.').pop()
      if (o.key.startsWith(R2_MARK)) {
        const res = vault ? await vault.get(o.key.slice(R2_MARK.length)) : null
        if (!res) return null
        return { bytes: Buffer.from(await res.arrayBuffer()), mime: o.mime, ext }
      }
      if (!(await storage.exists(o.key))) return null
      return { bytes: await readFile(storage.pathOf(o.key)), mime: o.mime, ext }
    },
  }
}
