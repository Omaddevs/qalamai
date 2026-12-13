// Instagram auto-replies (admin «Integratsiya»): limits and the starting texts of a new chat-bot.
// Read by the server (validation) and the admin panel (form, counters).
export const IG_TEXT_MAX = 500
/** Instagram cuts button titles longer than 20 characters. */
export const IG_BUTTON_MAX = 20
export const IG_KEYWORDS_MAX = 50
export const IG_KEYWORD_MAX = 60
export const IG_REPLIES_MAX = 10
export const IG_REPLY_MAX = 300
export const IG_RULE_NAME_MAX = 80
export const IG_REMIND_MINUTES = [5, 10, 30, 60, 180]

export const IG_SCOPES = ['instagram_business_basic', 'instagram_business_manage_messages', 'instagram_business_manage_comments']
export const IG_WEBHOOK_FIELDS = ['comments', 'messages', 'messaging_postbacks']

export function igRuleDefaults(username = '') {
  return {
    name: 'Kalit sözli çat-bot',
    active: true,
    triggers: { comment: true, dm: false, share: false },
    match: 'keywords',
    keywords: [],
    exact: false,
    mediaScope: 'all',
    mediaIds: [],
    followCheck: false,
    steps: {
      greeting: { text: 'Assalomu aleykum!\nSaytimizga kirib foydalaniş uçun tugmani bosing', button: 'Saytga kiriş' },
      notFollowing: { text: `Obunani körmayapman 😔 Saytni oliş uçun obuna böling${username ? ` @${username}` : ''}`, button: '✅ Tugallandi' },
      final: { text: 'Zör! Quyidagi tugmani bosing va saytdan foydalanişni boşlang 👇', button: 'Saytga kiriş', url: 'https://qalamai.uz/', image: null },
    },
    commentReplies: { enabled: true, texts: ['Directga yuborildi 😊'] },
    reminder: { enabled: false, minutes: 10, text: '10 daqiqa ötdi va men hali ham tugmani bosişingizni kutmoqdaman 😊👌' },
  }
}

/** Lower-case, Cyrillic/Latin spacing tidied — what a keyword and a comment are compared as. */
export const igNormalize = (s) =>
  String(s ?? '')
    .toLocaleLowerCase('uz')
    .replace(/[‘’ʻʼ`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()

/** Does this text start the rule? exact: the whole text is one of the words; otherwise it contains one. */
export function igMatches(text, { match, keywords, exact }) {
  if (match === 'any') return true
  const t = igNormalize(text)
  if (!t) return false
  return (keywords ?? []).some((k) => {
    const w = igNormalize(k)
    if (!w) return false
    if (exact) return t === w
    return t.includes(w)
  })
}
