import { cloudflare } from '@cloudflare/vite-plugin'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import tailwindcss from '@tailwindcss/vite'
import viteReact from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'
import Icons from 'unplugin-icons/vite'
import { defineConfig } from 'vite'

const deployPlugin =
  process.env.DEPLOY_TARGET === 'vercel' || Boolean(process.env.VERCEL)
    ? nitro()
    : cloudflare({ viteEnvironment: { name: 'ssr' } })

export default defineConfig({
  plugins: [
    deployPlugin,
    tailwindcss(),
    Icons({ compiler: 'jsx', jsx: 'react' }),
    tanstackStart(),
    viteReact(),
  ],
  resolve: { tsconfigPaths: true },
})
