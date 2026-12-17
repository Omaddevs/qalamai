// Uzbek text as a voice should read it: numbers, dates, times, percentages, Roman centuries and
// units written out as words ("2026-yil" → "ikki ming yigirma oltinchi yil", "45%" → "qirq besh foiz").
// Microsoft's Uzbek voices (Madina, Sardor) and tiny-voca read digits poorly or in the wrong form.
//
// Input is Uzbek in the current Latin spelling (oʻ gʻ sh ch): convert other scripts first.
// The number rules follow OvozAI's uz-frontend.mjs (huggingface.co/ali10x/ovoz-tts-v1, Apache-2.0);
// Roman centuries, dotted dates, dotted decimals, units and currency are ours.

const UNITS = ['nol', 'bir', 'ikki', 'uch', 'toʻrt', 'besh', 'olti', 'yetti', 'sakkiz', 'toʻqqiz']
const TENS = ['', 'oʻn', 'yigirma', 'oʻttiz', 'qirq', 'ellik', 'oltmish', 'yetmish', 'sakson', 'toʻqson']
const SCALES = [
  [10n ** 12n, 'trillion'],
  [10n ** 9n, 'milliard'],
  [10n ** 6n, 'million'],
  [1000n, 'ming'],
]
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']
const TOO_BIG = 10n ** 15n

function under1000(n) {
  const words = []
  const hundreds = n / 100n
  const tens = (n % 100n) / 10n
  const units = n % 10n
  if (hundreds) words.push(...(hundreds > 1n ? [UNITS[hundreds]] : []), 'yuz')
  if (tens) words.push(TENS[tens])
  if (units) words.push(UNITS[units])
  return words
}

/** 1250 → "ming ikki yuz ellik". */
export function cardinal(value) {
  let n = BigInt(value)
  if (n === 0n) return 'nol'
  const words = []
  for (const [size, name] of SCALES) {
    const count = n / size
    n %= size
    // "ming", not "bir ming"; but "bir million"
    if (count) words.push(...(count === 1n && name === 'ming' ? [] : under1000(count)), name)
  }
  words.push(...under1000(n))
  return words.join(' ')
}

/** 15 → "oʻn beshinchi", 2 → "ikkinchi". */
export function ordinal(value) {
  const words = cardinal(value)
  return words + (/[aeiou]$/.test(words) ? 'nchi' : 'inchi')
}

/** "3", "5" → "uch butun oʻndan besh". */
function decimal(whole, frac) {
  const base = ['oʻn', 'yuz', 'ming'][frac.length - 1]
  return `${cardinal(whole)} butun ${base}dan ${cardinal(frac)}`
}

/** A case suffix on a number word: -ga / -gacha become -ka / -qa after k / q. */
function attach(word, suffix) {
  if (!suffix) return word
  const last = word.at(-1)
  if (suffix.startsWith('g') && (last === 'k' || last === 'q')) suffix = last + suffix.slice(1)
  return word + suffix
}

const romanValue = (s) => {
  const V = { I: 1, V: 5, X: 10, L: 50, C: 100 }
  let total = 0
  for (let i = 0; i < s.length; i++) {
    const v = V[s[i]]
    total += V[s[i + 1]] > v ? -v : v
  }
  return total
}

const L = String.raw`\p{L}\p{N}ʻʼ'`
const START = `(?<![${L}.,])` // not inside a word or another number
const END = `(?![${L}])`
const SUFFIXES = 'gacha|ga|dagi|dan|da|ning|ni|tadan|tasi|ta|lik|lar|chi'
const SUFFIX = `(?:-?(${SUFFIXES}))?${END}`
const UNIT_WORDS = {
  km: 'kilometr',
  m: 'metr',
  sm: 'santimetr',
  mm: 'millimetr',
  kg: 'kilogramm',
  gr: 'gramm',
  t: 'tonna',
  l: 'litr',
  mln: 'million',
  mlrd: 'milliard',
  trln: 'trillion',
}
const CURRENCY = { $: 'dollar', '€': 'yevro', '₽': 'rubl', '£': 'funt' }

