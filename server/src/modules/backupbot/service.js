// The backup bot (BACKUP_BOT_TOKEN): sends the encrypted backups (every 3 hours) and obeys only its owner.
//   · owner: a Telegram id in BACKUP_BOT_OWNER_IDS, or whoever sends the admin panel password in a private chat;
//   · the owner adds the bot to a group or channel (buttons in /start) → that chat receives the backups;
//     anyone else who adds it gets the bot leaving at once;
//   · /chats lists the chats with a remove button, /test posts a test message to each.
// State lives in admin_settings under 'backupBot': { owners: [id], chats: [{ id, title, type }] }.
// deploy/backup.sh hands the files over through src/scripts/backup-send.js (sendBackup below).
import { timingSafeEqual } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { schema } from '../../db/index.js'
import { verifyPassword } from '../../lib/crypto.js'

const { adminSettings } = schema
const KEY = 'backupBot'
const MAX_FAILS = 5
const LOCK_MS = 15 * 60_000

const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])
const sameText = (a, b) => {
  const x = Buffer.from(String(a))
  const y = Buffer.from(String(b))
  return x.length === y.length && timingSafeEqual(x, y)
}

/** Read / write the bot's saved state. */
export function backupState(db) {
  return {
    async get() {
      const [row] = await db.select().from(adminSettings).where(eq(adminSettings.key, KEY)).limit(1)
      const v = row?.value ?? {}
      return { owners: Array.isArray(v.owners) ? v.owners.map(String) : [], chats: Array.isArray(v.chats) ? v.chats : [] }
    },
    async set(value) {
      await db
        .insert(adminSettings)
        .values({ key: KEY, value, updatedAt: new Date() })
        .onConflictDoUpdate({ target: adminSettings.key, set: { value, updatedAt: new Date() } })
    },
  }
}

// The Bot API refuses uploads over 50 MB; a bigger file goes out in numbered parts.
const PART_BYTES = 45 * 1024 * 1024
const RETRY_MS = 5_000

/** [{ name, bytes }]: the file itself, or `name.part01-of-03`… (`cat name.part*` joins them in order). */
export function splitFile(bytes, filename, partBytes = PART_BYTES) {
  const total = Math.ceil(bytes.length / partBytes)
  if (total <= 1) return [{ name: filename, bytes }]
  const two = (n) => String(n).padStart(2, '0')
  return Array.from({ length: total }, (_, i) => ({
    name: `${filename}.part${two(i + 1)}-of-${two(total)}`,
    bytes: bytes.subarray(i * partBytes, (i + 1) * partBytes),
  }))
}

/**
 * Sends one file (in parts when it is big) to every saved chat; each part gets a second try.
 * Returns { sent, parts, failed: [{ chat, error }] }: a chat counts as sent only with all its parts.
 * Throws NO_CHATS when nothing is set up yet.
 */
export async function sendBackup({ db, api, bytes, filename, caption, partBytes = PART_BYTES, retryMs = RETRY_MS }) {
  const { chats } = await backupState(db).get()
  if (!chats.length) {
    const err = new Error('no backup chats')
    err.code = 'NO_CHATS'
    throw err
  }
  const parts = splitFile(bytes, filename, partBytes)
  let sent = 0
  const failed = []
  for (const chat of chats) {
    try {
      for (const [i, part] of parts.entries()) {
        const text = parts.length > 1 ? `${caption} · qism ${i + 1}/${parts.length}` : caption
        const send = () => api.sendDocument(chat.id, part.bytes, part.name, { caption: text, disable_notification: true })
        await send().catch(async () => {
          await new Promise((done) => setTimeout(done, retryMs))
          return send()
        })
      }
      sent++
    } catch (err) {
      failed.push({ chat, error: err.message })
    }
  }
  return { sent, parts: parts.length, failed }
}

/** Posts a failure alert to every owner in private; when none can be reached, to the backup chats. */
export async function alertOwners({ db, api, text, ownerIds = [] }) {
  const { owners, chats } = await backupState(db).get()
  let sent = 0
  const post = (id) => api.sendMessage(id, text).then(() => sent++, () => {})
  for (const id of new Set([...ownerIds, ...owners])) await post(id)
  if (!sent) for (const chat of chats) await post(chat.id)
  return sent
}

