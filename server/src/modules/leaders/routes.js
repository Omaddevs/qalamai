// /api/v1/leaders — «Reyting»:
//   GET /leaders?period=week|month|all   the board (top 50), the caller's own line, last period's top 3
// Anyone may look (guests see the board without their own line).
import { PERIODS } from './service.js'

/** @param {import('fastify').FastifyInstance} app */
export default async function leaderRoutes(app) {
  const { leaders } = app.ctx
  app.get(
    '/',
    {
      preHandler: app.optionalAuth,
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
      schema: {
        tags: ['leaders'],
        summary: 'Reyting: eng faol foydalanuvçilar',
        querystring: { type: 'object', additionalProperties: false, properties: { period: { type: 'string', enum: PERIODS, default: 'week' } } },
      },
    },
    async (req) => leaders.get(req.query.period, req.user),
  )
}
