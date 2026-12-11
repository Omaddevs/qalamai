// The mark on a free download: «qalamai.uz» on every page, and on the last page a QR code that
// opens the site with the author's invite code — classmates who scan it from the projector sign
// up as the author's friends (Döst taklifi), so the author earns coins for showing their work.
import { api, currentUser } from './api.js'
import { referralLink } from '../shared/promos.js'
import { encodeQr } from '../shared/qr.js'

export const SITE = 'https://qalamai.uz'
export const MARK_TEXT = 'qalamai.uz'

let codeReq = null
let codeFor = null

/** The signed-in user's invite code, or null (guest, invites off, offline). Asked once per account. */
export function inviteCode() {
  const u = currentUser()
  if (!u || u.isGuest) return Promise.resolve(null)
  if (codeReq && codeFor === u.id) return codeReq
  codeFor = u.id
  codeReq = api
    .get('/promos/code')
    .then((r) => r?.code ?? null)
    .catch(() => {
      codeReq = null // try again next time
      return null
    })
  return codeReq
}

/** Where a mark or a «make your own» button sends people: sign-up with the code, else the site. */
export const markLink = (code) => (code ? referralLink(SITE, code) : `${SITE}/`)

/** A plain black-on-white QR code as an SVG data URL (sharp at any size, no network). */
export function qrDataUrl(text) {
  const { size, modules } = encodeQr(text, { level: 'M' })
  const q = 2 // quiet zone, in modules (the white card around it adds the rest)
  let d = ''
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) if (modules[y][x]) d += `M${x + q} ${y + q}h1v1h-1z`
  }
  const n = size + q * 2
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/** The QR picture for this user's download mark. */
export const watermarkQr = () => inviteCode().then((code) => qrDataUrl(markLink(code)))
