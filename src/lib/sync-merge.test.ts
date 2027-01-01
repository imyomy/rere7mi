import { describe, expect, test } from 'bun:test'
import type { FavoriteItem, UserPreferences, WatchHistoryItem } from '@/lib/storage'
import {
  DEFAULT_SYNC_SCOPE,
  TOMBSTONE_TTL_MS,
  canonicalStringify,
  mergeSyncPayloads,
  parseBackupPayload,
} from '@/lib/sync-merge'
import type { SyncPayloadV1, SyncScope } from '@/lib/sync-merge'

const NOW = 1_800_000_000_000
const ALL_ENABLED: SyncScope = {
  favorites: true,
  history: true,
  preferences: true,
  preferredCdn: true,
  appearance: true,
}
const ALL_DISABLED: SyncScope = {
  favorites: false,
  history: false,
  preferences: false,
  preferredCdn: false,
  appearance: false,
}

function makePrefs(
  patch: Partial<Omit<UserPreferences, 'preferredCdn'>> = {},
): Omit<UserPreferences, 'preferredCdn'> {
  return {
    danmakuEnabled: true,
    danmakuOpacity: 0.85,
    danmakuFontSize: 22,
    danmakuArea: 0.75,
    danmakuSpeed: 1,
    danmakuBlockKeywords: ['剧透'],
    vibrationEnabled: true,
    autoPlayNextPart: true,
    playbackRate: 1,
    ...patch,
  }
}

function makeFav(id: string, addedAt: number, patch: Partial<FavoriteItem> = {}): FavoriteItem {
  return {
    kind: 'session',
    id,
    title: `标题-${id}`,
    date: '20260101',
    primaryRecordPath: `20260101_直播/${id}.flv`,
    fileSize: 1024,
    partCount: 2,
    addedAt,
    ...patch,
  }
}

function makeHistory(
  relativePath: string,
  updatedAt: number,
  patch: Partial<WatchHistoryItem> = {},
): WatchHistoryItem {
  return {
    relativePath,
    sessionKey: '20260101_直播',
    title: `历史-${relativePath}`,
    date: '20260101',
    time: '200000',
    fileSize: 2048,
    positionSec: 120,
    durationSec: 3600,
    updatedAt,
    ...patch,
  }
}

function makePayload(patch: Partial<SyncPayloadV1> = {}): SyncPayloadV1 {
  return {
    v: 1,
    updatedAt: NOW - 1000,
    favorites: [],
    deletedFavorites: {},
    history: [],
    deletedHistory: {},
    ...patch,
  }
}

describe('DEFAULT_SYNC_SCOPE', () => {
  test('enables favorites, history, preferences and disables preferredCdn, appearance', () => {
    expect(DEFAULT_SYNC_SCOPE).toEqual({
      favorites: true,
      history: true,
      preferences: true,
      preferredCdn: false,
      appearance: false,
    })
  })
})

describe('canonicalStringify', () => {
  test('produces identical output regardless of key order and omits undefined properties', () => {
    expect(canonicalStringify({ b: 1, a: { y: 2, x: undefined, z: [1, { d: 4, c: 3 }] } })).toBe(
      canonicalStringify({ a: { z: [1, { c: 3, d: 4 }], y: 2 }, b: 1 }),
    )
  })
})

