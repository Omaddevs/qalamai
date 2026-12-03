// Originality suite — the browser side of /api/v1/originality. Documents are read here, in the
// browser (home/docSource.js); only their text goes to the server.
import { ApiError, api, getBlob, updateUser } from './api.js'
import { getWallet, openCoinShop } from './coins.js'
import { saveBlob } from './lib/saveFile.js'

export const KINDS = ['plagiarism', 'ai', 'humanize']
export const STYLES = ['natural', 'academic', 'professional', 'simple', 'formal']
export const OUT_LANGS = ['uz', 'ru', 'en']
export const ACCEPT = '.pdf,.docx,.txt,.md'

/** Words as the server counts them (the price depends on this). */
export const countWords = (text) => (String(text ?? '').match(/[\p{L}\p{N}][\p{L}\p{N}'ʻʼ’‘-]*/gu) ?? []).length

/** The price the server will ask (same formula as server/src/modules/originality/settings.js priceOf). */
export const priceFor = (tool, words) => (!tool || tool.per1000 <= 0 ? 0 : Math.max(tool.min, Math.ceil((tool.per1000 * words) / 1000)))

export const getStatus = () => api.get('/originality/status')
export const listReports = (params = {}) => api.get(`/originality/reports?${new URLSearchParams(Object.entries(params).filter(([, v]) => v))}`).then((r) => r.reports)
export const getReport = (id, opts) => api.get(`/originality/reports/${encodeURIComponent(id)}`, opts).then((r) => r.report)
export const deleteReport = (id) => api.del(`/originality/reports/${encodeURIComponent(id)}`)
export const deleteAllReports = () => api.del('/originality/reports')
export const getUsage = () => api.get('/originality/usage').then((r) => r.usage)

/** The coin shop's reason for each tool. */
const SHOP_ACTION = { plagiarism: 'plagiat', ai: 'plagiat', humanize: 'qayta-yozish' }

/**
 * Starts a run. Resolves to the new report summary, or null when it couldn't be paid (the coin
 * shop opens with the reason). Other errors throw (ApiError with a translated message).
 */
export async function startRun({ kind, text, title, options }) {
  try {
    const r = await api.post('/originality/reports', { kind, text, ...(title ? { title: title.slice(0, 200) } : {}), ...(options ? { options } : {}) })
    if (r.balance != null) updateUser({ coins: r.balance })
    return r.report
  } catch (err) {
    if (err instanceof ApiError && ['NOT_ENOUGH_COINS', 'REGISTER_REQUIRED'].includes(err.code)) {
      if (err.details?.balance != null) updateUser({ coins: err.details.balance })
      openCoinShop({ code: err.code, need: err.details?.need, action: SHOP_ACTION[kind] })
      return null
    }
    throw err
  }
}

/** The balance again (after a failed run gave the coins back). */
export const refreshCoins = () =>
  getWallet()
    .then((w) => updateUser({ coins: w.balance }))
    .catch(() => {})

/** Downloads the report PDF. Resolves false when it needs premium (the coin shop opens). */
export async function downloadPdf(report) {
  try {
    const blob = await getBlob(`/originality/reports/${encodeURIComponent(report.id)}/pdf`)
    await saveBlob(blob, `qalamai-${report.kind}-${(report.title || report.id).replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40)}.pdf`)
    return true
  } catch (err) {
    if (err instanceof ApiError && err.code === 'PREMIUM_REQUIRED') {
      openCoinShop({ code: 'PREMIUM_REQUIRED' })
      return false
    }
    throw err
  }
}

/** A text file download (the Humanizer's result). */
export const downloadText = (text, name) => saveBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), name)
