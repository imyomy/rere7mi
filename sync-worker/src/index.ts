/**
 * Cloudflare Worker: cross-device sync backend (BYO endpoint).
 *
 * Drop-in deployment companion for functions/api/sync.ts. The app's sync
 * settings accept any origin; requests are sent to `<origin>/api/sync`, so
 * this Worker only serves that path.
 *
 * Deploy to your own Cloudflare account:
 *   1. Create a KV namespace in the dashboard.
 *   2. Copy wrangler.toml.example to wrangler.toml and paste your KV id.
 *   3. Run `wrangler deploy` from this directory.
 *
 * Security note: the sync code is the only credential and grants read/write
 * access to that code's data. It is never stored server-side, so the server
 * only needs the KV key `sync:<code>`.
 */
interface Env {
  SYNC_KV?: KVNamespace;
}

// No look-alike chars (0/O, 1/I/L) — must match src/utils/sync.ts.
const CODE_RE = /^[A-HJ-NP-Z2-9]{8}$/;

function corsHeaders(): Headers {
  return new Headers({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  });
}

function json(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...corsHeaders(),
    },
  });
}

function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function isValidPayload(payload: unknown): boolean {
  if (typeof payload !== 'object' || payload === null) return false;
  const p = payload as Record<string, unknown>;
  return (
    p.v === 1 &&
    typeof p.history === 'object' &&
    p.history !== null &&
    typeof p.settings === 'object' &&
    p.settings !== null &&
    typeof p.historyChangedAt === 'number' &&
    typeof p.settingsChangedAt === 'number'
  );
}

async function handleSync(request: Request, kv: KVNamespace | undefined): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  if (!kv) {
    return json({ error: 'sync not configured on this deployment' }, 501);
  }

  const url = new URL(request.url);

  if (request.method === 'GET') {
    const code = normalizeCode(url.searchParams.get('code') ?? '');
    if (!CODE_RE.test(code)) return json({ error: 'invalid code' }, 400);

    const raw = await kv.get(`sync:${code}`);
    if (raw === null) return json({ error: 'not found' }, 404);
    try {
      return json(JSON.parse(raw), 200);
    } catch {
      return json({ error: 'corrupt stored data' }, 500);
    }
  }

  if (request.method === 'PUT') {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'invalid body' }, 400);
    }
    const { code: rawCode, payload } = (body ?? {}) as Record<string, unknown>;
    const code = normalizeCode(typeof rawCode === 'string' ? rawCode : '');
    if (!CODE_RE.test(code)) return json({ error: 'invalid code' }, 400);
    if (!isValidPayload(payload)) return json({ error: 'invalid payload' }, 400);

    const savedAt = Date.now();
    await kv.put(`sync:${code}`, JSON.stringify({ payload, savedAt }));
    return json({ savedAt }, 200);
  }

  return json({ error: 'method not allowed' }, 405);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== '/api/sync') {
      return json({ error: 'not found' }, 404);
    }
    return handleSync(request, env.SYNC_KV);
  },
} satisfies ExportedHandler<Env>;
