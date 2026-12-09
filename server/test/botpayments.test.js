// Card payment receipts in the bot: every new receipt reaches the bot admins as a photo with the
// order under it; ✅ approves (after a confirm), ❌ rejects with a ready or typed reason; a decision
// made in the web panel updates the bot's copy too, and the buyer hears about a rejection in the bot.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { client, samplePng, startServer } from './helpers.js'
import { SIGNUP_BONUS } from '../../shared/coins.js'
import { schema } from '../src/db/index.js'
import { REJECT_REASONS } from '../src/modules/bot/payments.js'

const ADMIN = 8083504130
let srv
let calls
before(async () => {
  process.env.BOT_TOKEN = '1234567:TEST-token'
  process.env.BOT_POLLING = 'false'
  process.env.APP_URL = 'https://qalamai.test'
  process.env.ADMIN_PASSWORD = 'Bot-tolov-parol-1'
  process.env.BOT_ADMIN_IDS = String(ADMIN)
  srv = await startServer()
  calls = []
  const api = srv.app.ctx.botApi
  let mid = 100
  api.call = async (method, params = {}) => {
    calls.push({ method, ...params })
    return method.startsWith('send') ? { message_id: ++mid } : true
  }
  api.sendMessage = (chatId, text, extra = {}) => api.call('sendMessage', { chat_id: chatId, text, ...extra })
  api.sendPhoto = (chatId, bytes, filename, extra = {}, opts = {}) => api.call('sendPhoto', { chat_id: chatId, bytes, filename, mime: opts.mime, ...extra })
  api.sendDocument = (chatId, bytes, filename, extra = {}, opts = {}) => api.call('sendDocument', { chat_id: chatId, bytes, filename, mime: opts.mime, ...extra })
  api.getMe = async () => ({ username: 'qalam_test_bot' })
  api.profilePhoto = async () => null
})
after(() => srv.close())

let seq = 1
const admin = { id: ADMIN, first_name: 'Omad', username: 'omad_admin', is_bot: false, language_code: 'uz' }
const press = (from, data, message) =>
  srv.app.ctx.qalamBot.handleUpdate({ update_id: seq++, callback_query: { id: `cb${seq}`, from, data, message: message ?? { message_id: 1, chat: { id: from.id, type: 'private' } } } })
const say = (from, text) => srv.app.ctx.qalamBot.handleUpdate({ update_id: seq++, message: { message_id: seq, chat: { id: from.id, type: 'private' }, from, date: 0, text } })
const of = (method, chat) => calls.filter((c) => c.method === method && (chat === undefined || String(c.chat_id) === String(chat)))
const until = async (fn, ms = 4000) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const v = fn()
    if (v) return v
    await new Promise((r) => setTimeout(r, 20))
  }
  throw new Error('timed out')
}

function adminClient() {
  let cookie = null
  return async (method, path, json) => {
    const headers = {}
    if (cookie) headers.cookie = cookie
    if (json !== undefined) headers['content-type'] = 'application/json'
    const res = await fetch(srv.base + path, { method, headers, body: json !== undefined ? JSON.stringify(json) : undefined })
    for (const s of res.headers.getSetCookie()) if (s.startsWith('qalam_adm=')) cookie = s.split(';')[0]
    return { status: res.status, body: await res.json().catch(() => null) }
  }
}

let web
let buyer
let png
async function send(fields) {
  const form = new FormData()
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v))
  form.append('receipt', new Blob([png], { type: 'image/png' }), 'chek.png')
  const r = await buyer.c.req('POST', '/api/v1/payments/orders', { form })
  assert.equal(r.status, 201, JSON.stringify(r.body))
  const id = r.body.order.id
  // the bot alert is sent in the background
  const photo = await until(() => of('sendPhoto', ADMIN).find((c) => c.caption.includes(id)))
  return { id, photo }
}

test('setup: cards, a buyer who also uses the bot', async () => {
  web = adminClient()
  assert.equal((await web('POST', '/api/v1/admin/login', { password: 'Bot-tolov-parol-1' })).status, 200)
  await web('PUT', '/api/v1/admin/payment-cards', { humo: { number: '9860123456789012', holder: 'Qalam AI', enabled: true } })
  png = await samplePng()
  const c = client(srv.base)
  await c.req('POST', '/api/v1/auth/guest')
  const r = await c.req('POST', '/api/v1/auth/register', { json: { login: 'xaridor@test.uz', password: 'parol12345', name: 'Xaridor Aliyev' } })
  buyer = { c, user: r.body.user }
  // the buyer's Telegram chat with the bot, in Russian
  await srv.app.ctx.db.insert(schema.botUsers).values({ telegramId: '7777', userId: buyer.user.id, lang: 'ru' })
})

