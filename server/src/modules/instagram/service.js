// Instagram auto-replies — our own accounts only (admin «Integratsiya»).
//
// Someone comments a keyword under a post (or writes it in Direct, or shares a post to us) →
//   1. a private reply in Direct: the greeting with a button (Instagram allows one per comment, within 7 days),
//      and, if switched on, a public answer under the comment («Directga yuborildi 😊»);
//   2. the button tap opens a 24-hour window: with «Obunani tekşiriş» on, someone not following yet gets
//      the «obuna böling» text and a «✅ Tugallandi» button that checks again;
//   3. the last message carries the link button. The link goes through /api/v1/ig/go/<run> so we see the
//      click; not opened after N minutes → one reminder (still inside the 24 hours).
//
// The account is connected with Instagram Login (OAuth): the username and password are typed on
// instagram.com, never here. We keep only the access token, encrypted; it is refreshed before its 60 days end.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { and, asc, desc, eq, gt, inArray, isNull, lte, sql } from 'drizzle-orm'
import { schema } from '../../db/index.js'
import { sign, verifySignature, randomToken } from '../../lib/crypto.js'
import { ID_PREFIX, newId } from '../../lib/ids.js'
import { igMatches, igRuleDefaults } from '../../../../shared/instagram.js'
import { createGraph } from './graph.js'

const { igAccounts, igRules, igRuns, adminSettings } = schema

const SETTINGS_KEY = 'instagram'
const STATE_TTL_MS = 15 * 60_000
const WINDOW_MS = 24 * 3600_000
const REPEAT_GUARD_MS = 10 * 60_000
const REFRESH_BEFORE_MS = 20 * 86400_000
const EVENTS_KEPT = 50
const SHARE_TYPES = new Set(['share', 'ig_reel', 'reel', 'ig_post', 'post', 'story_mention'])

