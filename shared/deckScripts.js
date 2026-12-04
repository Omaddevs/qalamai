// Scripted designs: a template whose every page has its own fixed composition (the «Moviy biznes»
// deck: a 2×2 picture mosaic, four value columns, five segment cards …). The AI does not choose
// the page types for such a design: it writes exactly the pages of the script, in order, with the
// counts each composition draws — so the generated deck looks like the template page for page.
// Read by the server (prompt + checks, server/src/modules/ai) and the editor (templates.js).

/**
 * Page types only the scripted designs use (drawn by src/editor/azure/AzureLayouts.jsx). They are
 * not offered to the free AI deck writer, whose types are in slideIcons.js → AI_PAGE_TYPES.
 */
export const SCRIPT_TYPES = ['mosaic', 'valuegrid', 'segments', 'overlay', 'rows', 'resources', 'showcase']

/**
 * Each script: the cover, the body pages in order (repeated from the start when the deck is longer;
 * 'overlay:3' = that page with 3 cards) and the closing page. A 10-page deck is the template exactly.
 */
export const SCRIPTS = {
  azure: {
    body: ['mosaic', 'valuegrid', 'segments', 'overlay:2', 'rows', 'resources', 'overlay:3', 'showcase'],
  },
}

export const SCRIPT_IDS = Object.keys(SCRIPTS)

/** The page types of a scripted deck of `total` pages: cover, body pages (cycled), closing page. */
export function scriptPages(id, total) {
  const s = SCRIPTS[id]
  if (!s) return null
  const n = Math.max(2, total)
  const body = Array.from({ length: n - 2 }, (_, i) => s.body[i % s.body.length])
  return ['title', ...body, 'end']
}

/** What each scripted page holds — the model writes these lines (IMG as in the main prompt). */
export const SCRIPT_SPECS = {
  title: `{"type":"title","kicker":"≤28, a short label of the deck's field, e.g. Sport tarixi","title":"≤48","subtitle":"≤56","badge":{"title":"≤22, e.g. Did you know?","text":"≤110, one striking fact about the topic"},"image":IMG}`,
  mosaic: `{"type":"mosaic","title":"≤38","tag":"≤34, a short label","lead":"≤60, one bold sentence","text":"≤260, 2–3 sentences","cards":[{"title":"≤30","text":"≤90"}, exactly 2],"images":[IMG, IMG — two different pictures of this page's subject]}`,
  valuegrid: `{"type":"valuegrid","title":"≤38","tag":"≤34","image":IMG,"stats":[{"value":"≤7: a real figure, year or count","label":"≤22","text":"≤80","points":["≤26", exactly 2]}, exactly 4]}`,
  segments: `{"type":"segments","title":"≤34","sub":"≤36, a short italic tagline","cards":[{"title":"≤18","text":"≤70"}, exactly 5]}`,
  'overlay:2': `{"type":"overlay","title":"≤44","tag":"≤34","text":"≤260, 2–3 sentences","stat":{"value":"≤8: a real figure, year or count","label":"≤48, what it is"},"note":"≤40, its source or context","cards":[{"title":"≤30","text":"≤100"}, exactly 2],"image":IMG}`,
  rows: `{"type":"rows","title":"≤38","tag":"≤34","text":"≤420, one paragraph","items":[{"title":"≤28","text":"≤90","image":IMG}, exactly 4]}`,
  resources: `{"type":"resources","title":"≤38","sub":"≤34, a short italic tagline","lead":"≤80, the page's key idea","subhead":"≤34","text":"≤240","stats":[{"value":"≤8: a real figure, year or count","title":"≤30","text":"≤90"}, exactly 2],"image":IMG}`,
  'overlay:3': `{"type":"overlay","title":"≤44","tag":"≤34","text":"≤240","stat":{"value":"≤8: a real figure, year or count","label":"≤48, what it is"},"cards":[{"title":"≤30","text":"≤90"}, exactly 3],"image":IMG}`,
  showcase: `{"type":"showcase","title":"≤38","tag":"≤34","image":IMG,"cards":[{"title":"≤28","text":"≤100"}, exactly 3]}`,
  end: `{"type":"end","title":"≤22, Thank you in the deck language","subtitle":"","points":["≤60, a closing line: a key takeaway or a question to discuss", 2–3 items],"image":IMG}`,
}

