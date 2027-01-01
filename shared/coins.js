// QalamCoin — narxlar bitta joyda. Server (yeçiş, sotib oliş) va frontend (körsatiş) şu faylni öqiydi.
// 1 coin ≈ 100 söm. Har bir amal narxi AI xarajatidan ~2,5 baravar köp qilib tanlangan.
// AI hozir Claude Haiku 5.5 da (kiriş $0,10, çiqiş $0,50 / 1M token): 10 slayd ≈ $0,003 + rasm tekşiruvi ≈ $0,002.
// Narxlar quyidagi Opus 5.5 hisobidan qolgan — modelni qaytarsangiz ham zarar bölmaydi.
// Xarajat hisobi (2026-11-26): Claude Opus 5.5 — kiriş $4, çiqiş $20 / 1M token, 1$ ≈ 12 800 söm,
// özbekça matn ≈ 2,5 token/söz, fikrlaş (effort medium) ≈ çiqişning 20–30% i. Masalan 10 slayd:
// ~3k kiriş + ~5k çiqiş ≈ $0,11 ≈ 1 400 söm → 35 coin. Fayldan: + faylning matni (örtaça ~15k, eñ
// köpi ~30k token) ≈ $0,19 ≈ 2 400 söm → 60 coin. Fayl serverda saqlanmaydi: faqat matni AI ga ketadi.

/** Röyxatdan ötganda bir marta beriladi (bitta prezentatsiyaga yetadi). */
export const SIGNUP_BONUS = 40

/**
 * AI amallari. `per` bölsa, narx şu birlik uçun (masalan, 1 bet yoki 1 000 söz).
 * `steps`: tez tanlaş uçun bet variantlari (sayt va bot bir xil körsatadi).
 * `pages: [standart, eñ kam, eñ köp]` bölsa, hujjat narxi bet soniga bog'liq: `cost` standart hajm
 * uçun, boşqa hajm proporsional (docCost). Oraliq bosh sahifadagi bet tanlaş bilan bir xil (src/blueprints.js).
 */
export const COIN_COSTS = {
  prezentatsiya: { label: 'Prezentatsiya', cost: 35, note: '10–30 slayd' },
  'prezentatsiya-fayl': { label: 'Prezentatsiya fayldan', cost: 60, note: 'PDF · Word · PowerPoint' },
  referat: { label: 'Referat', cost: 80, pages: [10, 3, 60], steps: [5, 10, 15, 20, 25, 30], note: '10 bet' },
  'kurs-ishi': { label: 'Kurs işi', cost: 190, pages: [30, 10, 100], steps: [20, 25, 30, 35, 40, 50], note: '30 bet' },
  diplom: { label: 'Diplom işi', cost: 400, pages: [70, 40, 120], steps: [50, 60, 70, 80, 90, 100], note: '70 bet' },
  dissertatsiya: { label: 'Dissertatsiya', cost: 600, pages: [100, 60, 120], steps: [80, 90, 100, 110, 120], note: '100 bet' },
  maqola: { label: 'Maqola', cost: 40, pages: [5, 3, 20], steps: [3, 5, 8, 10, 15], note: '5 bet' },
  'mustaqil-ish': { label: 'Mustaqil iş', cost: 50, pages: [10, 5, 30], steps: [5, 10, 15, 20, 25, 30], note: '10 bet' },
  'dars-ishlanma': { label: 'Dars işlanma', cost: 35, note: '1 dars' },
  // OTM öquv-uslubiy qöllanma: ~15 bet matn + testlar ≈ 14k çiqiş token (Opus 5.5) ≈ $0,33 → 90 coin
  'oquv-qollanma': { label: 'Öquv qöllanma', cost: 90, pages: [15, 8, 60], steps: [10, 15, 20, 25, 30, 40], note: '15 bet' }, // i18n-ignore (shown via coin.note.*)
  'biznes-reja': { label: 'Biznes reja', cost: 80, note: '10–15 bet' },
  hisobot: { label: 'Hisobot', cost: 35, note: 'slaydlar' },
  taklifnoma: { label: 'Taklifnoma', cost: 10, note: '1 karta' },
  portfolio: { label: 'Portfolio', cost: 35, note: 'slaydlar' },
  'qayta-yozish': { label: 'Qayta yoziş', cost: 5, per: '1 bet' },
  plagiat: { label: 'Plagiat tekşiruvi', cost: 5, per: '1 bet' },
  tarjima: { label: 'Tarjima', cost: 20, per: '1 000 söz' },
  // a design made from a Pro template: editing is free, the first download of that design costs this once
  'pro-shablon': { label: 'Pro şablon', cost: 30, note: '1 dizayn' },
  // «AI taqdimotçi»: the spoken script with pen cues and the voice for it (TTS ≈ $16 / 1M characters)
  taqdimotchi: { label: 'AI taqdimotçi', cost: 20, per: '10 slayd' },
  // «Qöl yozuvi → Word»: Opus 5.5 reads the photo (~2.5k tokens a page in) and types it (~1.5k words
  // + thinking ≈ 3k out) ≈ $0,07 ≈ 900 söm a page → 15 coin
  qolyozma: { label: 'Qöl yozuvi → Word', cost: 15, per: '1 bet' }, // i18n-ignore (shown via kind.*)
  // Taklifnoma sayti: studioda yaratiş va tahrirlaş bepul; qalamai.uz/<nom> manziliga ulaş (eʼlon qiliş)
  // bir taklifnoma uçun bir marta — 20 000 söm: 155 coin × 129 söm = priceFor(155) = 20 000 söm
  'taklifnoma-sayt': { label: 'Taklifnoma sayti', cost: 155, note: '1 manzil' }, // i18n-ignore (shown via kind.*)
  // QR kod generator: the QalamAI mark in the middle is free; removing it or putting your own logo costs this once per link
  'qr-logo': { label: 'QR kod logosi', cost: 10, note: '1 havola' },
  // «Test yaratiş» (Opus 5.5, effort medium): a question with its options, key and a one-line
  // explanation ≈ 170 tokens out, the check of the key (thinking) ≈ +100 → ~2.7k out + ~1.5k in for 10
  // questions ≈ $0,06 ≈ 770 söm → ×2,5 ≈ 20 coin per 10 questions. The account's first test (up to
  // QUIZ_FREE_MAX questions) is free (shared/quiz.js).
  test: { label: 'Test', cost: 20, per: '10 savol' }, // i18n-ignore (shown via qz.*)
  // a test from a file: the file's text goes in too (~15k tokens on average, at most ~30k) ≈ $0,06 → +20
  'test-fayl': { label: 'Test fayldan', cost: 20, note: '1 fayl' }, // i18n-ignore (shown via qz.*)
}

