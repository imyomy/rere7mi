import { applySyncedPayload, exportLocalSyncPayload, subscribeLocalDataChange } from '@/lib/storage'
import {
  getSyncConfig, resetSyncConfig, setSyncRuntime, SYNC_FLUSH_EVENT, SYNC_PULLED_EVENT, updateSyncConfig,
} from '@/lib/sync-config'
import {
  decryptSyncPayload, deriveSyncCredentials, encryptSyncPayload, formatSyncCode, generateSyncCode,
} from '@/lib/sync-crypto'
import type { SyncCredentials } from '@/lib/sync-crypto'
import { canonicalStringify, mergeSyncPayloads, parseBackupPayload } from '@/lib/sync-merge'
import type { SyncPayloadV1, SyncScope } from '@/lib/sync-merge'

const endpoint = '/api/sync'
const all: SyncScope = {
  favorites: true, history: true, preferences: true, preferredCdn: true, appearance: true,
}
const empty: SyncPayloadV1 = {
  v: 1, updatedAt: 0, favorites: [], deletedFavorites: {}, history: [], deletedHistory: {},
}

interface Snapshot {
  rev: number
  payload: SyncPayloadV1
}

let cached: (Snapshot & { syncId: string }) | undefined
let running: Promise<void> | undefined
let stopScheduler: (() => void) | undefined
let activeFlush: (() => void) | undefined
let pendingExit: Promise<void> | undefined
let dirty = false
let changes = 0

function headers({ syncId, authToken }: SyncCredentials) {
  return { 'X-Sync-Id': syncId, Authorization: 'Bearer ' + authToken }
}

function check(response: Response) {
  if (!response.ok) throw new Error('云同步请求失败（' + response.status + '）')
}

async function readSnapshot(response: Response, key: CryptoKey): Promise<Snapshot> {
  const { rev, ciphertext } = await response.json()
  const payload = parseBackupPayload(await decryptSyncPayload(ciphertext, key))
  if (!payload) throw new Error('云端同步数据格式错误')
  return { rev, payload }
}

async function put(credentials: SyncCredentials, baseRev: number, payload: SyncPayloadV1, keepalive = false) {
  const ciphertext = await encryptSyncPayload(payload, credentials.encKey)
  return fetch(endpoint, {
    method: 'PUT', keepalive,
    headers: { ...headers(credentials), 'Content-Type': 'application/json' },
    body: JSON.stringify({ baseRev, ciphertext, updatedAt: payload.updatedAt }),
  })
}

// 对象键顺序和快照生成时间不代表数据变化。
function content(payload: SyncPayloadV1) {
  return canonicalStringify({ ...payload, updatedAt: 0 })
}

function applyRemote(payload: SyncPayloadV1, scope: SyncScope) {
  const before = exportLocalSyncPayload()
  const { local } = mergeSyncPayloads(before, payload, scope)
  if (content(before) === content(local)) return
  applySyncedPayload(local, scope)
  if (canonicalStringify([before.history, before.favorites]) !== canonicalStringify([local.history, local.favorites])) {
    window.dispatchEvent(new CustomEvent(SYNC_PULLED_EVENT, { detail: { history: local.history } }))
  }
}

async function cycle(code: string, create = false) {
  const syncCode = formatSyncCode(code)
  const credentials = await deriveSyncCredentials(syncCode)
  const { syncId, encKey } = credentials
  let remote: Snapshot = { rev: 0, payload: empty }
  if (!create) {
    const reqHeaders: Record<string, string> = headers(credentials)
    const hit = cached?.syncId === syncId ? cached : undefined
    if (hit) reqHeaders['If-None-Match'] = `"${hit.rev}"`
    const response = await fetch(endpoint, { headers: reqHeaders, cache: 'no-store' })
    if (response.status === 304 && hit) {
      remote = hit
    } else if (response.status !== 404) {
      check(response)
      remote = await readSnapshot(response, encKey)
    }
  }

  for (let attempt = 0; ; attempt++) {
    const version = changes
    const { scope } = getSyncConfig()
    const pulled = remote.payload
    const { cloud } = mergeSyncPayloads(exportLocalSyncPayload(), pulled, scope)
    if (!remote.rev || content(cloud) !== content(remote.payload)) {
      const response = await put(credentials, remote.rev, cloud)
      if (response.status === 409 && attempt < 3) {
        remote = await readSnapshot(response, encKey)
        continue
      }
      check(response)
      remote = { rev: (await response.json()).rev, payload: cloud }
    }

    // 网络请求期间可能又有播放进度或删除操作，始终与此刻的本地状态合并。
    applyRemote(pulled, getSyncConfig().scope)
    cached = { ...remote, syncId }
    dirty = version !== changes
    updateSyncConfig({ enabled: true, syncCode, lastRev: remote.rev, lastSyncedAt: Date.now() })
    if (dirty) activeFlush?.()
    return
  }
}

function run(task: () => Promise<void>): Promise<void> {
  const previous = running
  const next = (async () => {
    if (previous) await previous.catch(() => {})
    setSyncRuntime({ status: 'syncing', error: null })
    try {
      await task()
      setSyncRuntime({ status: 'idle', error: null })
    } catch (error) {
      setSyncRuntime({ status: 'error', error: error instanceof Error ? error.message : '同步失败' })
      throw error
    }
  })().finally(() => {
    if (running === next) running = undefined
  })
  running = next
  return next
}

