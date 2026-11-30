// "Brifdan taqdimot": what an attached document is for. A brief (an assignment, terms of reference,
// a rubric) says what the deck must be; a proposal is a project to present; anything else is the
// material the deck retells. The first guess is made here from a few words, without the AI; the
// server's analysis (/ai/brief) confirms it and reads the topic, sections and requirements.

export const ROLES = ['material', 'brief', 'proposal']
/** The analysis reads at most this much of a brief (the server takes up to 40 000 characters). */
export const BRIEF_MAX = 40_000

// i18n-ignore (words looked for in a document, in the languages students write briefs in)
const BRIEF_WORDS = /top[şs]h?iriq|vazifa|talablar|baholash|mezon|rubric|assignment|\bbrief\b|requirements?|instructions|grading|marking|deadline|задани|требовани|критери|оценивани|тапсырма|талаптар|тапшырма|супориш/gi
// i18n-ignore
const PROPOSAL_WORDS = /proposal|loyiha taklifi|budjet|budget|grant|предложени|бюджет|грант/gi

/** 'brief' | 'proposal' | 'material' — a first guess from the opening of the document. */
export function guessRole(doc) {
  const head = doc.blocks
    .slice(0, 60)
    .map((b) => b.text)
    .join(' ')
    .slice(0, 6000)
  const count = (re) => head.match(re)?.length ?? 0
  const brief = count(BRIEF_WORDS)
  const proposal = count(PROPOSAL_WORDS)
  if (proposal >= 2 && proposal > brief) return 'proposal'
  // a brief is a page or a few, not a book
  if (brief >= 2 && doc.words < 4000) return 'brief'
  return 'material'
}

/** "Brifga moslik": how many of the brief's requirements the deck meets. */
export const checkCount = (items) => ({ ok: items.filter((x) => x.ok).length, n: items.length, todo: items.some((x) => !x.ok) })
