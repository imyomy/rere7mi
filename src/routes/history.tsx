import { createFileRoute } from '@tanstack/react-router'
import { HistoryPage } from '@/features/history/history-page'

export const Route = createFileRoute('/history')({
  component: HistoryPage,
  head: () => ({ meta: [{ title: '观看历史 · Rere7mi' }] }),
})
