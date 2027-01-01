import { useNavigate } from '@tanstack/react-router'
import { Suspense, lazy, useMemo, useState } from 'react'
import ChevronLeftIcon from '~icons/material-symbols/chevron-left-rounded'
import ChevronRightIcon from '~icons/material-symbols/chevron-right-rounded'
import CopyIcon from '~icons/material-symbols/content-copy-outline-rounded'
import FavoriteIcon from '~icons/material-symbols/favorite-rounded'
import FavoriteOutlineIcon from '~icons/material-symbols/favorite-outline-rounded'
import FilterOffIcon from '~icons/material-symbols/filter-alt-off-outline-rounded'
import MoreHorizIcon from '~icons/material-symbols/more-horiz'
import OpenInNewIcon from '~icons/material-symbols/open-in-new-rounded'
import PlayArrowIcon from '~icons/material-symbols/play-arrow-rounded'
import PlaylistPlayIcon from '~icons/material-symbols/playlist-play-rounded'
import VideoLibraryIcon from '~icons/material-symbols/video-library-outline-rounded'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Input } from '@/components/ui/input'
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from '@/components/ui/menu'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowAction,
  TableRowControls,
} from '@/components/ui/table'
import { toastManager } from '@/components/ui/toast'
import { Tooltip, TooltipPopup, TooltipTrigger } from '@/components/ui/tooltip'
import { formatBytes, formatCount, formatDate, formatTime } from '@/lib/format'
import { useFavorites, useWatchHistory } from '@/lib/storage'
import type { WatchHistoryItem } from '@/lib/storage'
import { getVideoUrls } from '@/lib/upstream'
import type { ArchiveListResult, LiveSessionListItem } from '@/lib/upstream'
import type { ArchiveSearch } from '@/routes/index'
import { ArchiveToolbar } from './archive-toolbar'

const SessionDetailDrawer = lazy(() =>
  import('./session-detail-drawer').then((mod) => ({
    default: mod.SessionDetailDrawer,
  })),
)

interface ArchivePageProps {
  result: ArchiveListResult
  search: ArchiveSearch
}

type PageToken = number | 'ellipsis-start' | 'ellipsis-end'

function buildPageNumbers(current: number, total: number): PageToken[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1)
  }
  const tokens: PageToken[] = [1]
  const start = Math.max(2, current - 1)
  const end = Math.min(total - 1, current + 1)
  if (start > 2) tokens.push('ellipsis-start')
  for (let p = start; p <= end; p++) tokens.push(p)
  if (end < total - 1) tokens.push('ellipsis-end')
  tokens.push(total)
  return tokens
}

function getProgressLabel(item: WatchHistoryItem | undefined): string | null {
  if (!item) return null
  if (item.durationSec <= 0) return '已看'
  const percent = Math.min(100, Math.round((item.positionSec / item.durationSec) * 100))
  return percent >= 95 ? '已看完' : `看到 ${percent}%`
}

async function copyText(value: string, label: string) {
  try {
    await navigator.clipboard.writeText(value)
    toastManager.add({ title: `已复制${label}`, type: 'success' })
  } catch {
    toastManager.add({
      title: `复制${label}失败`,
      description: '请手动复制或检查浏览器剪贴板权限。',
      type: 'error',
    })
  }
}

function copyPlayLink(relativePath: string) {
  const url = `${window.location.origin}/watch?record=${encodeURIComponent(relativePath)}`
  void copyText(url, '播放链接')
}

function copyDirectUrl(relativePath: string) {
  const url = getVideoUrls(relativePath)[0]?.url
  if (!url) return
  void copyText(url, '视频直链')
}

