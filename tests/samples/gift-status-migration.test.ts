import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const root = 'projects/migration-test/databases/(default)/documents'
const originalArgv = process.argv
const doc = (path: string, values: Record<string, string>) => ({
  name: `${root}/${path}`,
  fields: Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { stringValue: value }])),
})

function server({ locked = false, failCounters = false } = {}) {
  const commits: { writes: { update?: { name: string; fields: object }; delete?: string }[] }[] = []
  const fetch = vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input)
    const path = url.pathname.slice(4)
    if (path === `${root}/giftClaimStatusMigration/lock`) return new Response(locked ? '{}' : '', { status: locked ? 200 : 404 })
    if (path === `${root}/lists`) return Response.json({ documents: [doc('lists/gifts', { kind: 'gifts' }), doc('lists/other', { kind: 'notes' })] })
    if (path === `${root}/tasks`) return Response.json(url.searchParams.has('pageToken')
      ? { documents: [doc('tasks/b', { listId: 'gifts' })] }
      : { documents: [doc('tasks/a', { listId: 'gifts' }), doc('tasks/not-a-gift', { listId: 'other' })], nextPageToken: 'next page' })
    if (path === `${root}/giftClaims`) return Response.json({ documents: [
      doc('giftClaims/a_one', { itemId: 'a', listId: 'gifts' }),
      doc('giftClaims/a_two', { itemId: 'a', listId: 'gifts' }),
    ] })
    if (path === `${root}:runQuery`) return Response.json([
      { document: doc('giftSharedGroups/gifts/claims/a_three', { itemId: 'a', listId: 'gifts' }) },
      { document: doc('unrelated/group/claims/ignored', { itemId: 'ignored', listId: 'other' }) },
    ])
    if (path === `${root}:commit`) {
      const body = JSON.parse(String(init?.body))
      commits.push(body)
      if (failCounters && body.writes.some((w: { update?: { name: string } }) => w.update?.name.includes('/giftClaimStatus/'))) return new Response('', { status: 503 })
      if (body.writes.some((w: { update?: { name: string } }) => w.update?.name === `${root}/giftClaimStatusMigration/lock`)) locked = true
      if (body.writes.some((w: { delete?: string }) => w.delete === `${root}/giftClaimStatusMigration/lock`)) locked = false
      return Response.json({})
    }
    throw new Error(`Unexpected migration request: ${url.pathname}`)
  })
  vi.stubGlobal('fetch', fetch)
  return { fetch, commits, isLocked: () => locked }
}

beforeEach(() => {
  vi.resetModules()
  vi.stubEnv('FIRESTORE_PROJECT', 'migration-test')
  vi.stubEnv('FIRESTORE_TOKEN', 'test-token')
  vi.stubEnv('FIRESTORE_EMULATOR_HOST', '')
  vi.spyOn(console, 'log').mockImplementation(() => {})
  process.argv = ['node', 'migrate-gift-status.mjs']
})

afterEach(() => {
  process.argv = originalArgv
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('gift status migration with owner OAuth credentials', () => {
  it('authenticates REST requests and paginates without writing in a dry run', async () => {
    const api = server()
    await import('../../scripts/migrate-gift-status.mjs')
    expect(api.commits).toEqual([])
    expect(api.fetch.mock.calls.some(([url]) => url.includes('pageToken=next%20page'))).toBe(true)
    for (const [url, init] of api.fetch.mock.calls) {
      expect(url.startsWith('https://firestore.googleapis.com/')).toBe(true)
      expect(init?.headers).toMatchObject({ Authorization: 'Bearer test-token' })
    }
  })

  it('locks atomically, writes only anonymous counts, then unlocks', async () => {
    const api = server()
    process.argv.push('--write')
    await import('../../scripts/migrate-gift-status.mjs')
    expect(api.commits[0].writes).toEqual([{
      update: { name: `${root}/giftClaimStatusMigration/lock`, fields: {} },
      updateTransforms: [{ fieldPath: 'startedAt', setToServerValue: 'REQUEST_TIME' }],
      currentDocument: { exists: false },
    }])
    expect(api.commits[1].writes).toEqual(['a', 'b'].map((id) => ({
      update: { name: `${root}/giftClaimStatus/${id}`, fields: { listId: { stringValue: 'gifts' }, count: { integerValue: id === 'a' ? '3' : '0' } } },
    })))
    expect(api.commits[2].writes).toEqual([{ delete: `${root}/giftClaimStatusMigration/lock` }])
    expect(api.isLocked()).toBe(false)
  })

  it('leaves the lock in place if a counter write fails', async () => {
    const api = server({ failCounters: true })
    process.argv.push('--write')
    await expect(import('../../scripts/migrate-gift-status.mjs')).rejects.toThrow('HTTP 503')
    expect(api.isLocked()).toBe(true)
    expect(api.commits).toHaveLength(2)
  })

  it('refuses to proceed over an existing migration lock', async () => {
    const api = server({ locked: true })
    process.argv.push('--write')
    await expect(import('../../scripts/migrate-gift-status.mjs')).rejects.toThrow('already locked')
    expect(api.commits).toEqual([])
  })
})
