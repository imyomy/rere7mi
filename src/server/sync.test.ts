import { Database } from 'bun:sqlite'
import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import {
  LAST_ACCESS_TOUCH_INTERVAL_MS,
  MAX_CIPHERTEXT_LENGTH,
  RATE_LIMIT_MAX_WRITES,
  RATE_LIMIT_WINDOW_MS,
  RETENTION_MS,
  createD1SyncStore,
  ensureSchema,
  handleSyncRequest,
  resetSyncRateLimitForTest,
  sha256Hex,
} from '@/server/sync'
import type { D1LikeDatabase } from '@/server/sync'

const SYNC_ID = '0123456789abcdef0123456789abcdef'
const OTHER_SYNC_ID = 'fedcba9876543210fedcba9876543210'
const TOKEN_A = 'a'.repeat(64)
const TOKEN_B = 'b'.repeat(64)
const BASE_NOW = 1_700_000_000_000

function createSqliteD1(sqlite: Database): { db: D1LikeDatabase; preparedSql: string[] } {
  const preparedSql: string[] = []
  const db: D1LikeDatabase = {
    prepare(query: string) {
      preparedSql.push(query)
      let bindings: unknown[] = []
      const stmt: ReturnType<D1LikeDatabase['prepare']> = {
        bind(...values: unknown[]) {
          bindings = values
          return stmt
        },
        async first<T = Record<string, unknown>>() {
          const row = sqlite
            .query(query)
            .get(...(bindings as Parameters<ReturnType<Database['query']>['get']>))
          return (row as T | null) ?? null
        },
        async run() {
          const info = sqlite
            .query(query)
            .run(...(bindings as Parameters<ReturnType<Database['query']>['run']>))
          return { success: true, meta: { changes: info.changes } }
        },
      }
      return stmt
    },
  }
  return { db, preparedSql }
}

function makeRequest(
  method: string,
  options: {
    syncId?: string | null
    auth?: string | null
    ifNoneMatch?: string
    body?: string | Record<string, unknown>
    contentType?: string
  } = {},
): Request {
  const headers = new Headers()
  if (options.syncId !== null) headers.set('X-Sync-Id', options.syncId ?? SYNC_ID)
  if (options.auth !== null) headers.set('Authorization', options.auth ?? `Bearer ${TOKEN_A}`)
  if (options.ifNoneMatch !== undefined) headers.set('If-None-Match', options.ifNoneMatch)
  let body: string | undefined
  if (options.body !== undefined) {
    body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body)
    headers.set('Content-Type', options.contentType ?? 'application/json')
  }
  return new Request('https://example.com/api/sync', { method, headers, body })
}