/* ───────── «Qizil innovatsiya» (crimson): page shapes ─────────
 * A shape says what a page holds; the prompt line and the server check are both made from it:
 *   number → text of at most that many characters · { max, hint } → the same with a hint
 *   'img' → a picture (IMG) · 'icon' → an icon name (ICON) · 'pct' → a whole number 0–100
 *   [n, shape] → exactly n items · { … } → an object
 */
const h = (max, hint) => ({ max, hint })
const FIG = (max = 8) => h(max, 'a real figure, year or count')

export const CRIMSON_SHAPES = {
  title: { kicker: h(24, "the deck's field"), title: h(20, 'one or two words, shown in capitals'), subtitle: 40, text: 90, tag: h(22, 'a short fact, e.g. a founding year'), stats: [2, { label: 16, value: FIG() }], mark: 'icon', image: 'img' },
  contents: { title: h(14, 'the word for Contents'), tag: 24, sub: 60, items: [4, { label: h(22, 'a short English-style caption in capitals'), title: h(22, 'the plan item'), text: 60 }] },
  opener: { kicker: h(18, 'one word'), title: 30, text: 90, label: h(16, 'a short rubric'), note: 60, image: 'img' },
  trio: { cards: [3, { label: 22, title: 24, text: 90, icon: 'icon', image: 'img' }], label: 16, note: 60 },
  dashboard: {
    title: 30, sub: 30, items: [3, { title: 26, text: 80, icon: 'icon' }],
    pair: { caption: 30, stats: [2, { value: h(5, 'a percentage, e.g. 60%'), label: 22 }] },
    bars: { caption: 30, items: [5, { label: 10, value: h(8, 'a number with its unit') }] },
    donut: { caption: 30, value: 'pct', label: 22, text: 90 },
  },
  sidepanel: { tiles: [3, { code: h(5, 'a short code or abbreviation'), label: 16, icon: 'icon' }], tag: 20, title: 26, text: 70, steps: [3, { title: 20, sub: 22, text: 80, icon: 'icon' }], image: 'img' },
  market: {
    title: 30, sub: 30, text: 160, icons: [3, { label: 12, icon: 'icon' }], stats: [2, { value: FIG(), label: 30, tag: 14 }],
    chart: { tag: 20, value: FIG(), label: 24, points: [5, { label: 10, value: h(8, 'a number') }] },
    progress: [2, { label: 22, value: 'pct', note: 26 }],
  },
  spotlight: { title: 30, sub: 30, text: 160, tiles: [3, { value: FIG(6), label: 14 }], points: [2, { text: 60, icon: 'icon' }], word: h(12, 'one big word in capitals'), marks: [2, { label: 14, title: 20, icon: 'icon' }], image: 'img' },
  lineup: { title: 30, sub: 30, text: 140, icons: [3, { label: 12, icon: 'icon' }], cards: [4, { title: 18, text: 40, icon: 'icon' }], image: 'img' },
  hub: {
    cards: [2, { title: 22, label: 24, text: 90, icon: 'icon' }], center: { sub: 18, title: 18 }, ribbons: [2, h(90, 'one sentence')], glyphs: [3, 'icon'],
    stat: { value: FIG(), label: 26, text: 30 }, stat2: { value: FIG(), label: 26, text: 30 }, tags: [3, 14], note: 90,
  },
  hexcards: { title: 30, sub: 30, image: 'img', cards: [4, { title: 20, label: 24, text: 90, icon: 'icon' }] },
  orbit: { image: 'img', stats: [4, { tag: 16, value: FIG(), label: 24, icon: 'icon' }] },
  banner: { title: 30, sub: 30, image: 'img', lead: { title: 30, text: 90, icon: 'icon' }, text: 220, word: h(10, 'one big word in capitals'), marks: [3, { label: 14, title: 20, icon: 'icon' }] },
  focus: { title: 30, sub: 30, text: 160, image: 'img', stats: [3, { value: FIG(6), label: 14 }], cards: [2, { title: 22, label: 24, text: 80 }] },
  services: { title: 30, sub: 30, text: 160, tops: [3, { title: 16, label: 20 }], cards: [3, { title: 22, label: 22, text: 70, icon: 'icon' }], image: 'img' },
  halfimage: { title: 30, sub: 30, text: 180, stat: { value: FIG(), label: 30 }, tags: [2, { label: 10, value: FIG(6) }], closing: h(26, 'a short closing phrase'), image: 'img' },
  coop: { title: 30, sub: 30, text: 180, image: 'img', stat: { value: FIG(), label: 30 }, tags: [2, 10], stats: [3, { value: FIG(6), label: 20, text: 30 }] },
  talent: { title: 30, sub: 30, text: 180, stats: [3, { value: FIG(6), label: 20, text: 26 }], image: 'img', points: [3, { title: 26, text: 80, icon: 'icon' }] },
  end: { title: h(20, 'Thank you in the deck language, shown in capitals'), subtitle: 40, text: 90, tag: 22, image: 'img' },
}

