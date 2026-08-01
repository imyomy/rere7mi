import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import stylex from '@stylexjs/unplugin';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = __dirname;

function listSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listSourceFiles(full, out);
    else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

/**
 * Pre-transform every app module before the dev server accepts requests.
 * StyleX injects <link href="/virtual:stylex.css"> which races with module
 * transforms on a cold start: a partial rule collection omits the
 * defineConsts definitions (breakpoints.stylex.ts etc.), leaving
 * `var(--xefjyuv)` unresolved inside @media preludes. lightningcss rejects
 * that with "Invalid empty selector", so the first page load after a dev
 * restart breaks. Warming the whole graph first makes the collection
 * complete.
 */
function stylexDevWarmup(): Plugin {
  return {
    name: 'stylex-dev-warmup',
    async configureServer(server) {
      const files = listSourceFiles(path.join(ROOT, 'src'));
      // allSettled: a single broken file must not block server startup; it
      // will surface its error when requested, as before.
      const results = await Promise.allSettled(
        files.map((file) => server.transformRequest(`/${path.relative(ROOT, file)}`)),
      );
      for (const result of results) {
        if (result.status === 'rejected') {
          server.config.logger.warn(`[stylex-dev-warmup] ${result.reason?.message ?? result.reason}`);
        }
      }
    },
  };
}

/**
 * Dev-only in-memory backend for /api/sync so `pnpm dev` can demo cross-tab
 * sync without wrangler. Same URL/shape as functions/api/sync.ts; data
 * resets when the dev server restarts. Two browser tabs share this store.
 */
function syncDevMock(): Plugin {
  return {
    name: 'sync-dev-mock',
    configureServer(server) {
      const store = new Map<string, { payload: unknown; savedAt: number }>();
      const cors = (res: { setHeader: (k: string, v: string) => void }) => {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      };
      const sendJson = (
        res: Parameters<typeof cors>[0] & { statusCode: number; end: (body?: string) => void },
        status: number,
        body: unknown,
      ) => {
        cors(res);
        res.statusCode = status;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(body));
      };

      server.middlewares.use('/api/sync', (req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        if (req.method === 'OPTIONS') {
          cors(res);
          res.statusCode = 204;
          res.end();
          return;
        }
        if (req.method === 'GET') {
          const code = (url.searchParams.get('code') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
          const entry = store.get(code);
          if (!entry) return sendJson(res, 404, { error: 'not found' });
          return sendJson(res, 200, entry);
        }
        if (req.method === 'PUT') {
          let body = '';
          req.on('data', (chunk: Buffer) => {
            body += chunk.toString();
          });
          req.on('end', () => {
            try {
              const parsed = JSON.parse(body) as { code?: unknown; payload?: unknown };
              const code = String(parsed.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
              if (!code || typeof parsed.payload !== 'object' || parsed.payload === null) {
                return sendJson(res, 400, { error: 'invalid payload' });
              }
              const savedAt = Date.now();
              store.set(code, { payload: parsed.payload, savedAt });
              return sendJson(res, 200, { savedAt });
            } catch {
              return sendJson(res, 400, { error: 'invalid body' });
            }
          });
          return;
        }
        sendJson(res, 405, { error: 'method not allowed' });
      });
    },
  };
}

// StyleX plugin must come before @vitejs/plugin-react to preserve Fast Refresh.
export default defineConfig({
  plugins: [stylex.vite({ useCSSLayers: true }), react(), stylexDevWarmup(), syncDevMock()],
  server: {
    proxy: {
      // Dev-only: mirrors the Cloudflare Pages Function at /api/manifest.
      // storage.nana7mi.live does not send CORS headers, so production uses
      // functions/api/manifest.ts to proxy the manifest on the same origin.
      '/api/manifest': {
        target: 'https://storage.nana7mi.live',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/manifest/, '/manifest'),
      },
    },
  },
});
