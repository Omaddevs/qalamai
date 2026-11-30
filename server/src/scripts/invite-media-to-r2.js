// One-off: moves invitation pictures and music kept on this server (storage inv/…) to Cloudflare R2
// and points the published pages at the R2 copies. Files no page uses any more are deleted too.
//   node src/scripts/invite-media-to-r2.js            dry run: says what it would do
//   node src/scripts/invite-media-to-r2.js --apply    uploads, updates the pages, deletes the local files
// Inside the api container: docker compose exec -T api node src/scripts/invite-media-to-r2.js --apply
import { readdir, readFile } from 'node:fs/promises'
import { eq } from 'drizzle-orm'
import { config } from '../config.js'
import { connectDb, schema } from '../db/index.js'
import { createStorage } from '../lib/storage.js'
import { createR2 } from '../lib/r2.js'

const apply = process.argv.includes('--apply')
if (!config.r2) {
  console.error('R2 is not configured (R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL)')
  process.exit(1)
}
const TYPES = { webp: 'image/webp', mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg' }
const LOCAL = /\/api\/v1\/i\/media\/((?:img|aud)_[A-Za-z0-9]{16}\.(?:webp|mp3|m4a|ogg))/g

const r2 = createR2(config.r2)
const storage = createStorage(config.storageDir)
const { db, close } = await connectDb(config.db)
const { invitePages } = schema

const pages = await db.select({ id: invitePages.id, slug: invitePages.slug, data: invitePages.data }).from(invitePages)
const used = new Set()
for (const p of pages) for (const m of JSON.stringify(p.data).matchAll(LOCAL)) used.add(m[1])

let files = []
try {
  files = (await readdir(storage.pathOf('inv'))).filter((f) => /^(img|aud)_/.test(f))
} catch {
  /* no local media */
}
console.log(`${pages.length} pages, ${files.length} local files, ${used.size} in use`)

// 1. every file a page uses → R2
for (const f of used) {
  const key = `inv/${f}`
  if (!(await storage.exists(key))) {
    console.warn(`missing on disk, left as is: ${f}`)
    continue
  }
  console.log(`${apply ? 'upload' : 'would upload'} ${f} → ${r2.urlOf(key)}`)
  if (apply) await r2.put(key, await readFile(storage.pathOf(key)), TYPES[f.split('.').pop()])
}

// 2. the pages point at R2
for (const p of pages) {
  const text = JSON.stringify(p.data)
  const next = text.replace(LOCAL, (all, f) => (files.includes(f) ? r2.urlOf(`inv/${f}`) : all))
  if (next === text) continue
  console.log(`${apply ? 'update' : 'would update'} page ${p.slug}`)
  if (apply) await db.update(invitePages).set({ data: JSON.parse(next) }).where(eq(invitePages.id, p.id))
}

// 3. nothing on this server any more (the R2 copies of used files are in place; unused ones were never needed)
for (const f of files) {
  console.log(`${apply ? 'delete' : 'would delete'} local ${f}${used.has(f) ? '' : ' (unused)'}`)
  if (apply) await storage.remove(`inv/${f}`)
}
await close?.()
console.log(apply ? 'done' : 'dry run — add --apply to do it')