/** A shape → the JSON line the model writes (IMG and ICON are explained in the main prompt). */
export function shapeSpec(type, shape) {
  const val = (v) => {
    if (v === 'img') return 'IMG'
    if (v === 'icon') return 'ICON'
    if (v === 'pct') return '0–100 (a whole number)'
    if (typeof v === 'number') return `"≤${v}"`
    if (Array.isArray(v)) return `[${val(v[1])}, exactly ${v[0]}]`
    if (v && typeof v === 'object' && 'max' in v) return `"≤${v.max}, ${v.hint}"`
    return `{${Object.entries(v).map(([k, x]) => `"${k}":${val(x)}`).join(',')}}`
  }
  return `{"type":"${type}",${val(shape).slice(1)}`
}

SCRIPTS.crimson = {
  body: ['contents', 'opener', 'trio', 'dashboard', 'sidepanel', 'market', 'spotlight', 'lineup', 'hub', 'hexcards', 'orbit', 'banner', 'focus', 'services', 'halfimage', 'coop', 'talent'],
  // the contents page shows the plan items: four at most
  maxPlans: 4,
  shapes: CRIMSON_SHAPES,
}
SCRIPT_IDS.push('crimson')
SCRIPT_TYPES.push(...Object.keys(CRIMSON_SHAPES).filter((k) => k !== 'title' && k !== 'end'))

/* ───────── «Qizil tun» (ember): black and red, wide heavy capitals ───────── */
export const EMBER_SHAPES = {
  title: {
    corners: [2, { bold: h(14, 'one word'), text: h(20, 'the rest of a short motto') }],
    title: h(10, 'one short word or acronym, shown huge in capitals'), subtitle: h(48, 'what the title stands for'), tagline: h(100, 'one motto sentence'),
    blocks: [2, { bold: h(40, 'a strong opening phrase'), text: 110 }], tabs: [3, h(26, 'a short call, e.g. Find your interests')],
  },
  fields: { title: h(18, 'two words, e.g. Three fields'), sub: h(40, 'a question to the audience'), fields: [3, { tag: h(24, 'the field'), question: h(48, 'a question this field answers'), text: 150 }] },
  compete: {
    title: h(16, 'first line, 1–2 words'), title2: h(18, 'second line, 1–2 words'), sub: 34,
    cards: [3, { title: h(44, 'a real name: an organisation, event, place or person'), meta: h(44, 'where or what it is'), bold: h(60, 'the key point'), text: 90, image: 'img' }],
    tabs: [3, 24],
  },
  voices: { title: h(20, 'first line'), title2: h(20, 'second line'), cards: [4, { title: h(32, 'a short heading in capitals'), text: 110 }], images: [2, 'img'] },
  end: {
    title: h(26, 'first line of an invitation'), title2: h(30, 'second line'), intro: 110, cols: [2, { title: h(40, 'a strong phrase'), text: 110 }],
    join: { title: h(12, 'two short words, e.g. Join us'), lines: [3, { bold: h(10, 'one word'), text: h(14, 'one or two words') }], text: 90 },
    scan: { title: h(8, 'one short word, e.g. Begin'), text: h(70, 'what to do next') }, image: 'img',
  },
}