test('a new receipt reaches the bot admin as a photo with the order and the buttons; ✅ asks for the sum that arrived, then pays once', async () => {
  const { id, photo } = await send({ coins: 150, method: 'humo', note: 'Kartam 4321' })
  assert.equal(photo.mime, 'image/png')
  assert.ok(photo.bytes.length > 50, 'the receipt itself')
  assert.match(photo.caption, /150 coin/)
  assert.match(photo.caption, /Xaridor Aliyev/)
  assert.match(photo.caption, /xaridor@test\.uz/)
  assert.match(photo.caption, /HUMO •••• 9012/)
  assert.match(photo.caption, /Kartam 4321/)
  assert.match(photo.caption, /Tekşirilişi kutilmoqda/)
  const buttons = photo.reply_markup.inline_keyboard.flat()
  assert.deepEqual(buttons.slice(0, 2).map((b) => b.callback_data), [`pay:ok:${id}`, `pay:no:${id}`])
  assert.equal(buttons[2].url, 'https://qalamai.test/admin#payments')

  const msg = { message_id: 101, chat: { id: ADMIN, type: 'private' }, photo: [{}] }
  // ✅ without an AI reading: the admin must type what arrived on the card
  await press(admin, `pay:ok:${id}`, msg)
  const ask = of('sendMessage', ADMIN).at(-1)
  assert.match(ask.text, /haqiqatda tuşgan summani/)
  assert.ok(ask.reply_markup.force_reply)
  assert.equal(of('editMessageReplyMarkup', ADMIN).at(-1).reply_markup.inline_keyboard[0][0].callback_data, `pay:back:${id}`)
  let me = (await buyer.c.req('GET', '/api/v1/me')).body
  assert.equal(me.coins, SIGNUP_BONUS, 'nothing before the confirm')

  await say(admin, 'salom')
  assert.match(of('sendMessage', ADMIN).at(-1).text, /faqat raqam bilan/)
  const { payAmount } = (await buyer.c.req('GET', '/api/v1/payments/orders')).body.orders.find((o) => o.id === id)
  await say(admin, `${payAmount.toLocaleString('fr-FR')} söm`)
  const sure = of('sendMessage', ADMIN).at(-1)
  assert.match(sure.text, /töliq tölangan/)
  assert.equal(sure.reply_markup.inline_keyboard[0][0].callback_data, `pay:pp:${payAmount}:${id}`)
  assert.equal((await buyer.c.req('GET', '/api/v1/me')).body.coins, SIGNUP_BONUS, 'still nothing')

  await press(admin, `pay:pp:${payAmount}:${id}`, { message_id: 555, chat: { id: ADMIN, type: 'private' } })
  me = (await buyer.c.req('GET', '/api/v1/me')).body
  assert.equal(me.coins, SIGNUP_BONUS + 150)
  const done = await until(() => of('editMessageCaption', ADMIN).find((c) => c.caption.includes(id) && c.caption.includes('Tasdiqlandi')))
  assert.match(done.caption, /@omad_admin \(bot\)/)
  assert.ok(!done.reply_markup.inline_keyboard.flat().some((b) => b.callback_data), 'no buttons after the decision')

  // a second tap does nothing
  await press(admin, `pay:pp:${payAmount}:${id}`, msg)
  assert.match(calls.filter((c) => c.method === 'answerCallbackQuery').at(-1).text, /allaqaçon tasdiqlangan/)
  assert.equal((await buyer.c.req('GET', '/api/v1/me')).body.coins, SIGNUP_BONUS + 150)
})

