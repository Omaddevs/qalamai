// A picture the AI deck stream found ({ type: 'image', index, image, credit, path? }) put into its
// slide: the main picture (`image`), or one at a nested place of a scripted page ('images.1',
// 'items.2.image'), its credit kept beside it.
import { patchAt } from './layoutKit.jsx'

export function withAiImage(slide, ev) {
  const base = { elements: [], ...(slide ?? {}) }
  if (!ev.path || ev.path === 'image') return { ...base, image: ev.image, imageCredit: ev.credit }
  return {
    ...base,
    ...patchAt(base, ev.path, ev.image),
    ...(ev.credit ? { imageCredits: { ...(base.imageCredits ?? {}), [ev.path]: ev.credit } } : {}),
  }
}

/** A slide written again by the stream keeps the pictures that already arrived for it. */
export function keepImages(next, had) {
  if (!had) return next
  const out = { ...next }
  if (had.image) Object.assign(out, { image: had.image, imageCredit: had.imageCredit })
  for (const path of Object.keys(had.imageCredits ?? {})) Object.assign(out, patchAt(out, path, path.split('.').reduce((o, k) => o?.[k], had)))
  if (had.imageCredits) out.imageCredits = had.imageCredits
  return out
}
