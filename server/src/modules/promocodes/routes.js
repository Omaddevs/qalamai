// /api/v1/promocodes — promo codes for signed-in users:
//   GET  /promocodes/mine          the code this account used and its reward (null if none)
//   GET  /promocodes/check/:code   what a code gives (coins and/or discount), or why it can't be used
//   POST /promocodes/redeem        { code, choice: 'coins' | 'discount' }
// Admin side (inside the guarded admin scope): /admin/promocodes … (promoCodeAdminRoutes).
import { PROMO_CODE_LIMITS } from '../../../../shared/promoCodes.js'

const int = ({ min, max }) => ({ type: 'integer', minimum: min, maximum: max })

/** @param {import('fastify').FastifyInstance} app */
export default async function promoCodeRoutes(app) {
  const { promoCodes } = app.ctx
  app.addHook('preHandler', app.authenticate)

  app.get('/mine', { schema: { tags: ['promos'], summary: 'Mening promokodim' } }, async (req) => ({ mine: await promoCodes.mine(req.user) }))

  app.get(
    '/check/:code',
    {
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
      schema: { tags: ['promos'], summary: 'Promokod nima beradi', params: { type: 'object', properties: { code: { type: 'string', maxLength: 40 } } } },
    },
    async (req) => ({ promo: await promoCodes.check(req.user, req.params.code) }),
  )

  app.post(
    '/redeem',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: {
        tags: ['promos'],
        summary: 'Promokodni işlatiş: coin yoki çegirma',
        body: {
          type: 'object',
          required: ['code', 'choice'],
          additionalProperties: false,
          properties: { code: { type: 'string', maxLength: 40 }, choice: { type: 'string', enum: ['coins', 'discount'] } },
        },
      },
    },
    async (req) => promoCodes.redeem(req.user, req.body.code, req.body.choice),
  )
}

const codeBody = {
  type: 'object',
  required: ['code'],
  additionalProperties: false,
  properties: {
    code: { type: 'string', minLength: 1, maxLength: 40 },
    partner: { type: 'string', maxLength: 80 },
    contact: { type: ['string', 'null'], maxLength: 120 },
    note: { type: ['string', 'null'], maxLength: 500 },
    coins: int(PROMO_CODE_LIMITS.coins),
    discount: int(PROMO_CODE_LIMITS.discount),
    discountRepeat: { type: 'boolean' },
    commission: int(PROMO_CODE_LIMITS.commission),
    maxUses: int(PROMO_CODE_LIMITS.maxUses),
    expiresAt: { type: ['string', 'null'], maxLength: 40 },
    active: { type: 'boolean' },
  },
}
const idParams = { type: 'object', properties: { id: { type: 'string', maxLength: 40 } } }

/** Registered by the admin routes inside their guarded scope. */
export async function promoCodeAdminRoutes(admin, promoCodes) {
  admin.get('/promocodes', { schema: { hide: true } }, async () => ({ ...(await promoCodes.list()), limits: PROMO_CODE_LIMITS }))
  admin.get('/promocodes/:id', { schema: { hide: true, params: idParams } }, async (req) => promoCodes.detail(req.params.id))

  admin.post('/promocodes', { schema: { hide: true, body: codeBody } }, async (req, reply) => {
    const c = await promoCodes.create(req.body)
    req.log.info({ code: c.code }, 'admin: promo code created')
    reply.status(201)
    return { id: c.id }
  })
  admin.put('/promocodes/:id', { schema: { hide: true, params: idParams, body: codeBody } }, async (req) => {
    const c = await promoCodes.update(req.params.id, req.body)
    return { id: c.id }
  })
  admin.patch(
    '/promocodes/:id',
    { schema: { hide: true, params: idParams, body: { type: 'object', required: ['active'], additionalProperties: false, properties: { active: { type: 'boolean' } } } } },
    async (req) => {
      const c = await promoCodes.setActive(req.params.id, req.body.active)
      return { id: c.id, active: c.active }
    },
  )
  admin.delete(
    '/promocodes/:id',
    { schema: { hide: true, params: idParams, querystring: { type: 'object', properties: { force: { type: 'boolean' } } } } },
    async (req) => {
      await promoCodes.remove(req.params.id, { force: req.query.force === true })
      req.log.info({ id: req.params.id, force: req.query.force === true }, 'admin: promo code deleted')
      return { ok: true }
    },
  )

  admin.post(
    '/promocodes/:id/payouts',
    {
      schema: {
        hide: true,
        params: idParams,
        body: {
          type: 'object',
          required: ['amount'],
          additionalProperties: false,
          properties: { amount: { type: 'integer', minimum: 1, maximum: 1_000_000_000 }, note: { type: ['string', 'null'], maxLength: 300 } },
        },
      },
    },
    async (req, reply) => {
      const p = await promoCodes.addPayout(req.params.id, req.body)
      reply.status(201)
      return { payout: p }
    },
  )
  admin.delete(
    '/promocodes/:id/payouts/:pid',
    { schema: { hide: true, params: { type: 'object', properties: { id: { type: 'string', maxLength: 40 }, pid: { type: 'string', maxLength: 40 } } } } },
    async (req) => {
      await promoCodes.removePayout(req.params.id, req.params.pid)
      return { ok: true }
    },
  )
}
