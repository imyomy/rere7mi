import { useCallback, useSyncExternalStore } from 'react'
import { DEFAULT_MONET_CONFIG, sanitizeMonetConfig } from '@/lib/monet-config'
import type { MonetConfig } from '@/lib/monet-config'
import type { SyncPayloadV1, SyncScope } from '@/lib/sync-merge'
import type { ThemeMode } from '@/lib/theme'
import {
  MONET_CONFIG_STORAGE_KEY,
  MONET_VARS_CACHE_KEY,
  THEME_STORAGE_KEY,
} from '@/lib/theme-init'
import type { CdnId } from '@/lib/upstream'

export interface UserPreferences {
  preferredCdn: CdnId | 'auto'
  danmakuEnabled: boolean
  danmakuOpacity: number
  danmakuFontSize: number
  danmakuArea: 0.25 | 0.5 | 0.75 | 1
  danmakuSpeed: number
  danmakuBlockKeywords: string[]
  vibrationEnabled: boolean
  autoPlayNextPart: boolean
  playbackRate: number
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  preferredCdn: 'auto',
  danmakuEnabled: true,
  danmakuOpacity: 0.85,
  danmakuFontSize: 22,
  danmakuArea: 0.75,
  danmakuSpeed: 1,
  danmakuBlockKeywords: [],
  vibrationEnabled: true,
  autoPlayNextPart: true,
  playbackRate: 1,
}

export interface FavoriteItem {
  kind: 'session' | 'record'
  id: string
  title: string
  date: string
  primaryRecordPath: string
  fileSize: number
  partCount?: number
  addedAt: number
}

export interface WatchHistoryItem {
  relativePath: string
  sessionKey: string
  title: string
  date: string
  time: string
  fileSize: number
  positionSec: number
  durationSec: number
  updatedAt: number
}

const PREFERENCES_KEY = 'rere7mi_preferences'
const FAVORITES_KEY = 'rere7mi_favorites'
const HISTORY_KEY = 'rere7mi_history'
const SYNC_META_KEY = 'rere7mi_sync_meta'
export const HISTORY_LIMIT = 100
export const THEME_SYNC_EVENT = 'rere7mi:theme-sync'

export type LocalDataChangeKind = keyof SyncScope

interface SyncMeta {
  preferencesUpdatedAt: number
  cdnUpdatedAt: number
  appearanceUpdatedAt: number
  deletedFavorites: Record<string, number>
  deletedHistory: Record<string, number>
  favoritesClearedAt?: number
  historyClearedAt?: number
}

const DEFAULT_SYNC_META: SyncMeta = {
  preferencesUpdatedAt: 0,
  cdnUpdatedAt: 0,
  appearanceUpdatedAt: 0,
  deletedFavorites: {},
  deletedHistory: {},
}

export interface LocalStore<T> {
  /** 服务端恒为默认值；浏览器无订阅时按 raw 字符串缓存并读取最新值。 */
  get: () => T
  /** 服务端快照恒为默认值。 */
  getServer: () => T
  subscribe: (listener: () => void) => () => void
  update: (fn: (prev: T) => T) => void
}

