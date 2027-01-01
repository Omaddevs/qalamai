// The QalamAI bot (@qalamaii_bot) with the Bot API replaced by a recorder: registration with a
// language and the user's own number, invite links, the type buttons → Mini App, Mini App sign-in,
// Friday reminders + claim, notices, and the admin side (password, statistics, broadcast).
import assert from 'node:assert/strict'
import { after, before, mock, test } from 'node:test'
import { startServer } from './helpers.js'
import { COIN_COSTS, SIGNUP_BONUS, docCost } from '../../shared/coins.js'
import { signInitData, verifyInitData } from '../src/modules/bot/webapp.js'
import { buttonOf, plain } from '../src/modules/bot/texts.js'

const TOKEN = '1234567:TEST-token'
let srv
let calls
before(async () => {
  process.env.BOT_TOKEN = TOKEN
  process.env.BOT_POLLING = 'false'
  process.env.APP_URL = 'https://qalamai.test'
  process.env.ADMIN_PASSWORD = 'Bot-admin-parol-1'
  process.env.BOT_ADMIN_IDS = '8083504130'
  srv = await startServer()
  calls = []
  const api = srv.app.ctx.botApi
  // the bot service looks these up on every call, so the recorder replaces the network
  api.call = async (method, params = {}) => {
    calls.push({ method, ...params })
    if (method === 'sendMessage') return { message_id: calls.length }
    return true
  }
  api.sendMessage = (chatId, text, extra = {}) => api.call('sendMessage', { chat_id: chatId, text, ...extra })
  api.getMe = async () => ({ username: 'qalam_test_bot' })
  api.profilePhoto = async () => null
})
after(() => srv.close())

const bot = () => srv.app.ctx.qalamBot
let seq = 1
const user = (id, extra = {}) => ({ id, first_name: 'Dilnoza', is_bot: false, language_code: 'uz', ...extra })
const say = (from, fields) => bot().handleUpdate({ update_id: seq++, message: { message_id: seq, chat: { id: from.id, type: 'private' }, from, date: 0, ...fields } })
const press = (from, data, messageId = 1) =>
  bot().handleUpdate({ update_id: seq++, callback_query: { id: `cb${seq}`, from, data, message: { message_id: messageId, chat: { id: from.id, type: 'private' } } } })
const lastTo = (chatId, method = 'sendMessage') => calls.filter((c) => c.method === method && String(c.chat_id) === String(chatId)).at(-1)
const contact = (from, phone, userId = from.id) => say(from, { contact: { phone_number: phone, first_name: 'X', user_id: userId } })

async function register(from, lang, phone) {
  await say(from, { text: '/start' })
  await press(from, `lang:${lang}`)
  await contact(from, phone)
}

test('initData: Telegram signature, age and user are checked', () => {
  const now = Date.now()
  const data = signInitData({ auth_date: String(Math.floor(now / 1000)), user: JSON.stringify({ id: 42, first_name: 'A', username: 'aa' }) }, TOKEN)
  assert.equal(verifyInitData(data, TOKEN)?.id, '42')
  assert.equal(verifyInitData(data, '999:other'), null, 'another bot token')
  assert.equal(verifyInitData(data.replace('first_name%22%3A%22A', 'first_name%22%3A%22B'), TOKEN), null, 'changed data')
  assert.equal(verifyInitData(data, TOKEN, { now: now + 2 * 86400_000 }), null, 'too old')
})

test('every language labels every menu button, and old labels still work', () => {
  for (const lang of ['uz', 'uz-cyrl', 'ru', 'en', 'kk', 'ar', 'zh']) {
    assert.deepEqual(buttonOf(plain(lang, 'type.referat')), { type: 'referat' })
    assert.deepEqual(buttonOf(plain(lang, 'balanceBtn')), { action: 'balanceBtn' })
  }
  assert.equal(plain('uz-cyrl', 'type.kurs'), '📚 Курс иши')
})

