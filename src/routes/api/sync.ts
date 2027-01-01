import { createFileRoute } from '@tanstack/react-router'
import { createD1SyncStore, handleSyncRequest } from '@/server/sync'
import type { D1LikeDatabase } from '@/server/sync'

const DEFAULT_SYNC_API_ORIGIN = 'https://rere7mi.hiyomy.workers.dev'
const FORWARDED_REQUEST_HEADERS = [
  'x-sync-id',
  'authorization',
  'if-none-match',
  'content-type',
] as const
const FORWARDED_RESPONSE_HEADERS = [
  'content-type',
  'etag',
  'cache-control',
  'retry-after',
] as const

async function resolveSyncDb(): Promise<D1LikeDatabase | null> {
  try {
    const modId = 'cloudflare:workers'
    const cf = (await import(/* @vite-ignore */ modId)) as {
      env?: { SYNC_DB?: D1LikeDatabase }
    }
    return cf.env?.SYNC_DB ?? null
  } catch {
    return null
  }
}

async function proxySyncRequest(request: Request): Promise<Response> {
  const origin =
    (typeof process !== 'undefined' ? process.env?.SYNC_API_ORIGIN : undefined) ||
    DEFAULT_SYNC_API_ORIGIN
  const requestUrl = new URL(request.url)
  const targetUrl = new URL('/api/sync', origin)
  targetUrl.search = requestUrl.search

  if (targetUrl.host === requestUrl.host) {
    return new Response(JSON.stringify({ error: 'sync_db_unavailable' }), {
      status: 503,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    })
  }

  const headers = new Headers()
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name)
    if (value !== null) headers.set(name, value)
  }

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD' && request.body !== null
  const upstream = await fetch(targetUrl, {
    method: request.method,
    headers,
    body: hasBody ? await request.arrayBuffer() : undefined,
  })

  const responseHeaders = new Headers()
  for (const name of FORWARDED_RESPONSE_HEADERS) {
    const value = upstream.headers.get(name)
    if (value !== null) responseHeaders.set(name, value)
  }
  if (!responseHeaders.has('cache-control')) {
    responseHeaders.set('cache-control', 'no-store')
  }

  return new Response(upstream.status === 304 ? null : upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  })
}

async function handleApiSync(request: Request): Promise<Response> {
  const db = await resolveSyncDb()
  if (db) {
    return handleSyncRequest(request, createD1SyncStore(db))
  }
  return proxySyncRequest(request)
}

export const Route = createFileRoute('/api/sync')({
  server: {
    handlers: {
      GET: ({ request }) => handleApiSync(request),
      PUT: ({ request }) => handleApiSync(request),
      DELETE: ({ request }) => handleApiSync(request),
    },
  },
})
