// Promokodlar (rules in shared/promoCodes.js).
//   - A user checks a code, then redeems it with ONE reward: coins at once (ledger reason 'promo',
//     item 'promocode', ref promocode:<user>) or a discount kept on the account.
//   - One code per account (promo_redemptions.user_id is the key), so a second code is refused.
//   - Payments: payments/routes.js asks forOrder() before saving an order — the order then carries
//     the code (it counts for the partner) and, while the discount is available, the lower price.
//     A one-time discount is reserved for that order and given back if the order is rejected.
//   - The admin side sums approved payments per code: revenue, the partner's share at the code's
//     current percentage, what was paid out, and what is still owed.
import { and, desc, eq, isNull, sql } from 'drizzle-orm'
import { schema } from '../../db/index.js'
import { AppError, notFound } from '../../lib/errors.js'
import { ID_PREFIX, newId } from '../../lib/ids.js'
import { avatarUrlOf } from '../../lib/avatars.js'
import { PROMO_CODE_RE, codeState, normCode, partnerShare } from '../../../../shared/promoCodes.js'

const { promoCodes, promoRedemptions, promoPayouts, paymentOrders, users } = schema
const isUnique = (err) => String(err.code ?? err.cause?.code) === '23505' || /unique/i.test(err.message)

const STATE_ERRORS = {
  paused: ['PROMO_PAUSED', 'Bu promokod hozir faol emas'],
  expired: ['PROMO_EXPIRED', 'Bu promokodning muddati tugagan'],
  used: ['PROMO_USED_UP', 'Bu promokod limiti tugagan'],
}

/** What a user may see of a code (not the partner's share or the notes). */
const publicCode = (c) => ({ code: c.code, coins: c.coins, discount: c.discount, discountRepeat: c.discountRepeat, expiresAt: c.expiresAt })