test('/start → intro with languages → own number → account with welcome coins, listed as a bot sign-up', async () => {
  const me = user(7001, { last_name: 'Aliyeva', username: 'dilnoza_a' })
  await say(me, { text: '/start' })
  const pick = lastTo(7001)
  assert.match(pick.text, /Tilni tanlang · Выберите язык/)
  assert.deepEqual(pick.reply_markup.inline_keyboard[0].map((b) => b.callback_data), ['lang:uz', 'lang:ru', 'lang:en'])

  await press(me, 'langs:more')
  const more = lastTo(7001, 'editMessageReplyMarkup')
  assert.ok(more.reply_markup.inline_keyboard.flat().some((b) => b.callback_data === 'lang:kk'), 'all site languages')

  await press(me, 'lang:ru')
  const sentTo = calls.filter((c) => c.method === 'sendMessage' && c.chat_id === 7001)
  assert.match(sentTo.at(-2).text, /Добро пожаловать в <b>QalamAI<\/b>[\s\S]*QalamCoin/, 'introduced in the chosen language')
  assert.doesNotMatch(sentTo.at(-2).text, /Выберите язык/)
  const ask = lastTo(7001)
  assert.match(ask.text, /номер/)
  assert.equal(ask.reply_markup.keyboard[0][0].request_contact, true)

  // someone else's contact is refused
  await contact(me, '+998901110000', 9999)
  assert.match(lastTo(7001).text, /свой номер/)

  await contact(me, '+998 90 111 22 33')
  const done = lastTo(7001)
  assert.match(done.text, new RegExp(`${SIGNUP_BONUS} QalamCoin`))
  assert.equal(done.reply_markup.keyboard[0][0].text, '📚 Курсовая работа')
  assert.ok(calls.some((c) => c.method === 'setChatMenuButton' && c.chat_id === 7001 && c.menu_button.web_app.url.includes('tgapp=1')))

  const u = await srv.app.ctx.db.query.users.findFirst({ where: (t, { eq }) => eq(t.telegramId, '7001') })
  assert.equal(u.phone, '+998901112233')
  assert.equal(u.signupMethod, 'bot')
  assert.ok(u.registeredAt && u.phoneVerifiedAt)
  assert.equal(u.coins, SIGNUP_BONUS)
})

test('a type button asks for the topic and answers with a Mini App button for that type', async () => {
  const me = user(7001)
  await say(me, { text: '📄 Реферат' })
  assert.match(lastTo(7001).text, /тему/)
  await say(me, { text: 'Amir Temur davlati' })
  // the pages come first, each button with its exact price
  const ask = lastTo(7001)
  assert.match(ask.text, /Amir Temur davlati/)
  const buttons = ask.reply_markup.inline_keyboard.flat()
  assert.deepEqual(buttons.map((b) => b.callback_data), COIN_COSTS.referat.steps.map((n) => `pg:${n}`))
  assert.equal(buttons.find((b) => b.callback_data === 'pg:20').text, plain('ru', 'pagesBtn', { n: 20, cost: docCost('referat', 20) }))
  await press(me, 'pg:20', 55)
  const ready = lastTo(7001)
  assert.match(ready.text, new RegExp(`${docCost('referat', 20)} QalamCoin`))
  assert.match(ready.text, /Amir Temur davlati/)
  assert.ok(calls.some((c) => c.method === 'editMessageReplyMarkup' && c.message_id === 55), 'the page buttons go away')
  const url = new URL(ready.reply_markup.inline_keyboard[0][0].web_app.url)
  assert.equal(url.origin, 'https://qalamai.test')
  assert.equal(url.searchParams.get('type'), 'Referat')
  assert.equal(url.searchParams.get('topic'), 'Amir Temur davlati')
  assert.equal(url.searchParams.get('pages'), '20')
  assert.equal(url.searchParams.get('lang'), 'ru')
  // a stale page button (no topic waiting) just shows the menu
  await press(me, 'pg:20')
  assert.ok(lastTo(7001).reply_markup?.keyboard, 'menu')
})