describe('sync server', () => {
  let sqlite: Database
  let db: D1LikeDatabase
  let preparedSql: string[]

  beforeEach(() => {
    resetSyncRateLimitForTest()
    sqlite = new Database(':memory:')
    const wrapped = createSqliteD1(sqlite)
    db = wrapped.db
    preparedSql = wrapped.preparedSql
  })

  afterEach(() => {
    sqlite.close()
  })

  test('sha256Hex returns expected lowercase digest', async () => {
    expect(await sha256Hex('hello')).toBe(
      '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
    )
  })

  test('ensureSchema caches DDL promise per db via WeakMap', async () => {
    await Promise.all([ensureSchema(db), ensureSchema(db)])
    await ensureSchema(db)
    expect(preparedSql.filter((sql) => sql.includes('CREATE '))).toHaveLength(2)

    const sqlite2 = new Database(':memory:')
    try {
      const second = createSqliteD1(sqlite2)
      await ensureSchema(second.db)
      expect(second.preparedSql.filter((sql) => sql.includes('CREATE '))).toHaveLength(2)
      expect(
        sqlite2
          .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sync_blobs'")
          .all(),
      ).toHaveLength(1)
    } finally {
      sqlite2.close()
    }
  })

  test('validates method, X-Sync-Id, and Authorization headers', async () => {
    const store = createD1SyncStore(db)

    expect((await handleSyncRequest(makeRequest('POST'), store)).status).toBe(405)

    for (const syncId of [null, '', 'A'.repeat(32), 'a'.repeat(31), 'a'.repeat(33)]) {
      const res = await handleSyncRequest(makeRequest('GET', { syncId }), store)
      expect(res.status).toBe(400)
      expect(res.headers.get('cache-control')).toBe('no-store')
    }

    for (const auth of [null, '', TOKEN_A, `Bearer ${'A'.repeat(64)}`, `Bearer ${'a'.repeat(63)}`]) {
      const res = await handleSyncRequest(makeRequest('GET', { auth }), store)
      expect(res.status).toBe(401)
      expect(res.headers.get('cache-control')).toBe('no-store')
    }
  })

  test('GET handles 404, 403, 200 with ETag, 304 matching, and conditional 1h touch', async () => {
    const store = createD1SyncStore(db)
    let now = BASE_NOW

    const notFound = await handleSyncRequest(makeRequest('GET'), store, { now: () => now })
    expect(notFound.status).toBe(404)
    expect(await notFound.json()).toEqual({ error: 'not_found' })
    expect(notFound.headers.get('cache-control')).toBe('no-store')

    const putRes = await handleSyncRequest(
      makeRequest('PUT', { body: { baseRev: 0, ciphertext: 'v1.0.iv.ct1' } }),
      store,
      { now: () => now, random: () => 0.5 },
    )
    expect(putRes.status).toBe(200)
    expect(await putRes.json()).toEqual({ rev: 1, updatedAt: BASE_NOW })

    const forbidden = await handleSyncRequest(
      makeRequest('GET', { auth: `Bearer ${TOKEN_B}` }),
      store,
      { now: () => now },
    )
    expect(forbidden.status).toBe(403)
    expect(await forbidden.json()).toEqual({ error: 'forbidden' })

    // GET within 1h does not update last_accessed_at
    now = BASE_NOW + LAST_ACCESS_TOUCH_INTERVAL_MS
    const okRes = await handleSyncRequest(makeRequest('GET'), store, { now: () => now })
    expect(okRes.status).toBe(200)
    expect(okRes.headers.get('etag')).toBe('"1"')
    expect(okRes.headers.get('cache-control')).toBe('no-store')
    expect(await okRes.json()).toEqual({
      rev: 1,
      updatedAt: BASE_NOW,
      ciphertext: 'v1.0.iv.ct1',
    })
    expect((await store.get(SYNC_ID))?.lastAccessedAt).toBe(BASE_NOW)

    // If-None-Match accepts quoted ETag and bare number; still touches when > 1h
    now = BASE_NOW + LAST_ACCESS_TOUCH_INTERVAL_MS + 1
    const notModQuoted = await handleSyncRequest(makeRequest('GET', { ifNoneMatch: '"1"' }), store, {
      now: () => now,
    })
    expect(notModQuoted.status).toBe(304)
    expect(notModQuoted.headers.get('etag')).toBe('"1"')
    expect(notModQuoted.headers.get('cache-control')).toBe('no-store')
    expect(await notModQuoted.text()).toBe('')
    expect((await store.get(SYNC_ID))?.lastAccessedAt).toBe(now)

    // Direct touch with stale cutoff is a no-op (prevents concurrent duplicate writes)
    await store.touch(SYNC_ID, now + 5000, now - 10)
    expect((await store.get(SYNC_ID))?.lastAccessedAt).toBe(now)

    const notModBare = await handleSyncRequest(makeRequest('GET', { ifNoneMatch: '1' }), store, {
      now: () => now,
    })
    expect(notModBare.status).toBe(304)
    expect(notModBare.headers.get('etag')).toBe('"1"')

    const mismatch = await handleSyncRequest(makeRequest('GET', { ifNoneMatch: '"2"' }), store, {
      now: () => now,
    })
    expect(mismatch.status).toBe(200)
  })

  test('PUT validates payload shape and enforces 196608 ciphertext length limit', async () => {
    const store = createD1SyncStore(db)

    expect((await handleSyncRequest(makeRequest('PUT', { body: '{bad json' }), store)).status).toBe(400)
    expect((await handleSyncRequest(makeRequest('PUT', { body: '[]' }), store)).status).toBe(400)
    expect(
      (await handleSyncRequest(makeRequest('PUT', { body: { baseRev: -1, ciphertext: 'x' } }), store))
        .status,
    ).toBe(400)
    expect(
      (await handleSyncRequest(makeRequest('PUT', { body: { baseRev: 1.5, ciphertext: 'x' } }), store))
        .status,
    ).toBe(400)
    expect(
      (await handleSyncRequest(makeRequest('PUT', { body: { baseRev: 0, ciphertext: '' } }), store))
        .status,
    ).toBe(400)
    expect(
      (
        await handleSyncRequest(
          makeRequest('PUT', { body: { baseRev: 0, ciphertext: 'x', updatedAt: 'bad' } }),
          store,
        )
      ).status,
    ).toBe(400)

    const tooLarge = await handleSyncRequest(
      makeRequest('PUT', { body: { baseRev: 0, ciphertext: 'a'.repeat(MAX_CIPHERTEXT_LENGTH + 1) } }),
      store,
    )
    expect(tooLarge.status).toBe(413)

    const atLimit = await handleSyncRequest(
      makeRequest('PUT', { body: { baseRev: 0, ciphertext: 'a'.repeat(MAX_CIPHERTEXT_LENGTH) } }),
      store,
      { now: () => BASE_NOW, random: () => 0.5 },
    )
    expect(atLimit.status).toBe(200)
    expect(await atLimit.json()).toEqual({ rev: 1, updatedAt: BASE_NOW })
  })

  test('PUT inserts rev 1 when missing, updates atomically, and resolves conflicts/403/deleted-404', async () => {
    const store = createD1SyncStore(db)
    const customUpdatedAt = BASE_NOW - 5000

    const first = await handleSyncRequest(
      makeRequest('PUT', { body: { baseRev: 5, ciphertext: 'ct1', updatedAt: customUpdatedAt } }),
      store,
      { now: () => BASE_NOW, random: () => 0.5 },
    )
    expect(first.status).toBe(200)
    expect(await first.json()).toEqual({ rev: 1, updatedAt: customUpdatedAt })

    const second = await handleSyncRequest(
      makeRequest('PUT', { body: { baseRev: 1, ciphertext: 'ct2' } }),
      store,
      { now: () => BASE_NOW + 1000, random: () => 0.5 },
    )
    expect(second.status).toBe(200)
    expect(await second.json()).toEqual({ rev: 2, updatedAt: BASE_NOW + 1000 })

    const conflictZero = await handleSyncRequest(
      makeRequest('PUT', { body: { baseRev: 0, ciphertext: 'ct3' } }),
      store,
      { now: () => BASE_NOW + 2000, random: () => 0.5 },
    )
    expect(conflictZero.status).toBe(409)
    expect(await conflictZero.json()).toEqual({
      error: 'conflict',
      rev: 2,
      updatedAt: BASE_NOW + 1000,
      ciphertext: 'ct2',
    })

    const conflictStale = await handleSyncRequest(
      makeRequest('PUT', { body: { baseRev: 1, ciphertext: 'ct3' } }),
      store,
      { now: () => BASE_NOW + 2000, random: () => 0.5 },
    )
    expect(conflictStale.status).toBe(409)
    expect(await conflictStale.json()).toEqual({
      error: 'conflict',
      rev: 2,
      updatedAt: BASE_NOW + 1000,
      ciphertext: 'ct2',
    })

    const wrongTokenZero = await handleSyncRequest(
      makeRequest('PUT', { auth: `Bearer ${TOKEN_B}`, body: { baseRev: 0, ciphertext: 'evil' } }),
      store,
      { now: () => BASE_NOW + 3000, random: () => 0.5 },
    )
    expect(wrongTokenZero.status).toBe(403)
    expect(await wrongTokenZero.json()).toEqual({ error: 'forbidden' })

    const wrongTokenStale = await handleSyncRequest(
      makeRequest('PUT', { auth: `Bearer ${TOKEN_B}`, body: { baseRev: 2, ciphertext: 'evil' } }),
      store,
      { now: () => BASE_NOW + 3000, random: () => 0.5 },
    )
    expect(wrongTokenStale.status).toBe(403)
    expect(await wrongTokenStale.json()).toEqual({ error: 'forbidden' })

    // If row was deleted between conflict and re-read, return 404 instead of ciphertext-less 409
    const racingStore = {
      ...store,
      async insertIfAbsent() {
        return false
      },
      async get() {
        return null
      },
    }
    const deletedDuringConflict = await handleSyncRequest(
      makeRequest('PUT', { body: { baseRev: 0, ciphertext: 'race' } }),
      racingStore,
      { now: () => BASE_NOW + 4000, random: () => 0.5 },
    )
    expect(deletedDuringConflict.status).toBe(404)
    expect(await deletedDuringConflict.json()).toEqual({ error: 'not_found' })
  })

  test('PUT enforces 30 writes/minute sliding window per syncId and sweeps expired ids', async () => {
    const store = createD1SyncStore(db)

    for (let i = 0; i < RATE_LIMIT_MAX_WRITES; i++) {
      const res = await handleSyncRequest(
        makeRequest('PUT', { body: { baseRev: i, ciphertext: `ct-${i}` } }),
        store,
        { now: () => BASE_NOW + i * 100, random: () => 0.5 },
      )
      expect(res.status).toBe(200)
    }

    const limited = await handleSyncRequest(
      makeRequest('PUT', { body: { baseRev: RATE_LIMIT_MAX_WRITES, ciphertext: 'ct-over' } }),
      store,
      { now: () => BASE_NOW + RATE_LIMIT_MAX_WRITES * 100, random: () => 0.5 },
    )
    expect(limited.status).toBe(429)
    expect(await limited.json()).toEqual({ error: 'rate_limited' })

    // Different syncId is unaffected
    const otherRes = await handleSyncRequest(
      makeRequest('PUT', { syncId: OTHER_SYNC_ID, body: { baseRev: 0, ciphertext: 'other' } }),
      store,
      { now: () => BASE_NOW + RATE_LIMIT_MAX_WRITES * 100, random: () => 0.5 },
    )
    expect(otherRes.status).toBe(200)

    // After window advances, periodic sweep runs and writing succeeds again
    const recovered = await handleSyncRequest(
      makeRequest('PUT', { body: { baseRev: RATE_LIMIT_MAX_WRITES, ciphertext: 'ct-recovered' } }),
      store,
      { now: () => BASE_NOW + RATE_LIMIT_WINDOW_MS, random: () => 0.5 },
    )
    expect(recovered.status).toBe(200)

    // Verify full-window sweep clears expired unrelated id without breaking active writes
    const postSweep = await handleSyncRequest(
      makeRequest('PUT', { syncId: OTHER_SYNC_ID, body: { baseRev: 1, ciphertext: 'other-2' } }),
      store,
      { now: () => BASE_NOW + RATE_LIMIT_WINDOW_MS * 3, random: () => 0.5 },
    )
    expect(postSweep.status).toBe(200)
  })

  test('PUT prunes rows unaccessed for 180 days with 1% chance', async () => {
    const store = createD1SyncStore(db)
    const oldTime = BASE_NOW - RETENTION_MS - 1
    const authHash = await sha256Hex(TOKEN_A)

    await store.insertIfAbsent({
      syncId: OTHER_SYNC_ID,
      authHash,
      ciphertext: 'expired',
      updatedAt: oldTime,
      lastAccessedAt: oldTime,
    })

    await handleSyncRequest(
      makeRequest('PUT', { body: { baseRev: 0, ciphertext: 'fresh-1' } }),
      store,
      { now: () => BASE_NOW, random: () => 0.01 },
    )
    expect(await store.get(OTHER_SYNC_ID)).not.toBeNull()

    await handleSyncRequest(
      makeRequest('PUT', { body: { baseRev: 1, ciphertext: 'fresh-2' } }),
      store,
      { now: () => BASE_NOW, random: () => 0.009 },
    )
    expect(await store.get(OTHER_SYNC_ID)).toBeNull()
    expect((await store.get(SYNC_ID))?.ciphertext).toBe('fresh-2')
  })

  test('DELETE handles missing row, wrong token 403, and valid deletion', async () => {
    const store = createD1SyncStore(db)

    const missing = await handleSyncRequest(makeRequest('DELETE'), store)
    expect(missing.status).toBe(200)
    expect(await missing.json()).toEqual({ deleted: false })

    await handleSyncRequest(
      makeRequest('PUT', { body: { baseRev: 0, ciphertext: 'secret' } }),
      store,
      { now: () => BASE_NOW, random: () => 0.5 },
    )

    const forbidden = await handleSyncRequest(
      makeRequest('DELETE', { auth: `Bearer ${TOKEN_B}` }),
      store,
    )
    expect(forbidden.status).toBe(403)
    expect(await forbidden.json()).toEqual({ error: 'forbidden' })
    expect(await store.get(SYNC_ID)).not.toBeNull()

    const deleted = await handleSyncRequest(makeRequest('DELETE'), store)
    expect(deleted.status).toBe(200)
    expect(await deleted.json()).toEqual({ deleted: true })
    expect((await handleSyncRequest(makeRequest('GET'), store)).status).toBe(404)
  })

  test('api/sync route proxies when SYNC_DB is absent and returns 503 on same host', async () => {
    const { Route } = await import('@/routes/api/sync')
    const handlers = Route.options.server?.handlers as Record<
      string,
      (ctx: { request: Request }) => Promise<Response>
    >
    const prevOrigin = process.env.SYNC_API_ORIGIN
    const fetchSpy = spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ rev: 1, updatedAt: BASE_NOW, ciphertext: 'proxied' }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          ETag: '"1"',
          'Cache-Control': 'no-store',
        },
      }),
    )

    try {
      process.env.SYNC_API_ORIGIN = 'https://proxy.example.workers.dev'

      const getRes = await handlers.GET({
        request: new Request('https://app.example.com/api/sync', {
          method: 'GET',
          headers: {
            'X-Sync-Id': SYNC_ID,
            Authorization: `Bearer ${TOKEN_A}`,
            'If-None-Match': '"0"',
          },
        }),
      })
      expect(getRes.status).toBe(200)
      expect(getRes.headers.get('etag')).toBe('"1"')
      expect(await getRes.json()).toEqual({
        rev: 1,
        updatedAt: BASE_NOW,
        ciphertext: 'proxied',
      })

      const [targetUrl, init] = fetchSpy.mock.calls[0] as [URL, RequestInit]
      expect(targetUrl.toString()).toBe('https://proxy.example.workers.dev/api/sync')
      const fwdHeaders = new Headers(init.headers)
      expect(fwdHeaders.get('x-sync-id')).toBe(SYNC_ID)
      expect(fwdHeaders.get('authorization')).toBe(`Bearer ${TOKEN_A}`)
      expect(fwdHeaders.get('if-none-match')).toBe('"0"')

      fetchSpy.mockResolvedValueOnce(
        new Response(null, { status: 304, headers: { ETag: '"1"' } }),
      )
      const putRes = await handlers.PUT({
        request: new Request('https://app.example.com/api/sync', {
          method: 'PUT',
          headers: {
            'X-Sync-Id': SYNC_ID,
            Authorization: `Bearer ${TOKEN_A}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ baseRev: 0, ciphertext: 'abc' }),
        }),
      })
      expect(putRes.status).toBe(304)
      expect(putRes.headers.get('etag')).toBe('"1"')
      expect(putRes.headers.get('cache-control')).toBe('no-store')
      const putInit = fetchSpy.mock.calls[1][1] as RequestInit
      expect(new TextDecoder().decode(putInit.body as ArrayBuffer)).toBe(
        JSON.stringify({ baseRev: 0, ciphertext: 'abc' }),
      )

      const sameHostRes = await handlers.GET({
        request: new Request('https://proxy.example.workers.dev/api/sync', { method: 'GET' }),
      })
      expect(sameHostRes.status).toBe(503)
    } finally {
      fetchSpy.mockRestore()
      if (prevOrigin === undefined) {
        delete process.env.SYNC_API_ORIGIN
      } else {
        process.env.SYNC_API_ORIGIN = prevOrigin
      }
    }
  })
})
