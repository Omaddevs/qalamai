// One-off: moves payment receipts kept on this server (storage receipts/…) to the private R2 bucket
// and marks them "r2:receipts/…" in payment_orders. The admin panel reads them from R2 after that.
//   node src/scripts/receipts-to-r2.js            dry run
//   node src/scripts/receipts-to-r2.js --apply    upload, update the rows, delete the local files
import { readFile } from 'node:fs/promises'
import { eq } from 'drizzle-orm'
import { config } from '../config.js'
import { connectDb, schema } from '../db/index.js'
import { createStorage } from '../lib/storage.js'
import { R2_MARK, privateR2 } from '../lib/r2.js'

const apply = process.argv.includes('--apply')
const vault = privateR2(config.r2)
if (!vault) {
  console.error('No private R2 bucket (R2_PRIVATE_BUCKET and the R2_* keys)')
  process.exit(1)
}
const storage = createStorage(config.storageDir)
const { db, close } = await connectDb(config.db)
const po = schema.paymentOrders
const rows = await db.select({ id: po.id, key: po.receiptKey, mime: po.receiptMime }).from(po)
let moved = 0
for (const r of rows) {
  if (!r.key || r.key.startsWith(R2_MARK)) continue
  if (!(await storage.exists(r.key))) {
    console.warn(`missing on disk, left as is: ${r.id} ${r.key}`)
    continue
  }
  console.log(`${apply ? 'move' : 'would move'} ${r.key}`)
  if (!apply) continue
  await vault.put(r.key, await readFile(storage.pathOf(r.key)), r.mime || 'application/octet-stream')
  await db.update(po).set({ receiptKey: `${R2_MARK}${r.key}` }).where(eq(po.id, r.id))
  await storage.remove(r.key)
  moved++
}
await close?.()
console.log(apply ? `done: ${moved} moved` : 'dry run — add --apply to do it')
