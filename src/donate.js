// Donations («Qöllab-quvvatlaş»): the public info, sending a receipt, and a tiny bus that opens the
// dialog from anywhere (the header heart, the phone home screen).
import { api, request } from './api.js'

const EVT = 'qalam:donate'

/** { enabled, methods, presets, min, max, receiptMaxMb, goal: { amount, raised, supporters }, supporters, wall } */
export const getDonateInfo = () => api.get('/donations')

/** { amount, method, name, message, public, receipt } → the saved donation. */
export function sendDonation({ amount, method, name, message, isPublic, receipt }) {
  const form = new FormData()
  form.append('amount', String(amount))
  form.append('method', method)
  if (name?.trim()) form.append('name', name.trim())
  if (message?.trim()) form.append('message', message.trim())
  form.append('public', isPublic ? '1' : '0')
  form.append('receipt', receipt, receipt.name || 'chek')
  return request('POST', '/donations', { form }).then((r) => r.donation)
}

export const openDonate = () => window.dispatchEvent(new Event(EVT))
export function onDonate(fn) {
  window.addEventListener(EVT, fn)
  return () => window.removeEventListener(EVT, fn)
}
