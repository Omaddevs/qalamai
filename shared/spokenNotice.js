// What the voice says for a notice — Uzbek only, by the man's voice of «AI taqdimotçi».
// Shared by the web app (src/components/LiveNotices.jsx reads it aloud) and the API, which makes the
// sound ready in its voice cache while the notice travels, so the phone does not wait for it.

const count = (v) => Math.max(0, Math.round(Number(v) || 0))
const sentence = (s) => {
  const x = String(s ?? '').replace(/\s+/g, ' ').trim().replace(/[.!?…]+$/, '')
  return x ? `${x}.` : ''
}

/** A message written by the team, cut at a sentence end so the voice never stops mid-word (the voice takes 900 characters). */
const clip = (text, max = 700) => {
  const x = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (x.length <= max) return sentence(x)
  const cut = x.slice(0, max)
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '))
  return end > max / 2 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`
}

/**
 * The Uzbek voice reads only Uzbek: Latin, or Uzbek Cyrillic. Russian (no ў қ ғ ҳ and no Uzbek endings, or ы щ) would come
 * out garbled, so such a message is announced without being read.
 */
export const isUzbek = (text) => {
  const x = String(text ?? '')
  if (!/[\u0400-\u04FF]/.test(x)) return true
  if (/[ўқғҳ]/i.test(x)) return true
  // no Uzbek-only letter: Uzbek endings and words must be there, Russian-only letters must not
  return !/[ыщ]/i.test(x) && /(лар|лари|нинг|ни|га|да|дан|ган|миз|сиз|учун|ва|янги)(?=[\s.,!?:;)]|$)/i.test(x)
}

/** What the voice says for one notice — Uzbek only (new alphabet; the server converts it for the voice). */
export function spokenUz(notice) {
  const d = notice.data ?? {}
  const balance = typeof d.balance === 'number' ? ` Endi hisobingizda ${count(d.balance)} ta tanga bor.` : '' // i18n-ignore
  switch (notice.kind) {
    case 'coins.purchase':
      if (d.payment && d.paid != null) return `Tölovingiz qisman tasdiqlandi. Çekda ${count(d.paid)} söm körindi, buyurtma esa ${count(d.expected)} söm edi. Hisobingizga ${count(d.coins)} ta tanga qöşildi.${balance}` // i18n-ignore
      return d.payment
        ? `Tabriklaymiz! Tölovingiz tasdiqlandi. Hisobingizga ${count(d.coins)} ta tanga qöşildi.${balance}` // i18n-ignore
        : `Xaridingiz uçun rahmat! Hisobingizga ${count(d.coins)} ta tanga qöşildi.${balance}` // i18n-ignore
    case 'payment.rejected':
      return `Afsuski, tölovingiz rad etildi.${d.reason ? ` Sababi: ${sentence(d.reason)}` : ''} Iltimos, qaytadan urinib köring.` // i18n-ignore
    case 'payment.cancelled':
      return `Tölovingiz bekor qilindi.${d.reason ? ` Sababi: ${sentence(d.reason)}` : ''}` // i18n-ignore
    case 'coins.grant':
      return `Sizga ${count(d.coins)} ta tanga sovğa qilindi.${balance}` // i18n-ignore
    case 'welcome.withheld':
      return `Bepul ${count(d.coins)} ta tanga har bir qurilmaga faqat bir marta beriladi. Bu qurilmada u allaqaçon olingan.` // i18n-ignore
    case 'promo.friday':
      return `Juma sovğasi! Hisobingizga ${count(d.coins)} ta tanga qöşildi.${balance}` // i18n-ignore
    case 'leaders.prize':
      return `Tabriklaymiz! Siz reytingda ${count(d.place)}-örinni egalladingiz. Hisobingizga ${count(d.coins)} ta tanga qöşildi.${balance}` // i18n-ignore
    case 'referral.reward':
      return `Döstingiz sizning havolangiz orqali röyxatdan ötdi. Hisobingizga ${count(d.coins)} ta tanga qöşildi.` // i18n-ignore
    case 'donation.thanks':
      return `Katta rahmat! Sizning ${count(d.amount)} söm yordamingiz tasdiqlandi. Siz bilan Qalam yanada yaxşilanadi.` // i18n-ignore
    case 'support.done':
      return 'Qöllab-quvvatlaş xizmatidan sizga javob keldi.' // i18n-ignore
    case 'support.reply':
      // the team's own words are read out (when they are Uzbek)
      return d.reply && isUzbek(d.reply) ? `Qöllab-quvvatlaş xizmatidan javob. ${clip(d.reply)}` : 'Qöllab-quvvatlaş xizmatidan sizga javob keldi.' // i18n-ignore
    case 'announce': {
      // an announcement from the admin panel: its title and text, as written — when it is Uzbek
      const words = `${sentence(notice.title)} ${clip(notice.body)}`.trim()
      return words && isUzbek(words) ? `Sizga yangi xabar keldi. ${words}` : 'Sizga yangi xabar keldi.' // i18n-ignore
    }
    default:
      return 'Sizga yangi bildirişnoma keldi.' // i18n-ignore
  }
}

/**
 * The words in pieces the voice makes one by one: the first piece short (it is ready — often already
 * cached — and plays while the rest is made), the rest whole sentences of up to ~220 characters.
 */
export function speechParts(text) {
  const clean = String(text ?? '').replace(/\p{Extended_Pictographic}/gu, '').replace(/\s+/g, ' ').replace(/\s+([.!?,;:])/g, '$1').replace(/([!?…])\./g, '$1').trim().slice(0, 880)
  if (!clean) return []
  const sentences = clean.match(/[^.!?…]+(?:[.!?…]+|$)/g)?.map((s) => s.trim()).filter(Boolean) ?? [clean]
  const parts = []
  for (const s of sentences) {
    const last = parts[parts.length - 1]
    // the first piece stays a single sentence; later short ones are joined up to a comfortable length
    if (parts.length > 1 && last.length + s.length < 220) parts[parts.length - 1] = `${last} ${s}`
    else if (parts.length === 1 && last.length + s.length < 60) parts[0] = `${last} ${s}`
    else parts.push(s)
  }
  return parts
}