export async function enableNewSync(): Promise<{ syncCode: string }> {
  const syncCode = generateSyncCode()
  await run(() => cycle(syncCode, true))
  return { syncCode }
}

export function bindSyncCode(rawCode: string): Promise<void> {
  return run(() => cycle(rawCode))
}

export function syncNow(): Promise<void> {
  if (running) return running
  const { enabled, syncCode } = getSyncConfig()
  return enabled ? run(() => cycle(syncCode)) : Promise.resolve()
}

export function disconnectSync(options?: { deleteRemote?: boolean }): Promise<void> {
  return run(async () => {
    const { syncCode } = getSyncConfig()
    if (options?.deleteRemote && syncCode) {
      await pendingExit
      const credentials = await deriveSyncCredentials(syncCode)
      check(await fetch(endpoint, { method: 'DELETE', headers: headers(credentials) }))
    }
    stopScheduler?.()
    cached = undefined
    dirty = false
    resetSyncConfig()
  })
}

async function flushOnExit() {
  const { enabled, syncCode, scope } = getSyncConfig()
  if (!dirty || !enabled) return
  const credentials = await deriveSyncCredentials(syncCode)
  // 没有远端快照时只能尝试创建，不能覆盖未参与同步的字段。
  const remote = cached?.syncId === credentials.syncId ? cached : { rev: 0, payload: empty }
  const { cloud } = mergeSyncPayloads(exportLocalSyncPayload(), remote.payload, scope)
  await put(credentials, remote.rev, cloud, true)
}

export function startSyncScheduler(): () => void {
  stopScheduler?.()
  let stopped = false
  let fast: number | undefined
  let slow: number | undefined
  let pending: Promise<void> | undefined
  const sync = () => { void syncNow().catch(() => {}) }
  const flush = () => {
    if (stopped || !dirty) return
    if (running) {
      if (pending !== running) {
        const current = running
        pending = current
        void current.then(() => {
          if (pending === current) pending = undefined
          flush()
        }, () => {
          if (pending === current) pending = undefined
        })
      }
      return
    }
    window.clearTimeout(fast)
    window.clearTimeout(slow)
    sync()
  }
  activeFlush = flush
  const unsubscribe = subscribeLocalDataChange((kind) => {
    if (!getSyncConfig().scope[kind]) return
    dirty = true
    changes++
    if (kind === 'history') {
      window.clearTimeout(slow)
      slow = window.setTimeout(flush, 45_000)
    } else {
      window.clearTimeout(fast)
      fast = window.setTimeout(flush, 2_000)
    }
  })
  let exiting = false
  const exit = () => {
    if (exiting || !dirty) return
    exiting = true
    pendingExit = flushOnExit().catch(() => {})
  }
  const visibility = () => {
    if (document.visibilityState === 'hidden') return exit()
    exiting = false
    if (Date.now() - (getSyncConfig().lastSyncedAt ?? 0) > 30_000) sync()
  }
  window.addEventListener(SYNC_FLUSH_EVENT, flush)
  window.addEventListener('pagehide', exit)
  document.addEventListener('visibilitychange', visibility)
  sync()
  const stop = () => {
    stopped = true
    if (activeFlush === flush) activeFlush = undefined
    pending = undefined
    unsubscribe()
    window.clearTimeout(fast)
    window.clearTimeout(slow)
    window.removeEventListener(SYNC_FLUSH_EVENT, flush)
    window.removeEventListener('pagehide', exit)
    document.removeEventListener('visibilitychange', visibility)
    if (stopScheduler === stop) stopScheduler = undefined
  }
  stopScheduler = stop
  return stop
}

export function exportBackupJson(): string {
  return JSON.stringify(exportLocalSyncPayload(), null, 2)
}

export function importBackupJson(jsonText: string, mode: 'merge' | 'replace') {
  const backup = parseBackupPayload(JSON.parse(jsonText))
  if (!backup) throw new Error('备份文件格式错误')
  const current = exportLocalSyncPayload()
  const { local } = mergeSyncPayloads(mode === 'merge' ? current : empty, backup, all)
  // 替换时记录本机被移除的条目，避免下一次拉取立刻恢复它们。
  if (mode === 'replace' && getSyncConfig().enabled) {
    const now = Date.now()
    const ids = new Set(local.favorites.map((item) => item.id))
    const paths = new Set(local.history.map((item) => item.relativePath))
    for (const { id } of current.favorites) {
      if (!ids.has(id)) local.deletedFavorites[id] = now
    }
    for (const { relativePath } of current.history) {
      if (!paths.has(relativePath)) local.deletedHistory[relativePath] = now
    }
    if (local.preferences) local.preferences.updatedAt = now
    if (local.preferredCdn) local.preferredCdn.updatedAt = now
    if (local.appearance) local.appearance.updatedAt = now
  }
  applySyncedPayload(local, all)
  dirty = true
  changes++
  if (getSyncConfig().enabled) window.dispatchEvent(new Event(SYNC_FLUSH_EVENT))
  return { favoritesCount: local.favorites.length, historyCount: local.history.length }
}
