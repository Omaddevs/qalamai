// Admin side of the QalamAI bot (Uzbek only, like the web admin panel):
//   /admin → the admin panel password (or a Telegram id listed in BOT_ADMIN_IDS) → admin menu:
//   📊 Statistika · 💳 Tölovlar (receipts waiting; new ones arrive by themselves, payments.js) · 📨 Xabar yuboriş (copy: the message arrives from the bot) · ↪️ Forward xabar
//   (forwarded with its source) · 👮 Adminlar (add by Telegram id / forwarded message, remove) ·
//   📢 Majburiy obuna (channels: link, @name, id or a forwarded post; any number) · 🚪 Çiqiş. A broadcast goes to everyone who started the bot and has
//   not blocked it, with a preview + confirm step, live progress and a stop button.
import { and, eq, isNull, sql } from 'drizzle-orm'
import { schema } from '../../db/index.js'
import { verifyPassword } from '../../lib/crypto.js'
import { timingSafeEqual } from 'node:crypto'
import { ChannelError } from './channels.js'

const { adminSettings } = schema
const rowsOf = (r) => r.rows ?? r
const fmt = (n) => Number(n ?? 0).toLocaleString('ru-RU').replace(/ /g, ' ')
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])
const sameText = (a, b) => {
  const x = Buffer.from(String(a))
  const y = Buffer.from(String(b))
  return x.length === y.length && timingSafeEqual(x, y)
}

const MAX_TRIES = 5
const TRY_WINDOW_MS = 60 * 60_000

const PANEL = {
  inline_keyboard: [
    [
      { text: '📊 Statistika', callback_data: 'adm:stats' },
      { text: '💳 Tölovlar', callback_data: 'adm:pays' },
    ],
    [
      { text: '📨 Xabar yuboriş', callback_data: 'adm:bc:copy' },
      { text: '↪️ Forward xabar', callback_data: 'adm:bc:forward' },
    ],
    [
      { text: '👮 Adminlar', callback_data: 'adm:admins' },
      { text: '📢 Majburiy obuna', callback_data: 'adm:channels' },
    ],
    [{ text: '🚪 Admin rejimidan çiqiş', callback_data: 'adm:logout' }],
  ],
}

