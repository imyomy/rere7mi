const CROCKFORD_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const SYNC_CODE_PREFIX = 'R7M-'
const SYNC_CODE_PREFIX_RAW = 'R7M'
const SYNC_CODE_LENGTH = 26
const SYNC_CODE_PATTERN = /^[0123456789ABCDEFGHJKMNPQRSTVWXYZ]{26}$/
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/

const SYNC_ID_DOMAIN = 'rere7mi:sync-id:v1:'
const SYNC_AUTH_DOMAIN = 'rere7mi:sync-auth:v1:'
const SYNC_ENC_DOMAIN = 'rere7mi:sync-enc:v1:'

const ENVELOPE_VERSION = 'v1'
const IV_BYTE_LENGTH = 12
const BASE64_CHUNK_SIZE = 0x8000

const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()

export interface SyncCredentials {
  syncId: string
  authToken: string
  encKey: CryptoKey
}

function encodeCrockford(bytes: Uint8Array): string {
  let bits = 0
  let value = 0
  let output = ''

  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      bits -= 5
      output += CROCKFORD_ALPHABET[(value >>> bits) & 31]
      value &= (1 << bits) - 1
    }
  }

  if (bits > 0) {
    output += CROCKFORD_ALPHABET[(value << (5 - bits)) & 31]
  }

  return output
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = ''
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0')
  }
  return hex
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += BASE64_CHUNK_SIZE) {
    binary += String.fromCharCode(...bytes.subarray(i, i + BASE64_CHUNK_SIZE))
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  if (!BASE64URL_PATTERN.test(input) || input.length % 4 === 1) {
    throw new Error('无效的 Base64URL 数据')
  }
  const padding = (4 - (input.length % 4)) % 4
  const base64 = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padding)
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

async function sha256(domain: string, canonical: string): Promise<Uint8Array<ArrayBuffer>> {
  const input = textEncoder.encode(`${domain}${canonical}`)
  const digest = await crypto.subtle.digest('SHA-256', input)
  return new Uint8Array(digest)
}

async function transformGzip(
  data: Uint8Array<ArrayBuffer>,
  transform: CompressionStream | DecompressionStream,
): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([data]).stream().pipeThrough(transform)
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** 将无前缀 26 位规范同步码格式化为 `R7M-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XX`。 */
export function formatSyncCode(canonical: string): string {
  const normalized = normalizeSyncCode(canonical)
  if (!normalized) {
    throw new Error('无效的同步码')
  }
  return `${SYNC_CODE_PREFIX}${normalized.match(/.{1,4}/g)!.join('-')}`
}

/** 生成 16 字节随机熵编码的格式化同步码。 */
export function generateSyncCode(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return formatSyncCode(encodeCrockford(bytes))
}

/** 规范化同步码为无前缀 26 位大写 Crockford 字符串；无效时返回 null。 */
export function normalizeSyncCode(input: string): string | null {
  let cleaned = input.toUpperCase().replace(/[\s-]+/g, '')
  if (
    cleaned.length === SYNC_CODE_LENGTH + SYNC_CODE_PREFIX_RAW.length &&
    cleaned.startsWith(SYNC_CODE_PREFIX_RAW)
  ) {
    cleaned = cleaned.slice(SYNC_CODE_PREFIX_RAW.length)
  }
  const normalized = cleaned.replace(/[IL]/g, '1').replace(/O/g, '0')
  return SYNC_CODE_PATTERN.test(normalized) ? normalized : null
}

/** 判断输入是否为合法同步码。 */
export function isValidSyncCode(input: string): boolean {
  return normalizeSyncCode(input) !== null
}

/** 从同步码派生 syncId（32 位小写 hex）、authToken（64 位小写 hex）与 AES-GCM 256 密钥。 */
export async function deriveSyncCredentials(syncCode: string): Promise<SyncCredentials> {
  const canonical = normalizeSyncCode(syncCode)
  if (!canonical) {
    throw new Error('无效的同步码')
  }

  const [idHash, authHash, encHash] = await Promise.all([
    sha256(SYNC_ID_DOMAIN, canonical),
    sha256(SYNC_AUTH_DOMAIN, canonical),
    sha256(SYNC_ENC_DOMAIN, canonical),
  ])

  const encKey = await crypto.subtle.importKey(
    'raw',
    encHash,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )

  return {
    syncId: bytesToHex(idHash).slice(0, 32),
    authToken: bytesToHex(authHash),
    encKey,
  }
}

/** 将 JSON 负载加密为 `v1.<0|1>.<base64url(iv)>.<base64url(ct)>`，仅在 gzip 更小时压缩。 */
export async function encryptSyncPayload<T>(payload: T, encKey: CryptoKey): Promise<string> {
  const rawBytes = textEncoder.encode(JSON.stringify(payload))
  let plaintext = rawBytes
  let compressedFlag = 0

  if (typeof CompressionStream === 'function') {
    const gzipped = await transformGzip(rawBytes, new CompressionStream('gzip'))
    if (gzipped.byteLength < rawBytes.byteLength) {
      plaintext = gzipped
      compressedFlag = 1
    }
  }

  const iv = new Uint8Array(IV_BYTE_LENGTH)
  crypto.getRandomValues(iv)

  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, encKey, plaintext),
  )

  return `${ENVELOPE_VERSION}.${compressedFlag}.${bytesToBase64Url(iv)}.${bytesToBase64Url(ciphertext)}`
}

/** 校验信封格式与版本后解密并反序列化 JSON 负载。 */
export async function decryptSyncPayload<T>(ciphertext: string, encKey: CryptoKey): Promise<T> {
  const parts = ciphertext.split('.')
  if (parts.length !== 4) {
    throw new Error('无效的密文格式')
  }

  const [version, flag, ivEncoded, ctEncoded] = parts
  if (version !== ENVELOPE_VERSION) {
    throw new Error(`不支持的密文版本: ${version}`)
  }
  if (flag !== '0' && flag !== '1') {
    throw new Error(`无效的压缩标记: ${flag}`)
  }

  const iv = base64UrlToBytes(ivEncoded)
  if (iv.byteLength !== IV_BYTE_LENGTH) {
    throw new Error(`无效的 IV 长度: ${iv.byteLength}`)
  }
  const encryptedBytes = base64UrlToBytes(ctEncoded)

  let plaintext: Uint8Array<ArrayBuffer>
  try {
    plaintext = new Uint8Array(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, encKey, encryptedBytes),
    )
  } catch (err) {
    throw new Error('解密失败：密钥不匹配或密文已损坏', { cause: err })
  }

  if (flag === '1') {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('当前环境不支持 gzip 解压')
    }
    plaintext = await transformGzip(plaintext, new DecompressionStream('gzip'))
  }

  return JSON.parse(textDecoder.decode(plaintext)) as T
}