SCRIPTS.ember = { body: ['fields', 'compete', 'voices'], shapes: EMBER_SHAPES }
SCRIPT_IDS.push('ember')
SCRIPT_TYPES.push('fields', 'compete', 'voices')

/* ───────── «Nebula»: deep violet to magenta, glossy light ribbons, white figures ───────── */
export const NEBULA_SHAPES = {
  title: { kicker: h(26, "the deck's field"), title: h(22, 'first line, bold'), title2: h(26, 'second line, light'), text: 150, image: 'img' },
  nbmarket: { title: h(16, 'first word, bold'), title2: h(18, 'second word, light'), text: 200, points: [3, { value: FIG(6), label: 40 }], note: h(60, 'source of the figures') },
  nbsteps: { title: h(16, 'first line, bold'), title2: h(16, 'second line, light'), steps: [4, { title: 30, text: 110 }] },
  nbsize: { title: h(16, 'first word'), title2: h(16, 'second word'), bullets: [4, { bold: 44, text: 36 }], levels: [4, { label: h(30, 'from the widest group to the smallest'), value: FIG(7) }] },
  nbnumbers: { stats: [4, { value: FIG(6), text: 100 }], statement: h(80, 'one bold sentence'), statement2: h(90, 'its light continuation') },
  nbtiers: { title: 26, text: 170, tiers: [3, { value: FIG(6), name: 20, text: 110 }], foot: { title: 30, text: 170 } },
  nbmatrix: {
    title: h(16, 'first word'), title2: h(16, 'second word'), text: 220,
    axes: { top: 18, bottom: 18, left: 14, right: 14 },
    items: [4, { name: h(18, 'a real name compared on the two axes'), icon: 'icon', x: 'pct', y: 'pct' }],
  },
  nbforecast: { title: h(16, 'first word'), title2: h(16, 'second word'), stat: { value: h(5, 'a short figure, e.g. 4X'), label: 30 }, text: 200, bars: [4, { label: 16, value: FIG(6) }] },
  nbpillars: { title: h(40, 'bold first part'), title2: h(50, 'light continuation'), items: [3, { title: 26, text: 110 }] },
  nbroadmap: { kicker: 16, title: h(18, 'the label over the current item, e.g. We are here'), here: h(1, 'which item is now: 1, 2, 3 or 4'), items: [4, { code: h(6, 'a period: Q1, a year, a century'), title: 28, text: 120 }] },
  nbrings: { levels: [4, { label: h(24, 'from the widest to the core'), value: h(6, 'a share, e.g. 40%') }], kicker: 30, text: 260 },
  end: { title: h(22, 'Thank you in the deck language'), title2: 30, text: 150, image: 'img' },
}

SCRIPTS.nebula = { body: ['nbmarket', 'nbsteps', 'nbsize', 'nbnumbers', 'nbtiers', 'nbmatrix', 'nbforecast', 'nbpillars', 'nbroadmap', 'nbrings'], shapes: NEBULA_SHAPES }
SCRIPT_IDS.push('nebula')
SCRIPT_TYPES.push(...SCRIPTS.nebula.body)

