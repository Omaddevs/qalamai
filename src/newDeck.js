// A new deck from a template, a blueprint outline or an AI outline. Kept out of store.js: it needs the
// whole slide-template catalog (editor/templates.js → layouts, studio designs), which the home page
// loads only when a deck is actually created (App.jsx imports this file on demand).
import { generateSlides, getTemplate, newId, templatePages } from './editor/templates.js'
import { MOTIONS } from './editor/motion.js'
import { authorLine } from './profile.js'
import { t } from './i18n/index.js'

export const KIND_BY_CAT = {
  talim: 'Taqdimot',
  ilmiy: 'Taqdimot',
  biznes: 'Biznes taqdimot',
  moliya: 'Biznes taqdimot',
  marketing: 'Biznes taqdimot',
  texno: 'Biznes taqdimot',
  soha: 'Biznes taqdimot',
  ijod: 'Portfolio',
  taklifnoma: 'Taklifnoma',
}

export function newDeck({ topic, templateId = 'pitch', count = 6, kind, slides: outline, blank = false }) {
  const tpl = getTemplate(blank ? 'blank' : templateId)
  const name = topic?.trim() || t('design.untitled')
  // A type blueprint (src/blueprints.js) may hand over its own structure.
  const custom = outline?.length > 0
  // Profile: credit the author on the first slide automatically.
  const credit = topic?.trim() ? authorLine() : null
  let slides
  if (blank) {
    // one empty page; the template picked in the editor fills the deck
    slides = [{ id: newId('s'), type: 'title', title: '', subtitle: '', free: true, elements: [] }]
  } else if (custom) {
    slides = outline.map(({ bullets, ...s }) => ({ ...s, ...(bullets ? { bullets: [...bullets] } : {}), id: newId('s'), elements: [] }))
  } else if (tpl.pages) {
    // structured template: all of its pages, the topic on the cover
    slides = templatePages(tpl, { title: topic?.trim() || undefined, ...(credit ? { subtitle: credit } : {}) })
  } else {
    slides = generateSlides(name, count)
    if (!topic?.trim()) {
      slides[0].title = tpl.sample.title
      slides[0].subtitle = tpl.sample.subtitle
    } else if (credit) slides[0].subtitle = credit
  }
  return {
    id: newId('d'),
    name: topic?.trim() ? name : tpl.sample.title,
    kind: kind ?? KIND_BY_CAT[tpl.cat] ?? 'Taqdimot',
    templateId: tpl.id,
    accent: null,
    // the design's motion preset and its page transition (Harakat panel, motion.js)
    ...(tpl.motion ? { motion: tpl.motion, transition: MOTIONS[tpl.motion]?.transition } : {}),
    slides,
    updatedAt: Date.now(),
  }
}
