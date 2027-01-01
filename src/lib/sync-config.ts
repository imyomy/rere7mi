import { useSyncExternalStore } from 'react'
import { createLocalStore } from '@/lib/storage'
import { DEFAULT_SYNC_SCOPE } from '@/lib/sync-merge'
import type { SyncScope } from '@/lib/sync-merge'

export const SYNC_PULLED_EVENT = 'rere7mi:sync-pulled'
export const SYNC_FLUSH_EVENT = 'rere7mi:sync-flush'

/** 从裸同步码或 `…#sync=R7M-…` 绑定链接中取出同步码。 */
export function extractSyncCode(input: string): string {
  const matched = input.match(/#sync=([^&#\s]+)/)?.[1]
  if (!matched) return input
  try {
    return decodeURIComponent(matched)
  } catch {
    return matched
  }
}

export interface SyncConfig {
  enabled: boolean
  syncCode: string
  scope: SyncScope
  lastRev: number
  lastSyncedAt: number | null
}

export interface SyncRuntime {
  status: 'idle' | 'syncing' | 'error'
  error: string | null
}

const defaults: SyncConfig = {
  enabled: false,
  syncCode: '',
  scope: DEFAULT_SYNC_SCOPE,
  lastRev: 0,
  lastSyncedAt: null,
}

const config = createLocalStore<SyncConfig>('rere7mi_sync_config', defaults, (raw) => {
  const saved = raw as Partial<SyncConfig> | null
  if (!saved || typeof saved.syncCode !== 'string') return defaults
  return { ...defaults, ...saved, scope: { ...DEFAULT_SYNC_SCOPE, ...saved.scope } }
})

export const getSyncConfig = config.get

export function updateSyncConfig(patch: Partial<SyncConfig>) {
  config.update((prev) => ({ ...prev, ...patch }))
}

export function useSyncConfig() {
  return useSyncExternalStore(config.subscribe, config.get, config.getServer)
}

const idle: SyncRuntime = { status: 'idle', error: null }
let runtime = idle
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function setSyncRuntime(next: SyncRuntime) {
  runtime = next
  listeners.forEach((listener) => listener())
}

export function useSyncRuntime() {
  return useSyncExternalStore(subscribe, () => runtime, () => idle)
}

export function resetSyncConfig() {
  config.update(() => defaults)
  setSyncRuntime(idle)
}
