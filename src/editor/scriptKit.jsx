// Shared pieces of the scripted designs' pages (azure/, crimson/): boxes in page %, type sizes in cqw
// that follow the page's fit (--ts, --bs), and headings sized to their text.

/** A box at page coordinates (in %). */
export const at = (l, tp, w, h) => ({ left: `${l}%`, top: `${tp}%`, width: `${w}%`, ...(h != null ? { height: `${h}%` } : {}) })

/** Lines a text needs at `perLine` characters a line, wrapping at spaces. */
function linesFor(text, perLine) {
  let lines = 1
  let used = 0
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const n = [...word].length
    if (used && used + 1 + n > perLine) {
      lines++
      used = n
    } else used += used ? 1 + n : n
    while (used > perLine) {
      lines++
      used -= perLine
    }
  }
  return lines
}

/**
 * The type size (cqw) at which `text` fits `lines` lines of `width` cqw: from `base` down to `min`.
 * `em` is the font's average character width (Poppins is wide: ~0.58em, capitals ~0.7em).
 */
export function fitSize(text, base, width, lines, { em = 0.58, min = base * 0.5 } = {}) {
  let size = base
  while (size > min && linesFor(text ?? '', Math.max(1, Math.floor(width / (size * em)))) > lines) size *= 0.94
  return Math.round(Math.max(size, min) * 100) / 100
}

export const fs = (cqw) => ({ fontSize: `calc(${cqw}cqw * var(--ts))` })
export const bs = (cqw) => ({ fontSize: `calc(${cqw}cqw * var(--bs))` })

