// Deploy the new rules first. Run a dry run, then --write before deploying the web app.
// Emulator: node scripts/migrate-gift-status.mjs [--write]
// Live: FIRESTORE_PROJECT=align-a32c1 FIRESTORE_TOKEN=<owner OAuth access token> node scripts/migrate-gift-status.mjs [--write]
// Never prints claim contents or the token. Existing claims and shopping plans are not changed.
import { initializeApp } from 'firebase-admin/app'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'

const live = !!process.env.FIRESTORE_TOKEN
if (live && !process.env.FIRESTORE_PROJECT) throw new Error('Set FIRESTORE_PROJECT for a live run.')
if (live && process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Unset FIRESTORE_EMULATOR_HOST for a live run.')
if (!live) process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080'
initializeApp({
  projectId: live ? process.env.FIRESTORE_PROJECT : 'demo-align',
  ...(live ? { credential: { getAccessToken: async () => ({ access_token: process.env.FIRESTORE_TOKEN, expires_in: 3600 }) } } : {}),
})
const db = getFirestore()
const write = process.argv.includes('--write')
console.log(`${write ? 'WRITING' : 'Dry run'} gift indicators on ${live ? process.env.FIRESTORE_PROJECT : 'the emulators'}`)
const lock = db.doc('giftClaimStatusMigration/lock')

async function batches(docs, apply) {
  for (let i = 0; i < docs.length; i += 400) {
    const batch = db.batch()
    for (const d of docs.slice(i, i + 400)) apply(batch, d)
    await batch.commit()
  }
}

// Keep the lock on failure: rerunning with --unlock is an explicit recovery, not a falsely successful migration.
if (process.argv.includes('--unlock')) {
  if (!write) throw new Error('--unlock requires --write.')
  await lock.delete()
  console.log('Gift migration lock removed. Run the migration again before deploying the web app.')
  process.exit(0)
}
if ((await lock.get()).exists) throw new Error('A gift migration is already locked. Resolve it before continuing (use --write --unlock after investigating).')
// The rules block all claim creates/removals, including on newly added ideas, while this lock exists.
if (write) await lock.create({ startedAt: FieldValue.serverTimestamp() })
const lists = await db.collection('lists').where('kind', '==', 'gifts').get()
const listIds = new Set(lists.docs.map((d) => d.id))
const tasks = await db.collection('tasks').get()
const gifts = tasks.docs.filter((d) => listIds.has(d.get('listId')))
const [single, shared] = await Promise.all([db.collection('giftClaims').get(), db.collectionGroup('claims').get()])
const counts = new Map(gifts.map((d) => [d.id, { listId: d.get('listId'), count: 0 }]))
for (const claim of [...single.docs, ...shared.docs.filter((d) => /^giftSharedGroups\/[^/]+\/claims\/[^/]+$/.test(d.ref.path))]) {
  const { itemId, listId } = claim.data()
  const entry = counts.get(itemId) ?? { listId, count: 0 }
  entry.count++
  counts.set(itemId, entry)
}
if (write) {
  await batches([...counts], (batch, [id, data]) => batch.set(db.doc(`giftClaimStatus/${id}`), data))
  await lock.delete()
}
console.log(`${write ? 'Wrote' : 'Would write'} ${counts.size} identity-free gift indicators. Claims and private plans unchanged.`)