export function createInstagram({ db, config, log, fetchImpl }) {
  const graph = createGraph(config.instagram, fetchImpl)
  const key = createHash('sha256').update(`qalam-ig:${config.auth.jwtSecret}`).digest()
  const redirectUri = `${config.appUrl}/api/v1/ig/oauth/callback`
  const webhookUrl = `${config.appUrl}/api/v1/ig/webhook`

  /* ── secrets at rest ── */
  const seal = (plain) => {
    const iv = randomBytes(12)
    const c = createCipheriv('aes-256-gcm', key, iv)
    const data = Buffer.concat([c.update(String(plain), 'utf8'), c.final()])
    return `v1.${iv.toString('base64url')}.${c.getAuthTag().toString('base64url')}.${data.toString('base64url')}`
  }
  const open = (sealed) => {
    if (!sealed) return null
    try {
      const [v, iv, tag, data] = sealed.split('.')
      if (v !== 'v1') return null
      const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'))
      d.setAuthTag(Buffer.from(tag, 'base64url'))
      return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8')
    } catch {
      return null // JWT_SECRET changed → connect again
    }
  }

  /* ── what happened lately (shown in the panel; helps while setting the Meta app up) ── */
  const events = []
  const note = (kind, text, extra = {}) => {
    events.unshift({ at: new Date().toISOString(), kind, text, ...extra })
    events.length = Math.min(events.length, EVENTS_KEPT)
  }

  /* ── app settings (Meta app id / secret, webhook verify token) ── */
  async function readApp() {
    const [row] = await db.select().from(adminSettings).where(eq(adminSettings.key, SETTINGS_KEY)).limit(1)
    const v = row?.value ?? {}
    return { appId: v.appId ?? '', appSecret: open(v.appSecretEnc), verifyToken: v.verifyToken ?? '' }
  }
  async function saveApp({ appId, appSecret }) {
    const [row] = await db.select().from(adminSettings).where(eq(adminSettings.key, SETTINGS_KEY)).limit(1)
    const v = { ...(row?.value ?? {}) }
    if (appId !== undefined) v.appId = appId.trim()
    if (appSecret) v.appSecretEnc = seal(appSecret.trim())
    if (!v.verifyToken) v.verifyToken = randomToken(18)
    await db
      .insert(adminSettings)
      .values({ key: SETTINGS_KEY, value: v, updatedAt: new Date() })
      .onConflictDoUpdate({ target: adminSettings.key, set: { value: v, updatedAt: new Date() } })
    return publicApp()
  }
  async function publicApp() {
    const a = await readApp()
    return { appId: a.appId, hasSecret: Boolean(a.appSecret), verifyToken: a.verifyToken, redirectUri, webhookUrl }
  }

  /* ── connecting an account ── */
  async function connectUrl() {
    const app = await readApp()
    if (!app.appId || !app.appSecret) return null
    const body = `${Date.now()}.${randomToken(9)}`
    return graph.authorizeUrl({ appId: app.appId, redirectUri, state: `${body}.${sign(config.auth.jwtSecret, `ig:${body}`)}` })
  }
  const stateOk = (state) => {
    const [t, n, s] = String(state ?? '').split('.')
    return Boolean(t && n && s) && Date.now() - Number(t) < STATE_TTL_MS && verifySignature(config.auth.jwtSecret, `ig:${t}.${n}`, s)
  }

  async function finishOAuth({ code, state }) {
    if (!stateOk(state)) throw new Error('Havola eskirgan — admin paneldan qaytadan ulang')
    const app = await readApp()
    if (!app.appId || !app.appSecret) throw new Error('Avval App ID va App Secret kiriting')
    const { token, expiresIn } = await graph.exchangeCode({ appId: app.appId, appSecret: app.appSecret, redirectUri, code: String(code).replace(/#_$/, '') })
    const me = await graph.me(token)
    const id = String(me.user_id ?? me.id)
    let subscribed = false
    try {
      await graph.subscribe(token)
      subscribed = true
    } catch (err) {
      note('error', `Webhook obunasi yoqilmadi: ${err.message}`)
    }
    const row = {
      id,
      username: me.username,
      name: me.name ?? null,
      pictureUrl: me.profile_picture_url ?? null,
      accountType: me.account_type ?? null,
      tokenEnc: seal(token),
      tokenExpiresAt: new Date(Date.now() + expiresIn * 1000),
      subscribed,
      refreshedAt: new Date(),
    }
    await db.insert(igAccounts).values(row).onConflictDoUpdate({ target: igAccounts.id, set: { ...row, id: undefined } })
    note('info', `@${me.username} ulandi`)
    log.info({ ig: me.username }, 'instagram: account connected')
    return row
  }

  const accountOut = (a) => ({
    id: a.id,
    username: a.username,
    name: a.name,
    pictureUrl: a.pictureUrl,
    accountType: a.accountType,
    subscribed: a.subscribed,
    tokenOk: Boolean(open(a.tokenEnc)),
    tokenExpiresAt: a.tokenExpiresAt,
    connectedAt: a.connectedAt,
    lastEventAt: a.lastEventAt,
  })
  const listAccounts = async () => (await db.select().from(igAccounts).orderBy(asc(igAccounts.connectedAt))).map(accountOut)
  const getAccount = async (id) => (await db.select().from(igAccounts).where(eq(igAccounts.id, id)).limit(1))[0] ?? null
  const tokenOf = (acc) => {
    const t = open(acc.tokenEnc)
    if (!t) throw new Error(`@${acc.username}: kalit öqilmadi — akkauntni qaytadan ulang`)
    return t
  }
  async function resubscribe(id) {
    const acc = await getAccount(id)
    if (!acc) return null
    await graph.subscribe(tokenOf(acc))
    await db.update(igAccounts).set({ subscribed: true }).where(eq(igAccounts.id, id))
    return accountOut({ ...acc, subscribed: true })
  }
  const removeAccount = (id) => db.delete(igAccounts).where(eq(igAccounts.id, id)).returning({ id: igAccounts.id })
  async function listMedia(id) {
    const acc = await getAccount(id)
    if (!acc) return null
    const r = await graph.media(tokenOf(acc), 40)
    return (r.data ?? []).map((m) => ({
      id: m.id,
      caption: (m.caption ?? '').slice(0, 140),
      type: m.media_product_type === 'REELS' ? 'reel' : (m.media_type ?? '').toLowerCase(),
      thumb: m.thumbnail_url ?? (m.media_type === 'VIDEO' ? null : m.media_url) ?? null,
      permalink: m.permalink ?? null,
      at: m.timestamp ?? null,
    }))
  }

  /* ── rules ── */
  async function listRules() {
    const rules = await db.select().from(igRules).orderBy(asc(igRules.createdAt))
    if (!rules.length) return []
    const stats = await db
      .select({
        ruleId: igRuns.ruleId,
        total: sql`count(*)`.mapWith(Number),
        opened: sql`count(${igRuns.openedAt})`.mapWith(Number),
        sent: sql`count(${igRuns.sentAt})`.mapWith(Number),
        clicked: sql`count(${igRuns.clickedAt})`.mapWith(Number),
        failed: sql`count(*) filter (where ${igRuns.stage} = 'failed')`.mapWith(Number),
      })
      .from(igRuns)
      .groupBy(igRuns.ruleId)
    const by = new Map(stats.map(({ ruleId, ...s }) => [ruleId, s]))
    return rules.map((r) => ({ ...r, stats: by.get(r.id) ?? { total: 0, opened: 0, sent: 0, clicked: 0, failed: 0 } }))
  }
  async function createRule(body) {
    const acc = await getAccount(body.accountId)
    if (!acc) return null
    const row = { ...igRuleDefaults(acc.username), ...body, id: newId(ID_PREFIX.igRule), createdAt: new Date(), updatedAt: new Date() }
    const [saved] = await db.insert(igRules).values(row).returning()
    return saved
  }
  async function updateRule(id, patch) {
    if (patch.accountId && !(await getAccount(patch.accountId))) return null
    const [saved] = await db.update(igRules).set({ ...patch, updatedAt: new Date() }).where(eq(igRules.id, id)).returning()
    return saved ?? null
  }
  const deleteRule = async (id) => (await db.delete(igRules).where(eq(igRules.id, id)).returning({ id: igRules.id })).length > 0
  async function recentRuns(limit = 40) {
    return db
      .select({ run: igRuns, rule: igRules.name })
      .from(igRuns)
      .leftJoin(igRules, eq(igRules.id, igRuns.ruleId))
      .orderBy(desc(igRuns.createdAt))
      .limit(limit)
      .then((rows) => rows.map(({ run, rule }) => ({ ...run, ruleName: rule })))
  }

  /* ── messages ── */
  const trackUrl = (runId) => `${config.appUrl}/api/v1/ig/go/${runId}`
  const buttons = (text, btns) => ({ attachment: { type: 'template', payload: { template_type: 'button', text, buttons: btns } } })

  /** Text + one postback button; when a template is refused, a quick reply carries the same payload. */
  async function sendTap(token, recipient, { text, button }, payload) {
    try {
      return await graph.send(token, recipient, buttons(text, [{ type: 'postback', title: button, payload }]))
    } catch (err) {
      log.warn({ err: err.message }, 'instagram: button template refused, sending a quick reply')
      return graph.send(token, recipient, { text, quick_replies: [{ content_type: 'text', title: button, payload }] })
    }
  }
  async function sendLink(token, recipient, { text, button }, url) {
    try {
      return await graph.send(token, recipient, buttons(text, [{ type: 'web_url', title: button, url }]))
    } catch (err) {
      log.warn({ err: err.message }, 'instagram: link template refused, sending plain text')
      return graph.send(token, recipient, { text: `${text}\n${url}` })
    }
  }

  const mediaOk = (rule, mediaId) => rule.mediaScope !== 'selected' || (mediaId && (rule.mediaIds ?? []).includes(mediaId))
  const activeRules = (accountId) =>
    db.select().from(igRules).where(and(eq(igRules.accountId, accountId), eq(igRules.active, true))).orderBy(asc(igRules.createdAt))

  async function repeated(rule, igUserId) {
    const [r] = await db
      .select({ id: igRuns.id })
      .from(igRuns)
      .where(and(eq(igRuns.ruleId, rule.id), eq(igRuns.igUserId, igUserId), gt(igRuns.createdAt, new Date(Date.now() - REPEAT_GUARD_MS))))
      .limit(1)
    return Boolean(r)
  }

  async function startRun(acc, rule, { igUserId, username, source, commentId = null, mediaId = null, text = null }) {
    const id = newId(ID_PREFIX.igRun)
    const inserted = await db
      .insert(igRuns)
      .values({ id, ruleId: rule.id, accountId: acc.id, igUserId, username, source, commentId, mediaId, text: text?.slice(0, 500) ?? null, stage: 'greeted', lastUserAt: source === 'comment' ? null : new Date() })
      .onConflictDoNothing()
      .returning({ id: igRuns.id })
    if (!inserted.length) return null // Meta sent the same comment again
    const token = tokenOf(acc)
    const recipient = commentId ? { comment_id: commentId } : { id: igUserId }
    try {
      await sendTap(token, recipient, rule.steps.greeting, `qa:${id}`)
      note(source, `${username ? `@${username}` : igUserId}: «${(text ?? '').slice(0, 60)}» → ${rule.name}`)
    } catch (err) {
      await db.update(igRuns).set({ stage: 'failed', error: err.message.slice(0, 300) }).where(eq(igRuns.id, id))
      note('error', `Xabar ketmadi (${username ? `@${username}` : igUserId}): ${err.message}`)
      return id
    }
    if (commentId && rule.commentReplies?.enabled) {
      const texts = (rule.commentReplies.texts ?? []).map((t) => t.trim()).filter(Boolean)
      if (texts.length) {
        graph.replyComment(token, commentId, texts[Math.floor(Math.random() * texts.length)]).catch((err) => note('error', `Izohga javob yozilmadi: ${err.message}`))
      }
    }
    return id
  }

  async function sendFinal(acc, rule, run) {
    const token = tokenOf(acc)
    const to = { id: run.igUserId }
    const fin = rule.steps.final
    if (fin.image) {
      await graph.send(token, to, { attachment: { type: 'image', payload: { url: fin.image } } }).catch((err) => note('error', `Rasm ketmadi: ${err.message}`))
    }
    await sendLink(token, to, fin, trackUrl(run.id))
    await db.update(igRuns).set({ stage: 'sent', sentAt: run.sentAt ?? new Date(), error: null }).where(eq(igRuns.id, run.id))
  }

  /** A button tap (or any message while a run is open): check the follow, then the link. */
  async function advance(acc, run) {
    const [rule] = await db.select().from(igRules).where(eq(igRules.id, run.ruleId)).limit(1)
    if (!rule) return
    const now = new Date()
    await db.update(igRuns).set({ openedAt: run.openedAt ?? now, lastUserAt: now }).where(eq(igRuns.id, run.id))
    try {
      if (rule.followCheck && run.stage !== 'sent') {
        let follows = true
        try {
          const p = await graph.profile(tokenOf(acc), run.igUserId)
          follows = p.is_user_follow_business !== false
          if (p.username && !run.username) await db.update(igRuns).set({ username: p.username }).where(eq(igRuns.id, run.id))
        } catch (err) {
          note('error', `Obunani tekşirib bölmadi, havola yuborildi: ${err.message}`)
        }
        if (!follows) {
          await sendTap(tokenOf(acc), { id: run.igUserId }, rule.steps.notFollowing, `qa:${run.id}`)
          await db.update(igRuns).set({ stage: 'waiting' }).where(eq(igRuns.id, run.id))
          note('info', `${run.username ? `@${run.username}` : run.igUserId} hali obuna emas`)
          return
        }
      }
      await sendFinal(acc, rule, run)
      note('info', `${run.username ? `@${run.username}` : run.igUserId}: havola yuborildi`)
    } catch (err) {
      await db.update(igRuns).set({ error: err.message.slice(0, 300) }).where(eq(igRuns.id, run.id))
      note('error', `Xabar ketmadi: ${err.message}`)
    }
  }

  async function onComment(acc, v) {
    const from = v?.from?.id
    if (!v?.id || !from || from === acc.id) return
    const rules = (await activeRules(acc.id)).filter((r) => r.triggers?.comment)
    const rule = rules.find((r) => mediaOk(r, v.media?.id) && igMatches(v.text, r))
    if (!rule) return note('skip', `@${v.from.username ?? from}: «${String(v.text ?? '').slice(0, 60)}» — mos çat-bot yöq`)
    if (await repeated(rule, from)) return note('skip', `@${v.from.username ?? from}: 10 daqiqa içida qayta yozdi — ötkazildi`)
    await startRun(acc, rule, { igUserId: from, username: v.from.username ?? null, source: 'comment', commentId: v.id, mediaId: v.media?.id ?? null, text: v.text })
  }

  async function onMessaging(acc, m) {
    const sender = m?.sender?.id
    if (!sender || sender === acc.id || m.message?.is_echo || m.read || m.reaction) return
    const payload = m.postback?.payload ?? m.message?.quick_reply?.payload
    if (typeof payload === 'string' && payload.startsWith('qa:')) {
      const [run] = await db.select().from(igRuns).where(and(eq(igRuns.id, payload.slice(3)), eq(igRuns.accountId, acc.id))).limit(1)
      if (run) await advance(acc, run)
      return
    }
    const msg = m.message
    if (!msg) return
    const rules = await activeRules(acc.id)
    const shared = (msg.attachments ?? []).find((a) => SHARE_TYPES.has(a?.type))
    let rule = null
    let source = 'dm'
    if (shared) {
      rule = rules.find((r) => r.triggers?.share)
      source = 'share'
    } else if (msg.text) {
      rule = rules.find((r) => r.triggers?.dm && igMatches(msg.text, r))
    }
    if (rule && !(await repeated(rule, sender))) {
      await startRun(acc, rule, { igUserId: sender, source, text: msg.text ?? '[ulaşilgan post]' })
      return
    }
    // an answer while someone is between steps (e.g. «obuna böldim») counts as the button
    const [open] = await db
      .select()
      .from(igRuns)
      .where(and(eq(igRuns.accountId, acc.id), eq(igRuns.igUserId, sender), inArray(igRuns.stage, ['greeted', 'waiting']), gt(igRuns.createdAt, new Date(Date.now() - WINDOW_MS))))
      .orderBy(desc(igRuns.createdAt))
      .limit(1)
    if (open) await advance(acc, open)
    else await db.update(igRuns).set({ lastUserAt: new Date() }).where(and(eq(igRuns.accountId, acc.id), eq(igRuns.igUserId, sender), gt(igRuns.createdAt, new Date(Date.now() - 7 * WINDOW_MS))))
  }

  /* ── webhooks ── */
  async function verifyHook(query) {
    const app = await readApp()
    return query['hub.mode'] === 'subscribe' && app.verifyToken && query['hub.verify_token'] === app.verifyToken ? String(query['hub.challenge'] ?? '') : null
  }
  async function signatureOk(raw, header) {
    const app = await readApp()
    if (!app.appSecret || typeof header !== 'string' || !header.startsWith('sha256=')) return false
    const expected = Buffer.from(createHmac('sha256', app.appSecret).update(raw).digest('hex'))
    const given = Buffer.from(header.slice(7))
    return expected.length === given.length && timingSafeEqual(expected, given)
  }

  async function handleWebhook(body) {
    if (body?.object !== 'instagram') return
    for (const entry of body.entry ?? []) {
      const acc = await getAccount(String(entry.id))
      if (!acc) {
        note('skip', `Ulanmagan akkaunt uçun hodisa (${entry.id})`)
        continue
      }
      db.update(igAccounts).set({ lastEventAt: new Date() }).where(eq(igAccounts.id, acc.id)).catch(() => {})
      for (const ch of entry.changes ?? []) {
        try {
          if (ch.field === 'comments' || ch.field === 'live_comments') await onComment(acc, ch.value)
          else if (ch.field === 'messages' || ch.field === 'messaging_postbacks') await onMessaging(acc, ch.value)
        } catch (err) {
          log.warn({ err }, 'instagram: change failed')
          note('error', err.message)
        }
      }
      for (const m of entry.messaging ?? []) {
        try {
          await onMessaging(acc, m)
        } catch (err) {
          log.warn({ err }, 'instagram: message failed')
          note('error', err.message)
        }
      }
    }
  }

  /* ── link clicks ── */
  async function click(runId) {
    const [row] = await db.select({ run: igRuns, rule: igRules }).from(igRuns).innerJoin(igRules, eq(igRules.id, igRuns.ruleId)).where(eq(igRuns.id, runId)).limit(1)
    if (!row) return null
    if (!row.run.clickedAt) await db.update(igRuns).set({ clickedAt: new Date() }).where(eq(igRuns.id, runId))
    return row.rule.steps?.final?.url ?? null
  }

  /* ── every minute: reminders; every hour: tokens ── */
  let lastRefresh = 0
  async function tick(now = Date.now()) {
    const due = await db
      .select({ run: igRuns, rule: igRules })
      .from(igRuns)
      .innerJoin(igRules, eq(igRules.id, igRuns.ruleId))
      .where(and(eq(igRuns.stage, 'sent'), isNull(igRuns.clickedAt), isNull(igRuns.remindedAt), gt(igRuns.lastUserAt, new Date(now - WINDOW_MS + 5 * 60_000)), lte(igRuns.sentAt, new Date(now - 60_000))))
      .limit(200)
    for (const { run, rule } of due) {
      const r = rule.reminder
      if (!r?.enabled || !r.text?.trim()) continue
      if (run.sentAt.getTime() + (r.minutes ?? 10) * 60_000 > now) continue
      const acc = await getAccount(run.accountId)
      if (!acc) continue
      await db.update(igRuns).set({ remindedAt: new Date(now) }).where(eq(igRuns.id, run.id))
      try {
        await sendLink(tokenOf(acc), { id: run.igUserId }, { text: r.text, button: rule.steps.final.button }, trackUrl(run.id))
      } catch (err) {
        note('error', `Eslatma ketmadi: ${err.message}`)
      }
    }
    if (now - lastRefresh > 3600_000) {
      lastRefresh = now
      const accs = await db.select().from(igAccounts)
      for (const acc of accs) {
        if (!acc.tokenExpiresAt || acc.tokenExpiresAt.getTime() - now > REFRESH_BEFORE_MS) continue
        try {
          const { token, expiresIn } = await graph.refresh(tokenOf(acc))
          await db.update(igAccounts).set({ tokenEnc: seal(token), tokenExpiresAt: new Date(now + expiresIn * 1000), refreshedAt: new Date(now) }).where(eq(igAccounts.id, acc.id))
        } catch (err) {
          note('error', `@${acc.username}: kalit yangilanmadi — ${err.message}`)
        }
      }
    }
  }
  function start() {
    const id = setInterval(() => tick().catch((err) => log.warn({ err }, 'instagram tick failed')), 60_000)
    id.unref()
    return () => clearInterval(id)
  }

  return {
    graph,
    redirectUri,
    events: () => events,
    publicApp,
    saveApp,
    connectUrl,
    finishOAuth,
    listAccounts,
    resubscribe,
    removeAccount,
    listMedia,
    listRules,
    createRule,
    updateRule,
    deleteRule,
    recentRuns,
    verifyHook,
    signatureOk,
    handleWebhook,
    click,
    tick,
    start,
  }
}
