// QalamCoin on the client: the balance (kept on the API user), spending before an AI action,
// and one global "coin shop" that any screen can open.
import { useEffect, useState } from 'react'
import { AI_PAGE_TYPES } from '../shared/slideIcons.js'
import { ApiError, api, currentUser, ensureSession, onUser, request, streamLines, updateUser } from './api.js'
import { ACTION_BY_APP, ACTION_BY_TYPE, COIN_COSTS, COIN_PACKS, CUSTOM_COINS, RECEIPT_MAX_MB, SIGNUP_BONUS, coinRate, costOf, docCost, docPages, priceFor } from '../shared/coins.js'
import { FREE_FEATURES as FREE, PREMIUM_PERKS as PREMIUM } from '../shared/coins.js'
import { formatNumber, t } from './i18n/index.js'

export { ACTION_BY_APP, ACTION_BY_TYPE, COIN_COSTS, COIN_PACKS, CUSTOM_COINS, RECEIPT_MAX_MB, SIGNUP_BONUS, coinRate, costOf, docCost, docPages, priceFor }

// Display texts follow the interface language (src/i18n/msg/coins.js); ids and prices stay in shared/coins.js.
const ACTION_KIND = {
  prezentatsiya: 'presentation', 'prezentatsiya-fayl': 'presentationFile', referat: 'essay', 'kurs-ishi': 'coursework', diplom: 'thesis', dissertatsiya: 'dissertation', maqola: 'article', 'mustaqil-ish': 'independent', 'dars-ishlanma': 'lessonPlan', 'oquv-qollanma': 'manual',
  'biznes-reja': 'businessPlan', hisobot: 'report', taklifnoma: 'invitation', portfolio: 'portfolio',
  'qayta-yozish': 'rewrite', plagiat: 'plagiarism', tarjima: 'translation', 'pro-shablon': 'proTemplate', taqdimotchi: 'presenter', 'qr-logo': 'qrLogo', 'taklifnoma-sayt': 'inviteSite', qolyozma: 'handwriting',
}
const getter = (obj, key, get) => Object.defineProperty(obj, key, { get, enumerable: true, configurable: true })
for (const [id, c] of Object.entries(COIN_COSTS)) {
  getter(c, 'label', () => t(`kind.${ACTION_KIND[id]}`))
  if (c.per) getter(c, 'per', () => t(id === 'tarjima' ? 'coin.per.words' : id === 'taqdimotchi' ? 'coin.per.slides' : 'coin.per.page'))
  // a document priced by its pages: the price shown is for its standard size
  else if (c.pages) getter(c, 'note', () => t('coin.note.pages', { n: c.pages[0] }))
  else getter(c, 'note', () => t(`coin.note.${id}`))
}
for (const p of COIN_PACKS) getter(p, 'label', () => t(`coin.pack.${p.id}`))
/** Translated lists (read at render time). */
export const freeFeatures = () => FREE.map((_, i) => t(`coin.free.${i}`))
export const premiumPerks = () => PREMIUM.map((_, i) => t(`coin.perk.${i}`))
/** Kind label for a coin action id. */
export const actionLabel = (id) => (ACTION_KIND[id] ? t(`kind.${ACTION_KIND[id]}`) : id)

/** 12900 → "12 900" / "12,900" — grouped the way the interface language writes numbers. */
export const som = (n) => formatNumber(n)

/** The signed-in user's wallet; starts the session quietly if there is none yet. */
export function useWallet() {
  const [u, setU] = useState(currentUser)
  useEffect(() => {
    const off = onUser(setU)
    if (!currentUser()) ensureSession().catch(() => {})
    return off
  }, [])
  return {
    ready: Boolean(u),
    coins: u?.coins ?? 0,
    premium: Boolean(u?.premium),
    guest: u ? u.isGuest : true,
  }
}

const SHOP_EVENT = 'qalam:coin-shop'

/** Open the coin shop from anywhere. `reason` explains why (e.g. not enough coins). */
export function openCoinShop(reason = null, intent = null) {
  window.dispatchEvent(new CustomEvent(SHOP_EVENT, { detail: { reason, intent } }))
}

