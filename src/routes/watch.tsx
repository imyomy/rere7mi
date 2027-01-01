import { createFileRoute } from '@tanstack/react-router'
import { WatchPage } from '@/features/watch/watch-page'
import { formatBytes, formatDate, formatTime } from '@/lib/format'
import { fetchRecordDetail } from '@/server/records'

export interface WatchSearch {
  record?: string
  t?: number
}

function parseStartTime(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : undefined
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined
  }
  return undefined
}

export const Route = createFileRoute('/watch')({
  validateSearch: (search: Record<string, unknown>): WatchSearch => {
    const record = typeof search.record === 'string' && search.record.length > 0 ? search.record : undefined
    const t = parseStartTime(search.t)
    return {
      ...(record !== undefined ? { record } : {}),
      ...(t !== undefined ? { t } : {}),
    }
  },
  loaderDeps: ({ search }) => ({ record: search.record ?? '' }),
  loader: ({ deps }) => (deps.record ? fetchRecordDetail({ data: { record: deps.record } }) : null),
  head: ({ loaderData }) => {
    if (!loaderData) {
      return { meta: [{ title: '观看录播 · Rere7mi' }] }
    }
    const dateText = formatDate(loaderData.record.date)
    const timeText = formatTime(loaderData.record.time)
    const title = `${loaderData.record.title} (${dateText}) · Rere7mi`
    const description = `${dateText} ${timeText} · P${loaderData.partIndex + 1} / ${loaderData.session.partCount} · ${formatBytes(loaderData.record.fileSize)}`
    return {
      meta: [
        { title },
        { property: 'og:title', content: `${loaderData.record.title} (${dateText})` },
        { property: 'og:description', content: description },
        { property: 'og:type', content: 'video.other' },
      ],
    }
  },
  component: WatchRouteComponent,
})

function WatchRouteComponent() {
  const detail = Route.useLoaderData()
  const { t } = Route.useSearch()
  return <WatchPage detail={detail} startTime={t} />
}
