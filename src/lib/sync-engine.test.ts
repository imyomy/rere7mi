import { afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import {
  exportLocalSyncPayload, notifyAppearanceChanged, subscribeLocalDataChange, usePreferences,
} from '@/lib/storage'
import { getSyncConfig, SYNC_FLUSH_EVENT, updateSyncConfig } from '@/lib/sync-config'
import { decryptSyncPayload, deriveSyncCredentials, encryptSyncPayload, generateSyncCode } from '@/lib/sync-crypto'
import { bindSyncCode, disconnectSync, enableNewSync, startSyncScheduler, syncNow } from '@/lib/sync-engine'
import type { SyncPayloadV1 } from '@/lib/sync-merge'

const client: { fetch: (...args: Parameters<typeof fetch>) => Promise<Response> } = globalThis
const schedule = mock((_callback: () => void, _delay: number) => 1)

beforeEach(() => {
  const data = new Map<string, string>()
  schedule.mockClear()
  Object.assign(globalThis, {
    window: Object.assign(new EventTarget(), { setTimeout: schedule, clearTimeout() {} }),
    document: new EventTarget(),
    localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
      removeItem: (key: string) => data.delete(key),
    },
  })
})

afterEach(async () => {
  await disconnectSync()
  mock.restore()
  for (const key of ['window', 'document', 'localStorage']) Reflect.deleteProperty(globalThis, key)
})

// 通过真实 hook 取得写入函数，不对 storage 模块做全局替换。
function preferencesActions() {
  let actions!: ReturnType<typeof usePreferences>
  function Probe() {
    actions = usePreferences()
    return null
  }
  renderToString(createElement(Probe))
  return actions
}

const unchanged = () => new Response(null, { status: 304 })

test('304 复用同一同步码的远端快照，仍会合并刚开启的线路，换码不带旧版本', async () => {
  const code = generateSyncCode()
  const { encKey } = await deriveSyncCredentials(code)
  const remote = exportLocalSyncPayload()
  remote.preferredCdn = { updatedAt: 42, value: 'cdn2' }
  const ciphertext = await encryptSyncPayload(remote, encKey)
  const requests = spyOn(client, 'fetch')
    .mockResolvedValueOnce(Response.json({ rev: 7, ciphertext }))
    .mockResolvedValueOnce(unchanged())
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(Response.json({ rev: 1 }))

  await bindSyncCode(code)
  expect(exportLocalSyncPayload().preferredCdn?.value).toBe('auto')
  updateSyncConfig({ scope: { ...getSyncConfig().scope, preferredCdn: true } })
  await syncNow()
  expect(exportLocalSyncPayload().preferredCdn).toEqual(remote.preferredCdn)
  await bindSyncCode(generateSyncCode())
  expect(requests.mock.calls.map(([, init]) => new Headers(init?.headers).get('If-None-Match')))
    .toEqual([null, '"7"', null, null])
})

test('关闭的线路和外观不会安排同步，偏好与线路分别通知，开启后立即生效', async () => {
  const requests = spyOn(client, 'fetch').mockResolvedValueOnce(Response.json({ rev: 1 }))
    .mockResolvedValueOnce(unchanged())
  await enableNewSync()
  startSyncScheduler()
  await syncNow()
  const { updatePreferences, resetPreferences } = preferencesActions()
  const events: string[] = []
  const unsubscribe = subscribeLocalDataChange((kind) => events.push(kind))
  try {
    updatePreferences({ preferredCdn: 'cdn' })
    notifyAppearanceChanged()
    window.dispatchEvent(new Event(SYNC_FLUSH_EVENT))
    expect(schedule).not.toHaveBeenCalled()
    expect(requests).toHaveBeenCalledTimes(2)
    updatePreferences({ playbackRate: 2 })
    expect(schedule).toHaveBeenCalledTimes(1)
    resetPreferences()
    expect(events).toEqual(['preferredCdn', 'appearance', 'preferences', 'preferences', 'preferredCdn'])
    expect(schedule).toHaveBeenCalledTimes(2)
    updateSyncConfig({ scope: { ...getSyncConfig().scope, preferredCdn: true } })
    updatePreferences({ preferredCdn: 'cdn2' })
    expect(schedule).toHaveBeenCalledTimes(3)
  } finally {
    unsubscribe()
  }
})

test('PUT 期间的本地修改在当前周期结束后自动上传，304 后使用新版本号', async () => {
  const { updatePreferences } = preferencesActions()
  let followUp!: () => void
  const uploaded = new Promise<void>((resolve) => { followUp = resolve })
  const requests = spyOn(client, 'fetch')
    .mockResolvedValueOnce(Response.json({ rev: 1 }))
    .mockResolvedValueOnce(unchanged())
    .mockImplementationOnce(async () => {
      updatePreferences({ playbackRate: 2 })
      return Response.json({ rev: 2 })
    })
    .mockResolvedValueOnce(unchanged())
    .mockImplementationOnce(async () => {
      followUp()
      return Response.json({ rev: 3 })
    })
  const { syncCode } = await enableNewSync()
  updatePreferences({ playbackRate: 1.5 })
  startSyncScheduler()
  await uploaded
  await syncNow()
  expect(requests).toHaveBeenCalledTimes(5)
  expect(new Headers(requests.mock.calls[3][1]?.headers).get('If-None-Match')).toBe('"2"')
  const { baseRev, ciphertext } = JSON.parse(String(requests.mock.calls[4][1]?.body))
  const { encKey } = await deriveSyncCredentials(syncCode)
  const payload = await decryptSyncPayload<SyncPayloadV1>(ciphertext, encKey)
  expect(baseRev).toBe(2)
  expect(payload.preferences?.data.playbackRate).toBe(2)
  expect(getSyncConfig().lastRev).toBe(3)
})