test('menu: every document type the site writes plus the files, PNG and alphabet tools, which work', async () => {
  const me = user(7001) // registered above, language ru
  const menu = calls.filter((c) => c.method === 'sendMessage' && c.reply_markup?.keyboard).at(-1).reply_markup.keyboard.flat().map((b) => b.text)
  for (const id of ['kurs', 'mustaqil', 'referat', 'prezentatsiya', 'diplom', 'dissertatsiya', 'maqola']) assert.ok(menu.includes(plain('ru', `type.${id}`)), id)
  assert.ok(menu.includes(plain('ru', 'tool.files')) && menu.includes(plain('ru', 'tool.png')) && menu.includes(plain('ru', 'tool.alifbo')) && menu.includes(plain('ru', 'tool.test')))

  await say(me, { text: plain('ru', 'tool.files') })
  const files = new URL(lastTo(7001).reply_markup.inline_keyboard[0][0].web_app.url)
  assert.equal(files.searchParams.get('open'), 'files')

  // image → PNG document
  const sharp = (await import('sharp')).default
  const jpeg = await sharp({ create: { width: 4, height: 3, channels: 3, background: '#C6F432' } }).jpeg().toBuffer()
  const api = srv.app.ctx.botApi
  api.download = async () => jpeg
  const docs = []
  api.sendDocument = async (chatId, bytes, name, extra) => docs.push({ chatId, bytes, name, extra })
  await say(me, { text: plain('ru', 'tool.png') })
  assert.match(lastTo(7001).text, /PNG/)
  await say(me, { document: { file_id: 'f1', file_name: 'rasm.jpg', mime_type: 'image/jpeg', file_size: jpeg.length } })
  assert.equal(docs.at(-1).name, 'rasm.png')
  assert.equal((await sharp(docs.at(-1).bytes).metadata()).format, 'png')
  api.download = async () => Buffer.from('not an image')
  await say(me, { photo: [{ file_id: 'p1', width: 1, height: 1, file_size: 12 }] })
  assert.equal(lastTo(7001).text, plain('ru', 'pngBad'))

  // alphabet: Latin → Cyrillic, then a button switches to new Latin
  await say(me, { text: plain('ru', 'tool.alifbo') })
  await say(me, { text: 'Oʻzbekiston — sharq' })
  const out = lastTo(7001)
  assert.equal(out.text, 'Ўзбекистон — шарқ')
  await press(me, 'ab:new')
  assert.equal(lastTo(7001).text, 'Özbekiston — şarq')

  // a presentation has one price: no page question
  await say(me, { text: plain('ru', 'type.prezentatsiya') })
  await say(me, { text: 'Quyoş tizimi' })
  assert.match(lastTo(7001).text, new RegExp(`${COIN_COSTS.prezentatsiya.cost} QalamCoin`))

  // Diplom işi → the Mini App on that type, at its price
  await say(me, { text: plain('ru', 'type.diplom') })
  await say(me, { text: 'Raqamli iqtisodiyot' })
  await press(me, 'pg:70')
  const ready = lastTo(7001)
  assert.match(ready.text, /400 QalamCoin/)
  assert.equal(new URL(ready.reply_markup.inline_keyboard[0][0].web_app.url).searchParams.get('type'), 'Diplom işi')
})

