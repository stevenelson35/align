// Deploy the new rules first. Run a dry run, then --write before deploying the web app.
// Emulator: node scripts/migrate-gift-status.mjs [--write]
// Live: FIRESTORE_PROJECT=align-a32c1 FIRESTORE_TOKEN=<owner OAuth access token> node scripts/migrate-gift-status.mjs [--write]
// Never prints claim contents or the token. Existing claims and shopping plans are not changed.
const live = !!process.env.FIRESTORE_TOKEN
if (live && !process.env.FIRESTORE_PROJECT) throw new Error('Set FIRESTORE_PROJECT for a live run.')
if (live && process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Unset FIRESTORE_EMULATOR_HOST for a live run.')
const project = live ? process.env.FIRESTORE_PROJECT : 'demo-align'
const host = live ? 'https://firestore.googleapis.com' : `http://${process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'}`
const root = `projects/${project}/databases/(default)/documents`
const headers = { Authorization: `Bearer ${live ? process.env.FIRESTORE_TOKEN : 'owner'}`, 'Content-Type': 'application/json' }
const write = process.argv.includes('--write')
console.log(`${write ? 'WRITING' : 'Dry run'} gift indicators on ${live ? process.env.FIRESTORE_PROJECT : 'the emulators'}`)
const lock = `${root}/giftClaimStatusMigration/lock`

// Use the same REST authentication as migrate-phase1: Admin SDK Firestore rejects token-only credentials live.
async function request(path, body, allowMissing = false) {
  const res = await fetch(`${host}/v1/${path}`, { headers, ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}) })
  if (allowMissing && res.status === 404) return null
  if (!res.ok) throw new Error(`Gift migration request failed: HTTP ${res.status} ${res.statusText}`)
  return res.json()
}

async function listAll(collection) {
  const docs = []
  let pageToken = ''
  do {
    const body = await request(`${root}/${collection}?pageSize=300${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`)
    docs.push(...(body.documents ?? []))
    pageToken = body.nextPageToken
  } while (pageToken)
  return docs
}

async function commit(writes) {
  for (let i = 0; i < writes.length; i += 400) {
    await request(`${root}:commit`, { writes: writes.slice(i, i + 400) })
  }
}

// Keep the lock on failure: rerunning with --unlock is an explicit recovery, not a falsely successful migration.
if (process.argv.includes('--unlock')) {
  if (!write) throw new Error('--unlock requires --write.')
  await commit([{ delete: lock }])
  console.log('Gift migration lock removed. Run the migration again before deploying the web app.')
} else {
  if (await request(lock, undefined, true)) throw new Error('A gift migration is already locked. Resolve it before continuing (use --write --unlock after investigating).')
  // The rules block all claim creates/removals, including on newly added ideas, while this lock exists.
  if (write) await commit([{ update: { name: lock, fields: {} }, updateTransforms: [{ fieldPath: 'startedAt', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } }])
  const lists = await listAll('lists')
  const listIds = new Set(lists.filter((d) => d.fields?.kind?.stringValue === 'gifts').map((d) => d.name.split('/').pop()))
  const tasks = await listAll('tasks')
  const gifts = tasks.filter((d) => listIds.has(d.fields?.listId?.stringValue))
  const [single, shared] = await Promise.all([
    listAll('giftClaims'),
    request(`${root}:runQuery`, { structuredQuery: { from: [{ collectionId: 'claims', allDescendants: true }] } }),
  ])
  const counts = new Map(gifts.map((d) => [d.name.split('/').pop(), { listId: d.fields.listId.stringValue, count: 0 }]))
  const sharedClaims = shared.filter((r) => r.document && /^giftSharedGroups\/[^/]+\/claims\/[^/]+$/.test(r.document.name.slice(root.length + 1))).map((r) => r.document)
  for (const claim of [...single, ...sharedClaims]) {
    const itemId = claim.fields?.itemId?.stringValue
    const listId = claim.fields?.listId?.stringValue
    if (!itemId || !listId) throw new Error('A gift claim is missing its item or list ID. Investigate before continuing.')
    const entry = counts.get(itemId) ?? { listId, count: 0 }
    entry.count++
    counts.set(itemId, entry)
  }
  if (write) {
    await commit([...counts].map(([id, data]) => ({ update: { name: `${root}/giftClaimStatus/${id}`, fields: { listId: { stringValue: data.listId }, count: { integerValue: String(data.count) } } } })))
    await commit([{ delete: lock }])
  }
  console.log(`${write ? 'Wrote' : 'Would write'} ${counts.size} identity-free gift indicators. Claims and private plans unchanged.`)
}
