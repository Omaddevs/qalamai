// Fastify application: plugins, auth decorators and modules under /api/v1.
import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import multipart from '@fastify/multipart'
import rateLimit from '@fastify/rate-limit'
import swagger from '@fastify/swagger'
import swaggerUi from '@fastify/swagger-ui'
import { and, eq, sql } from 'drizzle-orm'
import { connectDb, schema } from './db/index.js'
import { AppError, blockedError, errorHandler, unauthorized } from './lib/errors.js'
import { createStorage } from './lib/storage.js'
import { createTokenService } from './lib/tokens.js'
import { WorkerPool } from './workers/pool.js'
import authRoutes from './modules/auth/routes.js'
import { createAuthService } from './modules/auth/service.js'
import { createGoogleClient } from './modules/auth/google.js'
import { createBotApi } from './modules/telegram/bot.js'
import { createTelegramLogin } from './modules/telegram/login.js'
import { createQalamBot } from './modules/bot/service.js'
import { createBackupBot } from './modules/backupbot/service.js'
import { createPaymentReview } from './modules/payments/review.js'
import { createPaymentCheck } from './modules/payments/check.js'
import userRoutes from './modules/users/routes.js'
import aiPicRoutes from './modules/ai/picRoutes.js'
import avatarRoutes from './modules/users/avatar.js'
import fileRoutes from './modules/files/routes.js'
import { createFileService } from './modules/files/service.js'
import { jobRoutes, localRunRoutes, toolRoutes } from './modules/jobs/routes.js'
import { createJobService } from './modules/jobs/service.js'
import { designRoutes, documentRoutes, sharedDesignRoutes } from './modules/documents/routes.js'
import { bioApiRoutes, bioPublicRoutes } from './modules/bio/routes.js'
import { PLAN_LIMITS } from './modules/plans/plans.js'
import coinRoutes from './modules/coins/routes.js'
import supportRoutes from './modules/support/routes.js'
import notificationRoutes from './modules/notifications/routes.js'
import photoRoutes from './modules/photos/routes.js'
import aiRoutes from './modules/ai/routes.js'
import voiceRoutes from './modules/voice/routes.js'
import { siteRoutes } from './modules/site/routes.js'
import { backfillCreations } from './modules/admin/content.js'
import { createInvitePage, inviteApiRoutes, invitePublicApiRoutes } from './modules/invite/routes.js'
import { sitePageRoutes } from './modules/site/page.js'
import paymentRoutes from './modules/payments/routes.js'
import donationRoutes from './modules/donations/routes.js'
import { createNotifier } from './modules/notifications/service.js'
import { createLiveHub, liveNotice } from './modules/notifications/live.js'
import { createPush } from './modules/push/service.js'
import pushRoutes from './modules/push/routes.js'
import { createCoinService } from './modules/coins/service.js'
import { createPromoService } from './modules/promos/service.js'
import promoRoutes from './modules/promos/routes.js'
import { createPromoCodeService } from './modules/promocodes/service.js'
import promoCodeRoutes from './modules/promocodes/routes.js'
import originalityRoutes from './modules/originality/routes.js'
import quizRoutes from './modules/quiz/routes.js'
import { createOriginalityService } from './modules/originality/service.js'
import { adminRoutes, createAnalytics, trackRoutes, uiErrorRoutes, verificationRoutes } from './modules/admin/routes.js'
import { COIN_COSTS, COIN_PACKS, SIGNUP_BONUS } from '../../shared/coins.js'
import { createAiMeter } from './lib/aiMeter.js'
import { aiKeyWatch } from './lib/aiKeyWatch.js'
import { errorAlarm } from './lib/errorAlarm.js'
import leaderRoutes from './modules/leaders/routes.js'
import { createInstagram } from './modules/instagram/service.js'
import { instagramPublicRoutes } from './modules/instagram/routes.js'
import { createLeaders } from './modules/leaders/service.js'

const SEEN_EVERY_MS = 5 * 60_000

