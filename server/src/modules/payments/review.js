// Checking a card payment, the same from every place an admin can do it (the web panel at
// /admin#payments and the Telegram bot): approve (the coins arrive once), reject with a reason
// (the buyer is told why). Every change is announced to the listeners, so the bot's receipt
// messages show who decided and the buttons go away wherever the decision was made.
import { and, eq, sql } from 'drizzle-orm'
import { readFile } from 'node:fs/promises'
import { schema } from '../../db/index.js'
import { AppError, notFound } from '../../lib/errors.js'
import { R2_MARK, privateR2 } from '../../lib/r2.js'

const { paymentOrders: po } = schema

export function createPaymentReview({ db, coins, notifier, promoCodes, storage, config, log }) {
  const vault = privateR2(config.r2)
  const listeners = new Set()

  /** `by`: { via: 'web' | 'bot', name? } — who made the change (shown in the bot). */
  function changed(row, by) {
    for (const fn of listeners) Promise.resolve().then(() => fn(row, by)).catch((err) => log?.warn({ err }, 'payments: change listener failed'))
  }

  return {
    onChange(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    changed,

    async approve(id, by = { via: 'web' }) {
      const [o] = await db.select().from(po).where(eq(po.id, id)).limit(1)
      if (!o) throw notFound('Tölov topilmadi')
      if (o.status === 'rejected') throw new AppError(409, 'ALREADY_REJECTED', 'Bu tölov rad etilgan')
      if (o.status === 'cancelled') throw new AppError(409, 'ALREADY_CANCELLED', 'Bu tölov öçirilgan')
      // the credit is keyed by the payment id: a double click or a retry adds the coins once
      const res = await coins.credit(o.userId, o.coins, { item: o.pack ?? 'custom', ref: `pay:${o.id}`, meta: { payment: o.id, amount: o.amount, method: o.method } })
      const [row] = await db
        .update(po)
        .set({ status: 'approved', reviewedAt: sql`coalesce(${po.reviewedAt}, now())`, reason: null })
        .where(and(eq(po.id, o.id), sql`${po.status} <> 'cancelled'`))
        .returning()
      if (!row) throw new AppError(409, 'ALREADY_CANCELLED', 'Bu tölov öçirilgan')
      if (o.status !== 'approved') changed(row, by)
      return { row, balance: res.balance, repeated: res.repeated || o.status === 'approved' }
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
