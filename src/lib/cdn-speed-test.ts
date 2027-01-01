import { encodeRelativePath } from '@/lib/upstream'
import type { CdnId, CdnNode } from '@/lib/upstream'

export type CdnTestStatus = 'idle' | 'testing' | 'ok' | 'error'

export interface CdnSpeedResult {
  id: CdnId
  status: CdnTestStatus
  latencyMs: number | null
  speedMBps: number | null
  error: string | null
}

const CONNECT_TIMEOUT_MS = 6000
const SAMPLE_DURATION_MS = 3000
const PROBE_RANGE_BYTES = 512 * 1024

function errorResult(id: CdnId, error: string): CdnSpeedResult {
  return { id, status: 'error', latencyMs: null, speedMBps: null, error }
}

export async function probeCdnNode(
  node: CdnNode,
  probePath: string,
  signal?: AbortSignal,
): Promise<CdnSpeedResult> {
  const url = `${node.url}/${encodeRelativePath(probePath)}`
  const controller = new AbortController()
  let connectTimedOut = false
  let sampleEnded = false

  const onExternalAbort = () => controller.abort()
  if (signal?.aborted) {
    return errorResult(node.id, '无法连接')
  }
  signal?.addEventListener('abort', onExternalAbort, { once: true })

  const connectTimer = setTimeout(() => {
    connectTimedOut = true
    controller.abort()
  }, CONNECT_TIMEOUT_MS)

  const connectStart = performance.now()
  let response: Response
  let latencyMs: number
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: { Range: `bytes=0-${PROBE_RANGE_BYTES - 1}` },
      cache: 'no-store',
      mode: 'cors',
      signal: controller.signal,
    })
    latencyMs = Math.round(performance.now() - connectStart)
  } catch {
    clearTimeout(connectTimer)
    signal?.removeEventListener('abort', onExternalAbort)
    return errorResult(node.id, connectTimedOut ? '连接超时' : '无法连接')
  }

  clearTimeout(connectTimer)

  if (!response.ok) {
    signal?.removeEventListener('abort', onExternalAbort)
    return errorResult(node.id, `HTTP ${response.status}`)
  }

  const downloadStart = performance.now()
  let bytesRead = 0
  const sampleTimer = setTimeout(() => {
    sampleEnded = true
    controller.abort()
  }, SAMPLE_DURATION_MS)

  try {
    if (!response.body) {
      bytesRead = (await response.arrayBuffer()).byteLength
    } else {
      const reader = response.body.getReader()
      try {
        while (bytesRead < PROBE_RANGE_BYTES) {
          const { done, value } = await reader.read()
          if (done) break
          bytesRead += value.byteLength
        }
        if (bytesRead >= PROBE_RANGE_BYTES) {
          await reader.cancel().catch(() => {})
        }
      } finally {
        reader.releaseLock()
      }
    }
  } catch {
    if (!sampleEnded || signal?.aborted) {
      return errorResult(node.id, '无法连接')
    }
  } finally {
    clearTimeout(sampleTimer)
    signal?.removeEventListener('abort', onExternalAbort)
  }

  const downloadSec = Math.max((performance.now() - downloadStart) / 1000, 0.001)
  const speedMBps =
    bytesRead > 0 ? Number(((bytesRead / (1024 * 1024)) / downloadSec).toFixed(4)) : 0

  return {
    id: node.id,
    status: 'ok',
    latencyMs,
    speedMBps,
    error: null,
  }
}

export function pickRecommendedCdn(results: readonly CdnSpeedResult[]): CdnId | null {
  let best: CdnSpeedResult | null = null
  for (const result of results) {
    if (result.status !== 'ok') continue
    if (
      !best ||
      (result.speedMBps ?? 0) > (best.speedMBps ?? 0) ||
      ((result.speedMBps ?? 0) === (best.speedMBps ?? 0) &&
        (result.latencyMs ?? Number.POSITIVE_INFINITY) <
          (best.latencyMs ?? Number.POSITIVE_INFINITY))
    ) {
      best = result
    }
  }
  return best?.id ?? null
}
