// Pictures and music of an invitation go to Cloudflare R2 straight from the browser: the server only
// signs the address (POST /invites/media/upload), so no file passes through it. Pictures are made
// WebP (at most 1600 px, upright) here first. When R2 is not connected the old upload is used.
import { ApiError, api, uploadInviteMedia } from '../api.js'
import { t } from '../i18n/index.js'

const MAX_SIDE = 1600
const AUDIO = { mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', ogg: 'audio/ogg', oga: 'audio/ogg' }
const AUDIO_MIME = { 'audio/mpeg': 'audio/mpeg', 'audio/mp3': 'audio/mpeg', 'audio/mp4': 'audio/mp4', 'audio/x-m4a': 'audio/mp4', 'audio/m4a': 'audio/mp4', 'audio/ogg': 'audio/ogg' }

export const isAudioFile = (file) => /^audio\//.test(file.type) || /\.(mp3|m4a|aac|ogg|oga)$/i.test(file.name ?? '')

/** The Content-Type a song is stored with, or null when it is not MP3 / M4A / OGG. */
function audioType(file) {
  const ext = /\.([a-z0-9]+)$/i.exec(file.name ?? '')?.[1]?.toLowerCase()
  return AUDIO[ext] ?? AUDIO_MIME[file.type] ?? null
}

/** A picture (JPG, PNG, WebP, HEIC …) → WebP Blob, longest side ≤ 1600 px. */
export async function toWebp(file) {
  let bitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    const { isHeic, decodeHeic } = await import('../tools/heic.js')
    if (!(await isHeic(file))) throw new Error(t('iv.err.image'))
    bitmap = await decodeHeic(file)
  }
  const k = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * k))
  canvas.height = Math.max(1, Math.round(bitmap.height * k))
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close?.()
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/webp', 0.82))
  // a browser without a WebP encoder (old Safari) gives PNG: the server's own upload converts that
  if (!blob || blob.type !== 'image/webp') return null
  return blob
}

/** Uploads a picture or a song for an invitation → its address. */
export async function uploadInviteFile(file) {
  const audio = isAudioFile(file)
  const type = audio ? audioType(file) : 'image/webp'
  if (!type) throw new Error(t('iv.err.audioType'))
  const body = audio ? file : await toWebp(file)
  if (!body) return (await uploadInviteMedia(file)).url
  let signed
  try {
    signed = await api.post('/invites/media/upload', { type, size: body.size })
  } catch (err) {
    if (err instanceof ApiError && err.code === 'R2_OFF') return (await uploadInviteMedia(audio ? file : new File([body], 'photo.webp', { type }))).url
    throw err
  }
  let res
  try {
    res = await fetch(signed.uploadUrl, { method: 'PUT', body, headers: { 'content-type': type } })
  } catch {
    throw new Error(t('iv.err.upload'))
  }
  if (!res.ok) throw new Error(t('iv.err.upload'))
  return signed.url
}
