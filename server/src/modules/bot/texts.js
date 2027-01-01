// Words and keyboards of the QalamAI bot in the user's language (texts: server/src/i18n/msg/bot.js).
import { DEFAULT_LANG, LANGS, formatDate, isLang, pickLang, translate } from '../../../../shared/i18n.js'
import dict from '../../i18n/msg/bot.js'

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])

/** Text `key` (without the "bot." prefix) in `lang`. String values are HTML-escaped; numbers are left as they are. */
export function tx(lang, key, vars = {}) {
  const safe = Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, typeof v === 'string' ? esc(v) : v]))
  return translate(dict, `bot.${key}`, safe, isLang(lang) ? lang : DEFAULT_LANG)
}

/** Same text without HTML (button labels, share text). */
export const plain = (lang, key, vars = {}) => translate(dict, `bot.${key}`, vars, isLang(lang) ? lang : DEFAULT_LANG)

/** Language of a Telegram user who has not picked one yet. */
export const langFromTelegram = (code) => (code ? pickLang(String(code).toLowerCase() === 'uz' ? 'uz' : code) : DEFAULT_LANG)

/** The site's document types behind the bot's buttons: `type` is the stable type id, `action` its price (shared/coins.js). */
export const BOT_TYPES = [
  { id: 'kurs', type: 'Kurs işi', action: 'kurs-ishi' }, // i18n-ignore (type id)
  { id: 'mustaqil', type: 'Mustaqil iş', action: 'mustaqil-ish' }, // i18n-ignore (type id)
  { id: 'referat', type: 'Referat', action: 'referat' },
  { id: 'prezentatsiya', type: 'Prezentatsiya', action: 'prezentatsiya' },
  { id: 'diplom', type: 'Diplom işi', action: 'diplom' }, // i18n-ignore (type id)
  { id: 'dissertatsiya', type: 'Dissertatsiya', action: 'dissertatsiya' },
  { id: 'maqola', type: 'Maqola', action: 'maqola' },
]
const TYPE_BY_ID = Object.fromEntries(BOT_TYPES.map((x) => [x.id, x]))
export const botType = (id) => TYPE_BY_ID[id] ?? null

/** The site's tools behind the bot's buttons: the file studio, image → PNG, the alphabet converter, «Test yaratiş». */
export const BOT_TOOLS = ['files', 'png', 'alifbo', 'test']

/** Menu buttons other than the types. */
const MENU_KEYS = ['balanceBtn', 'promosBtn', 'inviteBtn', 'langBtn']

/** Uzbek scripts for the alphabet buttons, each written in itself (the same in every language). */
export const SCRIPT_BUTTONS = [
  { id: 'cyr', text: 'Кирилл' }, // i18n-ignore (script name)
  { id: 'new', text: 'Lotin: ö ğ ş ç' }, // i18n-ignore (script name)
  { id: 'old', text: 'Lotin: oʻ gʻ sh ch' }, // i18n-ignore (script name)
]

/** Every language's label of every menu button → what it means. Old keyboards keep working after a language change. */
const BUTTONS = new Map()
for (const { id: lang } of LANGS) {
  for (const t of BOT_TYPES) BUTTONS.set(plain(lang, `type.${t.id}`), { type: t.id })
  for (const id of BOT_TOOLS) BUTTONS.set(plain(lang, `tool.${id}`), { tool: id })
  for (const k of MENU_KEYS) BUTTONS.set(plain(lang, k), { action: k })
}
export const buttonOf = (text) => BUTTONS.get(String(text ?? '').trim()) ?? null

/** The main reply keyboard (the AI types two by two, the free tools, then the account buttons). */
export function mainKeyboard(lang) {
  const b = (key) => ({ text: plain(lang, key) })
  return {
    keyboard: [
      [b('type.kurs'), b('type.mustaqil')],
      [b('type.referat'), b('type.prezentatsiya')],
      [b('tool.test')],
      [b('type.diplom'), b('type.dissertatsiya')],
      [b('type.maqola'), b('tool.files')],
      [b('tool.png'), b('tool.alifbo')],
      [b('balanceBtn'), b('promosBtn')],
      [b('inviteBtn'), b('langBtn')],
    ],
    resize_keyboard: true,
    is_persistent: true,
  }
}

/** First screen: the three main languages and «more». */
export const FIRST_LANGS = ['uz', 'ru', 'en']
const FLAG = {
  uz: '🇺🇿', 'uz-cyrl': '🇺🇿', ru: '🇷🇺', en: '🇬🇧', kk: '🇰🇿', ky: '🇰🇬', tg: '🇹🇯', zh: '🇨🇳', hi: '🇮🇳', es: '🇪🇸', fr: '🇫🇷',
  ar: '🇸🇦', bn: '🇧🇩', pt: '🇧🇷', ur: '🇵🇰', id: '🇮🇩', de: '🇩🇪', ja: '🇯🇵', tr: '🇹🇷', ko: '🇰🇷', vi: '🇻🇳', it: '🇮🇹', fa: '🇮🇷', pl: '🇵🇱', uk: '🇺🇦',
}
const langButton = (l) => ({ text: `${FLAG[l.id] ?? '🌐'} ${l.name}${l.note && l.id !== 'zh' ? ` (${l.note})` : ''}`, callback_data: `lang:${l.id}` })

export function langKeyboard(lang, { more = false } = {}) {
  if (!more) {
    return {
      inline_keyboard: [
        LANGS.filter((l) => FIRST_LANGS.includes(l.id)).map(langButton),
        [{ text: plain(lang, 'moreLangs'), callback_data: 'langs:more' }],
      ],
    }
  }
  const rest = LANGS.filter((l) => !FIRST_LANGS.includes(l.id)).map(langButton)
  const rows = []
  for (let i = 0; i < rest.length; i += 2) rows.push(rest.slice(i, i + 2))
  rows.push([{ text: plain(lang, 'back'), callback_data: 'langs:main' }])
  return { inline_keyboard: rows }
}

export const dateIn = (lang, at) => formatDate(at, isLang(lang) ? lang : DEFAULT_LANG, { weekday: 'long', day: 'numeric', month: 'long' })
