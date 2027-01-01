import { QueryClient } from '@tanstack/react-query'
import { createRouter } from '@tanstack/react-router'
import {
  FullPageError,
  FullPageNotFound,
  FullPagePending,
} from '@/components/layout/route-fallbacks'
import { routeTree } from './routeTree.gen'

export function getRouter() {
  const queryClient = new QueryClient()

  return createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: 'intent',
    scrollRestoration: true,
    defaultErrorComponent: FullPageError,
    defaultNotFoundComponent: FullPageNotFound,
    defaultPendingComponent: FullPagePending,
  })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
