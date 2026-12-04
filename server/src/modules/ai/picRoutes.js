// GET /api/v1/ai/pic/:id.jpg — a web picture an AI deck uses (webImages.js keeps it on our disk).
// Public like any picture on a page: the address is a hash, decks shown by link need it too.
import { notFound } from '../../lib/errors.js'
import { isPicId, picKey } from './webImages.js'

/** @param {import('fastify').FastifyInstance} app */
export default async function aiPicRoutes(app) {
  const { storage } = app.ctx
  app.get(
    '/:file',
    { schema: { tags: ['ai'], summary: 'AI taqdimot rasmi', params: { type: 'object', required: ['file'], properties: { file: { type: 'string', maxLength: 40 } } } } },
    async (req, reply) => {
      const id = /^([0-9a-f]{32})\.jpg$/.exec(req.params.file)?.[1]
      if (!id || !isPicId(id) || !(await storage.exists(picKey(id)))) throw notFound('Rasm topilmadi')
      return reply
        .header('content-type', 'image/jpeg')
        .header('cache-control', 'public, max-age=31536000, immutable')
        .header('x-content-type-options', 'nosniff')
        .header('cross-origin-resource-policy', 'cross-origin')
        .header('access-control-allow-origin', '*')
        .send(storage.stream(picKey(id)))
    },
  )
}
