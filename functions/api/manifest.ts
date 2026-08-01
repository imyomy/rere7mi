/**
 * Cloudflare Pages Function that proxies the record manifest.
 *
 * storage.nana7mi.live does not send CORS headers, so a browser hosted on
 * *.pages.dev cannot read it directly. Proxying on the same origin keeps the
 * app fully static + edge-cached (5 min) with no CORS issues.
 */
const UPSTREAM_URL = 'https://storage.nana7mi.live/manifest';
const CACHE_KEY_URL = 'https://nana7mi-records.internal/manifest';
const CACHE_TTL = 300;

export const onRequest: PagesFunction = async (context) => {
  const cache = caches.default;
  const cacheKey = new Request(CACHE_KEY_URL);

  const cached = await cache.match(cacheKey);
  if (cached) return cached;

  const upstream = await fetch(UPSTREAM_URL, {
    headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
  });

  if (!upstream.ok) {
    return new Response(
      JSON.stringify({ error: `manifest upstream error: ${upstream.status}` }),
      {
        status: 502,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      },
    );
  }

  const response = new Response(upstream.body, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': `public, s-maxage=${CACHE_TTL}, max-age=60`,
    },
  });

  context.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
};