export function createBackupBot({ db, api, config, log }) {
  const state = backupState(db)
  const fixedOwners = config.backupBot?.ownerIds ?? []
  const waitingPassword = new Map() // telegram id → asked at
  const fails = new Map() // telegram id → [timestamps]
  let username = null

  const send = (chatId, text, extra = {}) => api.sendMessage(chatId, text, { disable_web_page_preview: true, ...extra })

  async function isOwner(id) {
    const sid = String(id)
    if (fixedOwners.includes(sid)) return true
    return (await state.get()).owners.includes(sid)
  }

  async function passwordOk(password) {
    const [row] = await db.select().from(adminSettings).where(eq(adminSettings.key, 'auth')).limit(1)
    if (row?.value?.hash) return verifyPassword(password, row.value.hash)
    return Boolean(config.admin?.password) && sameText(password, config.admin.password)
  }

  async function botName() {
    if (!username) username = (await api.getMe())?.username ?? null
    return username
  }

  async function menu(chatId) {
    const name = await botName()
    const { chats } = await state.get()
    const rights = 'post_messages+delete_messages'
    const rows = name
      ? [
          [{ text: '➕ Guruhga qöşiş', url: `https://t.me/${name}?startgroup=backup&admin=${rights}` }],
          [{ text: '➕ Kanalga qöşiş', url: `https://t.me/${name}?startchannel=backup&admin=${rights}` }],
        ]
      : []
    rows.push([{ text: `📋 Çatlar (${chats.length})`, callback_data: 'bk:chats' }, { text: '🧪 Sinov', callback_data: 'bk:test' }])
    return send(
      chatId,
      [
        '🗄 <b>QalamAI zaxira boti</b>',
        '',
        'Har 3 soatda şifrlangan baza nusxasi, kuniga bir marta esa fayllar nusxasi ham şu bot qöşilgan barça guruh va kanallarga keladi.',
        '',
        'Guruh yoki kanal qöşiş uçun pastdagi tugmani bosing (yoki botni özingiz admin qilib qöşing) — u avtomatik eslab qolinadi.',
        'Bot guruhda allaqaçon bölsa, şu guruhning özida /ulash deb yozing.',
        'Boşqa odam qöşsa, bot özi çiqib ketadi.',
      ].join('\n'),
      { reply_markup: { inline_keyboard: rows } },
    )
  }

  async function listChats(chatId) {
    const { chats } = await state.get()
    if (!chats.length) return send(chatId, 'Hali birorta guruh yoki kanal yöq. /start → «➕ Guruhga qöşiş».')
    return send(chatId, `📋 <b>Zaxira keladigan çatlar</b>\n\n${chats.map((c, i) => `${i + 1}. ${esc(c.title)} · ${c.type} · <code>${c.id}</code>`).join('\n')}`, {
      reply_markup: { inline_keyboard: chats.map((c) => [{ text: `❌ ${String(c.title).slice(0, 40)}`, callback_data: `bk:rm:${c.id}` }]) },
    })
  }

  async function testChats(chatId) {
    const { chats } = await state.get()
    if (!chats.length) return send(chatId, 'Hali birorta guruh yoki kanal yöq.')
    const lines = []
    for (const c of chats) {
      try {
        await api.sendMessage(c.id, '🧪 Sinov: QalamAI zaxiralari shu yerga keladi.')
        lines.push(`✅ ${esc(c.title)}`)
      } catch (err) {
        lines.push(`❌ ${esc(c.title)} — ${esc(err.message)}`)
      }
    }
    return send(chatId, lines.join('\n'))
  }

  async function addChat(chat) {
    const s = await state.get()
    const entry = { id: String(chat.id), title: chat.title ?? chat.username ?? String(chat.id), type: chat.type }
    const chats = s.chats.filter((c) => String(c.id) !== entry.id)
    chats.push(entry)
    await state.set({ ...s, chats })
    return entry
  }

  async function removeChat(id) {
    const s = await state.get()
    const chats = s.chats.filter((c) => String(c.id) !== String(id))
    if (chats.length === s.chats.length) return false
    await state.set({ ...s, chats })
    return true
  }

  async function notifyOwners(text) {
    const s = await state.get()
    for (const id of new Set([...fixedOwners, ...s.owners])) await send(id, text).catch(() => {})
  }

  /** The bot was added to / removed from a group or channel. */
  async function onMembership(u) {
    const chat = u.chat
    if (chat.type === 'private') return
    const status = u.new_chat_member?.status
    const inside = status === 'member' || status === 'administrator'
    if (!inside) {
      if (await removeChat(chat.id)) await notifyOwners(`➖ Bot «${esc(chat.title)}» dan çiqarildi — u yerga endi zaxira kelmaydi.`)
      return
    }
    // a channel never says "member": the bot is an administrator there or nothing
    if (!(await isOwner(u.from?.id))) {
      log.warn({ chat: chat.id, by: u.from?.id }, 'backup bot: added by a stranger, leaving')
      // say why before going, so the owner who used a second account is not left guessing
      if (chat.type !== 'channel') {
        await api.sendMessage(chat.id, '⛔ Bu shaxsiy zaxira boti: uni faqat egasi qöşa oladi. Egasi bölsangiz, avval botga şaxsiy yozib admin panel parolini yuboring, keyin qayta qöşing.').catch(() => {})
      }
      await api.call('leaveChat', { chat_id: chat.id }).catch(() => {})
      return
    }
    const entry = await addChat(chat)
    await api.sendMessage(chat.id, '✅ QalamAI zaxiralari endi shu yerga keladi (har 3 soatda, şifrlangan).').catch(() => {})
    const warn = chat.type === 'channel' || status === 'administrator' ? '' : '\n\nℹ️ Guruhda botni admin qilsangiz, xabar yuboriş huquqi yöqolmaydi.'
    await notifyOwners(`➕ <b>${esc(entry.title)}</b> (${entry.type}) qöşildi. Zaxiralar shu yerga ham keladi.${warn}`)
  }

  /**
   * "/ulash" written in a group the bot is already in. Telegram sends no my_chat_member when the bot was a
   * member before (e.g. an old group of the same bot), so such a group is never remembered without this.
   */
  async function onGroupCommand(msg) {
    const text = String(msg.text ?? '').trim()
    const m = /^\/(ulash|backup|start)(?:@(\w+))?(?:\s|$)/i.exec(text)
    if (!m) return
    if (m[2] && m[2].toLowerCase() !== String((await botName()) ?? '').toLowerCase()) return // meant for another bot
    if (!(await isOwner(msg.from.id))) {
      if (m[1].toLowerCase() === 'start') return
      return api.sendMessage(msg.chat.id, '⛔ Bu buyruq faqat bot egasi uçun.').catch(() => {})
    }
    const known = (await state.get()).chats.some((c) => String(c.id) === String(msg.chat.id))
    const entry = await addChat(msg.chat)
    await api.sendMessage(msg.chat.id, known ? '✅ Bu guruh allaqaçon ulangan: zaxiralar shu yerga keladi.' : '✅ QalamAI zaxiralari endi shu yerga keladi (har 3 soatda, şifrlangan).').catch(() => {})
    if (!known) await notifyOwners(`➕ <b>${esc(entry.title)}</b> (${entry.type}) /ulash orqali qöşildi. Zaxiralar shu yerga ham keladi.`)
  }

  async function onPrivate(msg) {
    const id = String(msg.from.id)
    const text = String(msg.text ?? '').trim()
    if (await isOwner(id)) {
      waitingPassword.delete(id)
      if (/^\/chats\b/.test(text)) return listChats(msg.chat.id)
      if (/^\/test\b/.test(text)) return testChats(msg.chat.id)
      return menu(msg.chat.id)
    }

    const recent = (fails.get(id) ?? []).filter((t) => Date.now() - t < LOCK_MS)
    if (recent.length >= MAX_FAILS) return send(msg.chat.id, '⛔ Juda köp notöğri uriniş. 15 daqiqadan keyin qayta urinib köring.')

    if (waitingPassword.has(id) && text && !text.startsWith('/')) {
      waitingPassword.delete(id)
      // the password must not stay in the chat history
      api.call('deleteMessage', { chat_id: msg.chat.id, message_id: msg.message_id }).catch(() => {})
      if (!(await passwordOk(text))) {
        fails.set(id, [...recent, Date.now()])
        log.warn({ telegramId: id }, 'backup bot: wrong password')
        return send(msg.chat.id, '❌ Parol notöğri.')
      }
      fails.delete(id)
      const s = await state.get()
      await state.set({ ...s, owners: [...new Set([...s.owners, id])] })
      log.info({ telegramId: id }, 'backup bot: new owner')
      await send(msg.chat.id, '✅ Endi bu bot sizga böysunadi.')
      return menu(msg.chat.id)
    }

    waitingPassword.set(id, Date.now())
    return send(msg.chat.id, '🔐 Bu shaxsiy bot. Egasi bölsangiz, QalamAI admin panel parolini yuboring.')
  }

  async function onCallback(q) {
    const ack = (text) => api.call('answerCallbackQuery', { callback_query_id: q.id, ...(text ? { text } : {}) }).catch(() => {})
    if (!(await isOwner(q.from.id))) return ack('Ruxsat yöq')
    const chatId = q.message?.chat?.id ?? q.from.id
    if (q.data === 'bk:chats') {
      await ack()
      return listChats(chatId)
    }
    if (q.data === 'bk:test') {
      await ack('Yuborilmoqda…')
      return testChats(chatId)
    }
    const rm = /^bk:rm:(-?\d+)$/.exec(q.data ?? '')
    if (rm) {
      await removeChat(rm[1])
      await api.call('leaveChat', { chat_id: rm[1] }).catch(() => {})
      await ack('Olib taşlandi')
      return listChats(chatId)
    }
    return ack()
  }

  return {
    async handleUpdate(u) {
      if (u.my_chat_member) return onMembership(u.my_chat_member)
      if (u.callback_query) return onCallback(u.callback_query)
      const msg = u.message
      if (msg?.chat?.type === 'private' && msg.from && !msg.from.is_bot) return onPrivate(msg)
      if ((msg?.chat?.type === 'group' || msg?.chat?.type === 'supergroup') && msg.from && !msg.from.is_bot) return onGroupCommand(msg)
    },
    async setup() {
      await api.call('setMyCommands', {
        commands: [
          { command: 'start', description: 'Menyu' },
          { command: 'chats', description: 'Zaxira keladigan çatlar' },
          { command: 'test', description: 'Sinov xabari' },
        ],
        scope: { type: 'all_private_chats' },
      })
      await api.call('setMyCommands', {
        commands: [{ command: 'ulash', description: 'Zaxiralarni shu guruhga yuboriş' }],
        scope: { type: 'all_group_chats' },
      })
    },
  }
}