function PaginationBar({
  result,
  onPageChange,
}: {
  result: ArchiveListResult
  onPageChange: (page: number) => void
}) {
  const [jumpValue, setJumpValue] = useState('')
  const { page, pageSize, total, totalPages } = result
  if (totalPages <= 1) return null

  const rangeStart = (page - 1) * pageSize + 1
  const rangeEnd = Math.min(total, page * pageSize)
  const tokens = buildPageNumbers(page, totalPages)

  const handleJump = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const parsed = Number.parseInt(jumpValue.trim(), 10)
    if (!Number.isFinite(parsed)) return
    const target = Math.min(totalPages, Math.max(1, parsed))
    setJumpValue('')
    if (target !== page) onPageChange(target)
  }

  return (
    <div className="flex flex-col items-center justify-between gap-3 pt-1 sm:flex-row">
      <p className="text-muted-foreground text-xs tabular-nums">
        第 {formatCount(rangeStart)}–{formatCount(rangeEnd)} 项，共 {formatCount(total)} 项
      </p>
      <div className="flex flex-wrap items-center justify-center gap-1">
        <Button
          aria-label="上一页"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          size="icon-sm"
          variant="ghost"
        >
          <ChevronLeftIcon aria-hidden="true" />
        </Button>
        {tokens.map((token) =>
          typeof token === 'number' ? (
            <Button
              aria-current={token === page ? 'page' : undefined}
              className="min-w-8 tabular-nums"
              key={token}
              onClick={() => {
                if (token !== page) onPageChange(token)
              }}
              size="sm"
              variant={token === page ? 'default' : 'ghost'}
            >
              {token}
            </Button>
          ) : (
            <span
              aria-hidden="true"
              className="px-1 text-muted-foreground text-xs"
              key={token}
            >
              …
            </span>
          ),
        )}
        <Button
          aria-label="下一页"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          size="icon-sm"
          variant="ghost"
        >
          <ChevronRightIcon aria-hidden="true" />
        </Button>
        <form className="ms-1 flex items-center" onSubmit={handleJump}>
          <Input
            aria-label="跳转页码"
            className="w-16"
            inputMode="numeric"
            onChange={(event) => setJumpValue(event.target.value)}
            placeholder="页码"
            size="sm"
            value={jumpValue}
          />
        </form>
      </div>
    </div>
  )
}

