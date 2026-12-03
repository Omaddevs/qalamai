// Card payment receipts in the QalamAI bot (Uzbek only, like the rest of the admin side).
// Every new receipt goes to each bot admin (bot_users.is_admin + BOT_ADMIN_IDS) as a photo (a PDF
// as a document) with the order and the buyer under it and two buttons:
//   ✅ Tasdiqlaş → «Ha, N coin qöşilsin» → the coins arrive (payments/review.js, the same as the web panel)
//   ❌ Rad etiş  → a ready reason or «✍️ Boşqa sabab» (the admin's next message) → the buyer is told why
// Whichever admin decides — here or at /admin#payments — every admin's copy is updated with the
// result and who made it, and the buttons go away. 🛠 Admin panel → 💳 Tölovlar resends the waiting ones.
import { and, asc, count, eq, sql, sum } from 'drizzle-orm'
import sharp from 'sharp'
import { schema } from '../../db/index.js'

const { paymentOrders: po, users } = schema
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])
const som = (n) => String(Math.round(Number(n ?? 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
const when = (d) => {
  const t = new Date(new Date(d).getTime() + 5 * 3600_000) // Tashkent
  const p = (n) => String(n).padStart(2, '0')
  return `${p(t.getUTCDate())}.${p(t.getUTCMonth() + 1)}.${t.getUTCFullYear()} ${p(t.getUTCHours())}:${p(t.getUTCMinutes())}`
}
const PHOTO_TYPES = new Set(['jpg', 'png', 'webp'])

/** Reasons offered with one tap; the buyer reads the reason as written. */
export const REJECT_REASONS = [
  'Tölov kartaga tuşmagan',
  'Çekdagi summa buyurtmaga mos emas',
  'Çek aniq emas — qaytadan yuboring',
  'Bu çek avval boşqa tölovga yuborilgan',
]
const WAIT_MS = 15 * 60_000

export function createPaymentAlerts({ db, api, config, log, review, botUsers }) {
  const waiting = new Map() // admin telegramId → { id, at, prompt }
  const panelUrl = config.appUrl?.startsWith('https://') ? `${config.appUrl}/admin#payments` : null
  const webRow = panelUrl ? [[{ text: '🌐 Web admin panelda oçiş', url: panelUrl }]] : []

  async function adminIds() {
    const rows = await db.select({ id: botUsers.telegramId }).from(botUsers).where(and(eq(botUsers.isAdmin, true), sql`${botUsers.blockedAt} IS NULL`))
    return [...new Set([...(config.bot?.adminIds ?? []), ...rows.map((r) => String(r.id))])]
  }

  async function load(id) {
    const [r] = await db
      .select({ o: po, promo: schema.promoCodes.code, u: { id: users.id, name: users.name, email: users.email, phone: users.phone, telegramUsername: users.telegramUsername, coins: users.coins } })
      .from(po)
      .leftJoin(users, eq(users.id, po.userId))
      .leftJoin(schema.promoCodes, eq(schema.promoCodes.id, po.promoCodeId))
      .where(eq(po.id, id))
      .limit(1)
    if (!r) return null
    const [prev] = await db
      .select({ n: count(), som: sum(po.amount) })
      .from(po)
      .where(and(eq(po.userId, r.o.userId), eq(po.status, 'approved'), sql`${po.id} <> ${id}`))
    return { ...r, prev: { n: Number(prev?.n ?? 0), som: Number(prev?.som ?? 0) } }
  }

  const byName = (by) => (by?.via === 'bot' ? `${esc(by.name || 'admin')} (bot)` : 'web admin panel')

  function statusLine(o, by) {
    if (o.status === 'approved') return `✅ <b>Tasdiqlandi</b> — ${o.coins} coin qöşildi${by ? ` · ${byName(by)}` : ''}${o.reviewedAt ? ` · ${when(o.reviewedAt)}` : ''}`
    if (o.status === 'rejected') return `❌ <b>Rad etildi</b>${by ? ` · ${byName(by)}` : ''}\nSabab: ${esc(o.reason)}`
    if (o.status === 'cancelled') return `🗑 <b>Öçirildi</b>${by ? ` · ${byName(by)}` : ''}${o.reason ? `\nIzoh: ${esc(o.reason)}` : ''}`
    return '⏳ <b>Tekşirilişi kutilmoqda</b> — pul kartaga tuşganini tekşiring'
  }

  function caption({ o, u, promo, prev }, by) {
    const card = o.card?.number ? ` •••• ${esc(String(o.card.number).slice(-4))}` : ''
    const price = o.discount ? `${som(o.amount)} söm <s>${som(o.listAmount)}</s>` : `${som(o.amount)} söm`
    const contact = [u?.phone && `📱 ${esc(u.phone)}`, u?.email && `📧 ${esc(u.email)}`, u?.telegramUsername && `💬 @${esc(u.telegramUsername)}`].filter(Boolean).join(' · ')
    return [
      `💳 <b>${o.status === 'pending' ? 'Yangi tölov çeki' : 'Tölov çeki'}</b> · ${esc(String(o.method).toUpperCase())}${card}`,
      '',
      `🪙 <b>${som(o.coins)} coin</b> — <b>${price}</b>${o.pack ? ` · paket ${esc(o.pack)}` : ''}`,
      o.discount ? `🏷 Promokod ${esc(promo ?? '')} −${o.discount}%` : null,
      `👤 ${esc(u?.name || '—')}`,
      contact || null,
      u ? `💰 Balansi: ${som(u.coins)} coin · Avvalgi tölovlari: ${prev.n ? `${prev.n} ta (${som(prev.som)} söm)` : 'yöq'}` : null,
      o.note ? `📝 ${esc(o.note)}` : null,
      `🕒 ${when(o.createdAt)} · <code>${esc(o.id)}</code>`,
      '',
      statusLine(o, by),
    ]
      .filter((x) => x !== null)
      .join('\n')
      .slice(0, 1024)
  }

  const pendingKb = (o) => ({
    inline_keyboard: [
      [
        { text: '✅ Tasdiqlaş', callback_data: `pay:ok:${o.id}` },
        { text: '❌ Rad etiş', callback_data: `pay:no:${o.id}` },
      ],
      ...webRow,
    ],
  })
  const confirmKb = (o) => ({
    inline_keyboard: [
      [{ text: `✅ Ha, ${o.coins} coin qöşilsin`, callback_data: `pay:yes:${o.id}` }],
      [{ text: '↩️ Orqaga', callback_data: `pay:back:${o.id}` }],
    ],
  })
  const reasonsKb = (o) => ({
    inline_keyboard: [
      ...REJECT_REASONS.map((r, i) => [{ text: r, callback_data: `pay:rs:${i}:${o.id}` }]),
      [{ text: '✍️ Boşqa sabab yoziş', callback_data: `pay:rx:${o.id}` }],
      [{ text: '↩️ Orqaga', callback_data: `pay:back:${o.id}` }],
    ],
  })
  const doneKb = () => ({ inline_keyboard: webRow })

  /** Edits one copy: a photo / document caption, or a plain text message. */
  function edit(m, text, markup) {
    const base = { chat_id: m.chat, message_id: m.msg, parse_mode: 'HTML', reply_markup: markup }
    return m.kind === 'text'
      ? api.call('editMessageText', { ...base, text, link_preview_options: { is_disabled: true } })
      : api.call('editMessageCaption', { ...base, caption: text })
  }

  /** The receipt as a photo Telegram can show (HEIC is turned into JPEG), else as the original file. */
  async function sendReceipt(chat, file, id, text, markup) {
    const extra = { caption: text, parse_mode: 'HTML', reply_markup: markup }
    if (file) {
      if (file.mime.startsWith('image/')) {
        try {
          const photo = PHOTO_TYPES.has(file.ext) && file.bytes.length <= 9_500_000 ? file : { bytes: await sharp(file.bytes, { limitInputPixels: 100_000_000 }).rotate().resize(2560, 2560, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer(), mime: 'image/jpeg', ext: 'jpg' }
          const m = await api.sendPhoto(chat, photo.bytes, `chek-${id}.${photo.ext}`, extra, { mime: photo.mime })
          return { chat: String(chat), msg: m.message_id, kind: 'photo' }
        } catch (err) {
          if (err.status === 403 || (err.status === 400 && /chat not found/i.test(err.message))) throw err
          log?.warn({ err, id }, 'bot payments: receipt as photo failed, sending the file')
        }
      }
      const m = await api.sendDocument(chat, file.bytes, `chek-${id}.${file.ext}`, extra, { mime: file.mime })
      return { chat: String(chat), msg: m.message_id, kind: 'doc' }
    }
    const m = await api.sendMessage(chat, `${text}\n\n⚠️ Çek fayli topilmadi.`, { reply_markup: markup, link_preview_options: { is_disabled: true } })
    return { chat: String(chat), msg: m.message_id, kind: 'text' }
  }

  /**
   * Sends a receipt to the bot admins (or only to `to`). New copies are added to the order's
   * bot_messages so a later decision updates them too.
   */
  async function announce(id, { to } = {}) {
    const data = await load(id)
    if (!data) return 0
    const chats = to ? [to] : await adminIds()
    if (!chats.length) return 0
    const file = await review.receipt(id).catch((err) => {
      log?.warn({ err, id }, 'bot payments: receipt not readable')
      return null
    })
    const text = caption(data)
    const markup = data.o.status === 'pending' ? pendingKb(data.o) : doneKb()
    const sent = []
    for (const chat of chats) {
      try {
        sent.push(await sendReceipt(chat, file, id, text, markup))
      } catch (err) {
        log?.warn({ err, chat, id }, 'bot payments: admin not reachable')
      }
    }
    if (sent.length) await db.update(po).set({ botMessages: sql`coalesce(${po.botMessages}, '[]'::jsonb) || ${JSON.stringify(sent)}::jsonb` }).where(eq(po.id, id))
    return sent.length
  }

  /** After a decision anywhere: every admin's copy shows it, without buttons. */
  async function refresh(row, by) {
    const data = await load(row.id)
    if (!data) return
    const text = caption(data, by)
    const markup = data.o.status === 'pending' ? pendingKb(data.o) : doneKb()
    for (const m of data.o.botMessages ?? []) await edit(m, text, markup).catch(() => {})
  }
  review.onChange(refresh)

  const nameOf = (q) => (q.from.username ? `@${q.from.username}` : [q.from.first_name, q.from.last_name].filter(Boolean).join(' ') || String(q.from.id))

  return {
    announce,
    refresh,

    /** 🛠 → 💳 Tölovlar: how many wait, and those receipts sent here again (oldest first). */
    async pendingView(chatId) {
      const rows = await db.select({ id: po.id }).from(po).where(eq(po.status, 'pending')).orderBy(asc(po.createdAt)).limit(10)
      const [{ n }] = await db.select({ n: count() }).from(po).where(eq(po.status, 'pending'))
      const total = Number(n)
      await api.sendMessage(chatId, total ? `💳 <b>Tekşirilişi kutilayotgan tölovlar: ${total} ta</b>${total > rows.length ? `\nEng eski ${rows.length} tasi quyida.` : ''}` : '💳 Tekşirilişi kutilayotgan tölov yöq.', {
        reply_markup: { inline_keyboard: [...webRow, [{ text: '🛠 Admin panel', callback_data: 'adm:panel' }]] },
        link_preview_options: { is_disabled: true },
      })
      for (const r of rows) await announce(r.id, { to: String(chatId) })
    },

    /** A reason typed after «✍️ Boşqa sabab». true when the message was taken. */
    async onMessage(msg, bu, isAdmin) {
      const w = waiting.get(bu.telegramId)
      if (!w) return false
      if (Date.now() - w.at > WAIT_MS || !isAdmin) {
        waiting.delete(bu.telegramId)
        return false
      }
      const text = String(msg.text ?? '').trim()
      if (text === '/cancel') {
        waiting.delete(bu.telegramId)
        await api.sendMessage(msg.chat.id, 'Bekor qilindi — tölov kutilayotganlar orasida qoldi.')
        return true
      }
      if (text.length < 2 || text.startsWith('/')) {
        await api.sendMessage(msg.chat.id, 'Rad etiş sababini matn bilan yozing (foydalanuvçi uni öqiydi). Bekor qiliş: /cancel')
        return true
      }
      waiting.delete(bu.telegramId)
      const by = { via: 'bot', name: msg.from.username ? `@${msg.from.username}` : msg.from.first_name }
      try {
        await review.reject(w.id, text, by)
        await api.sendMessage(msg.chat.id, '❌ Tölov rad etildi, foydalanuvçiga sababi yuborildi.')
      } catch (err) {
        if (!err.code) throw err
        await api.sendMessage(msg.chat.id, `⚠️ ${esc(err.message)}`)
      }
      return true
    },

    async onCallback(q, bu, isAdmin) {
      const ack = (text, alert = false) => api.call('answerCallbackQuery', { callback_query_id: q.id, ...(text ? { text, show_alert: alert } : {}) }).catch(() => {})
      if (!isAdmin) return ack('Ruxsat yöq')
      const [, action, a, b] = String(q.data).split(':')
      const id = action === 'rs' ? b : a
      const data = id ? await load(id) : null
      if (!data) return ack('Tölov topilmadi', true)
      const { o } = data
      const here = q.message ? { chat: q.message.chat.id, msg: q.message.message_id, kind: q.message.photo || q.message.document ? 'photo' : 'text' } : null
      const setKb = (markup) => here && api.call('editMessageReplyMarkup', { chat_id: here.chat, message_id: here.msg, reply_markup: markup }).catch(() => {})
      const by = { via: 'bot', name: nameOf(q) }

      if (o.status !== 'pending' && action !== 'back') {
        await ack(o.status === 'approved' ? 'Bu tölov allaqaçon tasdiqlangan' : o.status === 'rejected' ? 'Bu tölov allaqaçon rad etilgan' : 'Bu tölov öçirilgan', true)
        if (here) await edit(here, caption(data), doneKb()).catch(() => {})
        return
      }
      if (action === 'back') {
        waiting.delete(bu.telegramId)
        await ack()
        return setKb(o.status === 'pending' ? pendingKb(o) : doneKb())
      }
      if (action === 'ok') {
        await ack()
        return setKb(confirmKb(o))
      }
      if (action === 'no') {
        await ack()
        return setKb(reasonsKb(o))
      }
      if (action === 'yes') {
        try {
          const res = await review.approve(o.id, by)
          return ack(`✅ Tasdiqlandi: ${o.coins} coin qöşildi. Yangi balans: ${res.balance}`, true)
        } catch (err) {
          if (!err.code) throw err
          return ack(err.message, true)
        }
      }
      if (action === 'rs' || action === 'rx') {
        if (action === 'rx') {
          waiting.set(bu.telegramId, { id: o.id, at: Date.now() })
          await ack()
          return api.sendMessage(q.from.id, `✍️ <code>${esc(o.id)}</code> tölovni rad etiş sababini yozing — foydalanuvçi aynan şu matnni öqiydi.\nBekor qiliş: /cancel`, {
            reply_markup: { force_reply: true, input_field_placeholder: 'Rad etiş sababi' },
          })
        }
        const reason = REJECT_REASONS[Number(a)]
        if (!reason) return ack()
        try {
          await review.reject(o.id, reason, by)
          return ack('❌ Rad etildi, foydalanuvçiga sababi yuborildi')
        } catch (err) {
          if (!err.code) throw err
          return ack(err.message, true)
        }
      }
      return ack()
    },
  }
}
