import { createFileRoute } from '@tanstack/react-router'
import { OverviewPage } from '@/features/overview/overview-page'
import { fetchOverviewStats } from '@/server/records'

export const Route = createFileRoute('/overview')({
  component: () => <OverviewPage stats={Route.useLoaderData()} />,
  head: () => ({ meta: [{ title: '概览 · Rere7mi' }] }),
  loader: () => fetchOverviewStats(),
})
