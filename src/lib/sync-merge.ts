import type { MonetConfig } from '@/lib/monet-config'
import { isValidHexColor, normalizeHexColor } from '@/lib/monet-config'
import { HISTORY_LIMIT } from '@/lib/storage'
import type { FavoriteItem, UserPreferences, WatchHistoryItem } from '@/lib/storage'
import type { ThemeMode } from '@/lib/theme'
import { CDN_NODES } from '@/lib/upstream'

export const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000

const VALID_CDN_VALUES = new Set<string>(['auto', ...CDN_NODES.map((node) => node.id)])
const VALID_THEME_MODES = new Set<string>(['light', 'dark', 'system'])
const VALID_DANMAKU_AREAS = new Set<number>([0.25, 0.5, 0.75, 1])
const UNSAFE_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype'])

export interface SyncScope {
  favorites: boolean
  history: boolean
  preferences: boolean
  preferredCdn: boolean
  appearance: boolean
}

export const DEFAULT_SYNC_SCOPE: SyncScope = {
  favorites: true,
  history: true,
  preferences: true,
  preferredCdn: false,
  appearance: false,
}

export interface SyncPayloadV1 {
  v: 1
  updatedAt: number
  favorites: FavoriteItem[]
  deletedFavorites: Record<string, number>
  favoritesClearedAt?: number
  history: WatchHistoryItem[]
  deletedHistory: Record<string, number>
  historyClearedAt?: number
  preferences?: { updatedAt: number; data: Omit<UserPreferences, 'preferredCdn'> }
  preferredCdn?: { updatedAt: number; value: UserPreferences['preferredCdn'] }
  appearance?: { updatedAt: number; theme: ThemeMode; monet: MonetConfig }
}

