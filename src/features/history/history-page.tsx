import { Link, useNavigate } from '@tanstack/react-router'
import CloseIcon from '~icons/material-symbols/close-rounded'
import DeleteSweepIcon from '~icons/material-symbols/delete-sweep-outline-rounded'
import HistoryIcon from '~icons/material-symbols/history-rounded'
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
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
import { formatDate, formatDuration, formatTime } from '@/lib/format'
import { useWatchHistory } from '@/lib/storage'
import type { WatchHistoryItem } from '@/lib/storage'

const watchSearch = (record: string, t = 0) => ({ record, t })

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <TableRowControls>
      <Button aria-label={label} onClick={onClick} size="icon-sm" type="button" variant="ghost">
        <CloseIcon />
      </Button>
    </TableRowControls>
  )
}

function HistoryTable({ history }: { history: WatchHistoryItem[] }) {
  const navigate = useNavigate()
  const { recordProgress, removeHistoryItem } = useWatchHistory()

  const handleRemove = (item: WatchHistoryItem) => {
    removeHistoryItem(item.relativePath)
    const toastId = toastManager.add({
      actionProps: {
        children: '撤销',
        onClick: () => {
          recordProgress(item)
          toastManager.close(toastId)
        },
      },
      title: `已移除「${item.title}」的观看记录`,
      type: 'success',
    })
  }

  return (
    <Table variant="segmented">
      <TableHeader>
        <TableRow>
          <TableHead>标题</TableHead>
          <TableHead className="hidden sm:table-cell">录制时间</TableHead>
          <TableHead>进度</TableHead>
          <TableHead className="w-12">
            <span className="sr-only">操作</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {history.map((item) => {
          const percent =
            item.durationSec > 0
              ? Math.min(100, Math.round((item.positionSec / item.durationSec) * 100))
              : 0
          return (
            <TableRow key={item.relativePath}>
              <TableCell className="w-full max-w-0">
                <TableRowAction
                  className="block w-full truncate"
                  onClick={() =>
                    navigate({
                      to: '/watch',
                      search: watchSearch(item.relativePath, Math.floor(item.positionSec)),
                    })
                  }
                  title={item.title}
                >
                  {item.title}
                </TableRowAction>
              </TableCell>
              <TableCell className="hidden text-muted-foreground tabular-nums sm:table-cell">
                {formatDate(item.date)} {formatTime(item.time)}
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-3">
                  <div className="h-1.5 w-20 overflow-hidden rounded-full bg-secondary">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <span className="text-muted-foreground tabular-nums">
                    {formatDuration(item.positionSec)} / {formatDuration(item.durationSec)}
                  </span>
                </div>
              </TableCell>
              <TableCell>
                <RemoveButton
                  label={`移除 ${item.title} 的观看记录`}
                  onClick={() => handleRemove(item)}
                />
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}

export function HistoryPage() {
  const { history, clearHistory } = useWatchHistory()

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm tabular-nums">
          共 {history.length} 条观看记录
        </p>

        <AlertDialog>
          <AlertDialogTrigger
            disabled={history.length === 0}
            render={<Button size="sm" type="button" variant="destructive-outline" />}
          >
            <DeleteSweepIcon aria-hidden="true" />
            清空
          </AlertDialogTrigger>
          <AlertDialogPopup>
            <AlertDialogHeader>
              <AlertDialogTitle>清空观看历史？</AlertDialogTitle>
              <AlertDialogDescription>
                只会删除这台浏览器里保存的 {history.length} 条观看记录和进度，不影响任何录播文件，删除后无法恢复。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogClose render={<Button type="button" variant="ghost" />}>
                取消
              </AlertDialogClose>
              <AlertDialogClose
                onClick={clearHistory}
                render={<Button type="button" variant="destructive" />}
              >
                清空
              </AlertDialogClose>
            </AlertDialogFooter>
          </AlertDialogPopup>
        </AlertDialog>
      </div>

      {history.length > 0 ? (
        <HistoryTable history={history} />
      ) : (
        <Empty className="rounded-[20px] bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <HistoryIcon />
            </EmptyMedia>
            <EmptyTitle>还没有观看记录</EmptyTitle>
            <EmptyDescription>打开任意一段录播后，进度会自动记在这里，下次可以从上次的位置继续。</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button render={<Link to="/" />}>浏览录播</Button>
          </EmptyContent>
        </Empty>
      )}
    </div>
  )
}
