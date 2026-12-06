// Web Push subscriptions: the browser's key (public), subscribe after the person allowed notifications,
// unsubscribe on sign-out (the endpoint is the browser's own secret address, so it alone is enough).
import { LANGS } from '../../../../shared/i18n.js'

const subBody = {
  type: 'object',
  required: ['endpoint', 'keys'],
  properties: {
    endpoint: { type: 'string', minLength: 12, maxLength: 1000, pattern: '^https://' },
    keys: {
      type: 'object',
      required: ['p256dh', 'auth'],
      properties: { p256dh: { type: 'string', pattern: '^[A-Za-z0-9_-]{80,100}={0,2}$' }, auth: { type: 'string', pattern: '^[A-Za-z0-9_-]{16,32}={0,2}$' } },
    },
    lang: { type: 'string', enum: LANGS.map((l) => l.id) },
  },
}

/** @param {import('fastify').FastifyInstance} app */
export default async function pushRoutes(app) {
  const { push } = app.ctx

  app.get('/key', { schema: { tags: ['notifications'], summary: 'Web Push public key (VAPID)' } }, async () => ({ key: await push.publicKey() }))

  app.post(
    '/unsubscribe',
    {
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: { tags: ['notifications'], summary: 'Stop Web Push for this browser', body: { type: 'object', required: ['endpoint'], properties: { endpoint: { type: 'string', maxLength: 1000 } } } },
    },
    async (req, reply) => {
      await push.unsubscribe(req.body.endpoint)
      return reply.status(204).send()
    },
  )

  app.register(async (authed) => {
    authed.addHook('preHandler', app.authenticate)
    authed.post(
      '/subscribe',
      { config: { rateLimit: { max: 20, timeWindow: '1 minute' } }, schema: { tags: ['notifications'], summary: 'Web Push for this browser (works with the site closed)', body: subBody } },
      async (req, reply) => {
        const b = req.body
        await push.subscribe(req.user.id, { endpoint: b.endpoint, keys: { p256dh: b.keys.p256dh.replace(/=+$/, ''), auth: b.keys.auth.replace(/=+$/, '') } }, { lang: b.lang, ua: req.headers['user-agent'] })
        return reply.status(204).send()
      },
    )
  })
}
