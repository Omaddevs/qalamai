// Entry point: start the API, recover interrupted jobs, run periodic cleanup,
// and shut down gracefully on SIGINT / SIGTERM.
import { and, eq, lt, or, isNotNull, notExists, sql } from 'drizzle-orm'
import { config } from './config.js'
import { buildApp } from './app.js'
import { schema } from './db/index.js'

const app = await buildApp(config)
let fridayTimer = null
const { db, files, jobs } = app.ctx

async function sweep() {
  try {
    const removedFiles = await files.sweepExpired()
    const removedJobs = await jobs.sweepOld()
    await db.delete(schema.sessions).where(or(lt(schema.sessions.expiresAt, new Date()), and(isNotNull(schema.sessions.revokedAt), lt(schema.sessions.revokedAt, new Date(Date.now() - 7 * 86400_000)))))
    const staleGuests = await db
      .delete(schema.users)
      .where(
        and(
          eq(schema.users.isGuest, true),
          lt(schema.users.lastSeenAt, new Date(Date.now() - config.files.guestTtlDays * 86400_000)),
          // a guest's published Link-in-Bio page keeps the account alive
          notExists(db.select({ one: sql`1` }).from(schema.bioPages).where(eq(schema.bioPages.userId, schema.users.id))),
        ),
      )
      .returning({ id: schema.users.id })
    for (const g of staleGuests) await files.removeAllFor(g.id)
    await db.delete(schema.telegramLogins).where(lt(schema.telegramLogins.expiresAt, new Date(Date.now() - 86400_000)))
    if (removedFiles || removedJobs || staleGuests.length) app.log.info({ removedFiles, removedJobs, staleGuests: staleGuests.length }, 'cleanup')
  } catch (err) {
    app.log.error({ err }, 'cleanup failed')
  }
}

try {
  await app.listen({ host: config.host, port: config.port })
  const resumed = await jobs.recover()
  if (resumed) app.log.info(`resumed ${resumed} queued job(s)`)
  app.log.info(`API docs: http://localhost:${config.port}/docs`)
  const { bot, telegram } = app.ctx
  if (bot && config.telegram.polling) bot.startPolling((u) => telegram.handleUpdate(u))
  const { botApi, qalamBot } = app.ctx
  if (botApi && config.bot.polling) {
    botApi.startPolling((u) => qalamBot.handleUpdate(u), { allowedUpdates: ['message', 'callback_query', 'my_chat_member'] })
    qalamBot.setup().catch((err) => app.log.warn({ err }, 'bot: setup failed'))
    // Juma sovğasi reminders: checked every minute, sent once per Friday
    fridayTimer = setInterval(() => qalamBot.fridayTick(), 60_000)
    fridayTimer.unref()
  }
  const { backupBotApi, backupBot } = app.ctx
  if (backupBotApi && config.backupBot.polling) {
    backupBotApi.startPolling((u) => backupBot.handleUpdate(u), { allowedUpdates: ['message', 'callback_query', 'my_chat_member'] })
    backupBot.setup().catch((err) => app.log.warn({ err }, 'backup bot: setup failed'))
  }
} catch (err) {
  app.log.error(err)
  // close the database first: exiting with an embedded PGlite still open can corrupt it
  await app.close().catch(() => {})
  process.exit(1)
}

await sweep()
const timer = setInterval(sweep, 10 * 60_000)
timer.unref()

let closing = false
async function shutdown(code) {
  if (closing) return
  closing = true
  clearInterval(timer)
  if (fridayTimer) clearInterval(fridayTimer)
  const force = setTimeout(() => process.exit(1), 15_000)
  force.unref()
  await app.close().catch((err) => app.log.error({ err }, 'shutdown failed'))
  process.exit(code)
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    app.log.info(`${signal} — shutting down`)
    shutdown(0)
  })
}
// A crash must still close the database: an embedded PGlite left open is unusable afterwards.
for (const event of ['uncaughtException', 'unhandledRejection']) {
  process.on(event, async (err) => {
    app.log.fatal({ err }, event)
    // the bot's admins hear about the crash before the database (which finds them) closes
    await app.ctx.errorAlarm.flush(4000).catch(() => {})
    shutdown(1)
  })
}
