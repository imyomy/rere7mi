import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import stylex from '@stylexjs/unplugin';
import { defineConfig, type Plugin } from 'vite';

const SOURCE_DIR = path.resolve(__dirname, 'src');
const MANIFEST_PROXY = {
  target: 'https://storage.nana7mi.live',
  changeOrigin: true,
  rewrite: (requestPath: string) => requestPath.replace(/^\/api\/manifest/, '/manifest'),
};

function listSourceFiles(dir: string, files: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const filePath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      listSourceFiles(filePath, files);
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
      files.push(filePath);
    }
  }
  return files;
}

/**
 * StyleX needs the complete module graph before its virtual stylesheet is
 * requested. Pre-transforming source files avoids a cold-start race that can
 * leave unresolved media-query variables in the generated CSS.
 */
function stylexDevWarmup(): Plugin {
  return {
    name: 'stylex-dev-warmup',
    apply: 'serve',
    async configureServer(server) {
      const requests = listSourceFiles(SOURCE_DIR).map((filePath) =>
        server.transformRequest(`/${path.relative(server.config.root, filePath)}`),
      );

      const results = await Promise.allSettled(requests);
      for (const result of results) {
        if (result.status === 'rejected') {
          server.config.logger.warn(
            `[stylex-dev-warmup] ${result.reason?.message ?? result.reason}`,
          );
        }
      }
    },
  };
}

type SyncEntry = { payload: object; savedAt: number };
type SyncRequest = { code?: unknown; payload?: unknown };

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

function readRequestBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk: Buffer | string) => {
      body += chunk.toString();
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

/** Dev-only in-memory implementation of the Pages Function sync protocol. */
function syncDevMock(): Plugin {
  return {
    name: 'sync-dev-mock',
    apply: 'serve',
    configureServer(server) {
      const store = new Map<string, SyncEntry>();

      server.middlewares.use('/api/sync', async (req, res) => {
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'method not allowed' });
          return;
        }

        try {
          const parsed = JSON.parse(await readRequestBody(req)) as SyncRequest;
          const code = String(parsed.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
          if (!code) {
            sendJson(res, 400, { error: 'invalid code' });
            return;
          }

          if (parsed.payload === undefined) {
            sendJson(res, 200, { ok: true, data: store.get(code) ?? null });
            return;
          }
          if (typeof parsed.payload !== 'object' || parsed.payload === null) {
            sendJson(res, 400, { error: 'invalid payload' });
            return;
          }

          const savedAt = Date.now();
          store.set(code, { payload: parsed.payload, savedAt });
          sendJson(res, 200, { ok: true, savedAt });
        } catch {
          sendJson(res, 400, { error: 'invalid body' });
        }
      });
    },
  };
}

export default defineConfig(({ command }) => {
  const isDev = command === 'serve';
  const plugins: Plugin[] = [stylex.vite({ useCSSLayers: true }), react()];

  if (isDev) {
    // StyleX must run before React to preserve Fast Refresh behavior.
    plugins.push(stylexDevWarmup(), syncDevMock());
  }

  return {
    plugins,
    ...(isDev && {
      server: {
        proxy: {
          // The upstream manifest has no CORS headers. Production uses the
          // equivalent Cloudflare Pages Function instead.
          '/api/manifest': MANIFEST_PROXY,
        },
      },
    }),
  };
});
