import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from '@/components/ui/dialog'
import { toastManager } from '@/components/ui/toast'
import { extractSyncCode, getSyncConfig, useSyncConfig } from '@/lib/sync-config'
import { isValidSyncCode, normalizeSyncCode } from '@/lib/sync-crypto'

type ToastOptions = Parameters<typeof toastManager.add>[0]

/** ToastProvider 在挂载 effect 之后才订阅 manager，挂载当帧发出的 Toast 会被丢弃，需延后。 */
function notifyAfterMount(options: ToastOptions) {
  window.setTimeout(() => toastManager.add(options), 0)
}

/**
 * 负责两件事：已开启同步时启动后台调度器；处理扫码打开的 `#sync=…` 绑定链接。
 * 同步引擎按需动态加载，不进入首屏包。
 */
export function SyncController() {
  const { enabled, syncCode } = useSyncConfig()
  const [pendingCode, setPendingCode] = useState<string | null>(null)
  const [binding, setBinding] = useState(false)
  const active = enabled && syncCode !== ''

  useEffect(() => {
    if (!active) return
    let stopped = false
    let stop: (() => void) | undefined
    void import('@/lib/sync-engine').then((engine) => {
      if (stopped) return
      stop = engine.startSyncScheduler()
    })
    return () => {
      stopped = true
      stop?.()
    }
  }, [active])

  useEffect(() => {
    const hash = window.location.hash
    if (!hash.startsWith('#sync=')) return
    const code = extractSyncCode(hash)
    // 同步码即密钥，不能留在地址栏与历史记录里。
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    // 水合首轮提交拿到的是服务端默认配置，这里必须直接读本地存储。
    const { enabled, syncCode } = getSyncConfig()
    if (!isValidSyncCode(code)) {
      notifyAfterMount({ title: '绑定链接中的同步码无效', type: 'error' })
    } else if (enabled && normalizeSyncCode(syncCode) === normalizeSyncCode(code)) {
      notifyAfterMount({ title: '此设备已绑定该同步码', type: 'info' })
    } else {
      setPendingCode(code)
    }
  }, [])

  const confirmBind = async () => {
    const code = pendingCode
    if (code === null) return
    setBinding(true)
    try {
      await (await import('@/lib/sync-engine')).bindSyncCode(code)
      toastManager.add({ title: '已绑定并完成首次同步', type: 'success' })
      setPendingCode(null)
    } catch (error) {
      toastManager.add({
        title: '绑定失败',
        description: error instanceof Error ? error.message : undefined,
        type: 'error',
      })
    } finally {
      setBinding(false)
    }
  }

  return (
    <Dialog onOpenChange={(open) => !open && setPendingCode(null)} open={pendingCode !== null}>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{active ? '切换同步码？' : '绑定同步码？'}</DialogTitle>
          <DialogDescription>
            {active
              ? '此设备当前已绑定其他同步码，确认后将切换至新的同步码并合并数据。'
              : '检测到同步绑定链接，是否将此设备绑定到该同步码并与云端数据合并？'}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button type="button" variant="ghost" />}>取消</DialogClose>
          <Button loading={binding} onClick={confirmBind} type="button">
            绑定
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  )
}
