export interface D1LikeDatabase {
  prepare(query: string): {
    bind(...values: unknown[]): ReturnType<D1LikeDatabase['prepare']>
    first<T = Record<string, unknown>>(): Promise<T | null>
    run(): Promise<{ success?: boolean; meta?: { changes?: number } }>
  }
}

export interface SyncBlobRecord {
  syncId: string
  authHash: string
  rev: number
  ciphertext: string
  updatedAt: number
  lastAccessedAt: number
}

export interface SyncStore {
  get(syncId: string): Promise<SyncBlobRecord | null>
  touch(syncId: string, lastAccessedAt: number, cutoffMs: number): Promise<void>
  insertIfAbsent(record: Omit<SyncBlobRecord, 'rev'>): Promise<boolean>
  updateIfMatch(params: Omit<SyncBlobRecord, 'rev'> & { baseRev: number }): Promise<boolean>
  deleteIfMatch(syncId: string, authHash: string): Promise<boolean>
  pruneExpired(cutoffMs: number): Promise<void>
}

interface RawSyncBlobRow {
  sync_id: string
  auth_hash: string
  rev: number
  ciphertext: string
  updated_at: number
  last_accessed_at: number
}

const CREATE_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS sync_blobs (
  sync_id TEXT PRIMARY KEY,
  auth_hash TEXT NOT NULL,
  rev INTEGER NOT NULL DEFAULT 1,
  ciphertext TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  last_accessed_at INTEGER NOT NULL
)`

const CREATE_INDEX_SQL =
  'CREATE INDEX IF NOT EXISTS idx_sync_blobs_last_accessed ON sync_blobs(last_accessed_at)'

const SYNC_ID_PATTERN = /^[0-9a-f]{32}$/
const BEARER_TOKEN_PATTERN = /^Bearer ([0-9a-f]{64})$/

export const MAX_CIPHERTEXT_LENGTH = 196608
export const LAST_ACCESS_TOUCH_INTERVAL_MS = 60 * 60 * 1000
export const RATE_LIMIT_WINDOW_MS = 60 * 1000
export const RATE_LIMIT_MAX_WRITES = 30
export const RETENTION_MS = 180 * 24 * 60 * 60 * 1000

const textEncoder = new TextEncoder()
const schemaCache = new WeakMap<D1LikeDatabase, Promise<void>>()
const writeTimestamps = new Map<string, number[]>()
let lastRateLimitSweepAt = 0

export function resetSyncRateLimitForTest(): void {
  writeTimestamps.clear()
  lastRateLimitSweepAt = 0
}

export function ensureSchema(db: D1LikeDatabase): Promise<void> {
  let promise = schemaCache.get(db)
  if (!promise) {
    promise = (async () => {
      await db.prepare(CREATE_TABLE_SQL).run()
      await db.prepare(CREATE_INDEX_SQL).run()
    })().catch((err) => {
      schemaCache.delete(db)
      throw err
    })
    schemaCache.set(db, promise)
  }
  return promise
}

export function createD1SyncStore(db: D1LikeDatabase): SyncStore {
  return {
    async get(syncId) {
      await ensureSchema(db)
      const row = await db
        .prepare(
          'SELECT sync_id, auth_hash, rev, ciphertext, updated_at, last_accessed_at FROM sync_blobs WHERE sync_id = ?',
        )
        .bind(syncId)
        .first<RawSyncBlobRow>()
      return row
        ? {
            syncId: row.sync_id,
            authHash: row.auth_hash,
            rev: row.rev,
            ciphertext: row.ciphertext,
            updatedAt: row.updated_at,
            lastAccessedAt: row.last_accessed_at,
          }
        : null
    },

    async touch(syncId, lastAccessedAt, cutoffMs) {
      await ensureSchema(db)
      await db
        .prepare(
          'UPDATE sync_blobs SET last_accessed_at = ? WHERE sync_id = ? AND last_accessed_at < ?',
        )
        .bind(lastAccessedAt, syncId, cutoffMs)
        .run()
    },

    async insertIfAbsent(record) {
      await ensureSchema(db)
      const result = await db
        .prepare(
          `INSERT INTO sync_blobs (sync_id, auth_hash, rev, ciphertext, updated_at, last_accessed_at)
           VALUES (?, ?, 1, ?, ?, ?)
           ON CONFLICT(sync_id) DO NOTHING`,
        )
        .bind(
          record.syncId,
          record.authHash,
          record.ciphertext,
          record.updatedAt,
          record.lastAccessedAt,
        )
        .run()
      return (result.meta?.changes ?? 0) > 0
    },

    async updateIfMatch({ syncId, authHash, baseRev, ciphertext, updatedAt, lastAccessedAt }) {
      await ensureSchema(db)
      const result = await db
        .prepare(
          `UPDATE sync_blobs
           SET rev = rev + 1, ciphertext = ?, updated_at = ?, last_accessed_at = ?
           WHERE sync_id = ? AND auth_hash = ? AND rev = ?`,
        )
        .bind(ciphertext, updatedAt, lastAccessedAt, syncId, authHash, baseRev)
        .run()
      return (result.meta?.changes ?? 0) > 0
    },

    async deleteIfMatch(syncId, authHash) {
      await ensureSchema(db)
      const result = await db
        .prepare('DELETE FROM sync_blobs WHERE sync_id = ? AND auth_hash = ?')
        .bind(syncId, authHash)
        .run()
      return (result.meta?.changes ?? 0) > 0
    },

    async pruneExpired(cutoffMs) {
      await ensureSchema(db)
      await db.prepare('DELETE FROM sync_blobs WHERE last_accessed_at < ?').bind(cutoffMs).run()
    },
  }
}

export async function sha256Hex(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(token))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

function jsonResponse(body: unknown, status: number, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders)
  headers.set('Content-Type', 'application/json')
  headers.set('Cache-Control', 'no-store')
  return new Response(JSON.stringify(body), { status, headers })
}

function matchesIfNoneMatch(header: string | null, rev: number): boolean {
  if (!header) return false
  const revStr = String(rev)
  return header.split(',').some((raw) => {
    const tag = raw.trim()
    return (tag.startsWith('"') && tag.endsWith('"') ? tag.slice(1, -1) : tag) === revStr
  })
}

function sweepRateLimits(now: number, cutoff: number): void {
  if (now - lastRateLimitSweepAt < RATE_LIMIT_WINDOW_MS) return
  lastRateLimitSweepAt = now
  for (const [id, timestamps] of writeTimestamps) {
    const recent = timestamps.filter((ts) => ts > cutoff)
    if (recent.length === 0) {
      writeTimestamps.delete(id)
    } else if (recent.length !== timestamps.length) {
      writeTimestamps.set(id, recent)
    }
  }
}

function checkWriteRateLimit(syncId: string, now: number): number | null {
  const cutoff = now - RATE_LIMIT_WINDOW_MS
  sweepRateLimits(now, cutoff)

  const recent = (writeTimestamps.get(syncId) ?? []).filter((ts) => ts > cutoff)
  if (recent.length >= RATE_LIMIT_MAX_WRITES) {
    writeTimestamps.set(syncId, recent)
    return Math.max(1, Math.ceil((recent[0] + RATE_LIMIT_WINDOW_MS - now) / 1000))
  }

  recent.push(now)
  writeTimestamps.set(syncId, recent)
  return null
}

function conflictOrForbidden(record: SyncBlobRecord, authHash: string): Response {
  if (!timingSafeEqualHex(record.authHash, authHash)) {
    return jsonResponse({ error: 'forbidden' }, 403)
  }
  return jsonResponse(
    {
      error: 'conflict',
      rev: record.rev,
      updatedAt: record.updatedAt,
      ciphertext: record.ciphertext,
    },
    409,
  )
}

async function maybePrune(store: SyncStore, now: number, random: () => number): Promise<void> {
  if (random() < 0.01) {
    await store.pruneExpired(now - RETENTION_MS).catch(() => {})
  }
}

async function handleGet(
  request: Request,
  store: SyncStore,
  syncId: string,
  authHash: string,
  now: number,
): Promise<Response> {
  const record = await store.get(syncId)
  if (!record) return jsonResponse({ error: 'not_found' }, 404)
  if (!timingSafeEqualHex(record.authHash, authHash)) {
    return jsonResponse({ error: 'forbidden' }, 403)
  }

  const cutoff = now - LAST_ACCESS_TOUCH_INTERVAL_MS
  if (record.lastAccessedAt < cutoff) {
    await store.touch(syncId, now, cutoff)
  }

  const etag = `"${record.rev}"`
  if (matchesIfNoneMatch(request.headers.get('if-none-match'), record.rev)) {
    return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': 'no-store' } })
  }

  return jsonResponse(
    { rev: record.rev, updatedAt: record.updatedAt, ciphertext: record.ciphertext },
    200,
    { ETag: etag },
  )
}

async function handlePut(
  request: Request,
  store: SyncStore,
  syncId: string,
  authHash: string,
  now: number,
  random: () => number,
): Promise<Response> {
  const retryAfter = checkWriteRateLimit(syncId, now)
  if (retryAfter !== null) {
    return jsonResponse({ error: 'rate_limited' }, 429, { 'Retry-After': String(retryAfter) })
  }

  let parsed: unknown
  try {
    parsed = await request.json()
  } catch {
    return jsonResponse({ error: 'invalid_json' }, 400)
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return jsonResponse({ error: 'invalid_body' }, 400)
  }

  const { baseRev, ciphertext, updatedAt: rawUpdatedAt } = parsed as Record<string, unknown>
  if (typeof baseRev !== 'number' || !Number.isInteger(baseRev) || baseRev < 0) {
    return jsonResponse({ error: 'invalid_base_rev' }, 400)
  }
  if (typeof ciphertext !== 'string' || ciphertext.length === 0) {
    return jsonResponse({ error: 'invalid_ciphertext' }, 400)
  }
  if (ciphertext.length > MAX_CIPHERTEXT_LENGTH) {
    return jsonResponse({ error: 'payload_too_large' }, 413)
  }
  if (rawUpdatedAt !== undefined && (typeof rawUpdatedAt !== 'number' || !Number.isFinite(rawUpdatedAt))) {
    return jsonResponse({ error: 'invalid_updated_at' }, 400)
  }

  const updatedAt = rawUpdatedAt ?? now
  const entry = { syncId, authHash, ciphertext, updatedAt, lastAccessedAt: now }

  if (baseRev > 0) {
    if (await store.updateIfMatch({ ...entry, baseRev })) {
      await maybePrune(store, now, random)
      const rev = baseRev + 1
      return jsonResponse({ rev, updatedAt }, 200, { ETag: `"${rev}"` })
    }
    const existing = await store.get(syncId)
    if (existing) return conflictOrForbidden(existing, authHash)
  }

  if (await store.insertIfAbsent(entry)) {
    await maybePrune(store, now, random)
    return jsonResponse({ rev: 1, updatedAt }, 200, { ETag: '"1"' })
  }

  const existing = await store.get(syncId)
  return existing ? conflictOrForbidden(existing, authHash) : jsonResponse({ error: 'not_found' }, 404)
}

async function handleDelete(store: SyncStore, syncId: string, authHash: string): Promise<Response> {
  const existing = await store.get(syncId)
  if (!existing) return jsonResponse({ deleted: false }, 200)
  if (!timingSafeEqualHex(existing.authHash, authHash)) {
    return jsonResponse({ error: 'forbidden' }, 403)
  }
  return jsonResponse({ deleted: await store.deleteIfMatch(syncId, authHash) }, 200)
}

export async function handleSyncRequest(
  request: Request,
  store: SyncStore,
  options: { now?: () => number; random?: () => number } = {},
): Promise<Response> {
  const method = request.method.toUpperCase()
  if (method !== 'GET' && method !== 'PUT' && method !== 'DELETE') {
    return jsonResponse({ error: 'method_not_allowed' }, 405, { Allow: 'GET, PUT, DELETE' })
  }

  const syncId = request.headers.get('x-sync-id') ?? ''
  if (!SYNC_ID_PATTERN.test(syncId)) {
    return jsonResponse({ error: 'invalid_sync_id' }, 400)
  }

  const match = BEARER_TOKEN_PATTERN.exec(request.headers.get('authorization') ?? '')
  if (!match) {
    return jsonResponse({ error: 'unauthorized' }, 401)
  }

  const authHash = await sha256Hex(match[1])
  const now = options.now?.() ?? Date.now()

  if (method === 'GET') return handleGet(request, store, syncId, authHash, now)
  if (method === 'PUT') return handlePut(request, store, syncId, authHash, now, options.random ?? Math.random)
  return handleDelete(store, syncId, authHash)
}