test('Test yaratiş: the menu button opens the composer; a typed topic goes along; t_<code> opens the student test', async () => {
  const me = user(7001) // registered above, language ru
  await say(me, { text: plain('ru', 'tool.test') })
  const open = new URL(lastTo(7001).reply_markup.inline_keyboard[0][0].web_app.url)
  assert.equal(open.searchParams.get('open'), 'tests')
  await say(me, { text: 'Termodinamika qonunlari' })
  const withTopic = new URL(lastTo(7001).reply_markup.inline_keyboard[0][0].web_app.url)
  assert.equal(withTopic.searchParams.get('topic'), 'Termodinamika qonunlari')
  assert.match(lastTo(7001).text, /Termodinamika qonunlari/)

  // a student, not registered in the bot: the test's card at once, the Mini App on /t/<code>
  const { schema } = await import('../src/db/index.js')
  const teacher = await srv.app.ctx.db.query.users.findFirst({ where: (t, { eq }) => eq(t.telegramId, '7001') })
  const questions = [{ id: 'q1', q: 'Savol?', o: ['A', 'B', 'C'], a: 0 }]
  await srv.app.ctx.db.insert(schema.quizzes).values({ id: 'qz_bot1', userId: teacher.id, code: 'botquiz1', title: 'Fizika <1>', topic: 'x', lang: 'uz', questions, timeLimit: 25, status: 'open' })
  await srv.app.ctx.db.insert(schema.quizzes).values({ id: 'qz_bot2', userId: teacher.id, code: 'botquiz2', title: 'Yopiq', topic: 'x', lang: 'uz', questions, status: 'closed' })
  const st = user(7301, { language_code: 'en' })
  await say(st, { text: '/start t_botquiz1' })
  const card = lastTo(7301)
  assert.match(card.text, /Fizika &lt;1&gt;/, 'the title is escaped')
  assert.match(card.text, /25 min/)
  const url = new URL(card.reply_markup.inline_keyboard[0][0].web_app.url)
  assert.equal(url.pathname, '/t/botquiz1')
  assert.equal(url.searchParams.get('tgapp'), '1')
  await say(st, { text: '/start t_botquiz2' })
  assert.equal(lastTo(7301).text, plain('en', 'quizGone'))
  await say(st, { text: '/start t_nosuch99' })
  assert.equal(lastTo(7301).text, plain('en', 'quizGone'))
})

test('invite link: a friend registers through t.me/<bot>?start=r_<code> → the inviter gets coins and a message', async () => {
  const inviter = await srv.app.ctx.db.query.users.findFirst({ where: (t, { eq }) => eq(t.telegramId, '7001') })
  const code = await srv.app.ctx.promos.state(inviter).then((s) => s.referral.code)
  await say(user(7001), { text: '👥 Пригласить друзей' })
  assert.match(lastTo(7001).text, new RegExp(`t\\.me/qalam_test_bot\\?start=r_${code}`))

  const friend = user(7002, { first_name: 'Bekzod', language_code: 'en' })
  await say(friend, { text: `/start r_${code}` })
  await press(friend, 'lang:en')
  await contact(friend, '+998901114455')
  const paid = await srv.app.ctx.db.query.users.findFirst({ where: (t, { eq }) => eq(t.id, inviter.id) })
  assert.equal(paid.coins, inviter.coins + 30)
  assert.match(lastTo(7001).text, /Bekzod/, 'the inviter hears about it in the bot')
})

test('Mini App: the signed initData signs into the same account; a forged one is refused', async () => {
  const initData = signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: 7001, first_name: 'Dilnoza' }) }, TOKEN)
  const r = await srv.app.inject({ method: 'POST', url: '/api/v1/auth/telegram/webapp', payload: { initData, lang: 'ru' } })
  assert.equal(r.statusCode, 200, r.body)
  const u = await srv.app.ctx.db.query.users.findFirst({ where: (t, { eq }) => eq(t.telegramId, '7001') })
  assert.equal(r.json().user.id, u.id)
  assert.ok(r.cookies.find((c) => c.name === 'qalam_rt'))

  const bad = await srv.app.inject({ method: 'POST', url: '/api/v1/auth/telegram/webapp', payload: { initData: initData.replace(/hash=[a-f0-9]+/, `hash=${'0'.repeat(64)}`) } })
  assert.equal(bad.statusCode, 401)

  // someone who opened the Mini App without the bot gets an account too
  const fresh = signInitData({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: 7003, first_name: 'Olim' }) }, TOKEN)
  const r2 = await srv.app.inject({ method: 'POST', url: '/api/v1/auth/telegram/webapp', payload: { initData: fresh } })
  assert.equal(r2.statusCode, 200, r2.body)
  assert.equal(r2.json().user.coins, SIGNUP_BONUS)
})