export function createPromoCodeService({ db, coins, log }) {
  const rows = async (query) => {
    const r = await db.execute(query)
    return r.rows ?? r
  }

  async function byCode(code) {
    const [c] = await db.select().from(promoCodes).where(eq(promoCodes.code, code)).limit(1)
    return c ?? null
  }

  async function usesOf(codeId) {
    const [r] = await rows(sql`SELECT count(*)::int AS n FROM promo_redemptions WHERE code_id = ${codeId}`)
    return r?.n ?? 0
  }

  async function redemptionOf(userId) {
    const [r] = await db
      .select({ r: promoRedemptions, code: promoCodes.code })
      .from(promoRedemptions)
      .innerJoin(promoCodes, eq(promoCodes.id, promoRedemptions.codeId))
      .where(eq(promoRedemptions.userId, userId))
      .limit(1)
    return r ? { ...r.r, code: r.code } : null
  }

  /** The user's code and reward, and whether the discount can be used on the next purchase. */
  const mineOut = (r) =>
    r && {
      code: r.code,
      choice: r.choice,
      coins: r.coins,
      discount: r.discount,
      discountRepeat: r.discountRepeat,
      // a one-time discount is available until a payment takes it
      discountAvailable: r.choice === 'discount' && r.discount > 0 && (r.discountRepeat || !r.discountUsedAt),
      at: r.createdAt,
    }

  /** A code the user may redeem now, or an AppError saying why not. */
  async function usable(user, raw) {
    if (user.isGuest) throw new AppError(403, 'REGISTER_REQUIRED', 'Promokoddan foydalaniş uçun röyxatdan öting.')
    const code = normCode(raw)
    if (!PROMO_CODE_RE.test(code)) throw new AppError(404, 'PROMO_NOT_FOUND', 'Bunday promokod topilmadi')
    const c = await byCode(code)
    if (!c) throw new AppError(404, 'PROMO_NOT_FOUND', 'Bunday promokod topilmadi')
    const mine = await redemptionOf(user.id)
    if (mine) throw new AppError(409, 'PROMO_ALREADY', mine.code === c.code ? 'Bu promokodni allaqaçon işlatgansiz' : 'Siz allaqaçon boşqa promokoddan foydalangansiz', { mine: mineOut(mine) })
    const state = codeState(c, await usesOf(c.id))
    if (STATE_ERRORS[state]) throw new AppError(409, STATE_ERRORS[state][0], STATE_ERRORS[state][1])
    if (!c.coins && !c.discount) throw new AppError(409, 'PROMO_EMPTY', 'Bu promokodda sovğa yöq')
    return c
  }

  return {
    mine: async (user) => (user.isGuest ? null : mineOut(await redemptionOf(user.id))),

    /** What the code gives (the user picks one reward next). */
    async check(user, raw) {
      return publicCode(await usable(user, raw))
    },

    /** Redeem a code with the chosen reward: 'coins' or 'discount'. */
    async redeem(user, raw, choice) {
      const c = await usable(user, raw)
      if (choice === 'coins' && !c.coins) throw new AppError(400, 'PROMO_CHOICE', 'Bu promokod coin bermaydi')
      if (choice === 'discount' && !c.discount) throw new AppError(400, 'PROMO_CHOICE', 'Bu promokodda çegirma yöq')
      const row = {
        userId: user.id,
        codeId: c.id,
        choice,
        coins: choice === 'coins' ? c.coins : 0,
        discount: choice === 'discount' ? c.discount : 0,
        discountRepeat: choice === 'discount' ? c.discountRepeat : false,
      }
      const [saved] = await db.insert(promoRedemptions).values(row).onConflictDoNothing().returning()
      if (!saved) throw new AppError(409, 'PROMO_ALREADY', 'Siz allaqaçon promokoddan foydalangansiz')
      // the limit is checked again after the insert: two people at once must not pass the last place
      if (c.maxUses && (await usesOf(c.id)) > c.maxUses) {
        await db.delete(promoRedemptions).where(eq(promoRedemptions.userId, user.id))
        throw new AppError(409, 'PROMO_USED_UP', 'Bu promokod limiti tugagan')
      }
      let balance = null
      if (choice === 'coins') {
        const res = await coins.award(user.id, c.coins, 'promo', { item: 'promocode', ref: `promocode:${user.id}`, meta: { code: c.code } })
        balance = res.balance
      }
      log?.info({ user: user.id, code: c.code, choice }, 'promo code redeemed')
      return { mine: mineOut({ ...saved, code: c.code }), balance }
    },

    /**
     * For a new payment order: { promoCodeId, discount } — the code the order counts for, and the
     * discount it gets now (a one-time one is reserved for `orderId` here).
     */
    async forOrder(userId, orderId) {
      const r = await redemptionOf(userId)
      if (!r) return { promoCodeId: null, discount: 0 }
      let discount = 0
      if (r.choice === 'discount' && r.discount > 0) {
        if (r.discountRepeat) discount = r.discount
        else {
          const [took] = await db
            .update(promoRedemptions)
            .set({ discountUsedAt: new Date(), discountOrderId: orderId })
            .where(and(eq(promoRedemptions.userId, userId), isNull(promoRedemptions.discountUsedAt)))
            .returning({ userId: promoRedemptions.userId })
          if (took) discount = r.discount
        }
      }
      return { promoCodeId: r.codeId, discount }
    },

    /** A rejected or cancelled order gives its one-time discount back. */
    async releaseDiscount(orderId) {
      await db
        .update(promoRedemptions)
        .set({ discountUsedAt: null, discountOrderId: null })
        .where(eq(promoRedemptions.discountOrderId, orderId))
        .catch((err) => log?.warn({ err }, 'promo codes: discount not released'))
    },

    /* ───────── admin ───────── */

    async list() {
      const [codes, perCode, daily] = await Promise.all([
        db.select().from(promoCodes).orderBy(desc(promoCodes.createdAt)),
        rows(sql`
          SELECT c.id,
                 (SELECT count(*)::int FROM promo_redemptions r WHERE r.code_id = c.id) AS uses,
                 (SELECT count(*)::int FROM promo_redemptions r WHERE r.code_id = c.id AND r.choice = 'coins') AS coin_uses,
                 (SELECT coalesce(sum(r.coins), 0)::int FROM promo_redemptions r WHERE r.code_id = c.id) AS coins_given,
                 (SELECT max(r.created_at) FROM promo_redemptions r WHERE r.code_id = c.id) AS last_use,
                 (SELECT count(DISTINCT o.user_id)::int FROM payment_orders o WHERE o.promo_code_id = c.id AND o.status = 'approved') AS payers,
                 (SELECT count(*)::int FROM payment_orders o WHERE o.promo_code_id = c.id AND o.status = 'approved') AS orders,
                 (SELECT coalesce(sum(o.amount), 0)::bigint FROM payment_orders o WHERE o.promo_code_id = c.id AND o.status = 'approved') AS revenue,
                 (SELECT coalesce(sum(o.list_amount - o.amount), 0)::bigint FROM payment_orders o WHERE o.promo_code_id = c.id AND o.status = 'approved' AND o.discount > 0) AS discounts,
                 (SELECT count(*)::int FROM payment_orders o WHERE o.promo_code_id = c.id AND o.status = 'pending') AS pending,
                 (SELECT coalesce(sum(p.amount), 0)::bigint FROM promo_payouts p WHERE p.code_id = c.id) AS paid
          FROM promo_codes c`),
        rows(sql`
          SELECT to_char(coalesce(reviewed_at, created_at) + interval '5 hours', 'YYYY-MM-DD') AS day, coalesce(sum(amount), 0)::bigint AS som
          FROM payment_orders
          WHERE status = 'approved' AND promo_code_id IS NOT NULL AND coalesce(reviewed_at, created_at) >= now() - interval '30 days'
          GROUP BY 1`),
      ])
      const stat = Object.fromEntries(perCode.map((r) => [r.id, r]))
      const items = codes.map((c) => codeOut(c, stat[c.id]))
      const sum = (k) => items.reduce((a, x) => a + x.stats[k], 0)
      const days = Object.fromEntries(daily.map((r) => [r.day, Number(r.som)]))
      const now = Date.now()
      return {
        items,
        totals: {
          codes: items.length,
          active: items.filter((x) => x.state === 'active').length,
          uses: sum('uses'),
          payers: sum('payers'),
          revenue: sum('revenue'),
          earned: sum('earned'),
          paid: sum('paid'),
          owed: sum('owed'),
          discounts: sum('discounts'),
          coinsGiven: sum('coinsGiven'),
        },
        daily: Array.from({ length: 30 }, (_, i) => {
          const d = new Date(now - (29 - i) * 86_400_000 + 5 * 3600_000).toISOString().slice(0, 10)
          return { day: d, som: days[d] ?? 0 }
        }),
      }
    },

    /** One code with its people, payments and payouts. */
    async detail(id) {
      const [c] = await db.select().from(promoCodes).where(eq(promoCodes.id, id)).limit(1)
      if (!c) throw notFound('Promokod topilmadi')
      const [list, people, orders, payouts, daily] = await Promise.all([
        this.list(),
        rows(sql`
          SELECT r.user_id, u.name, u.email, u.phone, u.avatar_key, u.avatar_at, r.choice, r.coins, r.discount, r.created_at,
                 coalesce(sum(o.amount) FILTER (WHERE o.status = 'approved'), 0)::bigint AS paid,
                 count(o.id) FILTER (WHERE o.status = 'approved')::int AS orders
          FROM promo_redemptions r
          JOIN users u ON u.id = r.user_id
          LEFT JOIN payment_orders o ON o.user_id = r.user_id AND o.promo_code_id = r.code_id
          WHERE r.code_id = ${id}
          GROUP BY r.user_id, u.name, u.email, u.phone, u.avatar_key, u.avatar_at, r.choice, r.coins, r.discount, r.created_at
          ORDER BY paid DESC, r.created_at DESC
          LIMIT 300`),
        rows(sql`
          SELECT o.id, o.user_id, u.name, o.coins, o.amount, o.list_amount, o.discount, o.status, o.method, o.created_at, o.reviewed_at
          FROM payment_orders o JOIN users u ON u.id = o.user_id
          WHERE o.promo_code_id = ${id} AND o.status IN ('approved', 'pending')
          ORDER BY o.created_at DESC
          LIMIT 300`),
        db.select().from(promoPayouts).where(eq(promoPayouts.codeId, id)).orderBy(desc(promoPayouts.createdAt)),
        rows(sql`
          SELECT to_char(coalesce(reviewed_at, created_at) + interval '5 hours', 'YYYY-MM-DD') AS day, coalesce(sum(amount), 0)::bigint AS som
          FROM payment_orders
          WHERE status = 'approved' AND promo_code_id = ${id} AND coalesce(reviewed_at, created_at) >= now() - interval '30 days'
          GROUP BY 1`),
      ])
      const days = Object.fromEntries(daily.map((r) => [r.day, Number(r.som)]))
      const now = Date.now()
      return {
        code: list.items.find((x) => x.id === id),
        people: people.map((p) => ({
          id: p.user_id,
          name: p.name,
          contact: p.email || p.phone || '',
          avatarUrl: avatarUrlOf(p.user_id, p.avatar_key, p.avatar_at),
          choice: p.choice,
          coins: p.coins,
          discount: p.discount,
          at: p.created_at,
          paid: Number(p.paid),
          orders: p.orders,
        })),
        orders: orders.map((o) => ({
          id: o.id,
          user: { id: o.user_id, name: o.name },
          coins: o.coins,
          amount: o.amount,
          listAmount: o.list_amount,
          discount: o.discount,
          status: o.status,
          method: o.method,
          at: o.reviewed_at ?? o.created_at,
          share: partnerShare(o.amount, c.commission),
        })),
        payouts: payouts.map((p) => ({ id: p.id, amount: p.amount, note: p.note, at: p.createdAt })),
        daily: Array.from({ length: 30 }, (_, i) => {
          const d = new Date(now - (29 - i) * 86_400_000 + 5 * 3600_000).toISOString().slice(0, 10)
          return { day: d, som: days[d] ?? 0 }
        }),
      }
    },

    async create(body) {
      const value = clean(body)
      if (!PROMO_CODE_RE.test(value.code)) throw new AppError(400, 'PROMO_CODE_FORMAT', 'Kod 3–24 ta lotin harfi, raqam, «-» yoki «_» bölsin')
      try {
        const [c] = await db.insert(promoCodes).values({ id: newId(ID_PREFIX.promoCode), ...value }).returning()
        return c
      } catch (err) {
        if (isUnique(err)) throw new AppError(409, 'PROMO_CODE_TAKEN', `«${value.code}» kodi band — boşqasini tanlang`)
        throw err
      }
    },

    async update(id, body) {
      const value = clean(body)
      if (!PROMO_CODE_RE.test(value.code)) throw new AppError(400, 'PROMO_CODE_FORMAT', 'Kod 3–24 ta lotin harfi, raqam, «-» yoki «_» bölsin')
      try {
        const [c] = await db.update(promoCodes).set({ ...value, updatedAt: new Date() }).where(eq(promoCodes.id, id)).returning()
        if (!c) throw notFound('Promokod topilmadi')
        return c
      } catch (err) {
        if (isUnique(err)) throw new AppError(409, 'PROMO_CODE_TAKEN', `«${value.code}» kodi band — boşqasini tanlang`)
        throw err
      }
    },

    async setActive(id, active) {
      const [c] = await db.update(promoCodes).set({ active, updatedAt: new Date() }).where(eq(promoCodes.id, id)).returning()
      if (!c) throw notFound('Promokod topilmadi')
      return c
    },

    /** A used code is deleted only when the admin confirms it (force): its redemptions and payouts
     *  go with it (FK cascade), orders keep their sums but lose the link, coins already given stay. */
    async remove(id, { force = false } = {}) {
      if (!force && (await usesOf(id))) throw new AppError(409, 'PROMO_IN_USE', 'Bu promokoddan foydalanilgan — uni öçirib bölmaydi, faqat töxtatiş mumkin')
      const [c] = await db.delete(promoCodes).where(eq(promoCodes.id, id)).returning({ id: promoCodes.id })
      if (!c) throw notFound('Promokod topilmadi')
    },

    async addPayout(id, { amount, note }) {
      const [c] = await db.select({ id: promoCodes.id }).from(promoCodes).where(eq(promoCodes.id, id)).limit(1)
      if (!c) throw notFound('Promokod topilmadi')
      const [p] = await db
        .insert(promoPayouts)
        .values({ id: newId(ID_PREFIX.promoPayout), codeId: id, amount, note: note?.trim().slice(0, 300) || null })
        .returning()
      return { id: p.id, amount: p.amount, note: p.note, at: p.createdAt }
    },

    async removePayout(id, payoutId) {
      const [p] = await db
        .delete(promoPayouts)
        .where(and(eq(promoPayouts.id, payoutId), eq(promoPayouts.codeId, id)))
        .returning({ id: promoPayouts.id })
      if (!p) throw notFound('Tölov yozuvi topilmadi')
    },

    /** For the user drawer: the code an account used. */
    async ofUser(userId) {
      return mineOut(await redemptionOf(userId))
    },
  }
}

