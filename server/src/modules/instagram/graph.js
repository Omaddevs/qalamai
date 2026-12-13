// Instagram API with Instagram Login — the few calls the auto-replies need.
// Docs: developers.facebook.com/docs/instagram-platform (OAuth, Messaging, Private Replies, Webhooks).
import { IG_SCOPES, IG_WEBHOOK_FIELDS } from '../../../../shared/instagram.js'

export class IgApiError extends Error {
  constructor(status, body) {
    const e = body?.error ?? {}
    super(e.message || body?.error_message || `Instagram API ${status}`)
    this.status = status
    this.code = e.code ?? body?.code ?? null
    this.subcode = e.error_subcode ?? null
  }
}

/** @param {{ graphUrl: string, oauthUrl: string, authorizeUrl: string, version: string }} cfg */
export function createGraph(cfg, fetchImpl = fetch) {
  const call = async (url, init = {}) => {
    const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(20_000) })
    const body = await res.json().catch(() => null)
    if (!res.ok || body?.error) throw new IgApiError(res.status, body)
    return body
  }
  const g = (path) => `${cfg.graphUrl}/${cfg.version}${path}`
  const auth = (token) => ({ authorization: `Bearer ${token}` })
  const postJson = (path, token, json) => call(g(path), { method: 'POST', headers: { ...auth(token), 'content-type': 'application/json' }, body: JSON.stringify(json) })

  return {
    authorizeUrl({ appId, redirectUri, state }) {
      const q = new URLSearchParams({ client_id: appId, redirect_uri: redirectUri, response_type: 'code', scope: IG_SCOPES.join(','), state, enable_fb_login: '0', force_authentication: '1' })
      return `${cfg.authorizeUrl}?${q}`
    },
    /** code → short-lived token → long-lived token (60 days). */
    async exchangeCode({ appId, appSecret, redirectUri, code }) {
      const form = new URLSearchParams({ client_id: appId, client_secret: appSecret, grant_type: 'authorization_code', redirect_uri: redirectUri, code })
      const short = await call(`${cfg.oauthUrl}/oauth/access_token`, { method: 'POST', body: form })
      const shortToken = short.access_token ?? short.data?.[0]?.access_token
      const long = await call(`${cfg.graphUrl}/access_token?${new URLSearchParams({ grant_type: 'ig_exchange_token', client_secret: appSecret, access_token: shortToken })}`)
      return { token: long.access_token, expiresIn: Number(long.expires_in) || 60 * 86400 }
    },
    async refresh(token) {
      const r = await call(`${cfg.graphUrl}/refresh_access_token?${new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: token })}`)
      return { token: r.access_token, expiresIn: Number(r.expires_in) || 60 * 86400 }
    },
    me: (token) => call(g('/me?fields=user_id,username,name,profile_picture_url,account_type'), { headers: auth(token) }),
    subscribe: (token) => call(g(`/me/subscribed_apps?subscribed_fields=${IG_WEBHOOK_FIELDS.join(',')}`), { method: 'POST', headers: auth(token) }),
    media: (token, limit = 30) =>
      call(g(`/me/media?fields=id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp&limit=${limit}`), { headers: auth(token) }),
    /** Follows our account? (Only for people who wrote to us / tapped a button.) */
    profile: (token, igsid) => call(g(`/${encodeURIComponent(igsid)}?fields=username,name,is_user_follow_business`), { headers: auth(token) }),
    /** recipient: { id } or { comment_id } (a private reply: one per comment, within 7 days). */
    send: (token, recipient, message) => postJson('/me/messages', token, { recipient, message }),
    replyComment: (token, commentId, text) => postJson(`/${encodeURIComponent(commentId)}/replies`, token, { message: text }),
  }
}
