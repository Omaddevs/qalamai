// Cloudflare R2 (S3-compatible) without an SDK: AWS Signature V4 with node:crypto.
//   presignPut — a short-lived URL the browser uploads one file to, straight to R2 (the file never
//                passes through our server); its size and type are part of the signature.
//   put        — a server-side upload (used once, to move old files off the server).
// Files are read by guests from the bucket's public address (R2_PUBLIC_URL: r2.dev or a custom domain).
import { createHash, createHmac } from 'node:crypto'

const sha256 = (data) => createHash('sha256').update(data).digest('hex')
const hmac = (key, data) => createHmac('sha256', key).update(data).digest()
// S3 wants every byte except A–Z a–z 0–9 - _ . ~ percent-encoded (and "/" kept in paths)
const enc = (s, keepSlash = false) =>
  encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`).replace(keepSlash ? /%2F/g : /$^/, '/')

/**
 * @param {{ accountId: string, accessKeyId: string, secretAccessKey: string, bucket: string, publicUrl: string,
 *   host?: string, region?: string, pathStyle?: boolean }} cfg  host / region / pathStyle: for tests against AWS's examples
 */
export function createR2(cfg) {
  // endpoint: only for tests (a local stand-in for R2, e.g. http://127.0.0.1:9000)
  const origin = cfg.endpoint ? cfg.endpoint.replace(/\/+$/, '') : `https://${cfg.host ?? `${cfg.accountId}.r2.cloudflarestorage.com`}`
  const host = new URL(origin).host
  const region = cfg.region ?? 'auto'
  const service = 's3'
  const publicUrl = (cfg.publicUrl ?? '').replace(/\/+$/, '')

  const stamp = (now = new Date()) => {
    const amz = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
    return { amz, day: amz.slice(0, 8) }
  }
  const signingKey = (day) => hmac(hmac(hmac(hmac(`AWS4${cfg.secretAccessKey}`, day), region), service), 'aws4_request')
  const path = (key) => (cfg.pathStyle === false ? `/${enc(key, true)}` : `/${cfg.bucket}/${enc(key, true)}`)

  /** Canonical request → signature. headers: lower-case name → value (must include host). */
  function sign({ method, key, query, headers, payloadHash, amz, day }) {
    const names = Object.keys(headers).sort()
    const canonQuery = Object.keys(query)
      .sort()
      .map((k) => `${enc(k)}=${enc(String(query[k]))}`)
      .join('&')
    const canon = [method, path(key), canonQuery, names.map((n) => `${n}:${String(headers[n]).trim()}\n`).join(''), names.join(';'), payloadHash].join('\n')
    const scope = `${day}/${region}/${service}/aws4_request`
    const toSign = ['AWS4-HMAC-SHA256', amz, scope, sha256(canon)].join('\n')
    return { signature: createHmac('sha256', signingKey(day)).update(toSign).digest('hex'), signed: names.join(';'), scope, canonQuery }
  }

  /**
   * A URL the browser PUTs exactly this file to (same Content-Type and size, within `expires` s).
   * @param {string} key  object key, e.g. inv/img_xxxx.webp
   */
  function presignPut(key, { contentType, contentLength, expires = 600 }) {
    return presign('PUT', key, { headers: { 'content-length': String(contentLength), 'content-type': contentType }, expires })
  }

  /** A presigned URL for any method; `headers` (besides host) become part of the signature. */
  function presign(method, key, { headers: extra = {}, expires = 600, now } = {}) {
    const { amz, day } = stamp(now)
    const headers = { host, ...extra }
    const query = {
      'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
      'X-Amz-Credential': `${cfg.accessKeyId}/${day}/${region}/${service}/aws4_request`,
      'X-Amz-Date': amz,
      'X-Amz-Expires': String(expires),
      'X-Amz-SignedHeaders': Object.keys(headers).sort().join(';'),
    }
    const { signature, canonQuery } = sign({ method, key, query, headers, payloadHash: 'UNSIGNED-PAYLOAD', amz, day })
    return `${origin}${path(key)}?${canonQuery}&X-Amz-Signature=${signature}`
  }

  /** Server-side upload of a Buffer. */
  async function put(key, body, contentType) {
    const { amz, day } = stamp()
    const payloadHash = sha256(body)
    const headers = { host, 'content-type': contentType, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amz }
    const { signature, signed, scope } = sign({ method: 'PUT', key, query: {}, headers, payloadHash, amz, day })
    const res = await fetch(`${origin}${path(key)}`, {
      method: 'PUT',
      body,
      headers: {
        'content-type': contentType,
        'x-amz-content-sha256': payloadHash,
        'x-amz-date': amz,
        authorization: `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, SignedHeaders=${signed}, Signature=${signature}`,
      },
    })
    if (!res.ok) throw new Error(`R2 PUT ${key}: ${res.status} ${(await res.text()).slice(0, 300)}`)
  }

  /** Reads an object: the fetch Response (body is a stream), or null when it is not there. */
  async function get(key) {
    const res = await fetch(presign('GET', key, { expires: 300 }))
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`R2 GET ${key}: ${res.status}`)
    return res
  }

  /** Deletes an object (no error when it is already gone). */
  async function remove(key) {
    const res = await fetch(presign('DELETE', key, { expires: 300 }), { method: 'DELETE' })
    if (!res.ok && res.status !== 404) throw new Error(`R2 DELETE ${key}: ${res.status}`)
  }

  /** The public address guests load a file from. */
  const urlOf = (key) => `${publicUrl}/${key}`

  return { presign, presignPut, put, get, remove, urlOf, publicUrl, host, bucket: cfg.bucket }
}

/** The private bucket (receipts, backups) of a config.r2, or null when none is set. */
export const privateR2 = (r2cfg) => (r2cfg?.privateBucket ? createR2({ ...r2cfg, bucket: r2cfg.privateBucket, publicUrl: '' }) : null)

/** Keys of files kept in the private bucket are stored with this mark (receipts: "r2:receipts/<id>.jpg"). */
export const R2_MARK = 'r2:'