test('Friday: one reminder per Friday to those who have not claimed, and the claim button pays once', async () => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-04T06:00:00Z') }) // Friday 11:00 Tashkent
  try {
    const sentBefore = calls.length
    const res = await bot().fridayTick()
    assert.ok(res && res.sent >= 3, JSON.stringify(res))
    const push = calls.slice(sentBefore).find((c) => String(c.chat_id) === '7002')
    assert.match(push.text, /Friday/)
    assert.equal(push.reply_markup.inline_keyboard[0][0].callback_data, 'friday')
    assert.equal(await bot().fridayTick(), null, 'not twice on the same Friday')

    const before = await srv.app.ctx.db.query.users.findFirst({ where: (t, { eq }) => eq(t.telegramId, '7002') })
    await press(user(7002, { language_code: 'en' }), 'friday', 77)
    const edited = lastTo(7002, 'editMessageText')
    assert.match(edited.text, /\+20 QalamCoin/)
    const afterClaim = await srv.app.ctx.db.query.users.findFirst({ where: (t, { eq }) => eq(t.telegramId, '7002') })
    assert.equal(afterClaim.coins, before.coins + 20)
    await press(user(7002, { language_code: 'en' }), 'friday', 78)
    assert.match(lastTo(7002, 'editMessageText').text, /already/)
  } finally {
    mock.timers.reset()
  }
})

test('admin: wrong password refused; right one opens the panel; statistics; broadcast reaches everyone not blocked', async () => {
  const boss = user(7100, { first_name: 'Admin' })
  await say(boss, { text: '/admin' })
  assert.match(lastTo(7100).text, /parol/i)
  await say(boss, { text: 'notogri' })
  assert.match(lastTo(7100).text, /notöğri/)
  await say(boss, { text: '/admin' })
  await say(boss, { text: 'Bot-admin-parol-1' })
  assert.match(lastTo(7100).text, /Admin panel/)
  assert.ok(calls.some((c) => c.method === 'deleteMessage' && c.chat_id === 7100), 'the password is deleted from the chat')

  await press(boss, 'adm:stats')
  assert.match(lastTo(7100).text, /Telegram bot/)

  // 7003 blocked the bot
  await bot().handleUpdate({ update_id: seq++, my_chat_member: { chat: { id: 7003, type: 'private' }, from: { id: 7003 }, new_chat_member: { status: 'kicked' } } })

  await press(boss, 'adm:bc:copy')
  await say(boss, { text: 'Yangi şablonlar qöşildi!' })
  assert.match(lastTo(7100).text, /Tasdiqlaysizmi/)
  const start = calls.length
  await press(boss, 'adm:bc:go')
  for (let i = 0; i < 100 && !calls.slice(start).some((c) => c.method === 'editMessageText' && /tugadi/.test(c.text ?? '')); i++) await new Promise((r) => setTimeout(r, 50))
  const copied = calls.slice(start).filter((c) => c.method === 'copyMessage').map((c) => String(c.chat_id))
  assert.ok(copied.includes('7001') && copied.includes('7002') && copied.includes('7100'))
  assert.ok(!copied.includes('7003'), 'blocked users are skipped')
})

test('admins: an admin adds another admin by Telegram id; server admins (BOT_ADMIN_IDS) need no password', async () => {
  const boss = user(7100, { first_name: 'Admin' })
  await press(boss, 'adm:admadd')
  await say(boss, { text: '720000' })
  assert.match(lastTo(7100).text, /Bot adminlari/)
  const helper = user(720000, { first_name: 'Yordamchi' })
  await say(helper, { text: '/admin' })
  assert.match(lastTo(720000).text, /Admin panel/)
  await press(boss, 'adm:admdel:720000')
  await say(helper, { text: '/admin' })
  assert.match(lastTo(720000).text, /parol/i, 'removed admins are asked for the password again')
  await say(helper, { text: '/cancel' })

  await say(user(8083504130), { text: '/admin' })
  assert.match(lastTo(8083504130).text, /Admin panel/)
})

