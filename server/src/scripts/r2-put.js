// Puts stdin into the PRIVATE R2 bucket (R2_PRIVATE_BUCKET) — used by deploy/backup.sh for the
// nightly encrypted copies. Prints nothing on success; exits 1 with the reason otherwise.
//   docker compose exec -T api node src/scripts/r2-put.js backups/db/x.sql.gz.enc < x.sql.gz.enc
// Exit 3: no private bucket configured (the caller skips this step).
import { config } from '../config.js'
import { privateR2 } from '../lib/r2.js'

const key = process.argv[2]
if (!key || !/^[A-Za-z0-9._/-]{3,200}$/.test(key) || key.includes('..')) {
  console.error('usage: r2-put.js <key> < file')
  process.exit(1)
}
const vault = privateR2(config.r2)
if (!vault) process.exit(3)
const chunks = []
for await (const c of process.stdin) chunks.push(c)
const body = Buffer.concat(chunks)
if (!body.length) {
  console.error('empty input')
  process.exit(1)
}
try {
  await vault.put(key, body, 'application/octet-stream')
} catch (err) {
  console.error(err.message)
  process.exit(1)
}