function readJson(raw: string | null): unknown {
  if (raw === null) return undefined
  try {
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}

/**
 * localStorage 持久化的客户端状态。
 * 服务端与 hydration 首帧通过 getServer() 恒返回默认值，不会产生 hydration mismatch；
 * 无订阅调用 get() 时按 raw 字符串比对缓存，兼顾稳定引用与跨 tab 同步。
 */
export function createLocalStore<T>(key: string, defaultValue: T, parse: (raw: unknown) => T): LocalStore<T> {
  let snapshot: T | undefined
  let lastRaw: string | null | undefined
  let memoryOnly = false
  const listeners = new Set<() => void>()
  const defaultJson = JSON.stringify(defaultValue)
  const emit = () => listeners.forEach((listener) => listener())

  const parseStable = (raw: string | null): T => {
    const loaded = parse(readJson(raw))
    return JSON.stringify(loaded) === defaultJson ? defaultValue : loaded
  }

  // 隐私模式或存储受限时返回 undefined，维持内存态
  const readRaw = (): string | null | undefined => {
    try {
      return localStorage.getItem(key)
    } catch {
      return undefined
    }
  }

  const write = (value: T) => {
    const raw = JSON.stringify(value)
    try {
      localStorage.setItem(key, raw)
      lastRaw = raw
      memoryOnly = false
    } catch {
      memoryOnly = true
    }
  }

  const get = (): T => {
    if (typeof window === 'undefined') return defaultValue
    if (snapshot === undefined || (listeners.size === 0 && !memoryOnly)) {
      const raw = readRaw()
      if (raw === undefined) return snapshot ?? defaultValue
      if (raw === lastRaw && snapshot !== undefined) return snapshot
      lastRaw = raw
      snapshot = parseStable(raw)
    }
    return snapshot
  }
  const getServer = () => defaultValue

  const onStorage = (event: StorageEvent) => {
    if (event.key !== key && event.key !== null) return
    memoryOnly = false
    if (event.newValue === lastRaw && snapshot !== undefined) return
    lastRaw = event.newValue
    snapshot = parseStable(event.newValue)
    emit()
  }

  const subscribe = (listener: () => void) => {
    if (listeners.size === 0 && typeof window !== 'undefined') {
      window.addEventListener('storage', onStorage)
      get()
    }
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
      if (listeners.size === 0 && typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage)
      }
    }
  }

  const update = (fn: (prev: T) => T) => {
    snapshot = fn(get())
    write(snapshot)
    emit()
  }

  return { get, getServer, subscribe, update }
}

const asArray = <T,>(raw: unknown): T[] => (Array.isArray(raw) ? (raw as T[]) : [])
const asObject = <T extends object>(defaults: T, raw: unknown): T =>
  raw && typeof raw === 'object' ? { ...defaults, ...(raw as Partial<T>) } : defaults

export function readStoredTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'system'
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY)
    if (stored === 'light' || stored === 'dark' || stored === 'system') return stored
  } catch {
    // ignore storage access errors
  }
  return 'system'
}

export function readStoredMonet(): MonetConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_MONET_CONFIG }
  try {
    return sanitizeMonetConfig(readJson(localStorage.getItem(MONET_CONFIG_STORAGE_KEY)))
  } catch {
    return { ...DEFAULT_MONET_CONFIG }
  }
}

const preferencesStore = createLocalStore<UserPreferences>(PREFERENCES_KEY, DEFAULT_PREFERENCES, (raw) =>
  asObject(DEFAULT_PREFERENCES, raw),
)
const favoritesStore = createLocalStore<FavoriteItem[]>(FAVORITES_KEY, [], asArray<FavoriteItem>)
const historyStore = createLocalStore<WatchHistoryItem[]>(HISTORY_KEY, [], asArray<WatchHistoryItem>)
const syncMetaStore = createLocalStore<SyncMeta>(SYNC_META_KEY, DEFAULT_SYNC_META, (raw) =>
  asObject(DEFAULT_SYNC_META, raw),
)

const localDataChangeListeners = new Set<(kind: LocalDataChangeKind) => void>()
const emitLocalDataChange = (kind: LocalDataChangeKind) =>
  localDataChangeListeners.forEach((listener) => listener(kind))

export function subscribeLocalDataChange(listener: (kind: LocalDataChangeKind) => void): () => void {
  localDataChangeListeners.add(listener)
  return () => {
    localDataChangeListeners.delete(listener)
  }
}

export function notifyAppearanceChanged(): void {
  syncMetaStore.update((meta) => ({ ...meta, appearanceUpdatedAt: Date.now() }))
  emitLocalDataChange('appearance')
}