describe('mergeSyncPayloads', () => {
  test('disabled sections keep local and remote isolated with no cross-contamination', () => {
    const local = makePayload({
      updatedAt: NOW - 5000,
      favorites: [makeFav('local-fav', NOW - 100)],
      deletedFavorites: { 'local-del': NOW - 50 },
      favoritesClearedAt: NOW - 500,
      history: [makeHistory('local.flv', NOW - 100)],
      deletedHistory: { 'local-h-del.flv': NOW - 50 },
      historyClearedAt: NOW - 600,
      preferences: { updatedAt: NOW - 200, data: makePrefs({ danmakuOpacity: 0.5 }) },
      preferredCdn: { updatedAt: NOW - 100, value: 'cdn' },
      appearance: {
        updatedAt: NOW - 100,
        theme: 'dark',
        monet: { enabled: true, seedColor: '#112233', contrastLevel: 0.2 },
      },
    })
    const remote = makePayload({
      updatedAt: NOW - 1000,
      favorites: [makeFav('remote-fav', NOW - 10)],
      deletedFavorites: { 'remote-del': NOW - 10 },
      favoritesClearedAt: NOW - 400,
      history: [makeHistory('remote.flv', NOW - 10)],
      deletedHistory: { 'remote-h-del.flv': NOW - 10 },
      historyClearedAt: NOW - 300,
      preferences: { updatedAt: NOW - 10, data: makePrefs({ danmakuOpacity: 0.9 }) },
      preferredCdn: { updatedAt: NOW - 10, value: 'cdn2' },
      appearance: {
        updatedAt: NOW - 10,
        theme: 'light',
        monet: { enabled: false, seedColor: '#aabbcc', contrastLevel: 0.8 },
      },
    })

    const result = mergeSyncPayloads(local, remote, ALL_DISABLED, NOW)
    expect(result.local).toEqual(local)
    expect(result.cloud).toEqual(remote)

    // 修改返回值不应污染输入或互相影响
    result.local.favorites[0].title = 'mutated'
    result.local.preferences!.data.danmakuBlockKeywords.push('x')
    expect(local.favorites[0].title).toBe('标题-local-fav')
    expect(local.preferences!.data.danmakuBlockKeywords).toEqual(['剧透'])
  })

  test('disabled section handles missing optional fields and preserves expired tombstones', () => {
    const expired = NOW - TOMBSTONE_TTL_MS - 1000
    const local = makePayload({
      deletedFavorites: { old: expired },
      preferences: undefined,
      preferredCdn: { updatedAt: NOW - 200, value: 'cdn3' },
    })
    const remote = makePayload({
      favoritesClearedAt: NOW - 200,
      preferences: { updatedAt: NOW - 100, data: makePrefs() },
      appearance: {
        updatedAt: NOW - 100,
        theme: 'system',
        monet: { enabled: true, seedColor: '#0d8a96', contrastLevel: 0 },
      },
    })

    const result = mergeSyncPayloads(local, remote, ALL_DISABLED, NOW)
    expect(result.local.deletedFavorites).toEqual({ old: expired })
    expect('favoritesClearedAt' in result.local).toBe(false)
    expect('preferences' in result.local).toBe(false)
    expect('appearance' in result.local).toBe(false)
    expect(result.local.preferredCdn).toEqual({ updatedAt: NOW - 200, value: 'cdn3' })

    expect(result.cloud.deletedFavorites).toEqual({})
    expect(result.cloud.favoritesClearedAt).toBe(NOW - 200)
    expect(result.cloud.preferences).toEqual(remote.preferences)
    expect('preferredCdn' in result.cloud).toBe(false)
    expect(result.cloud.appearance).toEqual(remote.appearance)
  })

  test('partial scope merges only enabled sections and isolates disabled ones', () => {
    const local = makePayload({
      favorites: [makeFav('a', NOW - 100)],
      preferredCdn: { updatedAt: NOW - 50, value: 'cdn' },
      appearance: {
        updatedAt: NOW - 500,
        theme: 'dark',
        monet: { enabled: true, seedColor: '#111111', contrastLevel: 0 },
      },
    })
    const remote = makePayload({
      favorites: [makeFav('b', NOW - 50)],
      preferredCdn: { updatedAt: NOW - 10, value: 'cdn2' },
      appearance: {
        updatedAt: NOW - 10,
        theme: 'light',
        monet: { enabled: false, seedColor: '#222222', contrastLevel: 0.5 },
      },
    })

    const result = mergeSyncPayloads(local, remote, DEFAULT_SYNC_SCOPE, NOW)
    expect(result.local.favorites.map((item) => item.id)).toEqual(['b', 'a'])
    expect(result.cloud.favorites.map((item) => item.id)).toEqual(['b', 'a'])
    expect(result.local.preferredCdn?.value).toBe('cdn')
    expect(result.cloud.preferredCdn?.value).toBe('cdn2')
    expect(result.local.appearance?.theme).toBe('dark')
    expect(result.cloud.appearance?.theme).toBe('light')
  })

  test('merges favorites by id taking newest addedAt, sorted desc with deterministic ties', () => {
    const local = makePayload({
      favorites: [
        makeFav('same-ts-a', 5000, { title: 'A' }),
        makeFav('shared', 1000, { title: 'old' }),
        makeFav('same-ts-b', 5000, { title: 'B' }),
        makeFav('tie-item', 3000, { title: 'alpha' }),
      ],
    })
    const remote = makePayload({
      favorites: [
        makeFav('shared', 2000, { title: 'new' }),
        makeFav('tie-item', 3000, { title: 'beta' }),
        makeFav('only-remote', 9000),
      ],
    })

    const forward = mergeSyncPayloads(local, remote, ALL_ENABLED, NOW)
    const reverse = mergeSyncPayloads(remote, local, ALL_ENABLED, NOW)

    expect(forward.cloud).toEqual(forward.local)
    expect(forward.cloud).toEqual(reverse.cloud)
    expect(forward.cloud.favorites.map((item) => item.id)).toEqual([
      'only-remote',
      'same-ts-a',
      'same-ts-b',
      'tie-item',
      'shared',
    ])
    expect(forward.cloud.favorites.find((item) => item.id === 'shared')?.title).toBe('new')
    expect(forward.cloud.favorites.find((item) => item.id === 'tie-item')?.title).toBe('beta')
  })

  test('deduplicates duplicates inside a single payload and omits undefined partCount', () => {
    const local = makePayload({
      favorites: [
        makeFav('dup', 1000, { title: 'older', partCount: undefined }),
        makeFav('dup', 2000, { title: 'newer', partCount: undefined }),
      ],
    })
    const result = mergeSyncPayloads(local, makePayload(), ALL_ENABLED, NOW)
    expect(result.cloud.favorites).toHaveLength(1)
    expect(result.cloud.favorites[0].title).toBe('newer')
    expect('partCount' in result.cloud.favorites[0]).toBe(false)
  })

  test('merges history by relativePath, breaks ties by positionSec then canonical, sorts desc, truncates to 100', () => {
    const localHistory: WatchHistoryItem[] = Array.from({ length: 65 }, (_, i) =>
      makeHistory(`local-${i}.flv`, 10_000 + i),
    )
    const remoteHistory: WatchHistoryItem[] = Array.from({ length: 65 }, (_, i) =>
      makeHistory(`remote-${i}.flv`, 10_000 + i),
    )
    localHistory.push(makeHistory('tie.flv', 99_999, { positionSec: 30 }))
    remoteHistory.push(makeHistory('tie.flv', 99_999, { positionSec: 90 }))
    localHistory.push(makeHistory('tie-pos.flv', 99_998, { positionSec: 50, title: 'a' }))
    remoteHistory.push(makeHistory('tie-pos.flv', 99_998, { positionSec: 50, title: 'z' }))

    const local = makePayload({ history: localHistory })
    const remote = makePayload({ history: remoteHistory })

    const forward = mergeSyncPayloads(local, remote, ALL_ENABLED, NOW)
    const reverse = mergeSyncPayloads(remote, local, ALL_ENABLED, NOW)

    expect(forward.cloud).toEqual(reverse.cloud)
    expect(forward.cloud.history).toHaveLength(100)
    expect(forward.cloud.history[0].relativePath).toBe('tie.flv')
    expect(forward.cloud.history[0].positionSec).toBe(90)
    expect(forward.cloud.history[1].relativePath).toBe('tie-pos.flv')
    expect(forward.cloud.history[1].title).toBe('z')
    // 最老的 32 条应被截断，第 2 项之后严格按 updatedAt 降序、relativePath 升序
    for (let i = 1; i < forward.cloud.history.length; i++) {
      const prev = forward.cloud.history[i - 1]
      const curr = forward.cloud.history[i]
      expect(
        prev.updatedAt > curr.updatedAt ||
          (prev.updatedAt === curr.updatedAt && prev.relativePath <= curr.relativePath),
      ).toBe(true)
    }
  })

  test('drops items with timestamp <= tombstone or clearedAt, keeps re-added items, and prunes tombstones older than 30 days', () => {
    const exactBoundary = NOW - TOMBSTONE_TTL_MS
    const expired = NOW - TOMBSTONE_TTL_MS - 1
    const clearedAt = NOW - 5000

    const local = makePayload({
      favorites: [
        makeFav('cleared-before', clearedAt - 1),
        makeFav('cleared-equal', clearedAt),
        makeFav('tomb-equal', NOW - 1000),
        makeFav('readded', NOW - 100),
        makeFav('stale-vs-expired', expired - 10),
        makeFav('alive', NOW - 200),
      ],
      deletedFavorites: {
        'tomb-equal': NOW - 1000,
        'readded': NOW - 500,
        'under-clear': clearedAt - 100,
        'exact-clear': clearedAt,
        'boundary-keep': exactBoundary,
      },
      favoritesClearedAt: clearedAt,
      history: [
        makeHistory('h-before.flv', clearedAt),
        makeHistory('h-after.flv', NOW - 100),
      ],
      deletedHistory: {
        'h-after.flv': NOW - 100,
        'h-expired.flv': expired,
      },
      historyClearedAt: clearedAt,
    })

    const remote = makePayload({
      favorites: [
        makeFav('tomb-before', NOW - 1200),
        makeFav('cleared-remote', clearedAt - 500),
      ],
      deletedFavorites: {
        'tomb-before': NOW - 800,
        'stale-vs-expired': expired,
        'recent-remote': NOW - 300,
      },
      favoritesClearedAt: clearedAt - 1000,
    })

    const result = mergeSyncPayloads(local, remote, ALL_ENABLED, NOW)

    // 收藏：cleared-before/equal/cleared-remote 被 clearedAt 剔除，tomb-equal 被等值墓碑剔除，tomb-before 被墓碑剔除，stale-vs-expired 被过期墓碑剔除
    expect(result.cloud.favorites.map((item) => item.id)).toEqual(['readded', 'alive'])
    expect(result.cloud.favoritesClearedAt).toBe(clearedAt)

    // 墓碑：过 30 天及 <= clearedAt 的被清理，恰好 30 天与 > clearedAt 的保留
    expect(result.cloud.deletedFavorites).toEqual({
      'recent-remote': NOW - 300,
      'readded': NOW - 500,
      'tomb-before': NOW - 800,
      'tomb-equal': NOW - 1000,
    })

    // 未设置 clearedAt 时验证恰好 30 天保留、超过 30 天清理，且原型同名键不误判
    const boundaryResult = mergeSyncPayloads(
      makePayload({
        favorites: [makeFav('toString', NOW - 100)],
        deletedFavorites: { keep: exactBoundary, drop: expired, constructor: NOW - 50 },
      }),
      makePayload(),
      ALL_ENABLED,
      NOW,
    )
    expect(boundaryResult.cloud.favorites.map((item) => item.id)).toEqual(['toString'])
    expect(boundaryResult.cloud.deletedFavorites).toEqual({ keep: exactBoundary })

    // 历史
    expect(result.cloud.history).toEqual([])
    expect(result.cloud.historyClearedAt).toBe(clearedAt)
    expect(result.cloud.deletedHistory).toEqual({ 'h-after.flv': NOW - 100 })
  })

  test('merges preferences, preferredCdn, and appearance by newest updatedAt with deterministic ties', () => {
    const local = makePayload({
      preferences: { updatedAt: 200, data: makePrefs({ danmakuOpacity: 0.4, danmakuBlockKeywords: ['a'] }) },
      preferredCdn: { updatedAt: 300, value: 'cdn' },
      appearance: {
        updatedAt: 500,
        theme: 'dark',
        monet: { enabled: true, seedColor: '#111111', contrastLevel: 0 },
      },
    })
    const remote = makePayload({
      preferences: { updatedAt: 200, data: makePrefs({ danmakuOpacity: 0.9, danmakuBlockKeywords: ['b'] }) },
      preferredCdn: { updatedAt: 400, value: 'cdn2' },
      appearance: {
        updatedAt: 500,
        theme: 'light',
        monet: { enabled: true, seedColor: '#111111', contrastLevel: 0 },
      },
    })

    const forward = mergeSyncPayloads(local, remote, ALL_ENABLED, NOW)
    const reverse = mergeSyncPayloads(remote, local, ALL_ENABLED, NOW)

    expect(forward.cloud).toEqual(reverse.cloud)
    expect(forward.cloud.preferences?.data.danmakuOpacity).toBe(0.9)
    expect(forward.cloud.preferredCdn?.value).toBe('cdn2')
    expect(forward.cloud.appearance?.theme).toBe('light')

    // 一侧缺失时采纳另一侧
    const onlyRemote = mergeSyncPayloads(
      makePayload(),
      makePayload({
        preferences: { updatedAt: 100, data: makePrefs() },
        preferredCdn: { updatedAt: 100, value: 'auto' },
      }),
      ALL_ENABLED,
      NOW,
    )
    expect(onlyRemote.local.preferences).toEqual({ updatedAt: 100, data: makePrefs() })
    expect(onlyRemote.local.preferredCdn).toEqual({ updatedAt: 100, value: 'auto' })
    expect('appearance' in onlyRemote.local).toBe(false)

    // 修改 local 返回值不应影响 cloud 返回值
    forward.local.preferences!.data.danmakuBlockKeywords.push('extra')
    expect(forward.cloud.preferences!.data.danmakuBlockKeywords).toEqual(['b'])
  })
})