test('compulsory subscription: channels by link, @name, id or forward; users must join every one', async () => {
  const boss = user(7100, { first_name: 'Admin' })
  const members = new Set() // `${channel}:${user}`
  const api = srv.app.ctx.botApi
  const plainCall = api.call
  api.getMe = async () => ({ id: 555, username: 'qalam_test_bot' })
  api.call = async (method, params = {}) => {
    if (method === 'getChat') {
      const known = { '@qalam_news': { id: -1001, type: 'channel', title: 'Qalam News', username: 'qalam_news' }, '-1002000': { id: -1002000, type: 'channel', title: 'Yopiq kanal' } }
      const chat = known[String(params.chat_id)]
      if (!chat) throw Object.assign(new Error('Telegram getChat: Bad Request: chat not found'), { status: 400 })
      return chat
    }
    if (method === 'exportChatInviteLink') return 'https://t.me/+secret'
    if (method === 'getChatMember') {
      if (params.user_id === 555) return { status: 'administrator' }
      return { status: members.has(`${params.chat_id}:${params.user_id}`) ? 'member' : 'left' }
    }
    return plainCall(method, params)
  }

  await press(boss, 'adm:chadd')
  await say(boss, { text: 'https://t.me/qalam_news' })
  assert.match(calls.filter((c) => c.chat_id === 7100 && c.method === 'sendMessage').at(-2).text, /Qalam News/)
  await press(boss, 'adm:chadd')
  await say(boss, { text: 't.me/+abcdef' })
  assert.match(lastTo(7100).text, /ID sini/)
  await say(boss, { text: '-1002000' })
  assert.match(lastTo(7100).text, /2 ta kanal/)

  // a registered user is stopped until they join both
  const u = user(7002, { language_code: 'en' })
  await say(u, { text: '💰 Balance' })
  const gate = lastTo(7002)
  assert.match(gate.text, /subscribe to the channels/)
  assert.deepEqual(gate.reply_markup.inline_keyboard.slice(0, 2).map((r) => r[0].url), ['https://t.me/qalam_news', 'https://t.me/+secret'])
  members.add('-1001:7002')
  await press(u, 'sub:check', 90)
  assert.equal(lastTo(7002, 'editMessageReplyMarkup').reply_markup.inline_keyboard.length, 2, 'only the missing channel is left')
  members.add('-1002000:7002')
  await press(u, 'sub:check', 90)
  assert.ok(calls.some((c) => c.method === 'deleteMessage' && c.chat_id === 7002))
  assert.match(lastTo(7002).text, /What shall we prepare/)

  // a student from a test's link: the channels first, then straight to the test
  const st = user(7302, { language_code: 'en' })
  await say(st, { text: '/start t_botquiz1' })
  assert.match(lastTo(7302).text, /subscribe to the channels/)
  members.add('-1001:7302')
  members.add('-1002000:7302')
  await press(st, 'sub:check', 91)
  assert.equal(new URL(lastTo(7302).reply_markup.inline_keyboard[0][0].web_app.url).pathname, '/t/botquiz1')

  // admins are never stopped; removing the channels turns it off
  await press(boss, 'adm:chdel:-1001')
  await press(boss, 'adm:chdel:-1002000')
  assert.match(lastTo(7100).text, /öçiq/)
  api.call = plainCall
})

test('a non-admin cannot use admin buttons', async () => {
  await press(user(7002), 'adm:bc:copy')
  assert.equal(lastTo(7002, 'answerCallbackQuery')?.text ?? calls.filter((c) => c.method === 'answerCallbackQuery').at(-1).text, 'Ruxsat yöq')
})