/* ───────── «Qizil to‘lqin» (redwave): white pages, red waves, many photos ───────── */
const NUM = (max = 8) => h(max, 'a number (a real figure)')
export const REDWAVE_SHAPES = {
  title: { kicker: h(24, "the deck's field, shown on every page"), title: h(22, 'the topic, short, shown in capitals'), subtitle: h(44, 'one line, shown in capitals'), image: 'img' },
  rwhead: { title: 30, items: [3, { title: 20, text: 90 }], image: 'img', icons: [3, 'icon'] },
  rwsection: { kicker: 22, title: 34, text: 180, icon: 'icon', image: 'img' },
  rwgallery: { title: 30, text: 220, images: [5, 'img'] },
  rwpanel: { title: 22, text: 140, icon: 'icon', cards: [3, { title: 22, text: 90, image: 'img' }] },
  rwbubbles: { title: h(20, 'the centre label'), items: [4, { title: 20, text: 90, icon: 'icon' }] },
  rwdiamond: { title: 30, text: 200, items: [4, { title: 22, icon: 'icon' }] },
  rwarc: { labels: [7, h(10, 'one short word')], title: 26, sub: 30, text: 220 },
  rwcycle: { title: h(18, 'the centre label'), items: [6, { title: 20, text: 70, icon: 'icon' }] },
  rwsteps: { items: [5, { title: 20, text: 80 }] },
  rwchart: { kicker: 20, title: 30, text: 200, series: [2, { name: 16, text: 70 }], points: [8, { label: h(8, 'e.g. a year'), a: NUM(), b: NUM() }] },
  rwmosaic: { kicker: 20, title: 30, text: 200, tiles: [3, { title: 16, icon: 'icon' }], images: [3, 'img'] },
  rwbridge: { kicker: 20, title: 30, text: 240, tabs: [3, h(10, 'one or two words')], image: 'img' },
  rwdevice: { value: h(6, 'a striking figure, e.g. 95%'), kicker: 20, title: 30, points: [3, 80], icons: [3, 'icon'], image: 'img' },
  rwbars: { kicker: 20, title: 30, text: 200, images: [2, 'img'], series: [2, h(16, 'series name')], bars: [5, { label: h(10, 'e.g. a year'), a: NUM(), b: NUM() }] },
  end: { title: h(16, 'Thank you in the deck language, shown in capitals'), subtitle: h(44, 'one line, shown in capitals'), image: 'img' },
}

SCRIPTS.redwave = {
  body: ['rwhead', 'rwsection', 'rwgallery', 'rwpanel', 'rwbubbles', 'rwdiamond', 'rwarc', 'rwcycle', 'rwsteps', 'rwchart', 'rwmosaic', 'rwbridge', 'rwdevice', 'rwbars'],
  shapes: REDWAVE_SHAPES,
}
SCRIPT_IDS.push('redwave')
SCRIPT_TYPES.push(...SCRIPTS.redwave.body)

