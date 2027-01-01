import { Link, useNavigate } from '@tanstack/react-router'
import BookmarkIcon from '~icons/material-symbols/bookmark-rounded'
import CloseIcon from '~icons/material-symbols/close-rounded'
import DeleteSweepIcon from '~icons/material-symbols/delete-sweep-outline-rounded'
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
import { formatBytes, formatDate } from '@/lib/format'
import { useFavorites } from '@/lib/storage'
import type { FavoriteItem } from '@/lib/storage'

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

function FavoritesTable({ favorites }: { favorites: FavoriteItem[] }) {
  const navigate = useNavigate()
  const { removeFavorite, toggleFavorite } = useFavorites()

  const handleRemove = (item: FavoriteItem) => {
    removeFavorite(item.id)
    const toastId = toastManager.add({
      actionProps: {
        children: '撤销',
        onClick: () => {
          toggleFavorite(item)
          toastManager.close(toastId)
        },
      },
      title: `已移除「${item.title}」`,
      type: 'success',
    })
  }

  return (
    <Table variant="segmented">
      <TableHeader>
        <TableRow>
          <TableHead>标题</TableHead>
          <TableHead>日期</TableHead>
          <TableHead className="hidden sm:table-cell">分段</TableHead>
          <TableHead className="text-end">体积</TableHead>
          <TableHead className="w-12">
            <span className="sr-only">操作</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {favorites.map((item) => (
          <TableRow key={item.id}>
            <TableCell className="w-full max-w-0">
              <TableRowAction
                className="block w-full truncate"
                onClick={() => navigate({ to: '/watch', search: watchSearch(item.primaryRecordPath) })}
                title={item.title}
              >
                {item.title}
              </TableRowAction>
            </TableCell>
            <TableCell className="text-muted-foreground tabular-nums">
              {formatDate(item.date)}
            </TableCell>
            <TableCell className="hidden text-muted-foreground tabular-nums sm:table-cell">
              {item.partCount ?? 1}
            </TableCell>
            <TableCell className="text-end text-muted-foreground tabular-nums">
              {formatBytes(item.fileSize)}
            </TableCell>
            <TableCell>
              <RemoveButton label={`移除收藏 ${item.title}`} onClick={() => handleRemove(item)} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export function FavoritesPage() {
  const { favorites, clearFavorites } = useFavorites()

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm tabular-nums">
          共 {favorites.length} 条收藏
        </p>

        <AlertDialog>
          <AlertDialogTrigger
            disabled={favorites.length === 0}
            render={<Button size="sm" type="button" variant="destructive-outline" />}
          >
            <DeleteSweepIcon aria-hidden="true" />
            清空
          </AlertDialogTrigger>
          <AlertDialogPopup>
            <AlertDialogHeader>
              <AlertDialogTitle>清空全部收藏？</AlertDialogTitle>
              <AlertDialogDescription>
                只会删除这台浏览器里保存的 {favorites.length} 条收藏，不影响任何录播文件，删除后无法恢复。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogClose render={<Button type="button" variant="ghost" />}>
                取消
              </AlertDialogClose>
              <AlertDialogClose
                onClick={clearFavorites}
                render={<Button type="button" variant="destructive" />}
              >
                清空
              </AlertDialogClose>
            </AlertDialogFooter>
          </AlertDialogPopup>
        </AlertDialog>
      </div>

      {favorites.length > 0 ? (
        <FavoritesTable favorites={favorites} />
      ) : (
        <Empty className="rounded-[20px] bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <BookmarkIcon />
            </EmptyMedia>
            <EmptyTitle>还没有收藏</EmptyTitle>
            <EmptyDescription>看到想回看的直播时点一下收藏，之后就能在这里找到它。</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button render={<Link to="/" />}>浏览录播</Button>
          </EmptyContent>
        </Empty>
      )}
    </div>
  )
}
