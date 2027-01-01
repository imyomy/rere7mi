import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { PageSection } from '@/components/layout/page-section'
import { Badge } from '@/components/ui/badge'
import {
  SegmentedList,
  SegmentedListActionItem,
} from '@/components/ui/segmented-list'
import { formatBytes, formatDate, formatDuration, formatTime } from '@/lib/format'
import { useWatchHistory } from '@/lib/storage'
import type { LiveSessionListItem, OverviewStats, YearlyStat } from '@/lib/upstream'

const CONTINUE_WATCHING_LIMIT = 4

interface OverviewPageProps {
  stats: OverviewStats
}

function StatTile({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-[20px] bg-card p-5">
      <span className="text-muted-foreground text-sm">{label}</span>
      <span className="font-semibold text-2xl tabular-nums tracking-tight">{value}</span>
      {hint && <span className="text-muted-foreground text-xs tabular-nums">{hint}</span>}
    </div>
  )
}

function ProgressBar({ percent }: { percent: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
      <span className="w-9 text-end tabular-nums">{percent}%</span>
    </div>
  )
}

function ContinueWatching() {
  const { history } = useWatchHistory()
  if (history.length === 0) return null

  return (
    <PageSection title="继续观看">
      <SegmentedList>
        {history.slice(0, CONTINUE_WATCHING_LIMIT).map((item) => {
          const percent =
            item.durationSec > 0
              ? Math.min(100, Math.round((item.positionSec / item.durationSec) * 100))
              : 0
          return (
            <SegmentedListActionItem
              description={`${formatDate(item.date)} ${formatTime(item.time)} · 已看 ${formatDuration(item.positionSec)} / ${formatDuration(item.durationSec)}`}
              key={item.relativePath}
              render={
                <Link
                  to="/watch"
                  search={{ record: item.relativePath, t: Math.floor(item.positionSec) }}
                />
              }
              title={item.title}
              trailing={<ProgressBar percent={percent} />}
            />
          )
        })}
        <SegmentedListActionItem
          description={`共 ${history.length} 条观看记录`}
          render={<Link to="/favorites" />}
          title="全部记录"
        />
      </SegmentedList>
    </PageSection>
  )
}

function YearlyChart({ yearly }: { yearly: YearlyStat[] }) {
  const maxSize = yearly.reduce((max, stat) => Math.max(max, stat.totalSize), 0)
  return (
    <div className="flex flex-col gap-1 rounded-[20px] bg-card p-3">
      {yearly.map((stat) => {
        const percent = maxSize > 0 ? (stat.totalSize / maxSize) * 100 : 0
        return (
          <Link
            className="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-4 rounded-[12px] px-3 py-3 outline-none transition-[border-radius,background-color] duration-250 ease-spring hover:bg-accent active:rounded-[8px] focus-visible:ring-2 focus-visible:ring-ring"
            key={stat.year}
            to="/"
            search={{ year: stat.year }}
          >
            <span className="font-semibold tabular-nums">{stat.year}</span>
            <span className="block h-3 overflow-hidden rounded-full bg-secondary">
              <span
                className="block h-full min-w-1.5 rounded-full bg-primary"
                style={{ width: `${percent}%` }}
              />
            </span>
            <span className="text-muted-foreground text-sm tabular-nums whitespace-nowrap">
              {stat.sessions} 场 · {stat.files} 段 · {formatBytes(stat.totalSize)}
            </span>
          </Link>
        )
      })}
    </div>
  )
}

function SessionList({ sessions }: { sessions: LiveSessionListItem[] }) {
  return (
    <SegmentedList>
      {sessions.map((session) => (
        <SegmentedListActionItem
          description={`${formatDate(session.date)} ${formatTime(session.startTime)} 开播`}
          key={session.key}
          render={<Link to="/watch" search={{ record: session.primaryRecordPath }} />}
          title={session.title}
          trailing={
            <>
              <span className="font-medium tabular-nums">{formatBytes(session.totalSize)}</span>
              {session.partCount > 1 && <Badge variant="secondary">{session.partCount} 段</Badge>}
            </>
          }
        />
      ))}
    </SegmentedList>
  )
}

export function OverviewPage({ stats }: OverviewPageProps) {
  // 服务端与浏览器的时区不同，更新时间只在客户端格式化
  const [updatedAt, setUpdatedAt] = useState('')
  useEffect(() => {
    setUpdatedAt(
      new Date(stats.generatedAt).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }),
    )
  }, [stats.generatedAt])

  const years =
    Number(stats.latestDate.slice(0, 4)) - Number(stats.earliestDate.slice(0, 4)) + 1

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="直播场次" value={stats.totalSessions} />
        <StatTile label="录播分段" value={stats.totalFiles} />
        <StatTile label="归档体积" value={formatBytes(stats.totalSizeBytes)} />
        <StatTile
          hint={`${formatDate(stats.earliestDate)} – ${formatDate(stats.latestDate)}`}
          label="时间跨度"
          value={`${years} 年`}
        />
      </div>

      <ContinueWatching />

      <PageSection title="年度归档">
        <YearlyChart yearly={stats.yearlyStats} />
      </PageSection>

      <PageSection title="最新直播">
        <SessionList sessions={stats.latestSessions} />
      </PageSection>

      <PageSection title="超长场次">
        <SessionList sessions={stats.largestSessions} />
      </PageSection>

      {updatedAt && (
        <p className="text-muted-foreground text-xs tabular-nums">数据更新于 {updatedAt}</p>
      )}
    </div>
  )
}
