// /api/v1/promos — the user's «Aksiyalar»:
//   GET  /promos                 Juma sovğasi + Döst taklifi state (code, link stats, friends)
//   POST /promos/friday/claim    take this Friday's coins
//   POST /promos/newyear/claim   take the New Year gift (once per account, 20 Dec – 14 Jan)
//   GET  /promos/code            the account's invite code alone (download mark QR), null when invites are off
//   GET  /promos/public          public: Friday / New Year switches (landing's Qorbobo)
//   GET  /promos/invite/:code    public: who invites (sign-up page banner)
// Admin side (inside the guarded admin scope): GET / PUT /admin/promos.
import { PROMO_LIMITS, REF_CODE_RE, lastFridays } from '../../../../shared/promos.js'

const int = ({ min, max }) => ({ type: 'integer', minimum: min, maximum: max })

/** @param {import('fastify').FastifyInstance} app */
export default async function promoRoutes(app) {
  const { promos } = app.ctx

  app.get('/public', { schema: { tags: ['promos'], summary: 'Aksiyalar holati (mehmonlar uçun)' } }, async () => promos.publicState())

  app.get(
    '/invite/:code',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } }, schema: { tags: ['promos'], summary: 'Taklif kodi kimniki', params: { type: 'object', properties: { code: { type: 'string', maxLength: 16 } } } } },
    async (req) => {
      const code = String(req.params.code).toUpperCase()
      return { invite: REF_CODE_RE.test(code) ? await promos.checkCode(code) : null }
    },
  )

  app.register(async (me) => {
    me.addHook('preHandler', app.authenticate)
    me.get('/', { schema: { tags: ['promos'], summary: 'Aksiyalar: Juma sovğasi va döst taklifi' } }, async (req) => promos.state(req.user))
    // just the invite code: the QR on the last page of a free download points at it
    me.get('/code', { schema: { tags: ['promos'], summary: 'Taklif kodi (yuklab oliş belgisi uçun)' } }, async (req) => ({ code: await promos.inviteCodeOf(req.user.id) }))
    me.post(
      '/friday/claim',
      { config: { rateLimit: { max: 10, timeWindow: '1 minute' } }, schema: { tags: ['promos'], summary: 'Juma sovğasini oliş' } },
      async (req) => promos.claimFriday(req.user),
    )
    me.post(
      '/newyear/claim',
      { config: { rateLimit: { max: 10, timeWindow: '1 minute' } }, schema: { tags: ['promos'], summary: 'Yangi yil sovğasini oliş' } },
      async (req) => promos.claimNewYear(req.user),
    )
  })
}

/** Registered by the admin routes inside their guarded scope. */
export async function promoAdminRoutes(admin, promos) {
  admin.get('/promos', { schema: { hide: true } }, async () => {
    const [settings, stats] = await Promise.all([promos.settings(), promos.adminStats(lastFridays(8))])
    return { settings, stats, limits: PROMO_LIMITS }
  })

  admin.put(
    '/promos',
    {
      schema: {
        hide: true,
        body: {
          type: 'object',
          required: ['friday', 'referral'],
          additionalProperties: false,
          properties: {
            friday: {
              type: 'object',
              required: ['enabled', 'coins'],
              additionalProperties: false,
              properties: { enabled: { type: 'boolean' }, coins: int(PROMO_LIMITS.fridayCoins) },
            },
            newYear: {
              type: 'object',
              required: ['enabled', 'coins'],
              additionalProperties: false,
              properties: { enabled: { type: 'boolean' }, coins: int(PROMO_LIMITS.newYearCoins) },
            },
            referral: {
              type: 'object',
              required: ['enabled', 'coins', 'friendCoins', 'maxPerUser'],
              additionalProperties: false,
              properties: {
                enabled: { type: 'boolean' },
                coins: int(PROMO_LIMITS.referralCoins),
                friendCoins: int(PROMO_LIMITS.friendCoins),
                maxPerUser: int(PROMO_LIMITS.maxPerUser),
              },
            },
            leaders: {
              type: 'object',
              required: ['enabled', 'week', 'month'],
              additionalProperties: false,
              properties: {
                enabled: { type: 'boolean' },
                week: { type: 'array', minItems: 3, maxItems: 3, items: int(PROMO_LIMITS.leaderCoins) },
                month: { type: 'array', minItems: 3, maxItems: 3, items: int(PROMO_LIMITS.leaderCoins) },
              },
            },
          },
        },
      },
    },
    async (req) => {
      const settings = await promos.save(req.body)
      req.log.info({ settings }, 'admin: promos saved')
      return { settings }
    },
  )
}