export function onCoinShop(fn) {
  const h = (e) => fn(e.detail ?? {})
  window.addEventListener(SHOP_EVENT, h)
  return () => window.removeEventListener(SHOP_EVENT, h)
}

const newRef = () => `r-${crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`

/**
 * Pay for an AI action. Resolves to { ref, cost, balance } — or, when it can't be paid,
 * opens the coin shop with the reason and resolves to null.
 */
export async function spendCoins(action, { qty = 1, topic, pages, ref: fixedRef } = {}) {
  // a fixed ref makes the charge one-time: paying again with the same ref costs nothing
  const ref = fixedRef ?? newRef()
  try {
    const priced = Boolean(COIN_COSTS[action]?.pages)
    const r = await api.post('/coins/spend', { action, ref, ...(qty > 1 ? { qty } : {}), ...(priced ? { pages: docPages(action, pages) } : {}), ...(topic ? { topic: topic.slice(0, 300) } : {}) })
    updateUser({ coins: r.balance })
    return { ref, cost: r.cost, balance: r.balance }
  } catch (err) {
    if (err instanceof ApiError && ['NOT_ENOUGH_COINS', 'REGISTER_REQUIRED'].includes(err.code)) {
      if (err.details?.balance != null) updateUser({ coins: err.details.balance })
      openCoinShop({ code: err.code, need: err.details?.need ?? (COIN_COSTS[action]?.pages ? docCost(action, pages) : costOf(action, qty)), action })
      return null
    }
    throw err
  }
}

/**
 * An AI presentation, paid and written on the server and streamed slide by slide (onEvent gets
 * start · outline · slide · image · done · error). Resolves true when it ran; null when it couldn't
 * be paid (the coin shop opens) — the server gives the coins back itself if the writing fails.
 */
/**
 * sources: several documents with their roles (a brief, its proposal, material) with the plan and
 * requirements read from them together; design 'ai': the AI designs the deck; original: own words only.
 */
export function aiDeck({ topic, plans, slides, lang, source = null, sources = null, outline = null, needs = null, prefer = [], design = null, original = false, script = null }, opts = {}) {
  const action = source || sources?.length ? 'prezentatsiya-fayl' : 'prezentatsiya'
  return aiStream(
    '/ai/deck',
    {
      topic: topic.slice(0, 300),
      plans,
      slides,
      lang,
      ...(source ? { source } : {}),
      ...(sources?.length ? { sources } : {}),
      ...(sources?.length && outline?.length ? { outline } : {}),
      ...(sources?.length && needs?.length ? { needs } : {}),
      ...(prefer.length ? { prefer: prefer.filter((x) => AI_PAGE_TYPES.includes(x)).slice(0, 12) } : {}),
      ...(design === 'ai' ? { design } : {}),
      ...(original ? { original: true } : {}),
      // a scripted design: the deck gets its pages, in its order (shared/deckScripts.js)
      ...(script ? { script } : {}),
    },
    action,
    opts,
  )
}

/**
 * Reads a brief or proposal before the deck (/ai/brief, no coins): one text, or several documents with
 * their roles ({ docs }) read together → { kind, summary, topic, topics, slides, outline, needs, audience }.
 * Throws ApiError (AI_OFF …).
 */
export const analyzeBrief = (text, lang, { docs = null, ...opts } = {}) => api.post('/ai/brief', docs ? { docs, lang } : { text, lang }, opts)

/**
 * A document type written by the AI (/ai/fill): { kind, topic, lang, pages?, extra?, tasks | slides }.
 * Events: start · fill (doc piece) · card (slide rewrite) · done · error. Same answers as aiDeck.
 */
export function aiFill(body, opts = {}) {
  const action = ACTION_BY_TYPE[body.kind]
  // a document priced by its pages: the coin shop asks for what these pages cost
  return aiStream('/ai/fill', { ...body, topic: body.topic.slice(0, 300) }, action, { ...opts, ...(COIN_COSTS[action]?.pages ? { need: docCost(action, body.pages) } : {}) })
}

/** A document being written: the A4 sheets it fills in this browser and the words its sections still need. */
export function aiFillPages(body) {
  return api.post('/ai/fill/pages', body).catch(() => null)
}

