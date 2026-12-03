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
