import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import CloudOffIcon from '~icons/material-symbols/cloud-off-outline-rounded'
import CloudSyncIcon from '~icons/material-symbols/cloud-sync-outline-rounded'
import DeleteForeverIcon from '~icons/material-symbols/delete-forever-outline-rounded'
import FavoriteIcon from '~icons/material-symbols/favorite-rounded'
import HistoryIcon from '~icons/material-symbols/history-rounded'
import KeyIcon from '~icons/material-symbols/key-rounded'
import LanIcon from '~icons/material-symbols/lan-outline-rounded'
import QrCodeIcon from '~icons/material-symbols/qr-code-scanner-rounded'
import SubtitleIcon from '~icons/material-symbols/subtitles-outline-rounded'
import { PaletteIcon } from '@/components/icons'
import { CopyButton } from '@/components/layout/copy-button'
import { PageSection } from '@/components/layout/page-section'
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  SegmentedList,
  SegmentedListItem,
  SegmentedListSwitchItem,
} from '@/components/ui/segmented-list'
import { Spinner } from '@/components/ui/spinner'
import { toastManager } from '@/components/ui/toast'
import { extractSyncCode, updateSyncConfig, useSyncConfig, useSyncRuntime } from '@/lib/sync-config'
import { isValidSyncCode } from '@/lib/sync-crypto'
import type { SyncScope } from '@/lib/sync-merge'

// 引擎与二维码库只在用户操作时加载，不进入首屏包。
const loadEngine = () => import('@/lib/sync-engine')

const SCOPE_ITEMS: ReadonlyArray<{ key: keyof SyncScope; title: string; description?: string; icon: ReactNode }> = [
  { key: 'favorites', title: '收藏', icon: <FavoriteIcon /> },
  { key: 'history', title: '观看历史与进度', icon: <HistoryIcon /> },
  { key: 'preferences', title: '播放与弹幕偏好', icon: <SubtitleIcon /> },
  {
    key: 'preferredCdn',
    title: '首选线路',
    description: '不同网络环境的最优线路可能不同，建议按需开启',
    icon: <LanIcon />,
  },
  { key: 'appearance', title: '外观与主题色', description: '同步深浅色模式、动态色彩与主题色', icon: <PaletteIcon /> },
]

function formatSyncedAt(at: number | null): string {
  if (at === null) return '尚未同步'
  const diff = Date.now() - at
  if (diff < 60_000) return '刚刚'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`
  return new Date(at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

function maskSyncCode(code: string): string {
  return `${code.slice(0, 8)}-····-${code.slice(-2)}`
}

function QrCodeDialog({
  open,
  onOpenChange,
  syncCode,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  syncCode: string
}) {
  const [svg, setSvg] = useState('')
  const [bindUrl, setBindUrl] = useState('')

  useEffect(() => {
    if (!open) return
    const url = `${window.location.origin}/#sync=${encodeURIComponent(syncCode)}`
    let cancelled = false
    setBindUrl(url)
    setSvg('')
    void import('uqr').then(({ renderSVG }) => {
      if (!cancelled) setSvg(renderSVG(url, { ecc: 'M', pixelSize: 1 }))
    })
    return () => {
      cancelled = true
    }
  }, [open, syncCode])

  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>同步码</DialogTitle>
          <DialogDescription>
            在其他设备的设置中选择「绑定已有同步码」，扫码或粘贴即可同步。
          </DialogDescription>
        </DialogHeader>
        <DialogPanel className="flex flex-col items-center gap-4">
          {/* 固定白底：深色模式下手机相机也需要浅色背景才能识别 */}
          <div className="w-full max-w-72 rounded-2xl bg-white p-4 [&_svg]:block [&_svg]:h-auto [&_svg]:w-full">
            {svg ? (
              <div dangerouslySetInnerHTML={{ __html: svg }} />
            ) : (
              <div className="flex aspect-square items-center justify-center">
                <Spinner aria-hidden="true" />
              </div>
            )}
          </div>
          <span className="font-mono text-sm break-all">{syncCode}</span>
        </DialogPanel>
        <DialogFooter className="sm:flex-wrap">
          <CopyButton label="复制同步码" value={syncCode} />
          <CopyButton label="复制绑定链接" value={bindUrl} />
        </DialogFooter>
        <p className="px-6 pb-6 text-center text-muted-foreground text-xs">
          链接和同步码包含解密密钥，请勿分享给他人
        </p>
      </DialogPopup>
    </Dialog>
  )
}

function BindDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const code = extractSyncCode(value)
  const valid = isValidSyncCode(code)

  const close = (next: boolean) => {
    if (!next) {
      setValue('')
      setError(null)
    }
    onOpenChange(next)
  }

  const submit = async () => {
    setSubmitting(true)
    setError(null)
    try {
      await (await loadEngine()).bindSyncCode(code)
      toastManager.add({ title: '已绑定并完成首次同步', type: 'success' })
      close(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : '绑定失败')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog onOpenChange={close} open={open}>
      <DialogPopup>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (valid && !submitting) void submit()
          }}
        >
          <DialogHeader>
            <DialogTitle>绑定已有同步码</DialogTitle>
            <DialogDescription>输入或粘贴其他设备的同步码，与本机数据自动合并。</DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <Input
              aria-invalid={value !== '' && !valid}
              aria-label="同步码"
              autoComplete="off"
              onChange={(event) => setValue(event.target.value)}
              placeholder="R7M-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XX 或绑定链接"
              value={value}
            />
            {error ? (
              <p className="mt-2 text-destructive-foreground text-sm">{error}</p>
            ) : value !== '' && !valid ? (
              <p className="mt-2 text-destructive-foreground text-sm">同步码格式不正确</p>
            ) : null}
          </DialogPanel>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="ghost" />}>取消</DialogClose>
            <Button disabled={!valid} loading={submitting} type="submit">
              绑定
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  )
}