/**
 * «Qöl yozuvi → Word»: photos of handwritten pages ({ images: [{ media, data }], mode, note? }),
 * paid per page. Events: start · block ({ block }) · done ({ title, lang, unsure }) · error.
 */
export function aiHandwriting(body, opts = {}) {
  return aiStream('/ai/handwriting', body, 'qolyozma', { ...opts, qty: body.images.length })
}

/**
 * «AI taqdimotçi»: the spoken script of a deck, paid per 10 slides. Events: start · narration
 * ({ slide, say }) · done · error. Same answers as aiDeck.
 */
export function aiNarrate(body, opts = {}) {
  return aiStream('/ai/narrate', body, 'taqdimotchi', { ...opts, qty: Math.ceil(body.slides.length / 10) })
}

/**
 * «Test yaratiş»: the AI writes a test (the account's first one is free). Events: start ({ id, free })
 * · question ({ index, question }) · done ({ id, count, title }) · error.
 */
export function aiQuiz(body, opts = {}) {
  return aiStream('/quizzes/generate', body, 'test', { ...opts, need: opts.price ?? null })
}

/** Streams an AI endpoint; true when it ran, null when it couldn't be paid (the coin shop opens). */
async function aiStream(path, body, action, { onEvent, signal, qty = 1, need = null } = {}) {
  const ref = newRef()
  try {
    await streamLines(path, { ...body, ref }, {
      signal,
      onEvent: (ev) => {
        if (ev.balance != null) updateUser({ coins: ev.balance })
        // the job's ref goes with its start: a document answers 'measure' with it (aiFillPages)
        onEvent?.(ev.type === 'start' ? { ...ev, ref } : ev)
      },
    })
    return true
  } catch (err) {
    if (err instanceof ApiError && ['NOT_ENOUGH_COINS', 'REGISTER_REQUIRED'].includes(err.code)) {
      if (err.details?.balance != null) updateUser({ coins: err.details.balance })
      openCoinShop({ code: err.code, need: err.details?.need ?? need ?? costOf(action, qty), action })
      return null
    }
    throw err
  }
}

/** Give coins back when the work they paid for failed. */
export async function refundCoins(ref) {
  const r = await api.post('/coins/refund', { ref }).catch(() => null)
  if (r) updateUser({ coins: r.balance })
}

export async function buyPack(pack) {
  const r = await api.post('/coins/purchase', { pack })
  updateUser({ coins: r.balance, premium: true, ...(r.tier ? { tier: r.tier } : {}) })
  return r
}

export const getWallet = () => api.get('/coins')
/** Ask the server for the balance again (after a stopped job gave its coins back). */
export const syncCoins = () => getWallet().then((r) => updateUser({ coins: r.balance }))

/* ───────── card payments (HUMO / UZCARD / VISA, checked by the team) ───────── */

/** The cards to pay to and the limits: { methods: [{ id, number, holder }], custom, receiptMaxMb }. */
export const getPayMethods = () => api.get('/payments/methods')
/** The signed-in user's payments, newest first. */
export const myPayments = () => api.get('/payments/orders').then((r) => r.orders)
/** Send a receipt: { coins } or { pack }, method, note, receipt (File). */
export function sendPayment({ coins, pack, method, note, receipt }) {
  const form = new FormData()
  if (pack) form.append('pack', pack)
  else form.append('coins', String(coins))
  form.append('method', method)
  if (note?.trim()) form.append('note', note.trim())
  form.append('receipt', receipt, receipt.name || 'chek')
  return request('POST', '/payments/orders', { form }).then((r) => r.order)
}

// A purchase picked on the landing page before signing in: the shop opens with it in the app.
const INTENT_KEY = 'qalam.buy.intent'
export function rememberPurchase(intent) {
  try {
    sessionStorage.setItem(INTENT_KEY, JSON.stringify({ ...intent, at: Date.now() }))
  } catch {
    /* storage unavailable */
  }
}
export function takePurchase() {
  try {
    const v = JSON.parse(sessionStorage.getItem(INTENT_KEY) ?? 'null')
    sessionStorage.removeItem(INTENT_KEY)
    return v && Date.now() - v.at < 3600_000 ? v : null
  } catch {
    return null
  }
}