/** Bosh sahifadagi yaratiş turlari (src/home/create.jsx CREATE.label) → amal. */
export const ACTION_BY_TYPE = {
  Prezentatsiya: 'prezentatsiya',
  Referat: 'referat',
  'Kurs işi': 'kurs-ishi',
  'Mustaqil iş': 'mustaqil-ish',
  'Diplom işi': 'diplom',
  Dissertatsiya: 'dissertatsiya',
  Maqola: 'maqola',
  'Dars işlanma': 'dars-ishlanma',
  'Öquv qöllanma': 'oquv-qollanma', // i18n-ignore (type id)
  'Biznes reja': 'biznes-reja',
  Hisobot: 'hisobot',
  Taklifnoma: 'taklifnoma',
  Portfolio: 'portfolio',
}

/** Ilovalar (src/data.js APPS.id) → amal. Röyxatda yöq ilovalar bepul. */
export const ACTION_BY_APP = {
  prezentatsiya: 'prezentatsiya',
  referat: 'referat',
  kursishi: 'kurs-ishi',
  tarjima: 'tarjima',
  plagiat: 'plagiat',
  qaytayozish: 'qayta-yozish',
}

/** Sotiladigan paketlar. Coin muddatsiz, obuna yöq. */
export const COIN_PACKS = [
  { id: 'c100', coins: 100, price: 12_900, label: 'Boşlanğiç', tier: 'Start' },
  { id: 'c300', coins: 300, price: 34_900, label: 'Ommabop', tier: 'Pro', featured: true },
  { id: 'c1000', coins: 1000, price: 99_000, label: 'Katta paket', tier: 'Max' },
]

/**
 * Any number of coins (not only a pack): at least `min`. The price per coin falls with the amount,
 * at the same steps as the packs; a count equal to a pack costs exactly that pack, and no count
 * costs more than a bigger pack.
 */