export function createBotAdmin({ db, api, config, log, send, broadcast, botUsers, channels, payments }) {
  const waiting = new Map() // telegramId → 'password' | 'addAdmin' | 'addChannel' | { mode: 'copy' | 'forward' }
  const pending = new Map() // telegramId → { mode, fromChat, messageId }
  const tries = new Map() // telegramId → [timestamps]
  let running = null // { ctrl, by }

  const isAdmin = (bu) => bu.isAdmin || (config.bot?.adminIds ?? []).includes(bu.telegramId)

  async function passwordOk(password) {
    const [row] = await db.select().from(adminSettings).where(eq(adminSettings.key, 'auth')).limit(1)
    if (row?.value?.hash) return verifyPassword(password, row.value.hash)
    return Boolean(config.admin?.password) && sameText(password, config.admin.password)
  }

  async function audience() {
    const r = rowsOf(await db.execute(sql`SELECT count(*)::int AS n FROM bot_users WHERE blocked_at IS NULL`))
    return r[0]?.n ?? 0
  }

  async function statsText() {
    const one = async (q) => rowsOf(await db.execute(q))[0] ?? {}
    const all = async (q) => rowsOf(await db.execute(q))
    const day = sql`date_trunc('day', now() + interval '5 hours') - interval '5 hours'`
    const [site, bot, methods, langs, coins, promo] = await Promise.all([
      one(sql`SELECT count(*) FILTER (WHERE NOT is_guest)::int AS total,
                     count(*) FILTER (WHERE registered_at >= ${day})::int AS today,
                     count(*) FILTER (WHERE registered_at >= now() - interval '7 days')::int AS week,
                     count(*) FILTER (WHERE registered_at >= now() - interval '30 days')::int AS month,
                     count(*) FILTER (WHERE NOT is_guest AND last_seen_at >= now() - interval '1 day')::int AS active
              FROM users`),
      one(sql`SELECT count(*)::int AS total,
                     count(*) FILTER (WHERE user_id IS NOT NULL)::int AS registered,
                     count(*) FILTER (WHERE blocked_at IS NOT NULL)::int AS blocked,
                     count(*) FILTER (WHERE created_at >= ${day})::int AS today,
                     count(*) FILTER (WHERE created_at >= now() - interval '7 days')::int AS week,
                     count(*) FILTER (WHERE last_seen_at >= now() - interval '1 day')::int AS active
              FROM bot_users`),
      all(sql`SELECT coalesce(signup_method, 'password') AS m, count(*)::int AS n FROM users WHERE NOT is_guest GROUP BY 1 ORDER BY 2 DESC`),
      all(sql`SELECT coalesce(lang, '—') AS l, count(*)::int AS n FROM bot_users GROUP BY 1 ORDER BY 2 DESC LIMIT 6`),
      one(sql`SELECT coalesce(sum(delta) FILTER (WHERE reason = 'purchase'), 0)::int AS bought,
                     count(*) FILTER (WHERE reason = 'purchase')::int AS purchases,
                     coalesce(-sum(delta) FILTER (WHERE reason = 'spend'), 0)::int AS spent,
                     count(*) FILTER (WHERE reason = 'spend')::int AS spends
              FROM coin_ledger WHERE created_at >= now() - interval '30 days'`),
      one(sql`SELECT (SELECT count(*)::int FROM coin_ledger WHERE reason = 'promo' AND item = 'friday' AND created_at >= now() - interval '7 days') AS friday,
                     (SELECT count(*)::int FROM referrals WHERE status = 'rewarded') AS refs,
                     (SELECT count(*)::int FROM referrals WHERE status = 'rewarded' AND created_at >= now() - interval '7 days') AS refs_week`),
    ])
    const METHOD = { password: 'Email / telefon', google: 'Google', telegram: 'Telegram (sayt)', bot: 'Telegram bot' }
    const at = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 16).replace('T', ' ')
    return [
      `📊 <b>QalamAI statistikasi</b>  <i>${at}</i>`,
      '',
      '👥 <b>Foydalanuvçilar (sayt + bot)</b>',
      `Jami: <b>${fmt(site.total)}</b> · Bugun: +${fmt(site.today)} · 7 kun: +${fmt(site.week)} · 30 kun: +${fmt(site.month)}`,
      `Oxirgi 24 soatda faol: ${fmt(site.active)}`,
      `Usullar: ${methods.map((r) => `${METHOD[r.m] ?? r.m} ${fmt(r.n)}`).join(' · ') || '—'}`,
      '',
      '🤖 <b>Telegram bot</b>',
      `Start bosganlar: <b>${fmt(bot.total)}</b> · Röyxatdan ötgan: ${fmt(bot.registered)}`,
      `Bugun: +${fmt(bot.today)} · 7 kun: +${fmt(bot.week)} · 24 soatda faol: ${fmt(bot.active)}`,
      `Botni bloklaganlar: ${fmt(bot.blocked)}`,
      `Tillar: ${langs.map((r) => `${esc(r.l)} ${fmt(r.n)}`).join(' · ') || '—'}`,
      '',
      '💰 <b>QalamCoin (30 kun)</b>',
      `Sotib olindi: ${fmt(coins.bought)} coin (${fmt(coins.purchases)} ta tölov)`,
      `AI ga sarflandi: ${fmt(coins.spent)} coin (${fmt(coins.spends)} ta amal)`,
      '',
      '🎁 <b>Aksiyalar</b>',
      `Juma sovğasi (7 kun): ${fmt(promo.friday)} kişi`,
      `Döst taklifi: jami ${fmt(promo.refs)} · 7 kun: +${fmt(promo.refs_week)}`,
    ].join('\n')
  }

  const envAdmins = () => config.bot?.adminIds ?? []

  async function adminsView(chatId) {
    const rows = await db.select().from(botUsers).where(eq(botUsers.isAdmin, true))
    const ids = [...new Set([...envAdmins(), ...rows.map((r) => r.telegramId)])]
    const byId = new Map(rows.map((r) => [r.telegramId, r]))
    const name = (id) => {
      const r = byId.get(id)
      return r ? `${esc(r.firstName || '—')}${r.username ? ` (@${esc(r.username)})` : ''}` : '—'
    }
    const lines = ids.map((id) => `• <code>${id}</code> — ${name(id)}${envAdmins().includes(id) ? ' · <i>server</i>' : ''}`)
    const kb = ids.filter((id) => !envAdmins().includes(id)).map((id) => [{ text: `❌ ${id} ni olib taşlaş`, callback_data: `adm:admdel:${id}` }])
    kb.push([{ text: '➕ Admin qöşiş', callback_data: 'adm:admadd' }], [{ text: '🛠 Admin panel', callback_data: 'adm:panel' }])
    return send(chatId, `👮 <b>Bot adminlari</b> (${ids.length})\n\n${lines.join('\n') || '—'}\n\n<i>server</i> — serverdagi BOT_ADMIN_IDS dan, bu yerdan olinmaydi.`, { reply_markup: { inline_keyboard: kb } })
  }

  async function channelsView(chatId) {
    const list = await channels.all()
    const lines = list.map((c, i) => `${i + 1}. <a href="${esc(c.link)}">${esc(c.title)}</a> · <code>${c.id}</code>`)
    const kb = list.map((c) => [{ text: `❌ ${c.title.slice(0, 40)}`, callback_data: `adm:chdel:${c.id}` }])
    kb.push([{ text: '➕ Kanal qöşiş', callback_data: 'adm:chadd' }], [{ text: '🛠 Admin panel', callback_data: 'adm:panel' }])
    const head = list.length
      ? `📢 <b>Majburiy obuna</b> — ${list.length} ta kanal. Foydalanuvçilar botdan faqat şu kanallarning barçasiga obuna bölgaç foydalanadi.`
      : '📢 <b>Majburiy obuna</b> öçiq — kanal qöşilmagan.'
    return send(chatId, `${head}\n\n${lines.join('\n')}`.trim(), { reply_markup: { inline_keyboard: kb }, link_preview_options: { is_disabled: true } })
  }

  const panel = (chatId, lead = '🛠 <b>Admin panel</b>') => send(chatId, lead, { reply_markup: PANEL })

  async function runBroadcast(chatId, adminId, job) {
    const ids = rowsOf(await db.execute(sql`SELECT telegram_id FROM bot_users WHERE blocked_at IS NULL ORDER BY created_at`)).map((r) => String(r.telegram_id))
    const ctrl = new AbortController()
    running = { ctrl, by: adminId }
    const word = job.mode === 'forward' ? 'Forward' : 'Xabar'
    const stopKb = { inline_keyboard: [[{ text: '⏹ Töxtatiş', callback_data: 'adm:bc:stop' }]] }
    const status = await send(chatId, `📤 ${word} yuborilmoqda: 0 / ${fmt(ids.length)}`, { reply_markup: stopKb })
    let lastEdit = 0
    const edit = (text, markup) =>
      api.call('editMessageText', { chat_id: chatId, message_id: status.message_id, text, parse_mode: 'HTML', ...(markup ? { reply_markup: markup } : {}) }).catch(() => {})
    const res = await broadcast(
      ids,
      (to) =>
        job.mode === 'forward'
          ? api.call('forwardMessage', { chat_id: to, from_chat_id: job.fromChat, message_id: job.messageId })
          : api.call('copyMessage', { chat_id: to, from_chat_id: job.fromChat, message_id: job.messageId }),
      {
        signal: ctrl.signal,
        log,
        onGone: (to) => db.update(botUsers).set({ blockedAt: new Date() }).where(and(eq(botUsers.telegramId, to), isNull(botUsers.blockedAt))),
        onProgress: (p) => {
          if (Date.now() - lastEdit < 3000) return
          lastEdit = Date.now()
          edit(`📤 ${word} yuborilmoqda: ${fmt(p.done)} / ${fmt(p.total)}\n✅ ${fmt(p.sent)} · 🚫 ${fmt(p.gone)} · ⚠️ ${fmt(p.failed)}`, stopKb)
        },
      },
    )
    running = null
    const mins = Math.max(1, Math.round(res.ms / 60_000))
    await edit(
      [
        res.stopped ? '⏹ <b>Yuboriş töxtatildi</b>' : '✅ <b>Yuboriş tugadi</b>',
        `Jami: ${fmt(res.total)}`,
        `Yetib bordi: ${fmt(res.sent)}`,
        `Botni bloklagan: ${fmt(res.gone)}`,
        `Xato: ${fmt(res.failed)}`,
        `Vaqt: ~${mins} daqiqa`,
      ].join('\n'),
      { inline_keyboard: [] },
    )
    log?.info({ ...res, by: adminId, mode: job.mode }, 'bot: broadcast finished')
  }

  return {
    isAdmin,

    /** /admin */
    async open(msg, bu) {
      if (msg.chat.type !== 'private') return
      if (!bu.isAdmin && isAdmin(bu)) await db.update(botUsers).set({ isAdmin: true }).where(eq(botUsers.telegramId, bu.telegramId))
      if (isAdmin(bu)) return panel(msg.chat.id)
      const list = (tries.get(bu.telegramId) ?? []).filter((t) => Date.now() - t < TRY_WINDOW_MS)
      if (list.length >= MAX_TRIES) return send(msg.chat.id, '⛔️ Juda köp notöğri uriniş. Bir soatdan keyin qayta urinib köring.')
      waiting.set(bu.telegramId, 'password')
      return send(msg.chat.id, '🔐 Admin panel parolini yuboring (sayt /admin paroli).\nBekor qiliş: /cancel')
    },

    /** true when the message belonged to an admin conversation. */
    async onMessage(msg, bu) {
      const w = waiting.get(bu.telegramId)
      if (!w) return false
      const chatId = msg.chat.id
      if (msg.text?.trim() === '/cancel') {
        waiting.delete(bu.telegramId)
        await send(chatId, 'Bekor qilindi.')
        return true
      }
      if (w === 'password') {
        waiting.delete(bu.telegramId)
        // the password must not stay in the chat history
        api.call('deleteMessage', { chat_id: chatId, message_id: msg.message_id }).catch(() => {})
        if (msg.text && (await passwordOk(msg.text.trim()))) {
          await db.update(botUsers).set({ isAdmin: true }).where(eq(botUsers.telegramId, bu.telegramId))
          tries.delete(bu.telegramId)
          log?.info({ telegramId: bu.telegramId }, 'bot: new admin')
          await panel(chatId, '✅ Siz endi bot adminisiz.\n\n🛠 <b>Admin panel</b>')
        } else {
          tries.set(bu.telegramId, [...(tries.get(bu.telegramId) ?? []), Date.now()])
          log?.warn({ telegramId: bu.telegramId }, 'bot: wrong admin password')
          await send(chatId, '❌ Parol notöğri.')
        }
        return true
      }
      if (!isAdmin(bu)) {
        waiting.delete(bu.telegramId)
        return false
      }
      if (w === 'addAdmin') {
        const fromFwd = msg.forward_origin?.sender_user?.id ?? msg.forward_from?.id
        const id = fromFwd ? String(fromFwd) : /^\d{5,15}$/.test(msg.text?.trim() ?? '') ? msg.text.trim() : null
        if (!id) {
          await send(chatId, 'Telegram ID raqamini yuboring (masalan 8083504130) yoki u odamning xabarini forward qiling. Bekor qiliş: /cancel')
          return true
        }
        waiting.delete(bu.telegramId)
        await db
          .insert(botUsers)
          .values({ telegramId: id, isAdmin: true })
          .onConflictDoUpdate({ target: botUsers.telegramId, set: { isAdmin: true } })
        log?.info({ by: bu.telegramId, id }, 'bot: admin added')
        await send(chatId, `✅ <code>${id}</code> admin qilindi. U botda /admin ni bossa, admin panel oçiladi.`)
        await adminsView(chatId)
        return true
      }
      if (w === 'addChannel') {
        try {
          const c = await channels.add(msg)
          waiting.delete(bu.telegramId)
          log?.info({ by: bu.telegramId, channel: c.id }, 'bot: compulsory channel added')
          await send(chatId, `✅ «${esc(c.title)}» majburiy obunaga qöşildi.`)
          await channelsView(chatId)
        } catch (err) {
          if (!(err instanceof ChannelError)) throw err
          await send(chatId, `⚠️ ${esc(err.message)}\nBekor qiliş: /cancel`)
        }
        return true
      }
      // the message to send out
      waiting.delete(bu.telegramId)
      const job = { mode: w.mode, fromChat: chatId, messageId: msg.message_id }
      pending.set(bu.telegramId, job)
      const n = await audience()
      await send(
        chatId,
        `${job.mode === 'forward' ? '↪️ Şu xabar forward qilinadi' : '📨 Şu xabar bot nomidan yuboriladi'}: <b>${fmt(n)}</b> ta foydalanuvçiga.\n\nTasdiqlaysizmi?`,
        {
          reply_to_message_id: msg.message_id,
          reply_markup: {
            inline_keyboard: [
              [
                { text: '✅ Yuboriş', callback_data: 'adm:bc:go' },
                { text: '❌ Bekor qiliş', callback_data: 'adm:bc:cancel' },
              ],
            ],
          },
        },
      )
      return true
    },

    async onCallback(q, bu) {
      const chatId = q.message?.chat?.id ?? q.from.id
      const ack = (text) => api.call('answerCallbackQuery', { callback_query_id: q.id, ...(text ? { text } : {}) }).catch(() => {})
      if (!isAdmin(bu)) return ack('Ruxsat yöq')
      const data = q.data
      if (data === 'adm:stats') {
        await ack()
        return send(chatId, await statsText(), { reply_markup: { inline_keyboard: [[{ text: '🔄 Yangilaş', callback_data: 'adm:stats' }], [{ text: '🛠 Admin panel', callback_data: 'adm:panel' }]] } })
      }
      if (data === 'adm:pays') {
        await ack()
        if (!payments) return send(chatId, 'Tölovlar bu serverda ulanmagan.')
        return payments.pendingView(chatId)
      }
      if (data === 'adm:admins') {
        await ack()
        return adminsView(chatId)
      }
      if (data === 'adm:admadd') {
        await ack()
        waiting.set(bu.telegramId, 'addAdmin')
        return send(chatId, '➕ Yangi adminning Telegram ID raqamini yuboring (masalan 8083504130) yoki u odamning istalgan xabarini şu yerga forward qiling.\nBekor qiliş: /cancel')
      }
      if (data.startsWith('adm:admdel:')) {
        const id = data.slice('adm:admdel:'.length)
        if (envAdmins().includes(id)) return ack('Bu admin serverdagi sozlamada — u yerdan olinadi')
        await db.update(botUsers).set({ isAdmin: false }).where(eq(botUsers.telegramId, id))
        log?.info({ by: bu.telegramId, id }, 'bot: admin removed')
        await ack('Olib taşlandi')
        return adminsView(chatId)
      }
      if (data === 'adm:channels') {
        await ack()
        return channelsView(chatId)
      }
      if (data === 'adm:chadd') {
        await ack()
        waiting.set(bu.telegramId, 'addChannel')
        return send(
          chatId,
          '➕ Kanalni yuboring — istalgan biri:\n• havola: https://t.me/kanal\n• @kanal\n• kanal ID si: -1001234567890\n• yoki kanaldagi istalgan postni şu yerga forward qiling (yopiq kanallar uçun qulay)\n\n❗️ Avval botni şu kanalga <b>admin</b> qiling.\nBekor qiliş: /cancel',
        )
      }
      if (data.startsWith('adm:chdel:')) {
        await channels.remove(data.slice('adm:chdel:'.length))
        await ack('Olib taşlandi')
        return channelsView(chatId)
      }
      if (data === 'adm:panel') {
        await ack()
        return panel(chatId)
      }
      if (data === 'adm:bc:copy' || data === 'adm:bc:forward') {
        if (running) return ack('Hozir boşqa yuboriş ketmoqda')
        await ack()
        const mode = data.endsWith('copy') ? 'copy' : 'forward'
        waiting.set(bu.telegramId, { mode })
        return send(
          chatId,
          mode === 'copy'
            ? '📨 Yuboriladigan xabarni jönating: matn, rasm, video, fayl, ovozli xabar — istalgani. U barça foydalanuvçilarga bot nomidan boradi.\nBekor qiliş: /cancel'
            : '↪️ Forward qilinadigan xabarni şu yerga forward qiling (kanal yoki guruhdan ham böladi). U manbasi bilan birga boradi.\nBekor qiliş: /cancel',
        )
      }
      if (data === 'adm:bc:cancel') {
        pending.delete(bu.telegramId)
        await ack('Bekor qilindi')
        if (q.message) await api.call('editMessageText', { chat_id: chatId, message_id: q.message.message_id, text: '❌ Bekor qilindi.' }).catch(() => {})
        return
      }
      if (data === 'adm:bc:go') {
        const job = pending.get(bu.telegramId)
        if (!job) return ack('Xabar topilmadi — qaytadan boşlang')
        if (running) return ack('Hozir boşqa yuboriş ketmoqda')
        pending.delete(bu.telegramId)
        await ack('Boşlandi')
        if (q.message) await api.call('editMessageReplyMarkup', { chat_id: chatId, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {})
        runBroadcast(chatId, bu.telegramId, job).catch((err) => {
          running = null
          log?.error({ err }, 'bot: broadcast failed')
          send(chatId, `⚠️ Yuboriş xato bilan tugadi: ${esc(err.message)}`).catch(() => {})
        })
        return
      }
      if (data === 'adm:bc:stop') {
        running?.ctrl.abort()
        return ack('Töxtatilmoqda…')
      }
      if (data === 'adm:logout') {
        await db.update(botUsers).set({ isAdmin: false }).where(eq(botUsers.telegramId, bu.telegramId))
        await ack()
        const listed = (config.bot?.adminIds ?? []).includes(bu.telegramId)
        return send(chatId, listed ? 'Siz BOT_ADMIN_IDS röyxatidasiz — admin huquqi serverdagi sozlamadan olinadi.' : '🚪 Admin rejimidan çiqdingiz.')
      }
      return ack()
    },
  }
}
