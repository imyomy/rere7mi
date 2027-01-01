import { createFileRoute } from '@tanstack/react-router'
import { FavoritesPage } from '@/features/favorites/favorites-page'

export const Route = createFileRoute('/favorites')({
  component: FavoritesPage,
  head: () => ({ meta: [{ title: '收藏 · Rere7mi' }] }),
})
