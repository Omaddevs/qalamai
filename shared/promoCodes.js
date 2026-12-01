// Promokodlar: codes the team makes in the admin panel, usually for a partner who advertises
// QalamAI (a blogger, a teacher …). Whoever enters a code picks ONE reward:
//   • coins     — extra coins at once (e.g. +30), or
//   • discount  — a percentage off a coin purchase (e.g. −20%), on the next one or on every one.
// Every account can use one promo code. Payments of the accounts that came with a code are summed
// per code, and the partner's share is that sum × the partner's percentage.
// Read by the server (checks, prices) and the web app (the same price as the server shows).

export const PROMO_PARAM = 'promo' // qalamai.uz/?promo=FERUZBEK
export const PROMO_STORE = 'qalam.promo' // the code a link brought, kept in this browser
export const PROMO_DAYS = 30
export const PROMO_CODE_RE = /^[A-Z0-9][A-Z0-9_-]{2,23}$/

export const PROMO_CODE_LIMITS = {
  coins: { min: 0, max: 1000 },
  discount: { min: 0, max: 90 },
  commission: { min: 0, max: 100 },
  maxUses: { min: 0, max: 1_000_000 },
}

/** "feruz bek " → "FERUZBEK" (spaces dropped, Latin letters upper-cased). */
export const normCode = (s) =>
  String(s ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .slice(0, 24)

/** A code made from the partner's name: "Feruzbek Aliyev" → "FERUZBEK" + two digits. */
export function codeFromName(name, digits = Math.floor(10 + Math.random() * 90)) {
  const base = String(name ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .split(/\s+/)[0]
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 14)
  return `${base || 'QALAM'}${digits}`
}

/** The sum to pay after a discount, rounded to whole hundreds of söm. */
export function discountedPrice(price, pct) {
  if (!pct) return price
  return Math.max(0, Math.round((price * (100 - pct)) / 100 / 100) * 100)
}

/** The partner's share of a sum, in söm. */
export const partnerShare = (sum, pct) => Math.round(((sum ?? 0) * (pct ?? 0)) / 100)

/** A link that opens the site with the code ready to use. */
export const promoLink = (code, origin = 'https://qalamai.uz') => `${origin.replace(/\/$/, '')}/?${PROMO_PARAM}=${encodeURIComponent(code)}`

/**
 * Where a code stands now: 'active', 'paused' (switched off), 'expired', 'used' (limit reached).
 * `uses` is how many accounts have used it.
 */
export function codeState(code, uses = 0, now = Date.now()) {
  if (!code.active) return 'paused'
  if (code.expiresAt && new Date(code.expiresAt).getTime() <= now) return 'expired'
  if (code.maxUses && uses >= code.maxUses) return 'used'
  return 'active'
}
