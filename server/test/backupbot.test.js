// The backup bot with the Bot API replaced by a recorder: only the owner (admin panel password)
// commands it, a group / channel the owner adds it to is remembered, a stranger's is left at once,
// and sendBackup delivers to every remembered chat.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { startServer } from './helpers.js'
import { alertOwners, sendBackup, splitFile } from '../src/modules/backupbot/service.js'

let srv
let calls
before(async () => {
  process.env.BACKUP_BOT_TOKEN = '7654321:BACKUP-test'
  process.env.BACKUP_BOT_POLLING = 'false'
  process.env.ADMIN_PASSWORD = 'Zaxira-parol-1'
  srv = await startServer()
  calls = []
  const api = srv.app.ctx.backupBotApi
  api.call = async (method, params = {}) => {
    calls.push({ method, ...params })
    return method === 'sendMessage' ? { message_id: calls.length } : true
  }
  api.sendMessage = (chatId, text, extra = {}) => api.call('sendMessage', { chat_id: chatId, text, ...extra })
  api.sendDocument = async (chatId, bytes, filename, extra = {}) => {
    if (String(chatId) === '-100999') throw new Error('Forbidden: bot is not a member')
    return api.call('sendDocument', { chat_id: chatId, filename, size: bytes.length, ...extra })
  }
  api.getMe = async () => ({ username: 'zaxira_test_bot' })
})
after(() => srv.close())

const bot = () => srv.app.ctx.backupBot
let seq = 1
const OWNER = { id: 5001, first_name: 'Ega', is_bot: false }
const STRANGER = { id: 6002, first_name: 'Begona', is_bot: false }
const say = (from, text) => bot().handleUpdate({ update_id: seq++, message: { message_id: seq, chat: { id: from.id, type: 'private' }, from, text, date: 0 } })
const added = (from, chat, status = 'administrator') =>
  bot().handleUpdate({ update_id: seq++, my_chat_member: { chat, from, date: 0, old_chat_member: { status: 'left' }, new_chat_member: { status, user: { id: 7654321, is_bot: true } } } })
const lastTo = (chatId, method = 'sendMessage') => calls.filter((c) => c.method === method && String(c.chat_id) === String(chatId)).at(-1)
const saved = async () => (await import('../src/modules/backupbot/service.js')).backupState(srv.app.ctx.db).get()

test('a stranger is asked for the password; a wrong one is refused and nothing is saved', async () => {
  await say(STRANGER, '/start')
  assert.match(lastTo(STRANGER.id).text, /shaxsiy bot/)
  await say(STRANGER, 'notogri-parol')
  assert.match(lastTo(STRANGER.id).text, /notöğri/)
  assert.deepEqual((await saved()).owners, [])
})

test('the admin panel password makes the sender the owner; the message with it is deleted', async () => {
  await say(OWNER, '/start')
  await say(OWNER, 'Zaxira-parol-1')
  assert.ok(calls.some((c) => c.method === 'deleteMessage' && c.chat_id === OWNER.id), 'password removed from the chat')
  assert.deepEqual((await saved()).owners, ['5001'])
  const menu = lastTo(OWNER.id)
  const urls = menu.reply_markup.inline_keyboard.flat().map((b) => b.url).filter(Boolean)
  assert.ok(urls.some((u) => u.startsWith('https://t.me/zaxira_test_bot?startgroup=')))
  assert.ok(urls.some((u) => u.startsWith('https://t.me/zaxira_test_bot?startchannel=')))
})

test('a channel the owner adds is remembered; a group a stranger adds is left', async () => {
  await added(OWNER, { id: -100123, type: 'channel', title: 'QalamAI zaxira' })
  assert.deepEqual((await saved()).chats, [{ id: '-100123', title: 'QalamAI zaxira', type: 'channel' }])
  assert.match(lastTo(-100123).text, /zaxiralari endi shu yerga/)
  assert.match(lastTo(OWNER.id).text, /qöşildi/)

  await added(STRANGER, { id: -100555, type: 'supergroup', title: 'Begona guruh' }, 'member')
  assert.ok(calls.some((c) => c.method === 'leaveChat' && c.chat_id === -100555))
  assert.equal((await saved()).chats.length, 1)
})

test('sendBackup reaches every chat and reports the ones that failed; removal forgets a chat', async () => {
  await added(OWNER, { id: -100999, type: 'supergroup', title: 'Eski guruh' }, 'member')
  const { app } = srv
  const res = await sendBackup({ db: app.ctx.db, api: app.ctx.backupBotApi, bytes: Buffer.from('dump'), filename: 'q.sql.gz.enc', caption: 'test', retryMs: 1 })
  assert.equal(res.sent, 1)
  assert.equal(res.failed[0].chat.id, '-100999')
  assert.equal(lastTo(-100123, 'sendDocument').filename, 'q.sql.gz.enc')

  // the bot was kicked from the group → forgotten
  await added(OWNER, { id: -100999, type: 'supergroup', title: 'Eski guruh' }, 'kicked')
  assert.deepEqual((await saved()).chats.map((c) => c.id), ['-100123'])
})

