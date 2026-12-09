// Illustrated tool pictures (src/assets/tools/<tool id>.webp, 256 px). Tools without their own
// picture borrow a close one; anything else falls back to the Phosphor icon tile.
const files = import.meta.glob('../assets/tools/*.webp', { eager: true, import: 'default' })
const ART = Object.fromEntries(Object.entries(files).map(([path, url]) => [path.split('/').pop().replace('.webp', ''), url]))
const BORROW = { 'png-to-jpg': 'image-convert', 'jpg-to-png': 'image-convert' }

export const toolArt = (id) => ART[id] ?? ART[BORROW[id]] ?? null