export function SyncSection() {
  const config = useSyncConfig()
  const runtime = useSyncRuntime()
  const [codeOpen, setCodeOpen] = useState(false)
  const [codeVisible, setCodeVisible] = useState(false)
  const [bindOpen, setBindOpen] = useState(false)
  const [disconnect, setDisconnect] = useState<'disconnect' | 'delete' | null>(null)
  const busy = runtime.status === 'syncing'

  const handleEnable = async () => {
    try {
      await (await loadEngine()).enableNewSync()
      setCodeOpen(true)
    } catch (err) {
      toastManager.add({
        title: '开启同步失败',
        description: err instanceof Error ? err.message : undefined,
        type: 'error',
      })
    }
  }

  const handleSyncNow = async () => {
    try {
      await (await loadEngine()).syncNow()
      toastManager.add({ title: '同步完成', type: 'success' })
    } catch {
      // 错误信息由状态行展示
    }
  }

  const toggleScope = (key: keyof SyncScope, checked: boolean) => {
    updateSyncConfig({ scope: { ...config.scope, [key]: checked } })
    if (checked) void loadEngine().then((engine) => engine.syncNow()).catch(() => {})
  }

  const handleDisconnect = async () => {
    const deleteRemote = disconnect === 'delete'
    try {
      await (await loadEngine()).disconnectSync({ deleteRemote })
      toastManager.add({ title: deleteRemote ? '已清除云端数据并断开同步' : '已断开此设备', type: 'success' })
    } catch (err) {
      toastManager.add({
        title: '操作失败',
        description: err instanceof Error ? err.message : undefined,
        type: 'error',
      })
    }
  }

  const statusBadge = busy ? (
    <Badge variant="info">
      <Spinner aria-hidden="true" className="size-3" />
      同步中
    </Badge>
  ) : runtime.status === 'error' ? (
    <Badge variant="error">同步异常</Badge>
  ) : (
    <Badge variant="success">已开启</Badge>
  )

  return (
    <PageSection
      description={config.enabled ? '使用同步码加密同步收藏、观看进度与偏好' : '无需注册账号，使用同步码加密同步收藏、观看进度与偏好'}
      title="跨设备同步"
    >
      {!config.enabled ? (
        <SegmentedList>
          <SegmentedListItem
            description="生成专属同步码，自动将本机数据加密同步至云端"
            icon={<CloudSyncIcon />}
            title="开启云同步"
            trailing={
              <Button loading={busy} onClick={handleEnable} size="sm" type="button">
                开启同步
              </Button>
            }
          />
          <SegmentedListItem
            description="输入或粘贴其他设备的同步码，与本机数据自动合并"
            icon={<KeyIcon />}
            title="绑定已有同步码"
            trailing={
              <Button onClick={() => setBindOpen(true)} size="sm" type="button" variant="secondary">
                输入同步码
              </Button>
            }
          />
        </SegmentedList>
      ) : (
        <SegmentedList>
          <SegmentedListItem
            description={runtime.status === 'error' ? runtime.error : `上次同步：${formatSyncedAt(config.lastSyncedAt)}`}
            icon={<CloudSyncIcon />}
            title={
              <span className="inline-flex items-center gap-2">
                同步状态
                {statusBadge}
              </span>
            }
            trailing={
              <Button loading={busy} onClick={handleSyncNow} size="sm" type="button" variant="secondary">
                立即同步
              </Button>
            }
          />
          <SegmentedListItem
            description={
              <button
                className="cursor-pointer font-mono text-xs tabular-nums underline-offset-2 hover:underline"
                onClick={() => setCodeVisible((prev) => !prev)}
                title={codeVisible ? '点击隐藏同步码' : '点击显示完整同步码'}
                type="button"
              >
                {codeVisible ? config.syncCode : maskSyncCode(config.syncCode)}
              </button>
            }
            icon={<KeyIcon />}
            title="同步码"
            trailing={
              <>
                <CopyButton label="复制同步码" value={config.syncCode} />
                <Button onClick={() => setCodeOpen(true)} size="sm" type="button" variant="secondary">
                  <QrCodeIcon aria-hidden="true" />
                  扫码绑定
                </Button>
              </>
            }
          />

          {SCOPE_ITEMS.map((item) => (
            <SegmentedListSwitchItem
              checked={config.scope[item.key]}
              description={item.description}
              icon={item.icon}
              key={item.key}
              onCheckedChange={(checked) => toggleScope(item.key, checked)}
              title={item.title}
            />
          ))}

          <SegmentedListItem
            description="仅移除本机同步码，保留本机与云端数据"
            icon={<CloudOffIcon />}
            title="断开此设备"
            trailing={
              <Button onClick={() => setDisconnect('disconnect')} size="sm" type="button" variant="secondary">
                断开
              </Button>
            }
          />
          <SegmentedListItem
            description="将永久删除云端加密数据并断开本机同步，本机数据不受影响"
            icon={<DeleteForeverIcon />}
            title="清除云端数据并断开"
            trailing={
              <Button onClick={() => setDisconnect('delete')} size="sm" type="button" variant="destructive-outline">
                清除并断开
              </Button>
            }
          />
        </SegmentedList>
      )}

      <QrCodeDialog onOpenChange={setCodeOpen} open={codeOpen} syncCode={config.syncCode} />
      <BindDialog onOpenChange={setBindOpen} open={bindOpen} />

      <AlertDialog onOpenChange={(open) => !open && setDisconnect(null)} open={disconnect !== null}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {disconnect === 'delete' ? '清除云端数据并断开？' : '断开此设备？'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {disconnect === 'delete'
                ? '将永久删除云端加密数据并断开本机同步，本机数据不受影响。'
                : '仅移除本机同步码，保留本机与云端数据。'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button type="button" variant="ghost" />}>取消</AlertDialogClose>
            <AlertDialogClose
              onClick={handleDisconnect}
              render={<Button type="button" variant={disconnect === 'delete' ? 'destructive' : 'default'} />}
            >
              {disconnect === 'delete' ? '清除并断开' : '断开'}
            </AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </PageSection>
  )
}