/** @param {ReturnType<typeof import('./config.js')['config']>} config */
export async function buildApp(config) {
  const app = Fastify({
    logger: config.isTest
      ? false
      : {
          level: config.logLevel,
          ...(config.isProd ? {} : { transport: { target: 'pino-pretty', options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' } } }),
          redact: ['req.headers.authorization', 'req.headers.cookie'],
          // every error / fatal log line also goes to the bot's admins (lib/errorAlarm.js)
          hooks: {
            logMethod(args, method, level) {
              if (level >= 50) {
                try {
                  errorAlarm.fromLog(args, level, this.bindings?.())
                } catch {
                  /* telling must never break logging */
                }
              }
              return method.apply(this, args)
            },
          },
        },
    trustProxy: config.trustProxy,
    bodyLimit: 2 * 1048576,
    genReqId: () => Math.random().toString(36).slice(2, 10),
    ajv: { customOptions: { removeAdditional: false, coerceTypes: 'array', useDefaults: true } },
  })

  /* ── services ── */
  const { db, close: closeDb, driver } = await connectDb(config.db, app.log)
  const storage = createStorage(config.storageDir)
  await storage.init()
  const tokens = createTokenService(config.auth)
  const pool = new WorkerPool({
    size: config.jobs.concurrency,
    timeoutMs: config.jobs.timeoutMs,
    log: app.log,
    workerData: { modelsDir: config.modelsDir, bgModel: config.bg.model, modelsAutoDownload: config.bg.autoDownload, gotenbergUrl: config.gotenbergUrl },
  })
  const files = createFileService({ db, storage, config, log: app.log })
  const jobs = createJobService({ db, pool, files, storage, log: app.log })
  const notifier = createNotifier({ db, log: app.log })
  const coins = createCoinService({ db, notifier })
  const auth = createAuthService({ db, tokens, config, coins })
  const promos = createPromoService({ db, coins, notifier, log: app.log })
  const promoCodes = createPromoCodeService({ db, coins, log: app.log })
  // null until GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are set; tests swap in a fake
  const google = config.google ? createGoogleClient(config.google) : null
  // Telegram bot that confirms phone numbers; polling is started by index.js (not in tests)
  const bot = config.telegram ? createBotApi(config.telegram.token, { apiUrl: config.telegram.apiUrl, apiIp: config.telegram.apiIp, log: app.log }) : null
  const telegram = bot ? createTelegramLogin({ db, bot, auth, secret: config.auth.jwtSecret, storage, log: app.log }) : null
  // The QalamAI bot for users (@qalamaii_bot); polling, its commands and the Friday reminders start in index.js
  const botApi = config.bot ? createBotApi(config.bot.token, { apiUrl: config.bot.apiUrl, apiIp: config.bot.apiIp, log: app.log }) : null
  // approving / rejecting a card payment, shared by the web admin panel and the bot
  const payReview = createPaymentReview({ db, coins, notifier, promoCodes, storage, config, log: app.log })
  const qalamBot = botApi ? createQalamBot({ db, api: botApi, auth, promos, config, storage, log: app.log, payReview }) : null
  if (qalamBot) {
    // notices (coins credited, a friend signed up …) are repeated in the bot chat as well
    const sendNotice = notifier.send.bind(notifier)
    notifier.send = async (userId, kind, data, link) => {
      const row = await sendNotice(userId, kind, data, link)
      qalamBot.notify(userId, kind, data).catch(() => {})
      return row
    }
  }
  // the bot that delivers the nightly backups; only its owner can point it at groups / channels
  const backupBotApi = config.backupBot ? createBotApi(config.backupBot.token, { apiUrl: config.backupBot.apiUrl, apiIp: config.backupBot.apiIp, log: app.log }) : null
  const backupBot = backupBotApi ? createBackupBot({ db, api: backupBotApi, config, log: app.log }) : null
  // open tabs hear about new notices and checked payments at once (GET /notifications/stream)
  const live = createLiveHub({ log: app.log })
  // …and browsers that allowed notifications get them even with no tab open (Web Push, public/sw.js)
  const push = createPush({ db, log: app.log, config })
  // the spoken words of a notice are made ready on the server while it travels (voice cache)
  const warm = (row) => app.ctx?.speech?.warmNotice(liveNotice(row))
  {
    const storeNotice = notifier.send.bind(notifier)
    notifier.send = async (userId, kind, data, link) => {
      const row = await storeNotice(userId, kind, data, link)
      if (row) {
        live.publish(userId, { type: 'notification', notification: liveNotice(row) })
        push.toUser(userId, row).catch((err) => app.log.warn({ err }, 'web push failed'))
        warm(row)
      }
      return row
    }
    const storeAnnounce = notifier.announce.bind(notifier)
    notifier.announce = async (args) => {
      const row = await storeAnnounce(args)
      if (row) {
        live.broadcast({ type: 'notification', notification: liveNotice(row) })
        push.toAll(row).catch((err) => app.log.warn({ err }, 'web push failed'))
        warm(row)
      }
      return row
    }
    payReview.onChange((row) =>
      live.publish(row.userId, {
        type: 'payment',
        payment: { id: row.id, status: row.status, coins: row.coins, reason: row.reason ?? null, ...(row.ordered ? { ordered: row.ordered, paid: row.paid, amount: row.amount } : {}) },
      }),
    )
  }
  const analytics = createAnalytics({ db, config })
  // Originality suite: plagiarism / AI estimate / Humanizer runs in a background queue
  // every Claude API call is priced and saved (ai_usage) for the admin panel's live Anthropic balance
  const aiMeter = createAiMeter({ db, log: app.log })
  // every new card payment's receipt is read by the AI and compared with the order; a fully matching
  // one is approved within the team's limits, then the receipt (with the reading) goes to the bot admins
  const payCheck = createPaymentCheck({ db, config, review: payReview, meter: aiMeter, log: app.log })
  if (qalamBot?.payments) payCheck.onDone((id) => qalamBot.payments.announce(id))
  const originality = createOriginalityService({ db, coins, config, log: app.log, aiMeter })
  originality.recover().catch((err) => app.log.warn({ err }, 'originality recover failed'))
  originality.purge().catch(() => {})
  const purgeTimer = setInterval(() => originality.purge().catch((err) => app.log.warn({ err }, 'originality purge failed')), 3_600_000)
  purgeTimer.unref()
  // designs and documents made before the creations log existed are counted too (admin panel)
  backfillCreations(db, app.log).catch((err) => app.log.warn({ err }, 'creations backfill failed'))
  // «Reyting»: points from AI works, creations and invited friends, cached per period
  const leaders = createLeaders({ db, coins, notifier, promos, log: app.log })
  // week / month prizes are paid by an hourly check (not in tests: they call settle themselves)
  const stopLeaders = config.isTest ? () => {} : leaders.start()
  // Instagram auto-replies (admin «Integratsiya»): reminders + token refresh run every minute (tests call tick)
  const instagram = createInstagram({ db, config, log: app.log })
  const stopInstagram = config.isTest ? () => {} : instagram.start()
  // A refused Anthropic key or credit that ran out stops every AI feature: the bot's admins hear at once, every 3 hours while
  // it lasts, and when it works again (lib/aiKeyWatch.js). The key is checked now, too.
  if (!config.isTest) {
    const { botUsers, adminSettings } = schema
    aiKeyWatch
      .init({
        notify: async (text) => {
          app.log.error({ problem: aiKeyWatch.problem, alarm: false }, 'Anthropic AI state changed (key refused, credit out, or working again): telling the bot admins')
          if (!botApi) return
          const rows = await db.select({ id: botUsers.telegramId }).from(botUsers).where(and(eq(botUsers.isAdmin, true), sql`${botUsers.blockedAt} IS NULL`))
          const ids = [...new Set([...(config.bot?.adminIds ?? []), ...rows.map((r) => String(r.id))])]
          for (const id of ids) await botApi.sendMessage(id, text).catch((err) => app.log.warn({ err }, 'AI key alarm: Telegram failed'))
        },
        store: {
          load: async () => (await db.select().from(adminSettings).where(eq(adminSettings.key, 'aiKey')).limit(1))[0]?.value ?? null,
          save: (value) =>
            db.insert(adminSettings).values({ key: 'aiKey', value, updatedAt: new Date() }).onConflictDoUpdate({ target: adminSettings.key, set: { value, updatedAt: new Date() } }),
        },
      })
      .then(() => (config.ai ? aiKeyWatch.check(config.ai.key) : null))
      .then((r) => {
        if (r === 'refused') app.log.error({ alarm: false }, 'ANTHROPIC_API_KEY is refused by Anthropic: every AI feature fails until it is replaced')
        else if (r === 'ok') app.log.info('ANTHROPIC_API_KEY accepted')
      })
      .catch((err) => app.log.warn({ err }, 'AI key watch failed to start'))
  }
  // Any error anywhere (server log errors, crashes, errors in users' browsers) → the bot's admins at once,
  // the same error once an hour with a repeat count (lib/errorAlarm.js)
  if (!config.isTest && botApi) {
    const { botUsers } = schema
    errorAlarm.notify = async (text) => {
      const rows = await db.select({ id: botUsers.telegramId }).from(botUsers).where(and(eq(botUsers.isAdmin, true), sql`${botUsers.blockedAt} IS NULL`))
      const ids = [...new Set([...(config.bot?.adminIds ?? []), ...rows.map((r) => String(r.id))])]
      for (const id of ids) await botApi.sendMessage(id, text).catch((err) => app.log.warn({ err }, 'error alarm: Telegram failed'))
    }
    const alarmTimer = setInterval(() => errorAlarm.tick(), 5 * 60_000)
    alarmTimer.unref()
  }
  app.decorate('ctx', { errorAlarm, config, db, storage, tokens, pool, files, jobs, auth, coins, promos, promoCodes, payReview, payCheck, originality, notifier, google, bot, telegram, botApi, qalamBot, backupBotApi, backupBot, live, push, driver, analytics, aiMeter, leaders, instagram })

  /* ── auth decorators ── */
  const loadUser = async (req) => {
    const header = req.headers.authorization
    if (!header?.startsWith('Bearer ')) return null
    const payload = await tokens.verifyAccess(header.slice(7))
    if (!payload?.sub) return null
    const [user] = await db.select().from(schema.users).where(eq(schema.users.id, payload.sub)).limit(1)
    if (user && Date.now() - user.lastSeenAt.getTime() > SEEN_EVERY_MS) {
      db.update(schema.users).set({ lastSeenAt: new Date() }).where(eq(schema.users.id, user.id)).catch(() => {})
    }
    return user ?? null
  }
  app.decorateRequest('user', null)
  app.decorate('authenticate', async (req) => {
    req.user = await loadUser(req)
    if (!req.user) throw unauthorized('Sessiya tugagan — qaytadan kiring')
    if (req.user.blockedAt) throw blockedError(req.user)
    // with guests off, a guest account left from before can't use the app any more
    if (req.user.isGuest && !config.auth.allowGuests) throw new AppError(401, 'SIGN_IN_REQUIRED', 'Avval röyxatdan öting yoki hisobingizga kiring')
  })
  app.decorate('optionalAuth', async (req) => {
    req.user = await loadUser(req)
  })

  /* ── plugins ── */
  app.setErrorHandler(errorHandler)
  app.setNotFoundHandler((req, reply) => reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Bunday manzil yöq' } }))
  await app.register(helmet, {
    contentSecurityPolicy: false, // JSON API; file responses set their own CSP
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // thumbnails are shown on the web app's origin
  })
  await app.register(cors, {
    origin: (origin, cb) => cb(null, !origin || config.corsOrigins.includes(origin) || config.corsOrigins.includes('*')),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    exposedHeaders: ['Content-Disposition'],
    maxAge: 600,
  })
  await app.register(cookie)
  // Rate limits count per account, not per IP: Uzbek mobile operators put many subscribers behind one
  // address (CGNAT), so an IP-wide limit refused whole crowds of strangers at once. A request with a
  // valid access token counts for its account; anonymous requests (sign-in, the landing) per IP, with
  // more room, since that IP is shared.
  const rateKey = async (req) => {
    const header = req.headers.authorization
    if (header?.startsWith('Bearer ')) {
      const payload = await tokens.verifyAccess(header.slice(7))
      if (payload?.sub) return `u:${payload.sub}`
    }
    return `ip:${req.ip}`
  }
  await app.register(rateLimit, {
    global: true,
    max: (req, key) => (key.startsWith('u:') ? 300 : 600),
    timeWindow: '1 minute',
    keyGenerator: rateKey,
    allowList: config.isTest ? () => true : undefined,
  })
  await app.register(multipart, { limits: { fieldSize: 1024, fields: 10, headerPairs: 200 } })
  await app.register(swagger, {
    openapi: {
      info: { title: 'QalamAI API', version: '1.0.0', description: 'Fayl studiyasi, hujjatlar, dizaynlar va hisoblar. Barça xabarlar özbek tilida.' },
      components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
      security: [{ bearer: [] }],
    },
  })
  await app.register(swaggerUi, { routePrefix: '/docs' })

  /* ── routes ── */
  app.get('/health', { schema: { hide: true } }, async () => ({ ok: true, db: driver, workers: pool.size, queued: pool.pending }))
  await app.register(
    async (api) => {
      api.get('/plans', { schema: { tags: ['plans'], summary: 'Çegaralar va QalamCoin narxlari' } }, async () => ({ limits: PLAN_LIMITS, coins: { costs: COIN_COSTS, packs: COIN_PACKS, signupBonus: SIGNUP_BONUS } }))
      await api.register(authRoutes, { prefix: '/auth' })
      await api.register(userRoutes, { prefix: '/me' })
      await api.register(avatarRoutes, { prefix: '/avatars' })
      await api.register(coinRoutes, { prefix: '/coins' })
      await api.register(promoRoutes, { prefix: '/promos' })
      await api.register(leaderRoutes, { prefix: '/leaders' })
      await api.register(promoCodeRoutes, { prefix: '/promocodes' })
      await api.register(paymentRoutes, { prefix: '/payments' })
      await api.register(donationRoutes, { prefix: '/donations' })
      await api.register(fileRoutes, { prefix: '/files' })
      await api.register(toolRoutes, { prefix: '/tools' })
      await api.register(localRunRoutes, { prefix: '/tools' })
      await api.register(jobRoutes, { prefix: '/jobs' })
      await api.register(documentRoutes, { prefix: '/documents' })
      await api.register(designRoutes, { prefix: '/designs' })
      await api.register(sharedDesignRoutes, { prefix: '/shared' })
      await api.register(bioApiRoutes, { prefix: '/bio' })
      await api.register(trackRoutes)
      await api.register(uiErrorRoutes)
      await api.register(adminRoutes, { prefix: '/admin' })
      await api.register(supportRoutes, { prefix: '/support' })
      await api.register(notificationRoutes, { prefix: '/notifications' })
      await api.register(pushRoutes, { prefix: '/push' })
      await api.register(photoRoutes, { prefix: '/photos' })
      await api.register(aiPicRoutes, { prefix: '/ai/pic' })
      await api.register(aiRoutes, { prefix: '/ai' })
      await api.register(originalityRoutes, { prefix: '/originality' })
      await api.register(quizRoutes, { prefix: '/quizzes' })
      await api.register(voiceRoutes, { prefix: '/voice' })
      await api.register(siteRoutes, { prefix: '/site' })
      await api.register(inviteApiRoutes, { prefix: '/invites' })
      await api.register(invitePublicApiRoutes, { prefix: '/i' })
      await api.register(instagramPublicRoutes, { prefix: '/ig' })
    },
    { prefix: '/api/v1' },
  )
  await app.register(bioPublicRoutes, { prefix: '/b' })
  await app.register(sitePageRoutes, { prefix: '/yangiliklar' }) // news pages for crawlers and link previews
  // /google….html for Search Console; any other single-segment address is an invitation (qalamai.uz/<slug>)
  await app.register(verificationRoutes, { fallback: createInvitePage(app) })

  // open event streams would keep a shutdown waiting
  app.addHook('preClose', async () => live.closeAll())
  app.addHook('onClose', async () => {
    clearInterval(purgeTimer)
    stopLeaders()
    stopInstagram()
    originality.close()
    app.ctx.bot?.stopPolling()
    app.ctx.botApi?.stopPolling()
    app.ctx.backupBotApi?.stopPolling()
    await pool.destroy()
    await closeDb()
  })
  return app
}