export function ArchivePage({ result, search }: ArchivePageProps) {
  const navigate = useNavigate()
  const { isFavorite, toggleFavorite } = useFavorites()
  const { history } = useWatchHistory()
  const [detailSession, setDetailSession] = useState<LiveSessionListItem | null>(null)

  const historyMap = useMemo(() => {
    const map = new Map<string, WatchHistoryItem>()
    for (const item of history) map.set(item.relativePath, item)
    return map
  }, [history])

  const sessionHistoryMap = useMemo(() => {
    const map = new Map<string, WatchHistoryItem>()
    for (const item of history) {
      const prev = map.get(item.sessionKey)
      if (!prev || item.updatedAt > prev.updatedAt) {
        map.set(item.sessionKey, item)
      }
    }
    return map
  }, [history])

  const updateSearch = (
    patch: Partial<ArchiveSearch>,
    options?: { replace?: boolean },
  ) => {
    void navigate({
      to: '/',
      replace: options?.replace,
      search: (prev) => {
        const merged: ArchiveSearch = { ...prev, ...patch }
        const cleaned: ArchiveSearch = {}
        if (merged.view) cleaned.view = merged.view
        if (merged.search) cleaned.search = merged.search
        if (merged.year) cleaned.year = merged.year
        if (merged.startDate) cleaned.startDate = merged.startDate
        if (merged.endDate) cleaned.endDate = merged.endDate
        if (merged.sortBy) cleaned.sortBy = merged.sortBy
        if (merged.sortOrder) cleaned.sortOrder = merged.sortOrder
        if (merged.page && merged.page > 1) cleaned.page = merged.page
        return cleaned
      },
    })
  }

  const handleClear = () => {
    updateSearch({
      search: undefined,
      year: undefined,
      startDate: undefined,
      endDate: undefined,
      page: undefined,
    })
  }

  const openWatch = (recordPath: string) => {
    void navigate({ to: '/watch', search: { record: recordPath } })
  }

  const hasFilters = Boolean(search.search || search.year || search.startDate || search.endDate)
  const isSessionsView = result.view === 'sessions'
  const isEmpty = isSessionsView ? result.sessions.length === 0 : result.files.length === 0

  return (
    <div className="flex flex-col gap-5">
      <ArchiveToolbar
        onClear={handleClear}
        onUpdate={updateSearch}
        result={result}
        search={search}
      />

      {isEmpty ? (
        <Empty className="rounded-[20px] bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              {hasFilters ? <FilterOffIcon /> : <VideoLibraryIcon />}
            </EmptyMedia>
            <EmptyTitle>{hasFilters ? '没有匹配的录播' : '暂无录播记录'}</EmptyTitle>
            <EmptyDescription>
              {hasFilters
                ? '试试调整关键词或日期范围，或者清除当前筛选条件。'
                : '当前归档清单中没有可显示的录播文件。'}
            </EmptyDescription>
          </EmptyHeader>
          {hasFilters && (
            <EmptyContent>
              <Button onClick={handleClear} variant="secondary">
                清除筛选
              </Button>
            </EmptyContent>
          )}
        </Empty>
      ) : isSessionsView ? (
        <Table variant="segmented">
          <TableHeader>
            <TableRow>
              <TableHead>标题</TableHead>
              <TableHead>日期</TableHead>
              <TableHead className="hidden sm:table-cell">分段</TableHead>
              <TableHead className="hidden text-end md:table-cell">体积</TableHead>
              <TableHead className="w-20 text-end">
                <span className="sr-only">操作</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {result.sessions.map((session) => {
              const favorited = isFavorite(session.key)
              const progressLabel = getProgressLabel(sessionHistoryMap.get(session.key))

              return (
                <TableRow key={session.key}>
                  <TableCell className="w-full max-w-0">
                    <div className="flex min-w-0 items-center gap-2">
                      <TableRowAction
                        className="min-w-0 flex-1 truncate font-medium"
                        onClick={() => openWatch(session.primaryRecordPath)}
                        title={session.title}
                      >
                        {session.title}
                      </TableRowAction>
                      {progressLabel && (
                        <Badge
                          className="pointer-events-none shrink-0"
                          size="sm"
                          variant={progressLabel === '已看完' ? 'success' : 'info'}
                        >
                          {progressLabel}
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground tabular-nums">
                    <span>{formatDate(session.date)}</span>
                    <span className="ms-2 hidden text-xs opacity-75 lg:inline">
                      {formatTime(session.startTime)}
                    </span>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {session.partCount > 1 ? (
                      <Badge className="tabular-nums" size="sm" variant="secondary">
                        {session.partCount}P
                      </Badge>
                    ) : (
                      <span className="text-muted-foreground text-xs">单段</span>
                    )}
                  </TableCell>
                  <TableCell className="hidden text-end text-muted-foreground tabular-nums md:table-cell">
                    {formatBytes(session.totalSize)}
                  </TableCell>
                  <TableCell className="text-end">
                    <TableRowControls>
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              aria-label={favorited ? `取消收藏 ${session.title}` : `收藏 ${session.title}`}
                              aria-pressed={favorited}
                              onClick={(event) => {
                                event.stopPropagation()
                                toggleFavorite({
                                  kind: 'session',
                                  id: session.key,
                                  title: session.title,
                                  date: session.date,
                                  primaryRecordPath: session.primaryRecordPath,
                                  fileSize: session.totalSize,
                                  partCount: session.partCount,
                                })
                              }}
                              size="icon-sm"
                              variant="ghost"
                            />
                          }
                        >
                          {favorited ? (
                            <FavoriteIcon aria-hidden="true" className="text-primary" />
                          ) : (
                            <FavoriteOutlineIcon aria-hidden="true" />
                          )}
                        </TooltipTrigger>
                        <TooltipPopup>{favorited ? '取消收藏' : '收藏'}</TooltipPopup>
                      </Tooltip>
                      <Menu>
                        <MenuTrigger
                          render={
                            <Button
                              aria-label={`更多操作：${session.title}`}
                              onClick={(event) => event.stopPropagation()}
                              size="icon-sm"
                              variant="ghost"
                            />
                          }
                        >
                          <MoreHorizIcon aria-hidden="true" />
                        </MenuTrigger>
                        <MenuPopup align="end">
                          <MenuItem onClick={() => openWatch(session.primaryRecordPath)}>
                            <PlayArrowIcon aria-hidden="true" />
                            立即播放
                          </MenuItem>
                          <MenuItem onClick={() => setDetailSession(session)}>
                            <PlaylistPlayIcon aria-hidden="true" />
                            查看分 P 与详情
                          </MenuItem>
                          <MenuSeparator />
                          <MenuItem onClick={() => copyPlayLink(session.primaryRecordPath)}>
                            <CopyIcon aria-hidden="true" />
                            复制播放链接
                          </MenuItem>
                        </MenuPopup>
                      </Menu>
                    </TableRowControls>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      ) : (
        <Table variant="segmented">
          <TableHeader>
            <TableRow>
              <TableHead>标题与文件名</TableHead>
              <TableHead className="hidden sm:table-cell">录制时间</TableHead>
              <TableHead className="hidden md:table-cell">格式</TableHead>
              <TableHead className="text-end">体积</TableHead>
              <TableHead className="w-20 text-end">
                <span className="sr-only">操作</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {result.files.map((record) => {
              const favorited = isFavorite(record.relativePath)
              const progressLabel = getProgressLabel(historyMap.get(record.relativePath))

              return (
                <TableRow key={record.relativePath}>
                  <TableCell className="w-full max-w-0">
                    <div className="flex min-w-0 items-center gap-2">
                      <TableRowAction
                        className="flex min-w-0 flex-1 flex-col gap-0.5 py-0.5"
                        onClick={() => openWatch(record.relativePath)}
                        title={`${record.title}\n${record.filename}`}
                      >
                        <span className="truncate font-medium">{record.title}</span>
                        <span className="truncate font-mono text-muted-foreground text-xs">
                          {record.filename}
                        </span>
                      </TableRowAction>
                      {progressLabel && (
                        <Badge
                          className="pointer-events-none shrink-0"
                          size="sm"
                          variant={progressLabel === '已看完' ? 'success' : 'info'}
                        >
                          {progressLabel}
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground tabular-nums sm:table-cell">
                    {formatDate(record.date)} {formatTime(record.time)}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <Badge size="sm" variant="secondary">
                      {record.format.toUpperCase()}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-end text-muted-foreground tabular-nums">
                    {formatBytes(record.fileSize)}
                  </TableCell>
                  <TableCell className="text-end">
                    <TableRowControls>
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              aria-label={favorited ? `取消收藏 ${record.title}` : `收藏 ${record.title}`}
                              aria-pressed={favorited}
                              onClick={(event) => {
                                event.stopPropagation()
                                toggleFavorite({
                                  kind: 'record',
                                  id: record.relativePath,
                                  title: record.title,
                                  date: record.date,
                                  primaryRecordPath: record.relativePath,
                                  fileSize: record.fileSize,
                                })
                              }}
                              size="icon-sm"
                              variant="ghost"
                            />
                          }
                        >
                          {favorited ? (
                            <FavoriteIcon aria-hidden="true" className="text-primary" />
                          ) : (
                            <FavoriteOutlineIcon aria-hidden="true" />
                          )}
                        </TooltipTrigger>
                        <TooltipPopup>{favorited ? '取消收藏' : '收藏'}</TooltipPopup>
                      </Tooltip>
                      <Menu>
                        <MenuTrigger
                          render={
                            <Button
                              aria-label={`更多操作：${record.filename}`}
                              onClick={(event) => event.stopPropagation()}
                              size="icon-sm"
                              variant="ghost"
                            />
                          }
                        >
                          <MoreHorizIcon aria-hidden="true" />
                        </MenuTrigger>
                        <MenuPopup align="end">
                          <MenuItem onClick={() => openWatch(record.relativePath)}>
                            <PlayArrowIcon aria-hidden="true" />
                            立即播放
                          </MenuItem>
                          <MenuSeparator />
                          <MenuItem onClick={() => copyPlayLink(record.relativePath)}>
                            <CopyIcon aria-hidden="true" />
                            复制播放链接
                          </MenuItem>
                          <MenuItem onClick={() => copyDirectUrl(record.relativePath)}>
                            <OpenInNewIcon aria-hidden="true" />
                            复制直链
                          </MenuItem>
                        </MenuPopup>
                      </Menu>
                    </TableRowControls>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      )}

      <PaginationBar
        onPageChange={(nextPage) =>
          updateSearch({ page: nextPage > 1 ? nextPage : undefined })
        }
        result={result}
      />

      {detailSession && (
        <Suspense fallback={null}>
          <SessionDetailDrawer onClose={() => setDetailSession(null)} session={detailSession} />
        </Suspense>
      )}
    </div>
  )
}
