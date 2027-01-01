// The QalamAI bot for users (@qalamaii_bot).
//
//   /start            → QalamAI and QalamCoin in a few lines + language choice (uz / ru / en, «more» = every
//                       language of the site) → «📱 Send my number» → an ordinary QalamAI account (the same one
//                       the site signs into with Telegram), welcome coins, the main menu.
//   type buttons      → the topic → a button that opens the QalamAI Mini App with that type and topic; the
//                       app signs in by itself (POST /auth/telegram/webapp) and the AI writes it there.
//   Fayllar           → opens the app's file studio (PDF ⇄ Word, merge, compress …).
//   Rasm → PNG        → any image sent to the bot (photo or file) comes back as a PNG document.
//   Alifbo            → Uzbek text sent to the bot comes back in the other script; buttons switch script.
//   Balans / Aksiyalar / Döstlarni taklif qiliş / Til
//   Fridays           → everyone who has not taken the Juma sovğasi yet gets a reminder with a claim button.
//   Notices           → coins credited, a friend signed up through your link … (from the notifier).
//   /admin            → statistics and broadcasts (admin.js).
// Conversation state (waiting for a topic …) lives in memory: a restart only forgets a half-typed request.
import { and, eq, isNull, sql } from 'drizzle-orm'
import { writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { schema } from '../../db/index.js'
import { COIN_COSTS, SIGNUP_BONUS, docCost, docPages } from '../../../../shared/coins.js'
import { REF_CODE_RE, fridayWindow } from '../../../../shared/promos.js'
import { LANGS, isLang } from '../../../../shared/i18n.js'
import { QUIZ_CODE_RE } from '../../../../shared/quiz.js'
import { convert as convertScript, detectScript } from '../../../../shared/alifbo.js'
import sharp from 'sharp'
import { ensureAvatar } from '../../lib/avatars.js'
import { normalizePhone } from '../auth/service.js'
import { broadcast } from './broadcast.js'
import { createBotAdmin } from './admin.js'
import { createChannels } from './channels.js'
import { createPaymentAlerts } from './payments.js'
import { SCRIPT_BUTTONS, botType, buttonOf, dateIn, langFromTelegram, langKeyboard, mainKeyboard, plain, tx } from './texts.js'

const { botUsers, users, adminSettings, quizzes } = schema

const STATE_TTL_MS = 30 * 60_000
const SETTINGS_KEY = 'bot'
const TZ_MS = 5 * 3600_000
const rowsOf = (r) => r.rows ?? r
const MAX_IMAGE_BYTES = 20_000_000 // what the Bot API lets a bot download
const MAX_TEXT = 3800 // longer results go back as a .txt file
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])

/** Notice kinds the bot repeats in Telegram, and how. */
const NOTICE_TEXT = {
  'referral.reward': 'refReward',
  'referral.welcome': 'coinsIn',
  'coins.purchase': 'coinsIn',
  'coins.grant': 'coinsIn',
  'leaders.prize': 'coinsIn',
  'payment.rejected': 'payRejected',
  'support.reply': 'supportReply',
  'donation.reply': 'donationReply',
}