// the smallest purchase is 3 000 söm: 23 coins × 129 söm = 2 967 → 3 000 after rounding up
export const MIN_PURCHASE_SOM = 3000
export const CUSTOM_COINS = { min: 23, max: 100_000 }
const RATES = [
  { from: 1000, rate: 99 },
  { from: 300, rate: 116 },
  { from: 0, rate: 129 },
]
/** Söm per coin for an amount of coins. */
export const coinRate = (coins) => RATES.find((r) => coins >= r.from).rate
/** What `coins` coins cost in söm (rounded up to 100 söm, so it is easy to transfer). */
export function priceFor(coins) {
  const n = Math.floor(Number(coins))
  if (!Number.isFinite(n) || n < CUSTOM_COINS.min || n > CUSTOM_COINS.max) return null
  const pack = COIN_PACKS.find((p) => p.coins === n)
  if (pack) return pack.price
  const raw = Math.ceil((n * coinRate(n)) / 100) * 100
  // never more than a bigger pack costs (299 coins are not dearer than the 300 pack)
  return Math.min(raw, ...COIN_PACKS.filter((p) => p.coins >= n).map((p) => p.price))
}

/**
 * The coins a sum buys at the site's own prices — for an order paid only in part (35 000 söm sent
 * for the 99 000 pack buys what 35 000 söm buys anywhere on the site). `discount`: the order's
 * promo percentage, so the sum counts as the price before it. Below the smallest purchase the
 * dearest per-coin price is used, so money that arrived is never lost. 0 when nothing fits.
 */
export function coinsForSom(sum, discount = 0) {
  const paid = Math.floor(Number(sum))
  if (!Number.isFinite(paid) || paid <= 0) return 0
  const list = discount > 0 && discount < 100 ? Math.floor((paid * 100) / (100 - discount)) : paid
  if (list < priceFor(CUSTOM_COINS.min)) return Math.floor(list / coinRate(1))
  // priceFor never falls as the count grows: the biggest count whose price fits
  let lo = CUSTOM_COINS.min
  let hi = CUSTOM_COINS.max
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (priceFor(mid) <= list) lo = mid
    else hi = mid - 1
  }
  return lo
}

/** A pack whose coins and price a sum covers exactly (its tier counts), or null. */
export const packForCoins = (coins) => COIN_PACKS.find((p) => p.coins === coins)?.id ?? null

/**
 * The last söm of a transfer: every buyer is asked to send the price plus their own 1…99 söm, so
 * a receipt's amount points to one account and an old or borrowed receipt does not fit.
 */
export const PAY_TAIL_MAX = 99

/** Paid by card transfer until Click / Payme are connected: the team checks each receipt. */
export const PAY_METHODS = ['humo', 'uzcard', 'visa']
/** A receipt: a photo / screenshot or a PDF, up to this size. */
export const RECEIPT_MAX_MB = 10
/** How many payments one account may have waiting for a check at once. */
export const MAX_PENDING_PAYMENTS = 3

/** The account's tier: the biggest pack it has ever bought (Start → Pro → Max), or null. */
export function tierOf(packIds) {
  const best = COIN_PACKS.reduce((top, p, i) => (packIds.includes(p.id) ? i : top), -1)
  return best < 0 ? null : COIN_PACKS[best].tier
}

/** Bepul işlar: AI talab qilmaydi, coin yemaydi. */
export const FREE_FEATURES = ['Fayl studiyasi (PDF ↔ Word, siqiş, fon öçiriş …)', 'Alifbo konvertori', 'Vizual muharrir va bepul şablonlar']

/** Bir marta coin sotib olganlarga doimiy oçiladi. */
export const PREMIUM_PERKS = ['Watermarksiz yuklab oliş', 'Barça Pro şablonlar va Brend töplami', 'Katta fayllar (200 MB gaça)']

/** The pages a document of this action may have: `pages` kept inside the type's range (its standard when not given). */
export function docPages(action, pages) {
  const range = COIN_COSTS[action]?.pages
  if (!range) return null
  const [std, low, high] = range
  const n = Math.round(Number(pages))
  return Number.isFinite(n) && n > 0 ? Math.min(high, Math.max(low, n)) : std
}

/**
 * What a document costs: priced by its pages — the cost of the type's standard size, in proportion
 * (Kurs işi 30 bet = 190, 50 bet = 317). Types without pages keep their one price.
 */
export function docCost(action, pages) {
  const c = COIN_COSTS[action]
  if (!c) return null
  if (!c.pages) return c.cost
  return Math.max(1, Math.round((c.cost * docPages(action, pages)) / c.pages[0]))
}

export const costOf = (action, qty = 1) => {
  const c = COIN_COSTS[action]
  return c ? c.cost * Math.max(1, Math.ceil(qty)) : null
}