export function exportLocalSyncPayload(): SyncPayloadV1 {
  const meta = syncMetaStore.get()
  const { preferredCdn, ...rest } = preferencesStore.get()
  return {
    v: 1,
    updatedAt: Date.now(),
    favorites: favoritesStore.get(),
    deletedFavorites: meta.deletedFavorites,
    ...(meta.favoritesClearedAt !== undefined ? { favoritesClearedAt: meta.favoritesClearedAt } : {}),
    history: historyStore.get(),
    deletedHistory: meta.deletedHistory,
    ...(meta.historyClearedAt !== undefined ? { historyClearedAt: meta.historyClearedAt } : {}),
    preferences: { updatedAt: meta.preferencesUpdatedAt, data: rest },
    preferredCdn: { updatedAt: meta.cdnUpdatedAt, value: preferredCdn },
    appearance: { updatedAt: meta.appearanceUpdatedAt, theme: readStoredTheme(), monet: readStoredMonet() },
  }
}

export function applySyncedPayload(payload: SyncPayloadV1, scope: SyncScope): void {
  if (scope.favorites) favoritesStore.update(() => payload.favorites)
  if (scope.history) historyStore.update(() => payload.history.slice(0, HISTORY_LIMIT))
  if ((scope.preferences && payload.preferences) || (scope.preferredCdn && payload.preferredCdn)) {
    preferencesStore.update((prev) => ({
      ...(scope.preferences && payload.preferences ? { ...DEFAULT_PREFERENCES, ...payload.preferences.data } : prev),
      preferredCdn: scope.preferredCdn && payload.preferredCdn ? payload.preferredCdn.value : prev.preferredCdn,
    }))
  }
  const applyAppearance = scope.appearance && payload.appearance !== undefined && typeof window !== 'undefined'
  if (applyAppearance && payload.appearance) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, payload.appearance.theme)
      localStorage.setItem(MONET_CONFIG_STORAGE_KEY, JSON.stringify(payload.appearance.monet))
      localStorage.removeItem(MONET_VARS_CACHE_KEY)
    } catch {
      // ignore storage access errors
    }
  }
  syncMetaStore.update((prev) => {
    const next: SyncMeta = { ...prev }
    if (scope.favorites) {
      next.deletedFavorites = payload.deletedFavorites
      next.favoritesClearedAt = payload.favoritesClearedAt
    }
    if (scope.history) {
      next.deletedHistory = payload.deletedHistory
      next.historyClearedAt = payload.historyClearedAt
    }
    if (scope.preferences && payload.preferences) next.preferencesUpdatedAt = payload.preferences.updatedAt
    if (scope.preferredCdn && payload.preferredCdn) next.cdnUpdatedAt = payload.preferredCdn.updatedAt
    if (scope.appearance && payload.appearance) next.appearanceUpdatedAt = payload.appearance.updatedAt
    return next
  })
  if (applyAppearance) window.dispatchEvent(new Event(THEME_SYNC_EVENT))
}

function updatePreferencesState(buildNext: (prev: UserPreferences) => UserPreferences): void {
  const prev = preferencesStore.get()
  const next = buildNext(prev)
  const cdnChanged = prev.preferredCdn !== next.preferredCdn
  const prefsChanged = (Object.keys(DEFAULT_PREFERENCES) as (keyof UserPreferences)[]).some(
    (key) => key !== 'preferredCdn' && JSON.stringify(prev[key]) !== JSON.stringify(next[key]),
  )
  if (!cdnChanged && !prefsChanged) return

  const now = Date.now()
  preferencesStore.update(() => next)
  syncMetaStore.update((meta) => ({
    ...meta,
    cdnUpdatedAt: cdnChanged ? now : meta.cdnUpdatedAt,
    preferencesUpdatedAt: prefsChanged ? now : meta.preferencesUpdatedAt,
  }))
  if (prefsChanged) emitLocalDataChange('preferences')
  if (cdnChanged) emitLocalDataChange('preferredCdn')
}

export function usePreferences() {
  const preferences = useSyncExternalStore(preferencesStore.subscribe, preferencesStore.get, preferencesStore.getServer)
  const updatePreferences = useCallback(
    (patch: Partial<UserPreferences>) => updatePreferencesState((prev) => ({ ...prev, ...patch })),
    [],
  )
  const resetPreferences = useCallback(() => updatePreferencesState(() => DEFAULT_PREFERENCES), [])
  return { preferences, updatePreferences, resetPreferences }
}