/** The fields an admin sends, made safe. */
function clean(b) {
  return {
    code: normCode(b.code),
    partner: String(b.partner ?? '').trim().slice(0, 80),
    contact: String(b.contact ?? '').trim().slice(0, 120) || null,
    note: String(b.note ?? '').trim().slice(0, 500) || null,
    coins: b.coins ?? 0,
    discount: b.discount ?? 0,
    discountRepeat: Boolean(b.discountRepeat),
    commission: b.commission ?? 0,
    maxUses: b.maxUses ?? 0,
    expiresAt: b.expiresAt ? new Date(b.expiresAt) : null,
    active: b.active !== false,
  }
}

function codeOut(c, s = {}) {
  const revenue = Number(s.revenue ?? 0)
  const paid = Number(s.paid ?? 0)
  const earned = partnerShare(revenue, c.commission)
  const uses = s.uses ?? 0
  return {
    id: c.id,
    code: c.code,
    partner: c.partner,
    contact: c.contact,
    note: c.note,
    coins: c.coins,
    discount: c.discount,
    discountRepeat: c.discountRepeat,
    commission: c.commission,
    maxUses: c.maxUses,
    expiresAt: c.expiresAt,
    active: c.active,
    createdAt: c.createdAt,
    state: codeState(c, uses),
    stats: {
      uses,
      coinUses: s.coin_uses ?? 0,
      discountUses: uses - (s.coin_uses ?? 0),
      coinsGiven: s.coins_given ?? 0,
      lastUse: s.last_use ?? null,
      payers: s.payers ?? 0,
      orders: s.orders ?? 0,
      pending: s.pending ?? 0,
      revenue,
      discounts: Number(s.discounts ?? 0),
      earned,
      paid,
      owed: Math.max(0, earned - paid),
    },
  }
}
