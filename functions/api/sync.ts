/**
 * Cloudflare Pages Function: cross-device sync backend (BYO credentials).
 *
 * The browser cannot call api.cloudflare.com directly (no CORS support), so
 * this function proxies KV reads/writes using credentials the user brings:
 * their own Account ID / KV Namespace ID / API Token. Credentials ride only
 * in the request body, are never stored, and are forwarded upstream via the
 * Authorization header. The main site itself needs no KV binding.
 *
 * Protocol (POST /api/sync):
 *   read  : { accountId, namespaceId, token, code }
 *   write : { accountId, namespaceId, token, code, payload }
 * Data is stored under the KV key `sync:<code>` as
 * JSON.stringify({ payload, savedAt }).
 *
 * Security note: the sync code and the user's API token are the only
 * credentials. The token should be scoped to a single KV namespace
 * (Workers KV Storage -> Edit); the sync code is used as the KV key.
 */
interface Env {
  // No bindings are required for this function to work.
}

const KV_API = 'https://api.cloudflare.com/client/v4';
// No look-alike chars (0/O, 1/I/L) — must match src/utils/sync.ts.
const CODE_RE = /^[A-HJ-NP-Z2-9]{8}$/;
// Cloudflare KV error codes for "key not found" (vs. a missing namespace).
// 9109 is the legacy code; the current API returns 10009 (`get: 'key not found'`).
const KV_KEY_NOT_FOUND_CODES = new Set([9109, 10009]);

function json(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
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

function kvUrl(
  accountId: string,
  namespaceId: string,
  key: string,
): string {
  const base = `${KV_API}/accounts/${encodeURIComponent(accountId)}/storage/kv/namespaces/${encodeURIComponent(namespaceId)}/values/`;
  return base + encodeURIComponent(key);
}

async function kvGet(
  accountId: string,
  namespaceId: string,
  token: string,
  key: string,
): Promise<Response> {
  return fetch(kvUrl(accountId, namespaceId, key), {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15000),
  });
}

async function kvPut(
  accountId: string,
  namespaceId: string,
  token: string,
  key: string,
  value: string,
): Promise<Response> {
  return fetch(kvUrl(accountId, namespaceId, key), {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'text/plain;charset=UTF-8',
    },
    body: value,
    signal: AbortSignal.timeout(15000),
  });
}

/** Map an upstream Cloudflare API failure to a client-facing response. */
async function upstreamError(
  response: Response,
  keyNotFoundAsNull: boolean,
): Promise<Response> {
  if (response.status === 401) return json({ error: 'invalid token' }, 401);
  if (response.status === 403) return json({ error: 'permission denied' }, 403);
  if (response.status === 404) {
    // A missing KV key (9109/10009) is a normal "never synced" state; any
    // other 404 means the namespace itself is wrong or inaccessible.
    if (keyNotFoundAsNull) {
      const body = (await response.json().catch(() => null)) as {
        errors?: { code?: number }[];
      } | null;
      const isKeyMissing = body?.errors?.some(
        (e) => e.code !== undefined && KV_KEY_NOT_FOUND_CODES.has(e.code),
      );
      return isKeyMissing
        ? json({ ok: true, data: null }, 200)
        : json({ error: 'namespace not found' }, 404);
    }
    return json({ error: 'namespace not found' }, 404);
  }
  if (response.status === 429) return json({ error: 'rate limited' }, 429);
  return json({ error: 'upstream error' }, 502);
}

export const onRequest: PagesFunction<Env> = async ({ request }) => {
  if (request.method !== 'POST') {
    return json({ error: 'method not allowed' }, 405);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid body' }, 400);
  }
  const { accountId, namespaceId, token, code: rawCode, payload } = (body ?? {}) as Record<
    string,
    unknown
  >;

  const account = typeof accountId === 'string' ? accountId.trim() : '';
  const namespace = typeof namespaceId === 'string' ? namespaceId.trim() : '';
  const apiToken = typeof token === 'string' ? token.trim() : '';
  const code = normalizeCode(typeof rawCode === 'string' ? rawCode : '');
  if (!account) return json({ error: 'missing accountId' }, 400);
  if (!namespace) return json({ error: 'missing namespaceId' }, 400);
  if (!apiToken) return json({ error: 'missing token' }, 400);
  if (!CODE_RE.test(code)) return json({ error: 'invalid code' }, 400);

  const key = `sync:${code}`;

  // Read path (no payload).
  if (payload === undefined) {
    const upstream = await kvGet(account, namespace, apiToken, key);
    if (upstream.ok) {
      try {
        const data = JSON.parse(await upstream.text()) as unknown;
        return json({ ok: true, data }, 200);
      } catch {
        return json({ error: 'corrupt stored data' }, 502);
      }
    }
    return upstreamError(upstream, true);
  }

  // Write path.
  if (!isValidPayload(payload)) return json({ error: 'invalid payload' }, 400);
  const savedAt = Date.now();
  const upstream = await kvPut(
    account,
    namespace,
    apiToken,
    key,
    JSON.stringify({ payload, savedAt }),
  );
  if (upstream.ok) return json({ ok: true, savedAt }, 200);
  return upstreamError(upstream, false);
};
