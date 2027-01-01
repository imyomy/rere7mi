import { describe, expect, test } from 'bun:test'
import {
  decryptSyncPayload,
  deriveSyncCredentials,
  encryptSyncPayload,
  formatSyncCode,
  generateSyncCode,
  isValidSyncCode,
  normalizeSyncCode,
} from '@/lib/sync-crypto'

async function expectedSha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

describe('sync code helpers', () => {
  test('generateSyncCode emits valid R7M-prefixed Crockford code grouped 4x6+2', () => {
    const code1 = generateSyncCode()
    const code2 = generateSyncCode()

    expect(code1).toMatch(
      /^R7M-(?:[0-9A-HJKMNP-TV-Z]{4}-){6}[0-9A-HJKMNP-TV-Z]{2}$/,
    )
    expect(code2).toMatch(
      /^R7M-(?:[0-9A-HJKMNP-TV-Z]{4}-){6}[0-9A-HJKMNP-TV-Z]{2}$/,
    )
    expect(code1).not.toBe(code2)
    expect(isValidSyncCode(code1)).toBe(true)
  })

  test('normalizeSyncCode tolerates case, whitespace, hyphens, I/L->1, O->0, and optional prefix', () => {
    const canonical = '0123456789ABCDEFGHJKMNPQRS'
    const formatted = formatSyncCode(canonical)
    expect(formatted).toBe('R7M-0123-4567-89AB-CDEF-GHJK-MNPQ-RS')

    expect(normalizeSyncCode(formatted)).toBe(canonical)
    expect(normalizeSyncCode('  r7m  oi23-4567 89ab-cdef-ghjk-mnpq-rs  ')).toBe(canonical)
    expect(normalizeSyncCode('ol23456789abcdefghjkmnpqrs')).toBe(canonical)
    expect(normalizeSyncCode('R7M' + canonical)).toBe(canonical)

    // 26 位无前缀但恰好以 R7M 开头时不应误删前缀
    const startsWithR7M = 'R7M0123456789ABCDEFGHJKMNP'
    expect(normalizeSyncCode(startsWithR7M)).toBe(startsWithR7M)
  })

  test('normalizeSyncCode, isValidSyncCode, and formatSyncCode reject invalid inputs', () => {
    expect(normalizeSyncCode('')).toBeNull()
    expect(normalizeSyncCode('R7M-0123')).toBeNull()
    expect(normalizeSyncCode('0123456789ABCDEFGHJKMNPQRU')).toBeNull() // U 非 Crockford
    expect(normalizeSyncCode('R7M-0123456789ABCDEFGHJKMNPQR')).toBeNull() // 25 位
    expect(normalizeSyncCode('0123456789ABCDEFGHJKMNPQRST')).toBeNull() // 27 位
    expect(normalizeSyncCode('R7X-0123456789ABCDEFGHJKMNPQRS')).toBeNull()
    expect(normalizeSyncCode('0123456789ABCDEFGHJKMNPQ!S')).toBeNull()
    expect(isValidSyncCode('invalid')).toBe(false)
    expect(() => formatSyncCode('invalid')).toThrow('无效的同步码')
  })
})

describe('deriveSyncCredentials', () => {
  test('is deterministic across formatting variants and matches domain-separated SHA-256', async () => {
    const canonical = '0123456789ABCDEFGHJKMNPQRS'
    const a = await deriveSyncCredentials(formatSyncCode(canonical))
    const b = await deriveSyncCredentials('  r7m oL23 4567-89ab-cdef-ghjk-mnpq-rs ')

    expect(a.syncId).toBe(b.syncId)
    expect(a.authToken).toBe(b.authToken)
    expect(a.syncId).toBe((await expectedSha256Hex(`rere7mi:sync-id:v1:${canonical}`)).slice(0, 32))
    expect(a.authToken).toBe(await expectedSha256Hex(`rere7mi:sync-auth:v1:${canonical}`))
    expect(a.syncId).toMatch(/^[0-9a-f]{32}$/)
    expect(a.authToken).toMatch(/^[0-9a-f]{64}$/)
    expect(a.encKey.type).toBe('secret')
    expect(a.encKey.algorithm).toMatchObject({ name: 'AES-GCM', length: 256 })
    expect(a.encKey.extractable).toBe(false)
    expect(
      await decryptSyncPayload<{ v: number }>(
        await encryptSyncPayload({ v: 1 }, a.encKey),
        b.encKey,
      ),
    ).toEqual({ v: 1 })

    // 另一同步码派生结果应完全不同
    const other = await deriveSyncCredentials('ZZZZZZZZZZZZZZZZZZZZZZZZZZ')
    expect(other.syncId).not.toBe(a.syncId)
    expect(other.authToken).not.toBe(a.authToken)

    // 无效同步码应抛错
    await expect(deriveSyncCredentials('bad')).rejects.toThrow('无效的同步码')
  })
})