describe('parseBackupPayload', () => {
  test('parses a full valid payload and strips extra/unknown fields and unsafe keys', () => {
    const raw = JSON.parse(
      JSON.stringify({
        v: 1,
        updatedAt: NOW,
        extraTop: 'drop-me',
        favorites: [
          {
            ...makeFav('fav-1', NOW - 10),
            extraFav: 123,
          },
          {
            kind: 'record',
            id: 'fav-2',
            title: '分P',
            date: '20260102',
            primaryRecordPath: 'a/b.mp4',
            fileSize: 0,
            addedAt: 0,
          },
        ],
        deletedFavorites: { old: NOW - 20, __proto__: 999 },
        favoritesClearedAt: NOW - 100,
        history: [{ ...makeHistory('a.flv', NOW - 5), extraHistory: true }],
        deletedHistory: { 'b.flv': 0 },
        historyClearedAt: 0,
        preferences: {
          updatedAt: NOW - 1,
          extraPrefSection: 'x',
          data: {
            ...makePrefs(),
            preferredCdn: 'cdn',
            extraPref: 'y',
          },
        },
        preferredCdn: { updatedAt: NOW - 1, value: 'cdn3', extraCdn: true },
        appearance: {
          updatedAt: NOW - 1,
          theme: 'dark',
          extraAppearance: 1,
          monet: {
            enabled: true,
            seedColor: '#AbCdEf',
            contrastLevel: 0.5,
            extraMonet: 2,
          },
        },
      }),
    )

    const parsed = parseBackupPayload(raw)
    expect(parsed).not.toBeNull()
    expect(parsed).toEqual({
      v: 1,
      updatedAt: NOW,
      favorites: [
        makeFav('fav-1', NOW - 10),
        {
          kind: 'record',
          id: 'fav-2',
          title: '分P',
          date: '20260102',
          primaryRecordPath: 'a/b.mp4',
          fileSize: 0,
          addedAt: 0,
        },
      ],
      deletedFavorites: { old: NOW - 20 },
      favoritesClearedAt: NOW - 100,
      history: [makeHistory('a.flv', NOW - 5)],
      deletedHistory: { 'b.flv': 0 },
      historyClearedAt: 0,
      preferences: { updatedAt: NOW - 1, data: makePrefs() },
      preferredCdn: { updatedAt: NOW - 1, value: 'cdn3' },
      appearance: {
        updatedAt: NOW - 1,
        theme: 'dark',
        monet: {
          enabled: true,
          seedColor: '#abcdef',
          contrastLevel: 0.5,
        },
      },
    })
    expect('extraTop' in (parsed as unknown as Record<string, unknown>)).toBe(false)
    expect('preferredCdn' in (parsed!.preferences!.data as unknown as Record<string, unknown>)).toBe(false)
  })

  test('rejects invalid top-level shapes, versions, timestamps, arrays, and tombstones', () => {
    expect(parseBackupPayload(null)).toBeNull()
    expect(parseBackupPayload([])).toBeNull()
    expect(parseBackupPayload('string')).toBeNull()
    expect(parseBackupPayload(makePayload({ v: 2 as 1 }))).toBeNull()
    expect(parseBackupPayload(makePayload({ updatedAt: -1 }))).toBeNull()
    expect(parseBackupPayload(makePayload({ updatedAt: Number.NaN }))).toBeNull()
    expect(parseBackupPayload({ ...makePayload(), favorites: 'not-array' })).toBeNull()
    expect(parseBackupPayload({ ...makePayload(), history: {} })).toBeNull()
    expect(parseBackupPayload({ ...makePayload(), deletedFavorites: null })).toBeNull()
    expect(parseBackupPayload({ ...makePayload(), deletedHistory: [] })).toBeNull()
    expect(parseBackupPayload(makePayload({ deletedFavorites: { a: -5 } }))).toBeNull()
    expect(parseBackupPayload(makePayload({ deletedHistory: { '': 10 } }))).toBeNull()
    expect(parseBackupPayload(makePayload({ favoritesClearedAt: -1 }))).toBeNull()
    expect(parseBackupPayload(makePayload({ historyClearedAt: Number.POSITIVE_INFINITY }))).toBeNull()
  })

  test('rejects invalid items and optional sections', () => {
    expect(parseBackupPayload(makePayload({ favorites: [makeFav('a', 1, { kind: 'bad' as 'session' })] }))).toBeNull()
    expect(parseBackupPayload(makePayload({ favorites: [makeFav('', 1)] }))).toBeNull()
    expect(parseBackupPayload(makePayload({ favorites: [makeFav('a', 1, { partCount: 1.5 })] }))).toBeNull()
    expect(parseBackupPayload(makePayload({ favorites: [makeFav('a', 1, { fileSize: -1 })] }))).toBeNull()

    expect(parseBackupPayload(makePayload({ history: [makeHistory('', 1)] }))).toBeNull()
    expect(parseBackupPayload(makePayload({ history: [makeHistory('a.flv', 1, { positionSec: -1 })] }))).toBeNull()
    expect(parseBackupPayload(makePayload({ history: [makeHistory('a.flv', 1, { durationSec: Number.NaN })] }))).toBeNull()

    expect(
      parseBackupPayload(
        makePayload({ preferences: { updatedAt: 1, data: makePrefs({ danmakuOpacity: 1.5 }) } }),
      ),
    ).toBeNull()
    expect(
      parseBackupPayload(
        makePayload({ preferences: { updatedAt: 1, data: makePrefs({ danmakuArea: 0.3 as 0.5 }) } }),
      ),
    ).toBeNull()
    expect(
      parseBackupPayload(
        makePayload({ preferences: { updatedAt: 1, data: makePrefs({ danmakuBlockKeywords: [1 as unknown as string] }) } }),
      ),
    ).toBeNull()
    expect(
      parseBackupPayload(
        makePayload({ preferences: { updatedAt: 1, data: makePrefs({ playbackRate: 0 }) } }),
      ),
    ).toBeNull()

    expect(
      parseBackupPayload(
        makePayload({ preferredCdn: { updatedAt: 1, value: 'cdn99' as 'auto' } }),
      ),
    ).toBeNull()

    expect(
      parseBackupPayload(
        makePayload({
          appearance: {
            updatedAt: 1,
            theme: 'sepia' as 'light',
            monet: { enabled: true, seedColor: '#0d8a96', contrastLevel: 0 },
          },
        }),
      ),
    ).toBeNull()
    expect(
      parseBackupPayload(
        makePayload({
          appearance: {
            updatedAt: 1,
            theme: 'dark',
            monet: { enabled: true, seedColor: 'red', contrastLevel: 0 },
          },
        }),
      ),
    ).toBeNull()
    expect(
      parseBackupPayload(
        makePayload({
          appearance: {
            updatedAt: 1,
            theme: 'dark',
            monet: { enabled: true, seedColor: '#0d8a96', contrastLevel: 1.2 },
          },
        }),
      ),
    ).toBeNull()
  })
})
