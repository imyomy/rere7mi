import { useCallback, useSyncExternalStore } from 'react'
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
const HISTORY_LIMIT = 100

interface LocalStore<T> {
  /** 返回稳定的快照；服务端和 hydration 期间恒为默认值。 */
  get: () => T
  /** 服务端快照恒为默认值。 */
  getServer: () => T
  subscribe: (listener: () => void) => () => void
  update: (fn: (prev: T) => T) => void
}

/**
 * localStorage 持久化的客户端状态。
 * 快照在首次订阅时才从 localStorage 读取，因此 SSR 与客户端首帧渲染的都是默认值，不会产生 hydration mismatch。
 */
function createLocalStore<T>(key: string, defaultValue: T, parse: (raw: unknown) => T): LocalStore<T> {
  let snapshot: T | undefined
  const listeners = new Set<() => void>()
  const emit = () => listeners.forEach((listener) => listener())
  const get = () => snapshot ?? defaultValue
  const getServer = () => defaultValue

  // 隐私模式或被禁用时访问 localStorage 会抛错，此时状态只保存在内存中
  const read = (): unknown => {
    try {
      return readJson(localStorage.getItem(key))
    } catch {
      return undefined
    }
  }
  const write = (value: T) => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // 存储不可用时忽略
    }
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key !== key) return
    snapshot = parse(readJson(event.newValue))
    emit()
  }

  // 只在存储内容与默认值不同时才通知，避免挂载时的多余重渲染
  const load = () => {
    const loaded = parse(read())
    if (JSON.stringify(loaded) === JSON.stringify(defaultValue)) return
    snapshot = loaded
    emit()
  }

  const subscribe = (listener: () => void) => {
    if (listeners.size === 0) window.addEventListener('storage', onStorage)
    listeners.add(listener)
    if (snapshot === undefined) load()
    return () => {
      listeners.delete(listener)
      if (listeners.size === 0) window.removeEventListener('storage', onStorage)
    }
  }

  const update = (fn: (prev: T) => T) => {
    snapshot = fn(get())
    write(snapshot)
    emit()
  }

  return { get, getServer, subscribe, update }
}

function readJson(raw: string | null): unknown {
  if (raw === null) return undefined
  try {
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}

function asArray<T>(raw: unknown): T[] {
  return Array.isArray(raw) ? (raw as T[]) : []
}

const preferencesStore = createLocalStore<UserPreferences>(PREFERENCES_KEY, DEFAULT_PREFERENCES, (raw) =>
  raw && typeof raw === 'object' ? { ...DEFAULT_PREFERENCES, ...(raw as Partial<UserPreferences>) } : DEFAULT_PREFERENCES,
)
const favoritesStore = createLocalStore<FavoriteItem[]>(FAVORITES_KEY, [], (raw) => asArray<FavoriteItem>(raw))
const historyStore = createLocalStore<WatchHistoryItem[]>(HISTORY_KEY, [], (raw) => asArray<WatchHistoryItem>(raw))

export function usePreferences() {
  const preferences = useSyncExternalStore(preferencesStore.subscribe, preferencesStore.get, preferencesStore.getServer)
  const updatePreferences = useCallback(
    (patch: Partial<UserPreferences>) => preferencesStore.update((prev) => ({ ...prev, ...patch })),
    [],
  )
  const resetPreferences = useCallback(() => preferencesStore.update(() => DEFAULT_PREFERENCES), [])
  return { preferences, updatePreferences, resetPreferences }
}

export function useFavorites() {
  const favorites = useSyncExternalStore(favoritesStore.subscribe, favoritesStore.get, favoritesStore.getServer)
  const isFavorite = useCallback((id: string) => favorites.some((item) => item.id === id), [favorites])
  const toggleFavorite = useCallback(
    (item: Omit<FavoriteItem, 'addedAt'>) =>
      favoritesStore.update((prev) =>
        prev.some((favorite) => favorite.id === item.id)
          ? prev.filter((favorite) => favorite.id !== item.id)
          : [{ ...item, addedAt: Date.now() }, ...prev],
      ),
    [],
  )
  const removeFavorite = useCallback(
    (id: string) => favoritesStore.update((prev) => prev.filter((favorite) => favorite.id !== id)),
    [],
  )
  const clearFavorites = useCallback(() => favoritesStore.update(() => []), [])
  return { favorites, isFavorite, toggleFavorite, removeFavorite, clearFavorites }
}

export function useWatchHistory() {
  const history = useSyncExternalStore(historyStore.subscribe, historyStore.get, historyStore.getServer)
  const getProgress = useCallback(
    (relativePath: string) => history.find((item) => item.relativePath === relativePath),
    [history],
  )
  const recordProgress = useCallback(
    (item: Omit<WatchHistoryItem, 'updatedAt'>) =>
      historyStore.update((prev) =>
        [{ ...item, updatedAt: Date.now() }, ...prev.filter((entry) => entry.relativePath !== item.relativePath)].slice(
          0,
          HISTORY_LIMIT,
        ),
      ),
    [],
  )
  const removeHistoryItem = useCallback(
    (relativePath: string) => historyStore.update((prev) => prev.filter((entry) => entry.relativePath !== relativePath)),
    [],
  )
  const clearHistory = useCallback(() => historyStore.update(() => []), [])
  return { history, getProgress, recordProgress, removeHistoryItem, clearHistory }
}