describe('encryptSyncPayload / decryptSyncPayload', () => {
  test('small payload skips gzip (flag 0), round-trips, and uses random IVs', async () => {
    const { encKey } = await deriveSyncCredentials(generateSyncCode())
    const payload = { ok: true, n: 42, title: '七海' }

    const ct1 = await encryptSyncPayload(payload, encKey)
    const ct2 = await encryptSyncPayload(payload, encKey)

    expect(ct1).not.toBe(ct2)
    expect(ct1.startsWith('v1.0.')).toBe(true)
    expect(ct1.split('.')).toHaveLength(4)

    expect(await decryptSyncPayload<typeof payload>(ct1, encKey)).toEqual(payload)
    expect(await decryptSyncPayload<typeof payload>(ct2, encKey)).toEqual(payload)
  })

  test('large compressible payload uses gzip (flag 1) and round-trips', async () => {
    const { encKey } = await deriveSyncCredentials(generateSyncCode())
    const payload = {
      favorites: Array.from({ length: 200 }, (_, i) => ({
        id: `session-${i}`,
        title: '七海Nana7mi 歌回直播录像测试标题',
        updatedAt: 1700000000000 + i,
      })),
    }

    const ct = await encryptSyncPayload(payload, encKey)
    expect(ct.startsWith('v1.1.')).toBe(true)
    expect(await decryptSyncPayload<typeof payload>(ct, encKey)).toEqual(payload)
  })

  test('falls back to uncompressed (flag 0) when CompressionStream is unavailable', async () => {
    const { encKey } = await deriveSyncCredentials(generateSyncCode())
    const payload = { text: 'a'.repeat(4000) }
    const original = globalThis.CompressionStream

    try {
      Object.defineProperty(globalThis, 'CompressionStream', {
        value: undefined,
        configurable: true,
        writable: true,
      })
      const ct = await encryptSyncPayload(payload, encKey)
      expect(ct.startsWith('v1.0.')).toBe(true)
      expect(await decryptSyncPayload<typeof payload>(ct, encKey)).toEqual(payload)
    } finally {
      Object.defineProperty(globalThis, 'CompressionStream', {
        value: original,
        configurable: true,
        writable: true,
      })
    }
  })

  test('decryptSyncPayload fails on wrong key and malformed ciphertext', async () => {
    const credsA = await deriveSyncCredentials(generateSyncCode())
    const credsB = await deriveSyncCredentials(generateSyncCode())
    const ct = await encryptSyncPayload({ secret: 'nana7mi' }, credsA.encKey)
    const parts = ct.split('.')

    await expect(decryptSyncPayload(ct, credsB.encKey)).rejects.toThrow('解密失败')

    // 篡改密文首字符，避免落在 Base64URL 末位未使用的填充位上
    const first = parts[3][0]
    const tampered = `${parts[0]}.${parts[1]}.${parts[2]}.${first === 'A' ? 'B' : 'A'}${parts[3].slice(1)}`
    await expect(decryptSyncPayload(tampered, credsA.encKey)).rejects.toThrow('解密失败')

    // 格式、版本、压缩标记与 IV 校验
    await expect(decryptSyncPayload('only.three.parts', credsA.encKey)).rejects.toThrow('无效的密文格式')
    await expect(decryptSyncPayload(`v2.0.${parts[2]}.${parts[3]}`, credsA.encKey)).rejects.toThrow(
      '不支持的密文版本: v2',
    )
    await expect(decryptSyncPayload(`v1.2.${parts[2]}.${parts[3]}`, credsA.encKey)).rejects.toThrow(
      '无效的压缩标记: 2',
    )
    await expect(decryptSyncPayload(`v1.0.AAAA.${parts[3]}`, credsA.encKey)).rejects.toThrow(
      '无效的 IV 长度',
    )
    await expect(decryptSyncPayload(`v1.0.!!!.${parts[3]}`, credsA.encKey)).rejects.toThrow(
      '无效的 Base64URL 数据',
    )
  })
})