const isPlainObj = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v)
const isNonNeg = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0
const isPos = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
const isNonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0
const isStr = (v: unknown): v is string => typeof v === 'string'
const cmpStr = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** 键序无关的确定性序列化，用于平局裁决与引擎内容比对。 */
export function canonicalStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(',')}]`
  if (isPlainObj(value)) {
    const entries = Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort(cmpStr)
      .map((key) => `${JSON.stringify(key)}:${canonicalStringify(value[key])}`)
    return `{${entries.join(',')}}`
  }
  return JSON.stringify(value)
}

const replaceOnCanonicalTie = (a: unknown, b: unknown) =>
  cmpStr(canonicalStringify(a), canonicalStringify(b)) > 0

const replaceOnHistoryTie = (a: WatchHistoryItem, b: WatchHistoryItem) =>
  a.positionSec !== b.positionSec ? a.positionSec > b.positionSec : replaceOnCanonicalTie(a, b)

function stripUndefined<T extends object>(obj: T): T {
  for (const key of Object.keys(obj) as Array<keyof T>) {
    if (obj[key] === undefined) delete obj[key]
  }
  return obj
}

const maxOpt = (a: number | undefined, b: number | undefined) =>
  a === undefined ? b : b === undefined ? a : Math.max(a, b)

interface CollectionSlice<T> {
  items: readonly T[]
  deleted: Record<string, number>
  clearedAt?: number
}

interface CollectionSpec<T> {
  key: (item: T) => string
  time: (item: T) => number
  tie: (candidate: T, current: T) => boolean
  limit?: number
}

function mergeCollection<T extends object>(
  local: CollectionSlice<T>,
  remote: CollectionSlice<T>,
  spec: CollectionSpec<T>,
  now: number,
): CollectionSlice<T> & { items: T[] } {
  const clearedAt = maxOpt(local.clearedAt, remote.clearedAt)
  const tombstones = new Map<string, number>()

  for (const source of [local.deleted, remote.deleted]) {
    for (const [key, ts] of Object.entries(source)) {
      if (UNSAFE_KEYS.has(key)) continue
      const prev = tombstones.get(key)
      tombstones.set(key, prev === undefined ? ts : Math.max(prev, ts))
    }
  }

  const byKey = new Map<string, T>()
  for (const item of [...local.items, ...remote.items]) {
    const key = spec.key(item)
    const time = spec.time(item)
    if (clearedAt !== undefined && time <= clearedAt) continue
    const tombstone = tombstones.get(key)
    if (tombstone !== undefined && time <= tombstone) continue

    const current = byKey.get(key)
    if (current === undefined) {
      byKey.set(key, item)
      continue
    }
    const curTime = spec.time(current)
    if (time > curTime || (time === curTime && spec.tie(item, current))) {
      byKey.set(key, item)
    }
  }

  const sorted = Array.from(byKey.values()).sort(
    (a, b) => spec.time(b) - spec.time(a) || cmpStr(spec.key(a), spec.key(b)),
  )
  const items = (spec.limit !== undefined ? sorted.slice(0, spec.limit) : sorted).map((item) =>
    stripUndefined(structuredClone(item)),
  )

  const minTs = now - TOMBSTONE_TTL_MS
  const deleted = Object.fromEntries(
    Array.from(tombstones.entries())
      .filter(([, ts]) => ts >= minTs && (clearedAt === undefined || ts > clearedAt))
      .sort(([a], [b]) => cmpStr(a, b)),
  )

  return { items, deleted, ...(clearedAt !== undefined ? { clearedAt } : {}) }
}

function mergeSection<T extends { updatedAt: number }>(
  local: T | undefined,
  remote: T | undefined,
): T | undefined {
  if (!local || !remote) return structuredClone(local ?? remote)
  if (local.updatedAt !== remote.updatedAt) {
    return structuredClone(local.updatedAt > remote.updatedAt ? local : remote)
  }
  return structuredClone(replaceOnCanonicalTie(remote, local) ? remote : local)
}

/** 合并本地与远端同步负载；关闭的项各自保留原值，互不串数据。 */
export function mergeSyncPayloads(
  local: SyncPayloadV1,
  remote: SyncPayloadV1,
  scope: SyncScope,
  now = Date.now(),
): { cloud: SyncPayloadV1; local: SyncPayloadV1 } {
  const nextLocal = stripUndefined(structuredClone(local))
  const nextCloud = stripUndefined(structuredClone(remote))
  if (Object.values(scope).some(Boolean)) {
    nextLocal.updatedAt = nextCloud.updatedAt = Math.max(local.updatedAt, remote.updatedAt)
  }

  if (scope.favorites) {
    const merged = mergeCollection(
      { items: local.favorites, deleted: local.deletedFavorites, clearedAt: local.favoritesClearedAt },
      { items: remote.favorites, deleted: remote.deletedFavorites, clearedAt: remote.favoritesClearedAt },
      { key: (i) => i.id, time: (i) => i.addedAt, tie: replaceOnCanonicalTie },
      now,
    )
    nextLocal.favorites = structuredClone(merged.items)
    nextCloud.favorites = merged.items
    nextLocal.deletedFavorites = { ...merged.deleted }
    nextCloud.deletedFavorites = merged.deleted
    if (merged.clearedAt !== undefined) {
      nextLocal.favoritesClearedAt = nextCloud.favoritesClearedAt = merged.clearedAt
    }
  }

  if (scope.history) {
    const merged = mergeCollection(
      { items: local.history, deleted: local.deletedHistory, clearedAt: local.historyClearedAt },
      { items: remote.history, deleted: remote.deletedHistory, clearedAt: remote.historyClearedAt },
      { key: (i) => i.relativePath, time: (i) => i.updatedAt, tie: replaceOnHistoryTie, limit: HISTORY_LIMIT },
      now,
    )
    nextLocal.history = structuredClone(merged.items)
    nextCloud.history = merged.items
    nextLocal.deletedHistory = { ...merged.deleted }
    nextCloud.deletedHistory = merged.deleted
    if (merged.clearedAt !== undefined) {
      nextLocal.historyClearedAt = nextCloud.historyClearedAt = merged.clearedAt
    }
  }

  if (scope.preferences) {
    const merged = mergeSection(local.preferences, remote.preferences)
    if (merged) { nextLocal.preferences = structuredClone(merged); nextCloud.preferences = merged }
  }
  if (scope.preferredCdn) {
    const merged = mergeSection(local.preferredCdn, remote.preferredCdn)
    if (merged) { nextLocal.preferredCdn = structuredClone(merged); nextCloud.preferredCdn = merged }
  }
  if (scope.appearance) {
    const merged = mergeSection(local.appearance, remote.appearance)
    if (merged) { nextLocal.appearance = structuredClone(merged); nextCloud.appearance = merged }
  }

  return { cloud: nextCloud, local: nextLocal }
}

function parseFavorite(raw: unknown): FavoriteItem | null {
  if (!isPlainObj(raw) || (raw.kind !== 'session' && raw.kind !== 'record')) return null
  if (
    !isNonEmpty(raw.id) || !isStr(raw.title) || !isStr(raw.date) ||
    !isNonEmpty(raw.primaryRecordPath) || !isNonNeg(raw.fileSize) || !isNonNeg(raw.addedAt)
  ) return null
  if (raw.partCount !== undefined && (!Number.isInteger(raw.partCount) || (raw.partCount as number) < 0)) {
    return null
  }
  return {
    kind: raw.kind, id: raw.id, title: raw.title, date: raw.date,
    primaryRecordPath: raw.primaryRecordPath, fileSize: raw.fileSize,
    ...(raw.partCount !== undefined ? { partCount: raw.partCount as number } : {}),
    addedAt: raw.addedAt,
  }
}

function parseHistory(raw: unknown): WatchHistoryItem | null {
  if (
    !isPlainObj(raw) || !isNonEmpty(raw.relativePath) || !isStr(raw.sessionKey) ||
    !isStr(raw.title) || !isStr(raw.date) || !isStr(raw.time) ||
    !isNonNeg(raw.fileSize) || !isNonNeg(raw.positionSec) ||
    !isNonNeg(raw.durationSec) || !isNonNeg(raw.updatedAt)
  ) return null
  return {
    relativePath: raw.relativePath, sessionKey: raw.sessionKey, title: raw.title,
    date: raw.date, time: raw.time, fileSize: raw.fileSize,
    positionSec: raw.positionSec, durationSec: raw.durationSec, updatedAt: raw.updatedAt,
  }
}

function parseTombstones(raw: unknown): Record<string, number> | null {
  if (!isPlainObj(raw)) return null
  const result = new Map<string, number>()
  for (const [key, value] of Object.entries(raw)) {
    if (UNSAFE_KEYS.has(key)) continue
    if (!key || !isNonNeg(value)) return null
    result.set(key, value)
  }
  return Object.fromEntries(result)
}

function parsePreferences(raw: unknown): SyncPayloadV1['preferences'] | null {
  if (!isPlainObj(raw) || !isNonNeg(raw.updatedAt) || !isPlainObj(raw.data)) return null
  const d = raw.data
  if (
    typeof d.danmakuEnabled !== 'boolean' || !isNonNeg(d.danmakuOpacity) || d.danmakuOpacity > 1 ||
    !isPos(d.danmakuFontSize) || typeof d.danmakuArea !== 'number' || !VALID_DANMAKU_AREAS.has(d.danmakuArea) ||
    !isPos(d.danmakuSpeed) || !Array.isArray(d.danmakuBlockKeywords) || !d.danmakuBlockKeywords.every(isStr) ||
    typeof d.vibrationEnabled !== 'boolean' || typeof d.autoPlayNextPart !== 'boolean' || !isPos(d.playbackRate)
  ) return null
  return {
    updatedAt: raw.updatedAt,
    data: {
      danmakuEnabled: d.danmakuEnabled, danmakuOpacity: d.danmakuOpacity,
      danmakuFontSize: d.danmakuFontSize, danmakuArea: d.danmakuArea as UserPreferences['danmakuArea'],
      danmakuSpeed: d.danmakuSpeed, danmakuBlockKeywords: [...d.danmakuBlockKeywords],
      vibrationEnabled: d.vibrationEnabled, autoPlayNextPart: d.autoPlayNextPart, playbackRate: d.playbackRate,
    },
  }
}

function parsePreferredCdn(raw: unknown): SyncPayloadV1['preferredCdn'] | null {
  if (!isPlainObj(raw) || !isNonNeg(raw.updatedAt) || !isStr(raw.value) || !VALID_CDN_VALUES.has(raw.value)) {
    return null
  }
  return { updatedAt: raw.updatedAt, value: raw.value as UserPreferences['preferredCdn'] }
}

function parseAppearance(raw: unknown): SyncPayloadV1['appearance'] | null {
  if (
    !isPlainObj(raw) || !isNonNeg(raw.updatedAt) ||
    !isStr(raw.theme) || !VALID_THEME_MODES.has(raw.theme) || !isPlainObj(raw.monet)
  ) return null
  const m = raw.monet
  if (
    typeof m.enabled !== 'boolean' || !isStr(m.seedColor) || !isValidHexColor(m.seedColor) ||
    !isNonNeg(m.contrastLevel) || m.contrastLevel > 1
  ) return null
  return {
    updatedAt: raw.updatedAt,
    theme: raw.theme as ThemeMode,
    monet: { enabled: m.enabled, seedColor: normalizeHexColor(m.seedColor), contrastLevel: m.contrastLevel },
  }
}

/** 严格校验备份/同步负载并清理多余字段；结构或字段非法时返回 null。 */
export function parseBackupPayload(raw: unknown): SyncPayloadV1 | null {
  if (!isPlainObj(raw) || raw.v !== 1 || !isNonNeg(raw.updatedAt)) return null
  if (!Array.isArray(raw.favorites) || !Array.isArray(raw.history)) return null

  const deletedFavorites = parseTombstones(raw.deletedFavorites)
  const deletedHistory = parseTombstones(raw.deletedHistory)
  if (!deletedFavorites || !deletedHistory) return null

  const favorites = raw.favorites.map(parseFavorite)
  const history = raw.history.map(parseHistory)
  if (favorites.some((item) => item === null) || history.some((item) => item === null)) return null

  const result: SyncPayloadV1 = {
    v: 1, updatedAt: raw.updatedAt,
    favorites: favorites as FavoriteItem[], deletedFavorites,
    history: history as WatchHistoryItem[], deletedHistory,
  }

  for (const key of ['favoritesClearedAt', 'historyClearedAt'] as const) {
    if (raw[key] === undefined) continue
    if (!isNonNeg(raw[key])) return null
    result[key] = raw[key]
  }
  if (raw.preferences !== undefined) {
    const preferences = parsePreferences(raw.preferences)
    if (!preferences) return null
    result.preferences = preferences
  }
  if (raw.preferredCdn !== undefined) {
    const cdn = parsePreferredCdn(raw.preferredCdn)
    if (!cdn) return null
    result.preferredCdn = cdn
  }
  if (raw.appearance !== undefined) {
    const appearance = parseAppearance(raw.appearance)
    if (!appearance) return null
    result.appearance = appearance
  }
  return result
}
