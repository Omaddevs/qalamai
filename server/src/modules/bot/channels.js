// Compulsory subscription: channels (or groups) the admin lists; a user must be a member of every one
// before using the bot. Stored in admin_settings 'bot'.channels = [{ id, title, username, link }].
// The bot has to be an administrator there — otherwise Telegram does not say who is a member.
import { eq } from 'drizzle-orm'
import { schema } from '../../db/index.js'

const { adminSettings } = schema
const KEY = 'bot'
const CACHE_MS = 15_000
/** A user found in every channel is not asked again for this long. */
const OK_MS = 5 * 60_000
const MEMBER = new Set(['creator', 'administrator', 'member'])

export class ChannelError extends Error {}

/**
 * What the admin sent → a chat reference for getChat: '-100…' / '@name' / a t.me link / a post
 * forwarded from the channel. null when it is none of these.
 */
export function chatRef(msg) {
  const fwd = msg.forward_origin?.chat ?? msg.forward_from_chat
  if (fwd?.id) return String(fwd.id)
  const text = String(msg.text ?? '').trim()
  if (/^-?\d{5,20}$/.test(text)) return text
  const at = /^@([A-Za-z][\w]{3,31})$/.exec(text)
  if (at) return `@${at[1]}`
  const link = /^(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.me\/(\+|joinchat\/)?([\w-]+)/i.exec(text)
  if (link) return link[1] ? 'private-link' : `@${link[2]}`
  return null
}

export function createChannels({ db, api, log }) {
  let cache = null
  const ok = new Map() // telegramId → { at, key }

  async function all() {
    if (cache && Date.now() - cache.at < CACHE_MS) return cache.value
    const [row] = await db.select().from(adminSettings).where(eq(adminSettings.key, KEY)).limit(1)
    const value = Array.isArray(row?.value?.channels) ? row.value.channels : []
    cache = { at: Date.now(), value }
    return value
  }

  async function save(channels) {
    const [row] = await db.select().from(adminSettings).where(eq(adminSettings.key, KEY)).limit(1)
    const value = { ...(row?.value ?? {}), channels }
    await db
      .insert(adminSettings)
      .values({ key: KEY, value, updatedAt: new Date() })
      .onConflictDoUpdate({ target: adminSettings.key, set: { value, updatedAt: new Date() } })
    cache = { at: Date.now(), value: channels }
    ok.clear()
    return channels
  }

  return {
    all,

    /** Adds the channel the admin's message names. Throws ChannelError with an Uzbek reason. */
    async add(msg) {
      const ref = chatRef(msg)
      if (ref === 'private-link') throw new ChannelError('Yopiq kanalning taklif havolasidan kanalni aniqlab bölmaydi. Kanal ID sini (-100…) yuboring yoki kanaldagi istalgan postni şu yerga forward qiling.')
      if (!ref) throw new ChannelError('Tuşunmadim. Kanal havolasini (https://t.me/kanal), @kanal yoki kanal ID sini (-100…) yuboring, yoki kanaldan post forward qiling.')
      let chat
      try {
        chat = await api.call('getChat', { chat_id: ref })
      } catch {
        throw new ChannelError('Kanal topilmadi. Manzil töğrimi va bot kanalga admin qilinganmi, tekşiring.')
      }
      if (!['channel', 'supergroup', 'group'].includes(chat.type)) throw new ChannelError('Bu kanal yoki guruh emas.')
      const me = await api.getMe()
      const mine = await api.call('getChatMember', { chat_id: chat.id, user_id: me.id }).catch(() => null)
      if (mine?.status !== 'administrator') throw new ChannelError(`Bot «${chat.title}» da admin emas. Avval botni kanalga admin qiling, keyin qayta yuboring.`)
      let link = chat.username ? `https://t.me/${chat.username}` : chat.invite_link
      if (!link) link = await api.call('exportChatInviteLink', { chat_id: chat.id }).catch(() => null)
      if (!link) throw new ChannelError('Kanal havolasini olib bölmadi: botga «Invite users via link» huquqini bering.')
      const list = await all()
      const item = { id: String(chat.id), title: String(chat.title ?? chat.username ?? chat.id).slice(0, 100), username: chat.username ?? null, link }
      await save([...list.filter((c) => c.id !== item.id), item])
      return item
    },

    async remove(id) {
      const list = await all()
      await save(list.filter((c) => c.id !== String(id)))
    },

    /** Channels this user is not a member of (none when there are no channels). */
    async missing(telegramId) {
      const list = await all()
      if (!list.length) return []
      const key = list.map((c) => c.id).join(',')
      const seen = ok.get(telegramId)
      if (seen && seen.key === key && Date.now() - seen.at < OK_MS) return []
      const out = []
      for (const c of list) {
        try {
          const m = await api.call('getChatMember', { chat_id: c.id, user_id: Number(telegramId) })
          if (!(MEMBER.has(m.status) || (m.status === 'restricted' && m.is_member))) out.push(c)
        } catch (err) {
          // the bot lost its rights there: do not lock everyone out because of it
          log?.warn({ err, channel: c.id }, 'bot: subscription check failed')
        }
      }
      if (!out.length) ok.set(telegramId, { at: Date.now(), key })
      return out
    },

    forget: (telegramId) => ok.delete(telegramId),
  }
}