function nextItemTime(clearedAt: number | undefined, deleted: Record<string, number>, key: string) {
  const deletedAt = Object.hasOwn(deleted, key) ? deleted[key] : 0
  return Math.max(Date.now(), Math.max(clearedAt ?? 0, deletedAt) + 1)
}

export function useFavorites() {
  const favorites = useSyncExternalStore(favoritesStore.subscribe, favoritesStore.get, favoritesStore.getServer)
  const isFavorite = useCallback((id: string) => favorites.some((item) => item.id === id), [favorites])
  const toggleFavorite = useCallback((item: Omit<FavoriteItem, 'addedAt'>) => {
    const meta = syncMetaStore.get()
    const prev = favoritesStore.get()
    const removed = prev.some((favorite) => favorite.id === item.id)
    const now = removed ? Date.now() : nextItemTime(meta.favoritesClearedAt, meta.deletedFavorites, item.id)
    favoritesStore.update(() =>
      removed ? prev.filter((favorite) => favorite.id !== item.id) : [{ ...item, addedAt: now }, ...prev],
    )
    if (removed || item.id in meta.deletedFavorites) {
      syncMetaStore.update((current) => {
        const deletedFavorites = { ...current.deletedFavorites }
        if (removed) deletedFavorites[item.id] = now
        else delete deletedFavorites[item.id]
        return { ...current, deletedFavorites }
      })
    }
    emitLocalDataChange('favorites')
  }, [])
  const removeFavorite = useCallback((id: string) => {
    const now = Date.now()
    favoritesStore.update((prev) => prev.filter((favorite) => favorite.id !== id))
    syncMetaStore.update((prev) => ({ ...prev, deletedFavorites: { ...prev.deletedFavorites, [id]: now } }))
    emitLocalDataChange('favorites')
  }, [])
  const clearFavorites = useCallback(() => {
    const now = Date.now()
    favoritesStore.update(() => [])
    syncMetaStore.update((prev) => ({ ...prev, deletedFavorites: {}, favoritesClearedAt: now }))
    emitLocalDataChange('favorites')
  }, [])
  return { favorites, isFavorite, toggleFavorite, removeFavorite, clearFavorites }
}

export function useWatchHistory() {
  const history = useSyncExternalStore(historyStore.subscribe, historyStore.get, historyStore.getServer)
  const getProgress = useCallback(
    (relativePath: string) => history.find((item) => item.relativePath === relativePath),
    [history],
  )
  const recordProgress = useCallback((item: Omit<WatchHistoryItem, 'updatedAt'>) => {
    const meta = syncMetaStore.get()
    const now = nextItemTime(meta.historyClearedAt, meta.deletedHistory, item.relativePath)
    historyStore.update((prev) =>
      [{ ...item, updatedAt: now }, ...prev.filter((entry) => entry.relativePath !== item.relativePath)].slice(
        0,
        HISTORY_LIMIT,
      ),
    )
    if (item.relativePath in meta.deletedHistory) {
      syncMetaStore.update((current) => {
        const deletedHistory = { ...current.deletedHistory }
        delete deletedHistory[item.relativePath]
        return { ...current, deletedHistory }
      })
    }
    emitLocalDataChange('history')
  }, [])
  const removeHistoryItem = useCallback((relativePath: string) => {
    const now = Date.now()
    historyStore.update((prev) => prev.filter((entry) => entry.relativePath !== relativePath))
    syncMetaStore.update((prev) => ({ ...prev, deletedHistory: { ...prev.deletedHistory, [relativePath]: now } }))
    emitLocalDataChange('history')
  }, [])
  const clearHistory = useCallback(() => {
    const now = Date.now()
    historyStore.update(() => [])
    syncMetaStore.update((prev) => ({ ...prev, deletedHistory: {}, historyClearedAt: now }))
    emitLocalDataChange('history')
  }, [])
  return { history, getProgress, recordProgress, removeHistoryItem, clearHistory }
}
