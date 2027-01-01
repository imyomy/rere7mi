import { bindings, defineConfig } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'rere7mi',
    env: {
      SYNC_DB: bindings.d1({
        name: 'rere7mi-sync',
        id: 'da9b9531-5059-486f-9447-3b1fa1ce304b',
      }),
    },
    compatibilityDate: '2026-12-30',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint: '@tanstack/react-start/server-entry',
    observability: {
      enabled: true,
    },
  },
})