export function createQalamBot({ db, api, auth, promos, config, storage, log, payReview }) {
  const appUrl = config.appUrl
  const webApps = appUrl.startsWith('https://') // Telegram opens Mini Apps only over HTTPS
  const state = new Map()

  const setState = (id, s) => (s ? state.set(id, { ...s, at: Date.now() }) : state.delete(id))
  const getState = (id) => {
    const s = state.get(id)
    if (s && Date.now() - s.at > STATE_TTL_MS) {
      state.delete(id)
      return null
    }
    return s ?? null
  }

  /* ───────── helpers ───────── */

  const appLink = (lang, params = {}) => `${appUrl}/?${new URLSearchParams({ tgapp: '1', lang, ...params })}`
  const appButton = (text, lang, params) => (webApps ? { text, web_app: { url: appLink(lang, params) } } : { text, url: appLink(lang, params) })
  const send = (chatId, text, extra = {}) => api.sendMessage(chatId, text, { link_preview_options: { is_disabled: true }, ...extra })
  const answer = (q, text) => api.call('answerCallbackQuery', { callback_query_id: q.id, ...(text ? { text: text.replace(/<[^>]+>/g, '').slice(0, 190) } : {}) }).catch(() => {})
  const contactKeyboard = (lang) => ({ keyboard: [[{ text: plain(lang, 'sendPhone'), request_contact: true }]], resize_keyboard: true, one_time_keyboard: true })

  async function settings() {
    const [row] = await db.select().from(adminSettings).where(eq(adminSettings.key, SETTINGS_KEY)).limit(1)
    return row?.value ?? {}
  }
  async function saveSettings(patch) {
    const value = { ...(await settings()), ...patch }
    await db
      .insert(adminSettings)
      .values({ key: SETTINGS_KEY, value, updatedAt: new Date() })
      .onConflictDoUpdate({ target: adminSettings.key, set: { value, updatedAt: new Date() } })
    return value
  }

  /** The bot_users row of a Telegram user, made on first contact; also notes that they are reachable again. */
  async function upsert(from) {
    const firstName = [from.first_name, from.last_name].filter(Boolean).join(' ').slice(0, 80)
    const username = from.username?.slice(0, 64) ?? null
    const now = new Date()
    const [row] = await db
      .insert(botUsers)
      .values({ telegramId: String(from.id), firstName, username, lastSeenAt: now })
      .onConflictDoUpdate({ target: botUsers.telegramId, set: { firstName, username, lastSeenAt: now, blockedAt: null } })
      .returning()
    return row
  }

  async function accountOf(bu) {
    if (!bu?.userId) return null
    const [u] = await db.select().from(users).where(eq(users.id, bu.userId)).limit(1)
    return u ?? null
  }

  const langOf = (bu, from) => (bu?.lang && isLang(bu.lang) ? bu.lang : langFromTelegram(from?.language_code))

  /** «Ilova» beside the message field opens the Mini App in the user's language. */
  async function setMenuButton(chatId, lang) {
    if (!webApps) return
    await api
      .call('setChatMenuButton', { chat_id: chatId, menu_button: { type: 'web_app', text: plain(lang, 'appBtn'), web_app: { url: appLink(lang) } } })
      .catch((err) => log?.warn({ err }, 'bot: menu button not set'))
  }

  /** The Telegram profile picture becomes the new account's avatar; else the next drawn one. Best effort. */
  async function giveAvatar(user, telegramId) {
    try {
      if (storage && api.profilePhoto) {
        const jpeg = await api.profilePhoto(telegramId).catch(() => null)
        if (jpeg && jpeg[0] === 0xff && jpeg[1] === 0xd8) {
          const key = `avatars/${user.id}.jpg`
          const tmp = `${storage.tmpDir}/${user.id}-${Date.now()}.jpg`
          await writeFile(tmp, jpeg)
          await storage.putFile(key, tmp)
          await db.update(users).set({ avatarKey: key, avatarAt: new Date() }).where(eq(users.id, user.id))
          return
        }
      }
      await ensureAvatar(db, user)
    } catch (err) {
      log?.warn({ err }, 'bot: avatar not set')
    }
  }

  /* ───────── registration ───────── */

  /** First contact: only the language choice; QalamAI is introduced in the language picked. */
  const pickLanguage = (chatId, lang) => send(chatId, tx(lang, 'pickFirst'), { reply_markup: langKeyboard(lang) })

  /** QalamAI and QalamCoin in a few lines (the intro text without its old «choose a language» line). */
  const introText = (lang) => tx(lang, 'intro', { bonus: SIGNUP_BONUS }).split('\n\n').slice(0, -1).join('\n\n')

  const subKeyboard = (list, lang) => ({
    inline_keyboard: [...list.map((c) => [{ text: `📢 ${c.title}`, url: c.link }]), [{ text: plain(lang, 'subCheck'), callback_data: 'sub:check' }]],
  })

  /** Compulsory subscription: true (and the channel list is shown) while the user is not in every channel. Admins pass. */
  async function gate(chatId, bu, lang) {
    if (admin.isAdmin(bu)) return false
    const missing = await channels.missing(bu.telegramId)
    if (!missing.length) return false
    await send(chatId, tx(lang, 'subRequired'), { reply_markup: subKeyboard(missing, lang) })
    return true
  }

  /** Where the user goes once the language and the subscription are settled. */
  async function proceed(chatId, bu, lang) {
    const account = await accountOf(bu)
    if (account) {
      await setMenuButton(chatId, lang)
      return showMenu(chatId, lang)
    }
    return send(chatId, tx(lang, 'askPhone'), { reply_markup: contactKeyboard(lang) })
  }

  /** Language chosen by someone not registered yet: the introduction in that language, then the next step. */
  async function welcome(chatId, bu, lang) {
    await send(chatId, introText(lang))
    if (await gate(chatId, bu, lang)) return
    return send(chatId, tx(lang, 'askPhone'), { reply_markup: contactKeyboard(lang) })
  }

  async function showMenu(chatId, lang, lead = '') {
    return send(chatId, `${lead ? `${lead}\n\n` : ''}${tx(lang, 'menu')}`, { reply_markup: mainKeyboard(lang) })
  }

  async function onStart(msg, bu, payload) {
    const chatId = msg.chat.id
    // a teacher's test (t.me/<bot>?start=t_<code>): the test's card at once — the Mini App makes the account
    const quizCode = /^t_([a-z0-9]{6,12})$/.exec(payload ?? '')?.[1]
    if (quizCode) {
      const lang = langOf(bu, msg.from)
      // the compulsory channels first; the test waits until «Tekşiriş» passes
      if (await gate(chatId, bu, lang)) return pendingQuiz.set(bu.telegramId, { code: quizCode, at: Date.now() })
      return showQuiz(chatId, lang, quizCode)
    }
    const ref = /^r_([A-Z2-9]{6,10})$/i.exec(payload ?? '')?.[1]?.toUpperCase()
    if (ref && REF_CODE_RE.test(ref) && !bu.userId && !bu.refCode) {
      await db.update(botUsers).set({ refCode: ref }).where(eq(botUsers.telegramId, bu.telegramId))
      bu = { ...bu, refCode: ref }
    }
    setState(bu.telegramId, null)
    const account = await accountOf(bu)
    const lang = langOf(bu, msg.from)
    if (!account && !bu.lang) return pickLanguage(chatId, lang)
    if (!account) return welcome(chatId, bu, lang)
    if (await gate(chatId, bu, lang)) return
    return proceed(chatId, bu, lang)
  }

  async function onContact(msg, bu, lang) {
    const chatId = msg.chat.id
    const c = msg.contact
    // a forwarded or typed-in contact has no user_id, or someone else's
    if (String(c.user_id ?? '') !== String(msg.from.id)) return send(chatId, tx(lang, 'ownPhone'), { reply_markup: contactKeyboard(lang) })
    const digits = String(c.phone_number ?? '').replace(/\D/g, '')
    const phone = normalizePhone(digits) ?? (digits.length >= 7 && digits.length <= 15 ? `+${digits}` : null)
    const name = bu.firstName || msg.from.first_name || ''
    const { user, created } = await auth.telegramAccount({ telegramId: bu.telegramId, telegramUsername: bu.username, name, phone })
    await db.update(botUsers).set({ userId: user.id, lang }).where(eq(botUsers.telegramId, bu.telegramId))
    let balance = user.coins ?? 0
    if (created) {
      // the admin panel shows where the account came from
      await db
        .update(users)
        .set({ registeredAt: new Date(), signupMethod: 'bot', signupSource: bu.refCode ? 'referral' : 'social', signupReferrer: 't.me', signupDevice: 'mobile' })
        .where(and(eq(users.id, user.id), isNull(users.registeredAt)))
      // came through a friend's link (t.me/<bot>?start=r_<code>): pay the inviter once
      if (bu.refCode) {
        const settled = await promos.onSignup({ ...user, isGuest: false }, { code: bu.refCode, visitorId: null })
        if (settled?.balance != null) balance = settled.balance
      }
      giveAvatar(user, bu.telegramId)
    } else if (!user.avatarKey) giveAvatar(user, bu.telegramId)
    await setMenuButton(chatId, lang)
    const who = user.name || name
    const lead = created ? tx(lang, 'registered', { name: who, bonus: SIGNUP_BONUS, balance }) : tx(lang, 'linked', { name: who, balance })
    return showMenu(chatId, lang, lead)
  }

  /* ───────── menu actions ───────── */

  async function onTopic(chatId, bu, account, lang, typeId, text) {
    const t = botType(typeId)
    const topic = text.replace(/\s+/g, ' ').trim().slice(0, 200)
    if ((topic.match(/\p{L}/gu) ?? []).length < 3) return send(chatId, tx(lang, 'topicShort'))
    const steps = COIN_COSTS[t.action]?.steps
    if (!steps) {
      setState(bu.telegramId, null)
      return sendReady(chatId, account, lang, t, topic, null)
    }
    // a document priced by its pages: the user picks the pages here, each button with its exact price
    setState(bu.telegramId, { pages: t.id, topic })
    const buttons = steps.map((n) => ({ text: plain(lang, 'pagesBtn', { n, cost: docCost(t.action, n) }), callback_data: `pg:${n}` }))
    const rows = []
    for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2))
    return send(chatId, tx(lang, 'pickPages', { type: plain(lang, `type.${t.id}`), topic, balance: account.coins ?? 0 }), { reply_markup: { inline_keyboard: rows } })
  }

  /** The exact price of what was chosen and the button that opens the app with it (type, topic, pages). */
  function sendReady(chatId, account, lang, t, topic, pages) {
    const cost = pages ? docCost(t.action, pages) : (COIN_COSTS[t.action]?.cost ?? 0)
    const balance = account.coins ?? 0
    const low = balance < cost
    const type = pages ? `${plain(lang, `type.${t.id}`)} · ${plain(lang, 'pagesOf', { n: pages })}` : plain(lang, `type.${t.id}`)
    const rows = [[appButton(plain(lang, 'openBtn'), lang, { type: t.type, topic, ...(pages ? { pages: String(pages) } : {}) })]]
    if (low) rows.push([appButton(plain(lang, 'buyBtn'), lang, { open: 'coins' })])
    return send(chatId, `${tx(lang, 'ready', { type, topic, cost, balance })}${low ? `\n\n${tx(lang, 'lowBalance')}` : ''}`, {
      reply_markup: { inline_keyboard: rows },
    })
  }

  /** A page button: the price message for those pages; the question's buttons go away. */
  async function onPages(q, chatId, bu, account, lang, data) {
    const st = getState(bu.telegramId)
    const t = st?.pages ? botType(st.pages) : null
    const n = Number(data.slice(3))
    await answer(q)
    // the choice is remembered in memory only: after a restart the user writes the topic again
    if (!t || !st.topic || !COIN_COSTS[t.action]?.steps?.includes(n)) return showMenu(chatId, lang)
    setState(bu.telegramId, null)
    if (q.message) await api.call('editMessageReplyMarkup', { chat_id: chatId, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {})
    return sendReady(chatId, account, lang, t, st.topic, docPages(t.action, n))
  }

  /* ───────── tests («Test yaratiş») ───────── */

  /** A test link opened before the compulsory channels were joined: telegramId → { code, at }. */
  const pendingQuiz = new Map()

  /** The student's card of an open test, with the button that opens /t/<code> in the Mini App. */
  async function showQuiz(chatId, lang, code) {
    const [q] = QUIZ_CODE_RE.test(code)
      ? await db
          .select({ title: quizzes.title, topic: quizzes.topic, status: quizzes.status, endsAt: quizzes.endsAt, questions: quizzes.questions, timeLimit: quizzes.timeLimit, teacher: users.name })
          .from(quizzes)
          .leftJoin(users, eq(users.id, quizzes.userId))
          .where(eq(quizzes.code, code))
          .limit(1)
      : []
    const open = q && q.status === 'open' && !(q.endsAt && new Date(q.endsAt) < new Date())
    if (!open) return send(chatId, tx(lang, 'quizGone'))
    const url = `${appUrl}/t/${code}?${new URLSearchParams({ tgapp: '1', lang })}`
    const text = plain(lang, 'quizStart')
    const button = webApps ? { text, web_app: { url } } : { text, url }
    return send(
      chatId,
      tx(lang, 'quizCard', {
        title: q.title || q.topic || code,
        teacher: q.teacher || '—',
        count: Array.isArray(q.questions) ? q.questions.length : 0,
        time: q.timeLimit ? plain(lang, 'quizMin', { n: q.timeLimit }) : plain(lang, 'quizNoLimit'),
      }),
      { reply_markup: { inline_keyboard: [[button]] } },
    )
  }

  /* ───────── free tools ───────── */

  async function onTool(chatId, bu, lang, id) {
    if (id === 'test') {
      setState(bu.telegramId, { await: 'quiz' })
      return send(chatId, tx(lang, 'testText'), { reply_markup: { inline_keyboard: [[appButton(plain(lang, 'testOpen'), lang, { open: 'tests' })]] } })
    }
    if (id === 'files') {
      setState(bu.telegramId, null)
      return send(chatId, tx(lang, 'filesText'), { reply_markup: { inline_keyboard: [[appButton(plain(lang, 'filesOpen'), lang, { open: 'files' })]] } })
    }
    if (id === 'png') {
      setState(bu.telegramId, { await: 'image' })
      return send(chatId, tx(lang, 'askImage'), { reply_markup: mainKeyboard(lang) })
    }
    setState(bu.telegramId, { await: 'alifbo' })
    return send(chatId, tx(lang, 'askText'), { reply_markup: { inline_keyboard: [[appButton(plain(lang, 'alifboOpen'), lang, { open: 'alifbo' })]] } })
  }

  const filesRow = (lang) => ({ inline_keyboard: [[appButton(plain(lang, 'filesOpen'), lang, { open: 'files' })]] })

  /** A photo or an image file → the same picture as a PNG document. */
  async function onImage(msg, lang) {
    const chatId = msg.chat.id
    const doc = msg.document
    const photo = msg.photo?.length ? msg.photo[msg.photo.length - 1] : null
    const fileId = doc?.file_id ?? photo?.file_id
    if ((doc?.file_size ?? photo?.file_size ?? 0) > MAX_IMAGE_BYTES) return send(chatId, tx(lang, 'pngBig'), { reply_markup: filesRow(lang) })
    api.call('sendChatAction', { chat_id: chatId, action: 'upload_document' }).catch(() => {})
    const bytes = await api.download(fileId, MAX_IMAGE_BYTES)
    if (!bytes) return send(chatId, tx(lang, 'pngBig'), { reply_markup: filesRow(lang) })
    let png
    try {
      png = await sharp(bytes, { limitInputPixels: 100_000_000 }).rotate().png({ compressionLevel: 9 }).toBuffer()
    } catch {
      return send(chatId, tx(lang, 'pngBad'), { reply_markup: filesRow(lang) })
    }
    const base = String(doc?.file_name ?? 'image').replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}._ -]+/gu, '_').slice(0, 60) || 'image'
    return api.sendDocument(chatId, png, `${base}.png`, { caption: plain(lang, 'pngDone') }, { mime: 'image/png' })
  }

  /** Uzbek text → the other script (Cyrillic ↔ new Latin), or `to` when a button asked for one. */
  async function sendScript(chatId, lang, text, to = null) {
    const from = detectScript(text)
    const target = to ?? (from === 'cyr' ? 'new' : 'cyr')
    const out = convertScript(text, from, target)
    const reply_markup = { inline_keyboard: [SCRIPT_BUTTONS.filter((b) => b.id !== target).map((b) => ({ text: b.text, callback_data: `ab:${b.id}` }))] }
    if (out.length > MAX_TEXT) return api.sendDocument(chatId, Buffer.from(out, 'utf8'), `alifbo-${target}.txt`, { reply_markup }, { mime: 'text/plain' })
    return send(chatId, esc(out), { reply_markup })
  }

  async function showBalance(chatId, account, lang) {
    return send(chatId, tx(lang, 'balance', { balance: account.coins ?? 0 }), { reply_markup: { inline_keyboard: [[appButton(plain(lang, 'buyBtn'), lang, { open: 'coins' })]] } })
  }

  function fridayText(lang, f) {
    if (!f.enabled) return { text: tx(lang, 'fridayOff') }
    if (f.canClaim) return { text: tx(lang, 'fridayToday', { coins: f.coins }), button: { text: plain(lang, 'fridayClaim', { coins: f.coins }), callback_data: 'friday' } }
    if (f.claimed) return { text: tx(lang, 'fridayTaken', { date: dateIn(lang, f.nextAt) }) }
    return { text: tx(lang, 'fridayNext', { coins: f.coins, date: dateIn(lang, f.nextAt) }) }
  }

  async function showPromos(chatId, account, lang) {
    const s = await promos.state(account)
    const f = fridayText(lang, s.friday)
    const rows = []
    if (f.button) rows.push([f.button])
    rows.push([{ text: plain(lang, 'inviteBtn'), callback_data: 'invite' }])
    return send(chatId, f.text, { reply_markup: { inline_keyboard: rows } })
  }

  async function showInvite(chatId, account, lang) {
    const s = await promos.state(account)
    const r = s.referral
    if (!r.enabled || !r.code) return send(chatId, tx(lang, 'inviteOff'))
    const { username } = await api.getMe()
    const link = `https://t.me/${username}?start=r_${r.code}`
    const share = `https://t.me/share/url?${new URLSearchParams({ url: link, text: plain(lang, 'shareText') })}`
    return send(chatId, tx(lang, 'invite', { coins: r.coins, link, invited: r.invited, earned: r.earned }), {
      reply_markup: { inline_keyboard: [[{ text: plain(lang, 'shareBtn'), url: share }]] },
    })
  }

  async function claimFriday(q, account, lang) {
    const chatId = q.message?.chat?.id
    const done = (text) =>
      Promise.all([
        answer(q, text),
        q.message ? api.call('editMessageText', { chat_id: chatId, message_id: q.message.message_id, text, parse_mode: 'HTML' }).catch(() => send(chatId, text)) : send(q.from.id, text),
      ])
    try {
      const r = await promos.claimFriday(account)
      return done(tx(lang, 'fridayGot', { coins: r.coins, balance: r.balance }))
    } catch (err) {
      const s = await promos.state(account).catch(() => null)
      if (s) return done(fridayText(lang, { ...s.friday, canClaim: false }).text)
      log?.warn({ err }, 'bot: friday claim failed')
      return answer(q, plain(lang, 'error'))
    }
  }

  /* ───────── updates ───────── */

  const channels = createChannels({ db, api, log })
  const payments = payReview ? createPaymentAlerts({ db, api, config, log, review: payReview, botUsers }) : null
  const admin = createBotAdmin({ db, api, config, log, send, broadcast, botUsers, channels, payments })

  async function onCallback(q) {
    const bu = await upsert(q.from)
    const lang = langOf(bu, q.from)
    const data = String(q.data ?? '')
    const chatId = q.message?.chat?.id ?? q.from.id

    if (data.startsWith('adm:')) return admin.onCallback(q, bu)
    if (data.startsWith('pay:') && payments) return payments.onCallback(q, bu, admin.isAdmin(bu))

    if (data === 'langs:more' || data === 'langs:main') {
      await answer(q)
      if (q.message) await api.call('editMessageReplyMarkup', { chat_id: chatId, message_id: q.message.message_id, reply_markup: langKeyboard(lang, { more: data === 'langs:more' }) }).catch(() => {})
      return
    }
    if (data.startsWith('lang:')) {
      const next = data.slice(5)
      if (!isLang(next)) return answer(q)
      await db.update(botUsers).set({ lang: next }).where(eq(botUsers.telegramId, bu.telegramId))
      await answer(q, plain(next, 'langSaved'))
      if (q.message) await api.call('editMessageReplyMarkup', { chat_id: chatId, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {})
      const account = await accountOf(bu)
      if (!account) return welcome(chatId, { ...bu, lang: next }, next)
      if (await gate(chatId, bu, next)) return
      await setMenuButton(chatId, next)
      return showMenu(chatId, next, tx(next, 'langSaved'))
    }

    if (data === 'sub:check') {
      channels.forget(bu.telegramId)
      const missing = admin.isAdmin(bu) ? [] : await channels.missing(bu.telegramId)
      if (missing.length) {
        await answer(q, plain(lang, 'subMissing'))
        if (q.message) await api.call('editMessageReplyMarkup', { chat_id: chatId, message_id: q.message.message_id, reply_markup: subKeyboard(missing, lang) }).catch(() => {})
        return
      }
      await answer(q, plain(lang, 'subOk'))
      if (q.message) await api.call('deleteMessage', { chat_id: chatId, message_id: q.message.message_id }).catch(() => {})
      // came through a test's link: the test, not the registration
      const waiting = pendingQuiz.get(bu.telegramId)
      pendingQuiz.delete(bu.telegramId)
      if (waiting && Date.now() - waiting.at < STATE_TTL_MS * 2) return showQuiz(chatId, lang, waiting.code)
      if (!bu.lang && !bu.userId) return pickLanguage(chatId, lang)
      return proceed(chatId, bu, lang)
    }

    const account = await accountOf(bu)
    if (!account) {
      await answer(q)
      return send(chatId, tx(lang, 'needStart'))
    }
    if (await gate(chatId, bu, lang)) return answer(q)
    if (data === 'friday') return claimFriday(q, account, lang)
    if (data.startsWith('ab:')) {
      const to = data.slice(3)
      const st = getState(bu.telegramId)
      await answer(q)
      if (!SCRIPT_BUTTONS.some((b) => b.id === to) || !st?.text) return send(chatId, tx(lang, 'askText'))
      return sendScript(chatId, lang, st.text, to)
    }
    if (data === 'invite') {
      await answer(q)
      return showInvite(chatId, account, lang)
    }
    if (data.startsWith('pg:')) return onPages(q, chatId, bu, account, lang, data)
    return answer(q)
  }

  async function onMessage(msg) {
    const chatId = msg.chat.id
    let bu = await upsert(msg.from)
    const lang = langOf(bu, msg.from)
    const text = String(msg.text ?? '').trim()

    // admin conversations (a payment's reject reason, password, broadcast content) come first
    if (payments && (await payments.onMessage(msg, bu, admin.isAdmin(bu)))) return
    if (await admin.onMessage(msg, bu)) return

    const cmd = /^\/([A-Za-z_]+)(?:@\w+)?(?:\s+([\s\S]+))?$/.exec(text)
    if (cmd) {
      const name = cmd[1].toLowerCase()
      if (name === 'start') return onStart(msg, bu, cmd[2]?.trim())
      if (name === 'admin') return admin.open(msg, bu)
      if (name === 'lang' || name === 'til' || name === 'language') return send(chatId, tx(lang, 'chooseLang'), { reply_markup: langKeyboard(lang) })
    }

    const account = await accountOf(bu)
    if (!account && !bu.lang) return pickLanguage(chatId, lang)
    if (await gate(chatId, bu, lang)) return

    if (msg.contact) return onContact(msg, bu, lang)
    // half-way through registration: the language is chosen, the number is not sent yet
    if (!account) return send(chatId, tx(lang, 'askPhone'), { reply_markup: contactKeyboard(lang) })

    // pictures are turned into PNG whenever they come (the button only explains how)
    const isImage = msg.photo?.length || (msg.document && (/^image\//.test(msg.document.mime_type ?? '') || /\.(jpe?g|png|webp|gif|bmp|tiff?|avif|heic|heif)$/i.test(msg.document.file_name ?? '')))
    if (isImage) return onImage(msg, lang)

    const button = buttonOf(text)
    if (button?.tool) return onTool(chatId, bu, lang, button.tool)
    if (button?.type) {
      setState(bu.telegramId, { await: 'topic', type: button.type })
      return send(chatId, tx(lang, 'askTopic', { type: plain(lang, `type.${button.type}`) }), { reply_markup: mainKeyboard(lang) })
    }
    if (button?.action === 'balanceBtn' || (cmd && ['balance', 'balans'].includes(cmd[1].toLowerCase()))) return showBalance(chatId, account, lang)
    if (button?.action === 'promosBtn' || (cmd && ['promo', 'aksiya', 'friday'].includes(cmd[1].toLowerCase()))) return showPromos(chatId, account, lang)
    if (button?.action === 'inviteBtn' || (cmd && ['invite', 'taklif'].includes(cmd[1].toLowerCase()))) return showInvite(chatId, account, lang)
    if (button?.action === 'langBtn') return send(chatId, tx(lang, 'chooseLang'), { reply_markup: langKeyboard(lang) })

    const st = getState(bu.telegramId)
    if (st?.await === 'topic' && text && !cmd) return onTopic(chatId, bu, account, lang, st.type, text)
    if (st?.await === 'quiz' && text && !cmd) {
      const topic = text.replace(/\s+/g, ' ').trim().slice(0, 200)
      if ((topic.match(/\p{L}/gu) ?? []).length < 3) return send(chatId, tx(lang, 'topicShort'))
      setState(bu.telegramId, null)
      return send(chatId, tx(lang, 'testTopic', { topic }), { reply_markup: { inline_keyboard: [[appButton(plain(lang, 'testOpen'), lang, { open: 'tests', topic })]] } })
    }
    if (st?.await === 'alifbo' && text && !cmd) {
      const raw = String(msg.text).slice(0, 20_000)
      setState(bu.telegramId, { await: 'alifbo', text: raw })
      return sendScript(chatId, lang, raw)
    }
    if (st?.await === 'image' && msg.document) return send(chatId, tx(lang, 'pngBad'), { reply_markup: filesRow(lang) })
    return showMenu(chatId, lang)
  }

  async function handleUpdate(update) {
    try {
      if (update.my_chat_member) {
        const m = update.my_chat_member
        if (m.chat?.type !== 'private') return
        const kicked = m.new_chat_member?.status === 'kicked'
        await db.update(botUsers).set({ blockedAt: kicked ? new Date() : null }).where(eq(botUsers.telegramId, String(m.from.id)))
        return
      }
      if (update.callback_query) return await onCallback(update.callback_query)
      const msg = update.message
      if (!msg?.from || msg.chat?.type !== 'private' || msg.from.is_bot) return
      return await onMessage(msg)
    } catch (err) {
      log?.error({ err }, 'bot: update failed')
      const chatId = update.message?.chat?.id ?? update.callback_query?.from?.id
      if (chatId) await send(chatId, tx(langFromTelegram(update.message?.from?.language_code ?? update.callback_query?.from?.language_code), 'error')).catch(() => {})
    }
  }

  /* ───────── outside events ───────── */

  /** A notice for an account (notifier.send) is repeated in Telegram for the kinds above. Never throws. */
  async function notify(userId, kind, data = {}) {
    // a message the team wrote to this one person in the admin panel: their own words
    if (kind === 'announce' && data.personal && userId) return direct(userId, `📩 <b>${esc(data.title ?? '')}</b>\n\n${esc(data.body ?? '')}`)
    // a card payment approved for less than it asked says what arrived and what was asked
    const key = kind === 'coins.purchase' && data.paid != null ? 'coinsPartial' : NOTICE_TEXT[kind]
    if (!key || !userId) return
    const sums = (n) => String(Math.round(Number(n ?? 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
    try {
      const rows = await db.select().from(botUsers).where(and(eq(botUsers.userId, userId), isNull(botUsers.blockedAt)))
      for (const bu of rows) {
        const lang = langOf(bu)
        await send(bu.telegramId, tx(lang, key, { coins: data.coins ?? 0, balance: data.balance ?? 0, name: data.name ?? '', reason: data.reason ?? '', question: data.question ?? '', reply: data.reply ?? '', paid: sums(data.paid), expected: sums(data.expected) })).catch((err) => {
          if (err.status === 403) return db.update(botUsers).set({ blockedAt: new Date() }).where(eq(botUsers.telegramId, bu.telegramId))
        })
      }
    } catch (err) {
      log?.warn({ err, kind }, 'bot: notice not sent')
    }
  }

  /** One text to every bot chat of an account. Never throws. */
  async function direct(userId, text) {
    try {
      const rows = await db.select().from(botUsers).where(and(eq(botUsers.userId, userId), isNull(botUsers.blockedAt)))
      for (const bu of rows) {
        await send(bu.telegramId, text).catch((err) => {
          if (err.status === 403) return db.update(botUsers).set({ blockedAt: new Date() }).where(eq(botUsers.telegramId, bu.telegramId))
        })
      }
    } catch (err) {
      log?.warn({ err }, 'bot: direct message not sent')
    }
  }

  let fridayRunning = false
  /**
   * Called every minute: on Fridays, from BOT_FRIDAY_HOUR (Tashkent time), once per Friday, everyone
   * registered who has not taken this Friday's coins gets the reminder with a claim button.
   */
  async function fridayTick(now = new Date()) {
    if (fridayRunning) return null
    const w = fridayWindow(now)
    if (!w.today) return null
    if (new Date(now.getTime() + TZ_MS).getUTCHours() < (config.bot?.fridayHour ?? 10)) return null
    fridayRunning = true
    try {
      const rules = await promos.settings()
      if (!rules.friday.enabled) return null
      if ((await settings()).fridayPushed === w.key) return null
      await saveSettings({ fridayPushed: w.key }) // before sending: a crash half-way must not send twice
      const rows = rowsOf(
        await db.execute(sql`
          SELECT b.telegram_id, b.lang FROM bot_users b
          WHERE b.user_id IS NOT NULL AND b.blocked_at IS NULL
            AND NOT EXISTS (SELECT 1 FROM coin_ledger l WHERE l.user_id = b.user_id AND l.ref = ${`friday:${w.key}`})
          ORDER BY b.created_at`),
      )
      const langs = new Map(rows.map((r) => [String(r.telegram_id), isLang(r.lang) ? r.lang : 'uz']))
      const coins = rules.friday.coins
      const res = await broadcast(
        [...langs.keys()],
        (chatId) => {
          const lang = langs.get(chatId)
          return send(chatId, tx(lang, 'fridayPush', { coins }), { reply_markup: { inline_keyboard: [[{ text: plain(lang, 'fridayClaim', { coins }), callback_data: 'friday' }]] } })
        },
        { onGone: (chatId) => db.update(botUsers).set({ blockedAt: new Date() }).where(eq(botUsers.telegramId, chatId)), log },
      )
      log?.info({ ...res, day: w.key }, 'bot: friday reminders sent')
      return res
    } catch (err) {
      log?.error({ err }, 'bot: friday reminders failed')
      return null
    } finally {
      fridayRunning = false
    }
  }

  /** Commands, the default «Ilova» button and the "what can this bot do" text, in every language. */
  async function setup() {
    const commands = (lang) => [
      { command: 'start', description: plain(lang, 'cmd.start') },
      { command: 'balance', description: plain(lang, 'balanceBtn').replace(/^\P{L}+/u, '') },
      { command: 'invite', description: plain(lang, 'inviteBtn').replace(/^\P{L}+/u, '') },
      { command: 'lang', description: plain(lang, 'langBtn').replace(/^\P{L}+/u, '') },
    ]
    const describe = (lang) => {
      const text = plain(lang, 'intro', { bonus: SIGNUP_BONUS }).replace(/<[^>]+>/g, '').split('\n\n').slice(0, -1).join('\n\n')
      return text.length <= 512 ? text : text.split('\n\n').slice(0, 2).join('\n\n').slice(0, 512)
    }
    const jobs = [
      ['setMyCommands', { commands: commands('uz') }],
      ['setMyDescription', { description: describe('uz') }],
      ['setMyShortDescription', { short_description: plain('uz', 'shareText').slice(0, 120) }],
    ]
    for (const { id } of LANGS) {
      if (id === 'uz' || id.includes('-')) continue
      jobs.push(
        ['setMyCommands', { commands: commands(id), language_code: id }],
        ['setMyDescription', { description: describe(id), language_code: id }],
        ['setMyShortDescription', { short_description: plain(id, 'shareText').slice(0, 120), language_code: id }],
      )
    }
    if (webApps) jobs.push(['setChatMenuButton', { menu_button: { type: 'web_app', text: plain('uz', 'appBtn'), web_app: { url: appLink('uz') } } }])
    // the same texts as last time: nothing to send (restarts must not hit Telegram's limits)
    const hash = createHash('sha256').update(JSON.stringify(jobs)).digest('hex').slice(0, 16)
    if ((await settings()).setupHash === hash) return
    // one by one: these methods allow only a few calls a second; a 429 waits as long as Telegram asks
    let failed = 0
    for (const [method, params] of jobs) {
      for (let attempt = 0; ; attempt++) {
        try {
          await api.call(method, params)
          break
        } catch (err) {
          const wait = err.status === 429 ? Number(/retry after (\d+)/i.exec(err.message)?.[1] ?? 5) : 0
          if (wait && attempt < 5) {
            await new Promise((r) => setTimeout(r, (wait + 1) * 1000).unref?.())
            continue
          }
          failed++
          log?.warn({ err, method }, 'bot: setup step failed')
          break
        }
      }
      await new Promise((r) => setTimeout(r, 350).unref?.())
    }
    if (!failed) await saveSettings({ setupHash: hash })
    log?.info({ steps: jobs.length, failed }, 'bot: commands and descriptions set')
  }

  /** The bot user behind a Mini App sign-in (its language and invite code, if it has one). */
  async function forMiniApp(tg) {
    const bu = await upsert({ id: tg.id, first_name: tg.firstName, last_name: tg.lastName, username: tg.username })
    return bu
  }

  /** Links a Mini App account to its bot user (so notices and broadcasts reach it). */
  async function linkAccount(telegramId, userId, lang) {
    await db
      .update(botUsers)
      .set({ userId, ...(lang && isLang(lang) ? { lang } : {}) })
      .where(and(eq(botUsers.telegramId, String(telegramId)), isNull(botUsers.userId)))
  }

  return { handleUpdate, notify, fridayTick, setup, forMiniApp, linkAccount, payments }
}
