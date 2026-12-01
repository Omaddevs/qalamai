// Promokodlar on the client (rules in shared/promoCodes.js): check a code, redeem it with the
// chosen reward, and know whether the account has a discount for its next coin purchase.
import { useEffect, useState } from 'react'
import { api, currentUser, onUser, updateUser } from './api.js'
import { PROMO_CODE_RE, PROMO_DAYS, PROMO_PARAM, PROMO_STORE, discountedPrice, normCode } from '../shared/promoCodes.js'

export { discountedPrice, normCode }

const EVENT = 'qalam:promocode'
const emit = () => window.dispatchEvent(new Event(EVENT))

/**
 * A visitor who opened a partner's link (?promo=CODE on any page): keep the code in this browser
 * for 30 days so it is ready to use after sign-up, and take it out of the address bar.
 */
export function capturePromoLink() {
  try {
    const url = new URL(window.location.href)
    const raw = url.searchParams.get(PROMO_PARAM)
    if (raw == null) return
    const code = normCode(raw)
    if (PROMO_CODE_RE.test(code)) localStorage.setItem(PROMO_STORE, JSON.stringify({ code, until: Date.now() + PROMO_DAYS * 86_400_000 }))
    url.searchParams.delete(PROMO_PARAM)
    history.replaceState(history.state, '', url.pathname + url.search + url.hash)
  } catch {
    /* storage or history unavailable */
  }
}

/** The code a link brought to this browser, if it is still fresh. */
export function linkedPromo() {
  try {
    const saved = JSON.parse(localStorage.getItem(PROMO_STORE) || 'null')
    if (saved?.code && saved.until > Date.now()) return saved.code
  } catch {
    /* ignore */
  }
  return null
}

export function forgetLinkedPromo() {
  try {
    localStorage.removeItem(PROMO_STORE)
  } catch {
    /* ignore */
  }
}

export const checkPromo = (code) => api.get(`/promocodes/check/${encodeURIComponent(normCode(code))}`).then((r) => r.promo)

/** Redeem with 'coins' or 'discount'. → { mine, balance } */
export async function redeemPromo(code, choice) {
  const r = await api.post('/promocodes/redeem', { code: normCode(code), choice })
  if (r.balance != null) updateUser({ coins: r.balance })
  forgetLinkedPromo()
  emit()
  return r
}

/** Tell the checkout to read the promo state again (after a payment took a one-time discount). */
export const promoChanged = emit

/** The account's promo code and reward (null: none yet; undefined: loading or signed out). */
export function useMyPromo() {
  const [mine, setMine] = useState(undefined)
  const [uid, setUid] = useState(() => (currentUser() && !currentUser().isGuest ? currentUser().id : null))
  useEffect(() => onUser((u) => setUid(u && !u.isGuest ? u.id : null)), [])
  useEffect(() => {
    if (!uid) return setMine(undefined)
    let live = true
    const load = () => api.get('/promocodes/mine').then((r) => live && setMine(r.mine ?? null), () => live && setMine(null))
    load()
    window.addEventListener(EVENT, load)
    return () => {
      live = false
      window.removeEventListener(EVENT, load)
    }
  }, [uid])
  return mine
}
