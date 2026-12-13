// Admin API client. The session is an httpOnly cookie (path /api/v1/admin) — no tokens in JS.
const ORIGIN = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
const BASE = `${ORIGIN}/api/v1/admin`

export class AdminError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

const listeners = new Set()
/** Called when the server says the admin session is over. */
export const onSignedOut = (fn) => (listeners.add(fn), () => listeners.delete(fn))

async function request(method, path, json) {
  let res
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      credentials: 'include',
      headers: { 'x-lang': 'uz', ...(json !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: json !== undefined ? JSON.stringify(json) : undefined,
    })
  } catch {
    throw new AdminError(0, 'OFFLINE', 'Server bilan bağlanib bölmadi. Internetni tekşiring.')
  }
  const body = await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 401 && path !== '/login') listeners.forEach((fn) => fn())
    throw new AdminError(res.status, body?.error?.code ?? 'HTTP', body?.error?.message ?? 'Xatolik yuz berdi')
  }
  return body
}

export const admin = {
  me: () => request('GET', '/me'),
  login: (password) => request('POST', '/login', { password }),
  logout: () => request('POST', '/logout'),
  changePassword: (current, next) => request('POST', '/password', { current, next }),
  stats: (days) => request('GET', `/stats?days=${days}`),
  userStats: (days) => request('GET', `/users/stats?days=${days}`),
  content: (days, kind = '') => request('GET', `/content?days=${days}&kind=${encodeURIComponent(kind)}&limit=200`),
  users: (params) => request('GET', `/users?${new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null))}`),
  user: (id, full = false) => request('GET', `/users/${encodeURIComponent(id)}${full ? '?full=1' : ''}`),
  renameUser: (id, name) => request('PATCH', `/users/${encodeURIComponent(id)}`, { name }),
  endSession: (id, sid) => request('DELETE', `/users/${encodeURIComponent(id)}/sessions/${encodeURIComponent(sid)}`),
  grantCoins: (id, amount, note) => request('POST', `/users/${encodeURIComponent(id)}/coins`, { amount, note }),
  blockUser: (id, reason) => request('POST', `/users/${encodeURIComponent(id)}/block`, { reason }),
  unblockUser: (id) => request('DELETE', `/users/${encodeURIComponent(id)}/block`),
  logoutUser: (id) => request('POST', `/users/${encodeURIComponent(id)}/logout`),
  messageUser: (id, body) => request('POST', `/users/${encodeURIComponent(id)}/message`, body),
  chat: (params) => request('GET', `/chat?${new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null))}`),
  setChatStatus: (id, status) => request('PATCH', `/chat/${encodeURIComponent(id)}`, { status }),
  replyChat: (id, text) => request('POST', `/chat/${encodeURIComponent(id)}/reply`, { text }),
  notifications: () => request('GET', '/notifications'),
  announce: (body) => request('POST', '/notifications', body),
  deleteAnnouncement: (id) => request('DELETE', `/notifications/${encodeURIComponent(id)}`),
  payments: (params) => request('GET', `/payments?${new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null))}`),
  /** paid: the söm that arrived on the card (less than the order → the coins that sum buys). */
  approvePayment: (id, paid) => request('POST', `/payments/${encodeURIComponent(id)}/approve`, paid != null ? { paid } : undefined),
  recheckPayment: (id) => request('POST', `/payments/${encodeURIComponent(id)}/recheck`),
  paymentCheck: () => request('GET', '/payment-check'),
  savePaymentCheck: (patch) => request('PUT', '/payment-check', patch),
  rejectPayment: (id, reason) => request('POST', `/payments/${encodeURIComponent(id)}/reject`, { reason }),
  cancelPayment: (id, reason, notify) => request('POST', `/payments/${encodeURIComponent(id)}/cancel`, { reason, notify }),
  donations: (params) => request('GET', `/donations?${new URLSearchParams(params)}`),
  approveDonation: (id, amount) => request('POST', `/donations/${encodeURIComponent(id)}/approve`, amount ? { amount } : undefined),
  rejectDonation: (id, reason) => request('POST', `/donations/${encodeURIComponent(id)}/reject`, { reason }),
  setDonationPublic: (id, isPublic) => request('POST', `/donations/${encodeURIComponent(id)}/hide`, { public: isPublic }),
  replyDonation: (id, text) => request('POST', `/donations/${encodeURIComponent(id)}/reply`, { text }),
  saveDonationSettings: (patch) => request('PUT', '/donation-settings', patch),
  paymentCards: () => request('GET', '/payment-cards'),
  savePaymentCards: (cards) => request('PUT', '/payment-cards', cards),
  siteMedia: (image, kind) => request('POST', '/site/media', { image, kind }),
  siteNews: () => request('GET', '/site/news'),
  createSiteNews: (body) => request('POST', '/site/news', body),
  updateSiteNews: (id, body) => request('PUT', `/site/news/${encodeURIComponent(id)}`, body),
  deleteSiteNews: (id) => request('DELETE', `/site/news/${encodeURIComponent(id)}`),
  siteList: (kind) => request('GET', `/site/${kind}`),
  createSiteItem: (kind, body) => request('POST', `/site/${kind}`, body),
  updateSiteItem: (kind, id, body) => request('PUT', `/site/${kind}/${encodeURIComponent(id)}`, body),
  deleteSiteItem: (kind, id) => request('DELETE', `/site/${kind}/${encodeURIComponent(id)}`),
  siteOrder: (kind, ids) => request('PUT', `/site/${kind}/order`, { ids }),
  promos: () => request('GET', '/promos'),
  promoCodes: () => request('GET', '/promocodes'),
  promoCode: (id) => request('GET', `/promocodes/${encodeURIComponent(id)}`),
  createPromoCode: (body) => request('POST', '/promocodes', body),
  updatePromoCode: (id, body) => request('PUT', `/promocodes/${encodeURIComponent(id)}`, body),
  setPromoCodeActive: (id, active) => request('PATCH', `/promocodes/${encodeURIComponent(id)}`, { active }),
  deletePromoCode: (id, force = false) => request('DELETE', `/promocodes/${encodeURIComponent(id)}${force ? '?force=true' : ''}`),
  addPromoPayout: (id, amount, note) => request('POST', `/promocodes/${encodeURIComponent(id)}/payouts`, { amount, note }),
  deletePromoPayout: (id, pid) => request('DELETE', `/promocodes/${encodeURIComponent(id)}/payouts/${encodeURIComponent(pid)}`),
  savePromos: (settings) => request('PUT', '/promos', settings),
  originality: (days) => request('GET', `/originality?days=${days}`),
  saveOriginality: (settings) => request('PUT', '/originality/settings', settings),
  aiBalance: () => request('GET', '/ai-balance'),
  setAiBalance: (usd) => request('PUT', '/ai-balance', { usd }),
  aiBalanceStreamUrl: () => `${BASE}/ai-balance/stream`,
  instagram: () => request('GET', '/instagram'),
  saveInstagramApp: (body) => request('PUT', '/instagram/app', body),
  connectInstagram: () => request('POST', '/instagram/connect'),
  igResubscribe: (id) => request('POST', `/instagram/accounts/${encodeURIComponent(id)}/subscribe`),
  igRemoveAccount: (id) => request('DELETE', `/instagram/accounts/${encodeURIComponent(id)}`),
  igMedia: (id) => request('GET', `/instagram/accounts/${encodeURIComponent(id)}/media`),
  igCreateRule: (body) => request('POST', '/instagram/rules', body),
  igUpdateRule: (id, body) => request('PUT', `/instagram/rules/${encodeURIComponent(id)}`, body),
  igToggleRule: (id, active) => request('PATCH', `/instagram/rules/${encodeURIComponent(id)}`, { active }),
  igDeleteRule: (id) => request('DELETE', `/instagram/rules/${encodeURIComponent(id)}`),
  igUploadImage: (image) => request('POST', '/instagram/media', { image }),
  settings: () => request('GET', '/settings'),
  saveSettings: (patch) => request('PATCH', '/settings', patch),
}

export const apiUrl = (path) => (path?.startsWith('http') ? path : `${ORIGIN}${path}`)