/* ───────── «Kobalt» (cobalt): white and navy, blue gradient cards, black-and-white photos ───────── */
const CB_CARD = (n, t = 24, x = 90) => [n, { title: t, text: x, icon: 'icon' }]
export const COBALT_SHAPES = {
  title: { kicker: h(14, 'one short word naming the subject, shown huge'), title: h(56, 'the deck title, 2–3 short lines'), text: 120, button: h(30, 'a short label'), images: [3, 'img'] },
  cbintro: { kicker: 22, title: 48, text: 300, stat: { value: FIG(5), label: 20 }, images: [2, 'img'] },
  cbsolutions: { kicker: 22, title: 44, cards: CB_CARD(3, 30, 110), images: [2, 'img'] },
  cbstrategy: { kicker: 22, title: 40, text: 200, cards: CB_CARD(2, 24, 90), images: [2, 'img'] },
  cbgrid: { kicker: 22, title: 40, subhead: 30, text: 140, cards: CB_CARD(4, 22, 90) },
  cbadvantage: { kicker: 22, title: 40, text: 200, items: [2, { title: 26, text: 100 }], card: { title: 28, text: 100 }, images: [2, 'img'] },
  cbmarkets: { kicker: 22, title: 34, points: [2, { title: 22, text: 120 }], button: 16, cards: CB_CARD(2, 24, 100), image: 'img' },
  cbsteps: { kicker: 22, title: 40, text: 160, steps: [3, { title: 26, text: 100 }], image: 'img' },
  cbfeatures: { kicker: 22, title: 48, text: 180, cards: [2, { title: 24, text: 100 }], images: [2, 'img'] },
  cbdata: { kicker: 22, title: 40, text: 160, items: [2, { title: 24, text: 100 }], tag: 20, note: 90, value: h(5, 'one striking real figure, e.g. 97%'), images: [3, 'img'] },
  cbvision: { kicker: 22, title: 40, text: 160, items: [4, 30], image: 'img' },
  cbsuccess: { kicker: 22, title: 40, text: 160, cols: [3, { title: 24, text: 90 }], card: { title: 26, text: 90, icon: 'icon' }, images: [2, 'img'] },
  end: { kicker: h(14, 'the same short word as on the cover'), title: h(56, 'thank you and a closing line'), text: 120, button: 30, images: [3, 'img'] },
}

SCRIPTS.cobalt = {
  body: ['cbintro', 'cbsolutions', 'cbstrategy', 'cbgrid', 'cbadvantage', 'cbmarkets', 'cbsteps', 'cbfeatures', 'cbdata', 'cbvision', 'cbsuccess'],
  shapes: COBALT_SHAPES,
}
SCRIPT_IDS.push('cobalt')
SCRIPT_TYPES.push(...SCRIPTS.cobalt.body)

/* ───────── «Qizil korporativ» (scarlet): grey-white pages with a glass header, red circles, full photos ───────── */
const SC_WORDS = (what) => h(30, `${what}: two or three short words, each ending with a full stop (e.g. Strong. Disciplined.)`)
export const SCARLET_SHAPES = {
  title: { kicker: h(12, 'one short word naming the subject, shown as the logo on every page'), title: SC_WORDS('the cover motto'), subtitle: h(30, 'a short line, e.g. History & Rules'), image: 'img' },
  scportfolio: { title: 26, text: 200, image: 'img', cards: [3, { title: 20, text: 120 }] },
  scsection: { title: SC_WORDS('the section motto'), subtitle: 30, image: 'img' },
  scsplit: { lead: h(130, 'one bold statement, 1–2 sentences'), text: 220, caption: h(200, 'a short paragraph shown on the photo'), image: 'img' },
  scdivisions: { items: [6, { title: 24, text: 110 }], images: [2, 'img'] },
  sccolumns: { cols: [3, { title: 18, text: 170, image: 'img' }] },
  sccircles: { title: h(16, 'one or two words, shown in capitals'), subtitle: 30, images: [3, 'img'] },
  scdesign: { title: 36, text: 230, caption: h(220, 'a short paragraph shown on the photo'), image: 'img' },
  scfeature: { title: SC_WORDS('the section motto'), subtitle: 30, image: 'img' },
  end: { title: SC_WORDS('thank you in the deck language and a closing word'), subtitle: 30, image: 'img' },
}

SCRIPTS.scarlet = {
  body: ['scportfolio', 'scsection', 'scsplit', 'scdivisions', 'sccolumns', 'sccircles', 'scdesign', 'scportfolio', 'scfeature', 'scsplit'],
  shapes: SCARLET_SHAPES,
  maxPlans: 5, // the header lists the plan items
}
SCRIPT_IDS.push('scarlet')
SCRIPT_TYPES.push(...new Set(SCRIPTS.scarlet.body))

/** The prompt line of one scripted page. */
export const scriptSpec = (id, kind) => {
  const shape = SCRIPTS[id]?.shapes?.[kind]
  return shape ? shapeSpec(kind, shape) : SCRIPT_SPECS[kind] ?? SCRIPT_SPECS[kind.split(':')[0]]
}