test('❌ with a ready reason, and with a typed one; the buyer is told in the bot in their language', async () => {
  const a = await send({ coins: 30, method: 'humo' })
  await press(admin, `pay:no:${a.id}`)
  const reasons = of('editMessageReplyMarkup', ADMIN).at(-1).reply_markup.inline_keyboard.flat()
  assert.equal(reasons[0].text, REJECT_REASONS[0])
  await press(admin, `pay:rs:1:${a.id}`)
  const orders = (await buyer.c.req('GET', '/api/v1/payments/orders')).body.orders
  assert.equal(orders.find((o) => o.id === a.id).reason, REJECT_REASONS[1])
  const told = await until(() => of('sendMessage', 7777).find((c) => /отклонён/.test(c.text)))
  assert.match(told.text, /30 QalamCoin/)
  assert.ok(told.text.includes(REJECT_REASONS[1]))
  await until(() => of('editMessageCaption', ADMIN).find((c) => c.caption.includes(a.id) && c.caption.includes('Rad etildi')))

  const b = await send({ coins: 30, method: 'humo' })
  await press(admin, `pay:rx:${b.id}`)
  assert.match(of('sendMessage', ADMIN).at(-1).text, /sababini yozing/)
  await say(admin, 'Karta egasi <boşqa>')
  const row = (await buyer.c.req('GET', '/api/v1/payments/orders')).body.orders.find((o) => o.id === b.id)
  assert.equal(row.status, 'rejected')
  assert.equal(row.reason, 'Karta egasi <boşqa>')
  const told2 = await until(() => of('sendMessage', 7777).find((c) => c.text.includes('Karta egasi &lt;boşqa&gt;')))
  assert.ok(told2)
})

test('a decision in the web panel updates the bot copy; 💳 Tölovlar resends waiting receipts; others cannot press', async () => {
  const w = await send({ coins: 40, method: 'humo' })
  const stranger = { id: 5550001, first_name: 'Boşqa', is_bot: false, language_code: 'uz' }
  await press(stranger, `pay:yes:${w.id}`)
  assert.equal(calls.filter((c) => c.method === 'answerCallbackQuery').at(-1).text, 'Ruxsat yöq')

  const pending = await send({ coins: 50, method: 'humo' })
  const before = of('sendPhoto', ADMIN).length
  await press(admin, 'adm:pays')
  assert.match(of('sendMessage', ADMIN).at(-1).text, /kutilayotgan tölovlar: 2 ta/)
  assert.equal(of('sendPhoto', ADMIN).length, before + 2)

  assert.equal((await web('POST', `/api/v1/admin/payments/${w.id}/approve`)).status, 200)
  const edits = await until(() => {
    const e = of('editMessageCaption', ADMIN).filter((c) => c.caption.includes(w.id) && c.caption.includes('web admin panel'))
    return e.length >= 2 && e
  })
  assert.equal(edits.length, 2, 'the first copy and the resent one')
  assert.ok(pending.id)
})

