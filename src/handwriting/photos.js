// Photos of notebook pages, made ready for the model on the device: upright (EXIF and the user's own
// turns), at most LONG px on the long side, JPEG. iPhone HEIC photos are decoded with libheif.
const LONG = 2000
const QUALITY = 0.86

async function bitmapOf(blob) {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' })
  } catch (err) {
    const { decodeHeic, isHeic } = await import('../tools/heic.js')
    if (await isHeic(blob)) return decodeHeic(blob)
    throw err
  }
}

/** A small preview (object URL) of a photo, already turned `turn` quarter-turns clockwise. */
export async function thumbOf(blob, turn = 0) {
  return (await render(blob, turn, 360, 0.8)).url
}

async function render(blob, turn, long, quality) {
  const bmp = await bitmapOf(blob)
  try {
    const scale = Math.min(1, long / Math.max(bmp.width, bmp.height))
    const w = Math.round(bmp.width * scale)
    const h = Math.round(bmp.height * scale)
    const side = turn % 2 === 1
    const canvas = document.createElement('canvas')
    canvas.width = side ? h : w
    canvas.height = side ? w : h
    const g = canvas.getContext('2d')
    g.fillStyle = '#fff'
    g.fillRect(0, 0, canvas.width, canvas.height)
    g.translate(canvas.width / 2, canvas.height / 2)
    g.rotate((turn * Math.PI) / 2)
    g.imageSmoothingQuality = 'high'
    g.drawImage(bmp, -w / 2, -h / 2, w, h)
    const out = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', quality))
    if (!out) throw new Error('encode failed')
    return { blob: out, url: URL.createObjectURL(out) }
  } finally {
    bmp.close?.()
  }
}

const base64 = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '')
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })

/** The photo as the API wants it: { media, data } (base64 JPEG). */
export async function forModel(blob, turn = 0) {
  const { blob: jpg, url } = await render(blob, turn, LONG, QUALITY)
  URL.revokeObjectURL(url)
  return { media: 'image/jpeg', data: await base64(jpg) }
}
