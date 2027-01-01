import { parseBililiveXml, type ParsedDanmakuData } from './danmaku-parser'

export type DanmakuWorkerRequest = { type: 'load'; requestId: number; urls: string[] } | { type: 'abort' }

export type DanmakuWorkerResponse =
  | { type: 'loaded'; requestId: number; url: string; data: ParsedDanmakuData }
  | { type: 'error'; requestId: number; message: string }

// DOM lib 没有 DedicatedWorkerGlobalScope，只声明用到的部分。
const ctx = self as unknown as { postMessage(message: DanmakuWorkerResponse): void }
let controller: AbortController | null = null

self.addEventListener('message', (event: MessageEvent<DanmakuWorkerRequest>) => {
  controller?.abort()
  if (event.data.type === 'abort') {
    controller = null
    return
  }
  controller = new AbortController()
  void load(event.data.requestId, event.data.urls, controller)
})

/** 按顺序尝试每个地址，第一个成功的解析完成后即结束。 */
async function load(requestId: number, urls: string[], controller: AbortController) {
  let message = '没有可用的弹幕地址'
  for (const url of urls) {
    try {
      const res = await fetch(url, { signal: controller.signal })
      if (!res.ok) {
        message = `HTTP ${res.status}`
        continue
      }
      const xml = await res.text()
      if (controller.signal.aborted) return
      ctx.postMessage({ type: 'loaded', requestId, url, data: parseBililiveXml(xml) } satisfies DanmakuWorkerResponse)
      return
    } catch (error) {
      if (controller.signal.aborted) return
      message = error instanceof Error ? error.message : String(error)
    }
  }
  if (controller.signal.aborted) return
  ctx.postMessage({ type: 'error', requestId, message } satisfies DanmakuWorkerResponse)
}