// Safari before 16.4 has no lookbehind: `new RegExp('(?<!…)')` throws there, and since the rules are
// built when this module loads, the whole chunk failed (seen on old iPhones). There a leading
// `(?<![…])` becomes a captured `(^|[^…])`, and uzSpoken() puts that character back in front.
let LOOKBEHIND = true
try {
  new RegExp('(?<!a)b')
} catch {
  LOOKBEHIND = false
}
const re = (source) => {
  if (LOOKBEHIND) return new RegExp(source, 'gu')
  const lead = /^\(\?<!\[([^\]]*)\]\)/.exec(source)
  if (!lead) return new RegExp(source, 'gu')
  const pattern = new RegExp(`(^|[^${lead[1]}])${source.slice(lead[0].length)}`, 'gu')
  pattern.prefixed = true
  return pattern
}
const RULES = [
  // 15.12.2026 / 15/12/2026 → oʻn beshinchi dekabr, ikki ming yigirma oltinchi yil
  [
    re(`${START}(\\d{1,2})[./](\\d{1,2})[./](\\d{4})${END}`),
    (m, d, mo, y) => (mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${ordinal(d)} ${MONTHS[mo - 1]}, ${ordinal(y)} yil` : m),
  ],
  // 14:30, 9:00-da
  [re(`${START}(\\d{1,2}):(\\d{2})${SUFFIX}`), (m, h, mm, suf) => attach(+mm ? `${cardinal(h)} ${cardinal(mm)}` : cardinal(h), suf)],
  // XXI asr, XIX-asrda, II jahon urushi
  [re(`(?<![${L}])([IVXLC]{1,6})(?:-|\\s)(?=(?:asr|jahon|bob|qism|bosqich|chorak|kurs))`), (m, r) => `${ordinal(romanValue(r))} `],
  // 2026-yil, 3-qavatida, 1-oʻrin (a number joined to a word by a hyphen counts it)
  [re(`${START}(\\d+)-(?=[\\p{L}ʻ])(?!(${SUFFIXES})${END})`), (m, n) => (BigInt(n) < TOO_BIG ? `${ordinal(n)} ` : m)],
  // 1 250 000 / 1.250.000 (thousands grouped with spaces or dots)
  [re(`${START}\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+${END}`), (m) => m.replace(/\D/g, '')],
  [re(`${START}\\d{1,3}(?:\\.\\d{3}){2,}${END}`), (m) => m.replace(/\D/g, '')],
  // $100, 100 $
  [re(`([$€₽£])\\s?(\\d+)${END}`), (m, c, n) => `${n} ${CURRENCY[c]}`],
  [re(`${START}(\\d+)\\s?([$€₽£])`), (m, n, c) => `${n} ${CURRENCY[c]}`],
  // 45%, 12,5 % ga
  [re(`${START}(\\d+)(?:[,.](\\d{1,3}))?\\s?%(?:\\s?-?(${SUFFIXES})${END})?`), (m, w, f, suf) => attach(`${f ? decimal(w, f) : cardinal(w)} foiz`, suf)],
  // 3,5 km, 12 mln. soʻm
  [
    re(`${START}(\\d+)(?:,(\\d{1,3}))?\\s?(${Object.keys(UNIT_WORDS).join('|')})(\\.(?=\\s+\\p{Ll}))?${END}`),
    (m, w, f, unit) => `${f ? decimal(w, f) : cardinal(w)} ${UNIT_WORDS[unit]}`,
  ],
  // 4,5 / 4.5 (a dot with exactly three digits after it is a thousands mark, handled above or left alone)
  [re(`${START}(\\d+),(\\d{1,3})${SUFFIX}`), (m, w, f, suf) => attach(decimal(w, f), suf)],
  [re(`${START}(\\d+)\\.(\\d{1,2})${SUFFIX}`), (m, w, f, suf) => attach(decimal(w, f), suf)],
  // 10–15 → oʻn – oʻn besh (the dash reads as a pause, not "minus")
  [re(`${START}(\\d+)\\s?[–—-]\\s?(\\d+)${END}`), (m, a, b) => `${a} – ${b}`],
  // −5 (a minus sign before a number)
  [re(`(^|\\s)[−-](\\d+)${END}`), (m, sp, n) => `${sp}minus ${n}`],
  // 5, 5 ta, 5ta, 12-ga
  [re(`${START}(\\d+)${SUFFIX}`), (m, n, suf) => (BigInt(n) < TOO_BIG ? attach(cardinal(n), suf) : m)],
]

/** The text with numbers and their kin as Uzbek words, ready for a voice. */
export function uzSpoken(text) {
  let s = String(text)
  for (const [pattern, to] of RULES) {
    s = pattern.prefixed ? s.replace(pattern, (m, pre, ...rest) => pre + to(m.slice(pre.length), ...rest)) : s.replace(pattern, to)
  }
  return s.replace(/[ \t]{2,}/g, ' ')
}