test('the AI check in the bot: an auto-approved receipt comes with ↩️ undo; a short one offers 🟡; a green one may be taken with one tap', async () => {
  const { cleanReading } = await import('../src/modules/payments/check.js')
  const { randomBytes } = await import('node:crypto')
  const { priceFor } = await import('../../shared/coins.js')
  let next
  srv.app.ctx.payCheck.useReader(async () => ({ reading: cleanReading(next), model: 'test' }))
  const t = new Date(Date.now() + 5 * 3600_000 - 60_000).toISOString().slice(0, 16).replace('T', ' ')
  const good = (amount, x = {}) => ({ is_receipt: true, status: 'success', amount, recipient_card: '9860 **** **** 9012', recipient_name: 'QALAM AI', paid_at: t, transaction_id: `T${randomBytes(5).toString('hex')}`, tampering: [], confidence: 0.95, ...x })
  const fresh = async () => {
    const c = client(srv.base)
    await c.req('POST', '/api/v1/auth/guest')
    const r = await c.req('POST', '/api/v1/auth/register', { json: { login: `b${Math.random().toString(36).slice(2, 9)}@test.uz`, password: 'parol12345', name: 'Yangi' } })
    return { c, user: r.body.user, tail: (await c.req('GET', '/api/v1/payments/methods')).body.tail }
  }
  const sendAs = async (b, fields) => {
    const form = new FormData()
    for (const [k, v] of Object.entries(fields)) form.append(k, String(v))
    form.append('receipt', new Blob([Buffer.concat([png, randomBytes(12)])], { type: 'image/png' }), 'chek.png')
    const r = await b.c.req('POST', '/api/v1/payments/orders', { form })
    assert.equal(r.status, 201, JSON.stringify(r.body))
    const id = r.body.order.id
    return { id, photo: await until(() => of('sendPhoto', ADMIN).find((c) => c.caption.includes(id))) }
  }
  const coins = async (b) => (await b.c.req('GET', '/api/v1/me')).body.coins

  // exact → approved before the admins even see it; the copy says so and offers the undo
  const b = await fresh()
  next = good(priceFor(100) + b.tail)
  const auto = await sendAs(b, { pack: 'c100', method: 'humo' })
  assert.match(auto.photo.caption, /AI avto-tasdiqladi/)
  assert.match(auto.photo.caption, /hammasi mos/)
  assert.match(auto.photo.caption, /🟢 Karta •• 9012 — bizniki/)
  assert.equal(auto.photo.reply_markup.inline_keyboard[0][0].callback_data, `pay:undo:${auto.id}`)
  assert.equal(await coins(b), SIGNUP_BONUS + 100)
  const m = { message_id: 900, chat: { id: ADMIN, type: 'private' }, photo: [{}] }
  await press(admin, `pay:undo:${auto.id}`, m)
  assert.equal(of('editMessageReplyMarkup', ADMIN).at(-1).reply_markup.inline_keyboard[0][0].callback_data, `pay:undo2:${auto.id}`)
  await press(admin, `pay:undo2:${auto.id}`, m)
  assert.equal(await coins(b), SIGNUP_BONUS, 'the coins went back')
  await until(() => of('editMessageCaption', ADMIN).find((c) => c.caption.includes(auto.id) && c.caption.includes('Öçirildi')))
  await press(admin, `pay:undo2:${auto.id}`, m)
  assert.match(calls.filter((c) => c.method === 'answerCallbackQuery').at(-1).text, /allaqaçon bekor/)

  // less than asked, and the card does not match → red, no auto, and no one-tap partial
  const b2 = await fresh()
  next = good(35_000, { recipient_card: '8600 **** **** 4444' })
  const wrong = await sendAs(b2, { pack: 'c1000', method: 'humo' })
  assert.match(wrong.photo.caption, /DIQQAT/)
  assert.match(wrong.photo.caption, /BIZNIKI EMAS/)
  assert.ok(!wrong.photo.reply_markup.inline_keyboard.flat().some((x) => x.callback_data?.startsWith('pay:pt:')), 'no partial button with a foreign card')

  // less than asked on our card, above the auto limit for a partial → 🟡 button
  await web('PUT', '/api/v1/admin/payment-check', { partial: false })
  const b3 = await fresh()
  next = good(35_000)
  const part = await sendAs(b3, { pack: 'c1000', method: 'humo' })
  assert.match(part.photo.caption, /Kam: 35 000 söm/)
  const pt = part.photo.reply_markup.inline_keyboard.flat().find((x) => x.callback_data === `pay:pt:${part.id}`)
  assert.match(pt.text, /35 000 söm böyiça 301 coin/)
  await press(admin, `pay:pt:${part.id}`, m)
  assert.equal(of('editMessageReplyMarkup', ADMIN).at(-1).reply_markup.inline_keyboard[0][0].callback_data, `pay:pp:35000:${part.id}`)
  await press(admin, `pay:pp:35000:${part.id}`, m)
  assert.equal(await coins(b3), SIGNUP_BONUS + 301)
  // the buyer's chat with the bot (Russian) hears what arrived and what was asked
  await srv.app.ctx.db.insert(schema.botUsers).values({ telegramId: '8888', userId: b3.user.id, lang: 'ru' })
  await srv.app.ctx.qalamBot.notify(b3.user.id, 'coins.purchase', { coins: 301, balance: 341, payment: part.id, paid: 35000, expected: 99000 + b3.tail, ordered: 1000 })
  const told = of('sendMessage', 8888).at(-1)
  assert.match(told.text, /В чеке 35 000 сум/)
  assert.match(told.text, /\+301 QalamCoin/)
  await web('PUT', '/api/v1/admin/payment-check', { partial: true })

  // green but above the auto limit → ✅ offers the AI's sum with one tap
  const b4 = await fresh()
  next = good(priceFor(1000) + b4.tail)
  const big = await sendAs(b4, { pack: 'c1000', method: 'humo' })
  assert.match(big.photo.caption, /Avto emas: summa avto-çegaradan katta/)
  await press(admin, `pay:ok:${big.id}`, m)
  const kb = of('editMessageReplyMarkup', ADMIN).at(-1).reply_markup.inline_keyboard
  assert.equal(kb[0][0].callback_data, `pay:yes:${big.id}`)
  assert.equal(kb[1][0].callback_data, `pay:sum:${big.id}`)
  await press(admin, `pay:yes:${big.id}`, m)
  assert.equal(await coins(b4), SIGNUP_BONUS + 1000)
  srv.app.ctx.payCheck.useReader(null)
})
