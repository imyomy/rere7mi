import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import stylex from '@stylexjs/unplugin';

// StyleX plugin must come before @vitejs/plugin-react to preserve Fast Refresh.
export default defineConfig({
  plugins: [stylex.vite({ useCSSLayers: true }), react()],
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
