// Sends stdin as a document to every chat the backup bot was added to (see modules/backupbot).
// Used by deploy/backup.sh for the encrypted copies:
//   docker compose exec -T api node src/scripts/backup-send.js <filename> "<caption>" < dump.sql.gz.enc
//   docker compose exec -T api node src/scripts/backup-send.js --alert "<text>"     (to the owners, in private)
// Exit 0: sent everywhere · 1: failed (all or some chats) · 3: no BACKUP_BOT_TOKEN or no chats yet.
import { config } from '../config.js'
import { connectDb } from '../db/index.js'
import { createBotApi } from '../modules/telegram/bot.js'
import { alertOwners, sendBackup } from '../modules/backupbot/service.js'

const [arg1, arg2] = process.argv.slice(2)
if (!config.backupBot) process.exit(3)
const api = createBotApi(config.backupBot.token, { apiUrl: config.backupBot.apiUrl, apiIp: config.backupBot.apiIp })
const { db, close } = await connectDb(config.db)

let code = 0
try {
  if (arg1 === '--alert') {
    if (!(await alertOwners({ db, api, text: String(arg2 ?? '').slice(0, 3500), ownerIds: config.backupBot.ownerIds }))) code = 3
  } else {
    if (!arg1 || !/^[A-Za-z0-9._-]{3,120}$/.test(arg1)) {
      console.error('usage: backup-send.js <filename> [caption] < file')
      code = 1
    } else {
      const chunks = []
      for await (const c of process.stdin) chunks.push(c)
      const bytes = Buffer.concat(chunks)
      if (!bytes.length) throw new Error('empty input')
      const { sent, parts, failed } = await sendBackup({ db, api, bytes, filename: arg1, caption: String(arg2 ?? '').slice(0, 1000) })
      for (const f of failed) console.error(`${f.chat.title} (${f.chat.id}): ${f.error}`)
      console.log(`sent to ${sent} chat(s), ${parts} part(s)`)
      if (failed.length) code = 1
    }
  }
} catch (err) {
  if (err.code === 'NO_CHATS') code = 3
  else {
    console.error(err.message)
    code = 1
  }
} finally {
  await close()
}
process.exit(code)
