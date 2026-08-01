import { MANIFEST_URL, type Manifest } from '../types';

/** Fetches the record manifest from the same-origin proxy endpoint. */
export async function fetchManifest(signal?: AbortSignal): Promise<Manifest> {
  const res = await fetch(MANIFEST_URL, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) {
    throw new Error(`清单加载失败（HTTP ${res.status}）`);
  }
  return (await res.json()) as Manifest;
}

/**
 * URL-encodes each path segment of a relative path while keeping '/'
 * as the path separator (Chinese/full-width chars must be encoded per segment).
 */
export function encodePath(path: string): string {
  return path.split('/').map((segment) => encodeURIComponent(segment)).join('/');
}

export function videoUrl(host: string, relativePath: string): string {
  return `${host}/${encodePath(relativePath)}`;
}

export function danmakuUrl(host: string, relativePath: string): string {
  const withoutExt = relativePath.replace(/\.flv$/i, '');
  return `${host}/${encodePath(withoutExt)}.xml`;
}

/** Resolves with the first 2xx response across CDN hosts (cdn -> cdn3 -> cdn2). */
export async function fetchWithFallback(
  urls: string[],
  signal?: AbortSignal,
): Promise<Response> {
  let lastError: unknown = null;
  for (const url of urls) {
    try {
      const res = await fetch(url, { signal });
      if (res.ok) return res;
      lastError = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('所有 CDN 均不可用');
}