test('only the owner can press the remove button', async () => {
  const press = (from, data) => bot().handleUpdate({ update_id: seq++, callback_query: { id: `cb${seq}`, from, data, message: { message_id: 1, chat: { id: from.id, type: 'private' } } } })
  await press(STRANGER, 'bk:rm:-100123')
  assert.equal((await saved()).chats.length, 1)
  await press(OWNER, 'bk:rm:-100123')
  assert.equal((await saved()).chats.length, 0)
})

test('a group the bot was already in is connected by the owner writing /ulash there; a stranger is refused', async () => {
  const group = { id: -100777, type: 'supergroup', title: 'Eski zaxira guruhi' }
  const inGroup = (from, text) => bot().handleUpdate({ update_id: seq++, message: { message_id: seq, chat: group, from, text, date: 0 } })

  await inGroup(STRANGER, '/ulash')
  assert.match(lastTo(group.id).text, /faqat bot egasi/)
  assert.equal((await saved()).chats.length, 0)

  await inGroup(OWNER, '/ulash@boshqa_bot') // addressed to another bot
  assert.equal((await saved()).chats.length, 0)

  await inGroup(OWNER, '/ulash@zaxira_test_bot')
  assert.deepEqual((await saved()).chats, [{ id: '-100777', title: 'Eski zaxira guruhi', type: 'supergroup' }])
  assert.match(lastTo(group.id).text, /endi shu yerga/)
  assert.match(lastTo(OWNER.id).text, /\/ulash orqali qöşildi/)

  await inGroup(OWNER, '/ulash')
  assert.match(lastTo(group.id).text, /allaqaçon ulangan/)
  assert.equal((await saved()).chats.length, 1)
})

test('a stranger who adds the bot to a group is told why before it leaves', async () => {
  await added(STRANGER, { id: -100888, type: 'group', title: 'Yana begona' }, 'member')
  assert.match(lastTo(-100888).text, /faqat egasi qöşa oladi/)
  assert.ok(calls.some((c) => c.method === 'leaveChat' && c.chat_id === -100888))
})

test('a file over the limit goes out in numbered parts that join back into the same bytes', async () => {
  const bytes = Buffer.from(Array.from({ length: 25 }, (_, i) => i))
  const parts = splitFile(bytes, 'q.enc', 10)
  assert.deepEqual(parts.map((p) => p.name), ['q.enc.part01-of-03', 'q.enc.part02-of-03', 'q.enc.part03-of-03'])
  assert.ok(Buffer.concat(parts.map((p) => p.bytes)).equals(bytes))
  assert.deepEqual(splitFile(bytes, 'q.enc', 25).map((p) => p.name), ['q.enc'])

  const { db, backupBotApi } = srv.app.ctx
  const from = calls.length
  let dropped = false // the first upload breaks once: the part is sent again
  const api = {
    ...backupBotApi,
    sendDocument: async (...args) => {
      if (!dropped) {
        dropped = true
        throw new Error('socket hang up')
      }
      return backupBotApi.sendDocument(...args)
    },
  }
  const res = await sendBackup({ db, api, bytes, filename: 'q.enc', caption: 'zaxira', partBytes: 10, retryMs: 1 })
  assert.deepEqual(res, { sent: 1, parts: 3, failed: [] })
  const docs = calls.slice(from).filter((c) => c.method === 'sendDocument')
  assert.deepEqual(docs.map((d) => [d.size, d.caption]), [[10, 'zaxira · qism 1/3'], [10, 'zaxira · qism 2/3'], [5, 'zaxira · qism 3/3']])
})

test('a failure alert reaches owners named in the config, else the backup chat', async () => {
  const { db, backupBotApi: api } = srv.app.ctx
  await alertOwners({ db, api, text: 'xato-1', ownerIds: ['9009'] })
  assert.equal(lastTo(9009).text, 'xato-1')
  assert.notEqual(lastTo(-100777).text, 'xato-1')
  const deaf = { sendMessage: (id, text) => (Number(id) > 0 ? Promise.reject(new Error('blocked')) : api.sendMessage(id, text)) }
  assert.equal(await alertOwners({ db, api: deaf, text: 'xato-2' }), 1)
  assert.equal(lastTo(-100777).text, 'xato-2')
})
