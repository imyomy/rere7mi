import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import FavoriteIcon from '~icons/material-symbols/favorite-rounded'
import FavoriteOutlineIcon from '~icons/material-symbols/favorite-outline-rounded'
import PlayArrowIcon from '~icons/material-symbols/play-arrow-rounded'
import { CopyButton } from '@/components/layout/copy-button'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerDescription,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
} from '@/components/ui/drawer'
import {
  SegmentedList,
  SegmentedListActionItem,
} from '@/components/ui/segmented-list'
import { formatBytes, formatDate, formatTime } from '@/lib/format'
import { useFavorites, useWatchHistory } from '@/lib/storage'
import type { LiveSession } from '@/lib/upstream'

interface SessionDetailDrawerProps {
  session: LiveSession | null
  onClose: () => void
}

export function SessionDetailDrawer({ session, onClose }: SessionDetailDrawerProps) {
  const { isFavorite, toggleFavorite } = useFavorites()
  const { getProgress } = useWatchHistory()
  const [origin, setOrigin] = useState('')

  useEffect(() => {
    setOrigin(window.location.origin)
  }, [])

  const favorited = session ? isFavorite(session.key) : false
  const shareUrl =
    session && origin
      ? `${origin}/watch?record=${encodeURIComponent(session.primaryRecordPath)}`
      : session
        ? `/watch?record=${encodeURIComponent(session.primaryRecordPath)}`
        : ''

  return (
    <Drawer
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      open={session !== null}
      position="right"
    >
      <DrawerPopup showCloseButton variant="inset">
        {session && (
          <>
            <DrawerHeader className="pe-14">
              <DrawerTitle className="wrap-anywhere">{session.title}</DrawerTitle>
              <DrawerDescription className="tabular-nums">
                {formatDate(session.date)} · {formatTime(session.startTime)} ·{' '}
                {session.partCount} 分段 · {formatBytes(session.totalSize)}
              </DrawerDescription>
            </DrawerHeader>
            <DrawerPanel>
              <div className="flex flex-col gap-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    render={
                      <Link
                        onClick={onClose}
                        search={{ record: session.primaryRecordPath }}
                        to="/watch"
                      />
                    }
                    size="sm"
                  >
                    <PlayArrowIcon aria-hidden="true" />
                    从头播放
                  </Button>
                  <Button
                    aria-pressed={favorited}
                    onClick={() =>
                      toggleFavorite({
                        kind: 'session',
                        id: session.key,
                        title: session.title,
                        date: session.date,
                        primaryRecordPath: session.primaryRecordPath,
                        fileSize: session.totalSize,
                        partCount: session.partCount,
                      })
                    }
                    size="sm"
                    variant={favorited ? 'secondary' : 'outline'}
                  >
                    {favorited ? (
                      <FavoriteIcon aria-hidden="true" className="text-primary" />
                    ) : (
                      <FavoriteOutlineIcon aria-hidden="true" />
                    )}
                    {favorited ? '已收藏' : '收藏'}
                  </Button>
                  <CopyButton label="复制链接" value={shareUrl} variant="outline" />
                </div>

                <SegmentedList>
                  {session.parts.map((part, index) => {
                    const progress = getProgress(part.relativePath)
                    const percent =
                      progress && progress.durationSec > 0
                        ? Math.min(
                            100,
                            Math.round((progress.positionSec / progress.durationSec) * 100),
                          )
                        : null
                    return (
                      <SegmentedListActionItem
                        description={
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                            <span>{formatTime(part.time)}</span>
                            <span>{formatBytes(part.fileSize)}</span>
                            {progress && (
                              <span className="text-primary">
                                {percent === null
                                  ? '已看'
                                  : percent >= 95
                                    ? '已看完'
                                    : `看到 ${percent}%`}
                              </span>
                            )}
                          </span>
                        }
                        key={part.relativePath}
                        render={
                          <Link
                            onClick={onClose}
                            search={{ record: part.relativePath }}
                            to="/watch"
                          />
                        }
                        title={
                          <span className="flex min-w-0 items-center gap-2">
                            <Badge className="tabular-nums" size="sm" variant="selected">
                              P{index + 1}
                            </Badge>
                            <span
                              className="min-w-0 flex-1 truncate font-mono text-xs"
                              title={part.filename}
                            >
                              {part.filename}
                            </span>
                          </span>
                        }
                        trailing={
                          <Badge size="sm" variant="secondary">
                            {part.format.toUpperCase()}
                          </Badge>
                        }
                      />
                    )
                  })}
                </SegmentedList>
              </div>
            </DrawerPanel>
          </>
        )}
      </DrawerPopup>
    </Drawer>
  )
}
