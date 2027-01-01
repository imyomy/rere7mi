import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, ReactNode } from 'react'
import BlockIcon from '~icons/material-symbols/block'
import CloudDownloadIcon from '~icons/material-symbols/cloud-download-outline-rounded'
import CloudUploadIcon from '~icons/material-symbols/cloud-upload-outline-rounded'
import ContrastIcon from '~icons/material-symbols/contrast'
import MonitorIcon from '~icons/material-symbols/desktop-windows-outline-rounded'
import AreaIcon from '~icons/material-symbols/aspect-ratio-rounded'
import NetworkCheckIcon from '~icons/material-symbols/network-check-rounded'
import NextIcon from '~icons/material-symbols/playlist-play-rounded'
import RotateCcwIcon from '~icons/material-symbols/restart-alt-rounded'
import SubtitleIcon from '~icons/material-symbols/subtitles-outline-rounded'
import SwatchBookIcon from '~icons/material-symbols/style-outline'
import LanIcon from '~icons/material-symbols/lan-outline-rounded'
import SpeedIcon from '~icons/material-symbols/speed-outline-rounded'
import FontSizeIcon from '~icons/material-symbols/text-fields-rounded'
import VibrationIcon from '~icons/material-symbols/mobile-vibrate-rounded'
import OpacityIcon from '~icons/material-symbols/visibility-outline-rounded'
import { PaletteIcon, ThemeToggleIcon } from '@/components/icons'
import { ColorPicker, ColorSwatch } from '@/components/color-picker'
import { PageSection } from '@/components/layout/page-section'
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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  ConnectedButtonGroup,
  ConnectedButtonGroupItem,
} from '@/components/ui/button-group'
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
import {
  SegmentedList,
  SegmentedListItem,
  SegmentedListActionItem,
  SegmentedListSwitchItem,
} from '@/components/ui/segmented-list'
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { toastManager } from '@/components/ui/toast'
import { pickRecommendedCdn, probeCdnNode } from '@/lib/cdn-speed-test'
import type { CdnSpeedResult } from '@/lib/cdn-speed-test'
import { cn } from '@/lib/utils'
import { DEFAULT_MONET_CONFIG, MONET_SEED_PRESETS } from '@/lib/monet-config'
import { useFavorites, usePreferences, useWatchHistory } from '@/lib/storage'
import type { UserPreferences } from '@/lib/storage'
import { useTheme } from '@/lib/theme'
import type { ThemeMode } from '@/lib/theme'
import { CDN_NODES } from '@/lib/upstream'
import type { CdnId, CdnNode } from '@/lib/upstream'
import { SyncSection } from '@/features/settings/sync-section'

// 备份编解码与同步引擎共用一套合并逻辑，按需加载。
const loadEngine = () => import('@/lib/sync-engine')

type ContrastValue = '0' | '0.5' | '1'
type DanmakuAreaValue = '0.25' | '0.5' | '0.75' | '1'
type PreferredCdnValue = CdnId | 'auto'

const RATE_OPTIONS: Record<string, string> = {
  '0.5': '0.5x',
  '0.75': '0.75x',
  '1': '1x',
  '1.25': '1.25x',
  '1.5': '1.5x',
  '2': '2x',
}

const CDN_OPTIONS: ReadonlyArray<{ value: PreferredCdnValue; label: string }> = [
  { value: 'auto', label: '自动选择' },
  { value: 'cdn3', label: 'CDN3' },
  { value: 'cdn', label: 'CDN1' },
  { value: 'cdn2', label: 'CDN2' },
]

const DANMAKU_AREA_OPTIONS: ReadonlyArray<{ value: DanmakuAreaValue; label: string }> = [
  { value: '0.25', label: '1/4 屏' },
  { value: '0.5', label: '半屏' },
  { value: '0.75', label: '3/4 屏' },
  { value: '1', label: '全屏' },
]

const PREVIEW_SWATCHES: ReadonlyArray<{
  label: string
  swatchClassName: string
}> = [
  { label: '主色', swatchClassName: 'bg-primary' },
  { label: '选中', swatchClassName: 'bg-selected' },
  { label: '次级', swatchClassName: 'bg-secondary' },
  { label: '底色', swatchClassName: 'bg-background ring-1 ring-border/60' },
  { label: '侧栏', swatchClassName: 'bg-sidebar' },
  { label: '成功', swatchClassName: 'bg-success' },
  { label: '警告', swatchClassName: 'bg-warning' },
  { label: '危险', swatchClassName: 'bg-destructive' },
]

function formatSpeed(speedMBps: number | null): string {
  if (!speedMBps || speedMBps <= 0) return '< 1 KB/s'
  if (speedMBps >= 1) return `${speedMBps.toFixed(1)} MB/s`
  return `${Math.round(speedMBps * 1024)} KB/s`
}

function toContrastValue(level: number): ContrastValue {
  if (level >= 0.75) return '1'
  if (level >= 0.25) return '0.5'
  return '0'
}

/** 需要确认的不可恢复操作，按钮放在设置行右侧。 */
function ConfirmButton({
  title,
  description,
  confirmLabel,
  disabled,
  onConfirm,
}: {
  title: string
  description: string
  confirmLabel: string
  disabled?: boolean
  onConfirm: () => void
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger
        disabled={disabled}
        render={<Button size="sm" type="button" variant="destructive-outline" />}
      >
        {confirmLabel}
      </AlertDialogTrigger>
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button type="button" variant="ghost" />}>
            取消
          </AlertDialogClose>
          <AlertDialogClose
            onClick={onConfirm}
            render={<Button type="button" variant="destructive" />}
          >
            {confirmLabel}
          </AlertDialogClose>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  )
}

function AppearanceSection() {
  const { theme, resolvedTheme, setTheme, monet, setMonet, resetMonet } =
    useTheme()
  const colorsDisabled = !monet.enabled
  const isPresetSelected = MONET_SEED_PRESETS.some(
    (preset) => preset.hex.toLowerCase() === monet.seedColor.toLowerCase(),
  )
  const isDefaultMonet =
    monet.enabled === DEFAULT_MONET_CONFIG.enabled &&
    monet.seedColor.toLowerCase() ===
      DEFAULT_MONET_CONFIG.seedColor.toLowerCase() &&
    toContrastValue(monet.contrastLevel) ===
      toContrastValue(DEFAULT_MONET_CONFIG.contrastLevel)

  const handleReset = () => {
    resetMonet()
    toastManager.add({
      title: '已恢复默认色彩设置',
      type: 'success',
    })
  }

  return (
    <>
      <PageSection title="外观">
        <SegmentedList>
          <SegmentedListItem
            icon={<ThemeToggleIcon mode={resolvedTheme} />}
            title="外观模式"
            trailing={
              <ConnectedButtonGroup<ThemeMode>
                aria-label="外观模式"
                onValueChange={(value) => setTheme(value)}
                size="sm"
                value={theme}
              >
                <ConnectedButtonGroupItem value="light">
                  <ThemeToggleIcon mode="light" />
                  <span>浅色</span>
                </ConnectedButtonGroupItem>
                <ConnectedButtonGroupItem value="dark">
                  <ThemeToggleIcon mode="dark" />
                  <span>深色</span>
                </ConnectedButtonGroupItem>
                <ConnectedButtonGroupItem value="system">
                  <MonitorIcon aria-hidden="true" />
                  <span>跟随系统</span>
                </ConnectedButtonGroupItem>
              </ConnectedButtonGroup>
            }
          />

          <SegmentedListSwitchItem
            checked={monet.enabled}
            description="界面配色跟随所选主题色"
            icon={<PaletteIcon active={monet.enabled} />}
            onCheckedChange={(enabled) => setMonet({ enabled })}
            title="动态色彩"
          />

          <SegmentedListItem
            icon={<SwatchBookIcon />}
            title="主题色"
            trailing={
              <div className="flex flex-wrap items-center gap-2">
                {MONET_SEED_PRESETS.map((preset) => (
                  <ColorSwatch
                    color={preset.hex}
                    disabled={colorsDisabled}
                    key={preset.hex}
                    label={preset.name}
                    onClick={() => setMonet({ seedColor: preset.hex })}
                    selected={
                      !colorsDisabled &&
                      monet.seedColor.toLowerCase() === preset.hex.toLowerCase()
                    }
                  />
                ))}
                <ColorPicker
                  disabled={colorsDisabled}
                  label="自定义主题色"
                  onValueChange={(hex) => setMonet({ seedColor: hex })}
                  selected={!colorsDisabled && !isPresetSelected}
                  value={monet.seedColor}
                />
              </div>
            }
          />

          <SegmentedListItem
            icon={<ContrastIcon />}
            title="对比度"
            trailing={
              <ConnectedButtonGroup<ContrastValue>
                aria-label="对比度"
                disabled={colorsDisabled}
                onValueChange={(value) =>
                  setMonet({ contrastLevel: Number(value) })
                }
                size="sm"
                value={toContrastValue(monet.contrastLevel)}
              >
                <ConnectedButtonGroupItem value="0">
                  标准
                </ConnectedButtonGroupItem>
                <ConnectedButtonGroupItem value="0.5">
                  中等
                </ConnectedButtonGroupItem>
                <ConnectedButtonGroupItem value="1">
                  高
                </ConnectedButtonGroupItem>
              </ConnectedButtonGroup>
            }
          />

          <SegmentedListItem
            description="还原动态色彩、主题色与对比度为初始值"
            icon={<RotateCcwIcon />}
            title="恢复默认"
            trailing={
              <Button
                disabled={isDefaultMonet}
                onClick={handleReset}
                size="sm"
                type="button"
                variant="secondary"
              >
                还原
              </Button>
            }
          />
        </SegmentedList>
      </PageSection>

      <PageSection title="色板预览">
        <div className="grid grid-cols-4 gap-3 rounded-[20px] bg-card p-4 sm:grid-cols-8">
          {PREVIEW_SWATCHES.map((swatch) => (
            <div
              className="flex flex-col items-center gap-1.5"
              key={swatch.label}
            >
              <div
                className={cn('h-10 w-full rounded-xl', swatch.swatchClassName)}
              />
              <span className="text-muted-foreground text-xs">
                {swatch.label}
              </span>
            </div>
          ))}
        </div>
      </PageSection>
    </>
  )
}

function PlaybackSection({ probePath }: { probePath: string | null }) {
  const { preferences, updatePreferences } = usePreferences()
  const [results, setResults] = useState<CdnSpeedResult[] | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => () => abortRef.current?.abort(), [])

  const hasTested = results !== null
  const testing = results?.some((item) => item.status === 'testing') ?? false
  const allDone = hasTested && !testing
  const recommended = allDone ? pickRecommendedCdn(results) : null
  const recommendedNode = recommended ? CDN_NODES.find((node) => node.id === recommended) ?? null : null

  const selectNode = (node: CdnNode) => {
    updatePreferences({ preferredCdn: node.id })
    toastManager.add({ title: `已切换到 ${node.shortLabel}`, type: 'success' })
  }

  const runSpeedTest = () => {
    if (!probePath) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    setResults(
      CDN_NODES.map((node) => ({
        id: node.id,
        status: 'testing',
        latencyMs: null,
        speedMBps: null,
        error: null,
      })),
    )

    for (const node of CDN_NODES) {
      void probeCdnNode(node, probePath, controller.signal).then((result) => {
        if (controller.signal.aborted) return
        setResults((prev) => prev?.map((item) => (item.id === result.id ? result : item)) ?? prev)
      })
    }
  }

  const speedTestDescription = !hasTested
    ? '测试当前网络到各节点的延迟与下载速度'
    : testing
      ? '正在测试各节点延迟与下载速度…'
      : recommendedNode
        ? `推荐使用 ${recommendedNode.shortLabel}`
        : '所有节点均无法连接'

  return (
    <PageSection description="保存在这台浏览器里，下次打开自动沿用" title="播放与线路">
      <SegmentedList>
        <SegmentedListItem
          icon={<LanIcon />}
          title="首选线路"
          trailing={
            <ConnectedButtonGroup<PreferredCdnValue>
              aria-label="首选线路"
              onValueChange={(value) => updatePreferences({ preferredCdn: value })}
              size="sm"
              value={preferences.preferredCdn}
            >
              {CDN_OPTIONS.map((option) => (
                <ConnectedButtonGroupItem key={option.value} value={option.value}>
                  {option.label}
                </ConnectedButtonGroupItem>
              ))}
            </ConnectedButtonGroup>
          }
        />

        <SegmentedListItem
          description={speedTestDescription}
          icon={<NetworkCheckIcon />}
          title="线路测速"
          trailing={
            <>
              {recommendedNode && preferences.preferredCdn !== recommended && (
                <Button onClick={() => selectNode(recommendedNode)} size="sm" type="button" variant="default">
                  使用推荐
                </Button>
              )}
              <Button
                disabled={!probePath}
                loading={testing}
                onClick={runSpeedTest}
                size="sm"
                type="button"
                variant="secondary"
              >
                {testing ? '测速中…' : hasTested ? '重新测速' : '开始测速'}
              </Button>
            </>
          }
        />

        {hasTested &&
          CDN_NODES.map((node) => {
            const result = results.find((item) => item.id === node.id)
            const isTesting = result?.status === 'testing'
            const isOk = result?.status === 'ok'
            const isRecommended = recommended === node.id
            const isSelected = preferences.preferredCdn === node.id

            return (
              <SegmentedListActionItem
                description={
                  isTesting ? (
                    '正在测速…'
                  ) : isOk ? (
                    <span className="tabular-nums">
                      延迟 {result.latencyMs} ms · 下载 {formatSpeed(result.speedMBps)}
                    </span>
                  ) : (
                    result?.error ?? '无法连接'
                  )
                }
                disabled={!isOk}
                key={node.id}
                onClick={() => selectNode(node)}
                title={
                  <span className="inline-flex items-baseline gap-2">
                    <span>{node.shortLabel}</span>
                    <span className="font-normal text-muted-foreground text-xs">
                      {node.url.replace('https://', '')}
                    </span>
                  </span>
                }
                trailing={
                  isTesting ? (
                    <Spinner aria-hidden="true" />
                  ) : isOk ? (
                    <>
                      {isRecommended && <Badge variant="success">推荐</Badge>}
                      {isSelected && <Badge variant="info">当前</Badge>}
                      {!isRecommended && !isSelected && <Badge variant="secondary">可用</Badge>}
                    </>
                  ) : (
                    <Badge variant="error">不可用</Badge>
                  )
                }
              />
            )
          })}

        <SegmentedListSwitchItem
          checked={preferences.autoPlayNextPart}
          description="同一场直播的分段播完后自动续播"
          icon={<NextIcon />}
          onCheckedChange={(autoPlayNextPart) => updatePreferences({ autoPlayNextPart })}
          title="自动连播下一分段"
        />

        <SegmentedListItem
          icon={<SpeedIcon />}
          title="默认倍速"
          trailing={
            <Select
              items={RATE_OPTIONS}
              onValueChange={(value) => {
                if (value !== null) updatePreferences({ playbackRate: Number(value) })
              }}
              value={String(preferences.playbackRate)}
            >
              <SelectTrigger aria-label="默认倍速" className="w-28" size="sm">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {Object.entries(RATE_OPTIONS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          }
        />

        <SegmentedListSwitchItem
          checked={preferences.vibrationEnabled}
          description="有震动轨道的录播默认开启手柄或手机震动"
          icon={<VibrationIcon />}
          onCheckedChange={(vibrationEnabled) => updatePreferences({ vibrationEnabled })}
          title="震动同步"
        />
      </SegmentedList>
    </PageSection>
  )
}

function SliderRow({
  icon,
  title,
  label,
  display,
  value,
  min,
  max,
  step,
  onChange,
}: {
  icon: ReactNode
  title: string
  label: string
  display: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
}) {
  return (
    <SegmentedListItem
      icon={icon}
      title={title}
      trailing={
        <div className="flex w-full items-center gap-3 sm:w-72">
          <Slider
            aria-label={label}
            max={max}
            min={min}
            onValueChange={(next) => onChange(next as number)}
            step={step}
            value={value}
          />
          <span className="w-12 shrink-0 text-end tabular-nums">{display}</span>
        </div>
      }
    />
  )
}

function DanmakuSection() {
  const { preferences, updatePreferences } = usePreferences()
  const [keywordsOpen, setKeywordsOpen] = useState(false)
  const [keywordsDraft, setKeywordsDraft] = useState('')
  const keywordCount = preferences.danmakuBlockKeywords.length

  const openKeywords = () => {
    setKeywordsDraft(preferences.danmakuBlockKeywords.join('\n'))
    setKeywordsOpen(true)
  }

  const saveKeywords = () => {
    updatePreferences({
      danmakuBlockKeywords: keywordsDraft
        .split('\n')
        .map((keyword) => keyword.trim())
        .filter(Boolean),
    })
    setKeywordsOpen(false)
    toastManager.add({ title: '已保存屏蔽关键词', type: 'success' })
  }

  return (
    <PageSection description="打开录播时的初始弹幕效果" title="弹幕默认设置">
      <SegmentedList>
        <SegmentedListSwitchItem
          checked={preferences.danmakuEnabled}
          icon={<SubtitleIcon />}
          onCheckedChange={(danmakuEnabled) => updatePreferences({ danmakuEnabled })}
          title="默认开启弹幕"
        />

        <SliderRow
          display={`${Math.round(preferences.danmakuOpacity * 100)}%`}
          icon={<OpacityIcon />}
          label="不透明度"
          max={100}
          min={20}
          onChange={(value) => updatePreferences({ danmakuOpacity: value / 100 })}
          step={1}
          title="不透明度"
          value={Math.round(preferences.danmakuOpacity * 100)}
        />

        <SliderRow
          display={`${preferences.danmakuFontSize}px`}
          icon={<FontSizeIcon />}
          label="字体大小"
          max={36}
          min={14}
          onChange={(value) => updatePreferences({ danmakuFontSize: value })}
          step={1}
          title="字体大小"
          value={preferences.danmakuFontSize}
        />

        <SegmentedListItem
          icon={<AreaIcon />}
          title="显示区域"
          trailing={
            <ConnectedButtonGroup<DanmakuAreaValue>
              aria-label="显示区域"
              onValueChange={(value) =>
                updatePreferences({ danmakuArea: Number(value) as UserPreferences['danmakuArea'] })
              }
              size="sm"
              value={String(preferences.danmakuArea) as DanmakuAreaValue}
            >
              {DANMAKU_AREA_OPTIONS.map((option) => (
                <ConnectedButtonGroupItem key={option.value} value={option.value}>
                  {option.label}
                </ConnectedButtonGroupItem>
              ))}
            </ConnectedButtonGroup>
          }
        />

        <SliderRow
          display={`${preferences.danmakuSpeed.toFixed(1)}x`}
          icon={<SpeedIcon />}
          label="滚动速度"
          max={1.6}
          min={0.6}
          onChange={(value) => updatePreferences({ danmakuSpeed: Math.round(value * 10) / 10 })}
          step={0.1}
          title="滚动速度"
          value={preferences.danmakuSpeed}
        />

        <SegmentedListActionItem
          description={keywordCount > 0 ? `已屏蔽 ${keywordCount} 个关键词` : '未屏蔽任何关键词'}
          icon={<BlockIcon />}
          onClick={openKeywords}
          title="屏蔽关键词"
        />
      </SegmentedList>

      <Dialog onOpenChange={setKeywordsOpen} open={keywordsOpen}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>屏蔽关键词</DialogTitle>
            <DialogDescription>每行一个关键词，包含任一关键词的弹幕不会显示。</DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <Textarea
              aria-label="屏蔽关键词"
              onChange={(event) => setKeywordsDraft(event.target.value)}
              placeholder={'输入关键词\n每行一个'}
              rows={8}
              value={keywordsDraft}
            />
          </DialogPanel>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="ghost" />}>取消</DialogClose>
            <Button onClick={saveKeywords} type="button">
              保存
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </PageSection>
  )
}

function LocalDataSection() {
  const { history, clearHistory } = useWatchHistory()
  const { favorites, clearFavorites } = useFavorites()
  const resetPreferences = usePreferences().resetPreferences
  const fileRef = useRef<HTMLInputElement>(null)
  const [importText, setImportText] = useState<string | null>(null)

  const handleReset = () => {
    resetPreferences()
    toastManager.add({ title: '已重置播放与弹幕偏好', type: 'success' })
  }

  const handleExport = async () => {
    const { exportBackupJson } = await loadEngine()
    const now = new Date()
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
    const url = URL.createObjectURL(new Blob([exportBackupJson()], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `rere7mi-backup-${stamp}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // 清空选值，同一文件可重复选择。
    event.target.value = ''
    if (file) setImportText(await file.text())
  }

  const handleImport = async (mode: 'merge' | 'replace') => {
    const text = importText
    setImportText(null)
    if (text === null) return
    try {
      const { favoritesCount, historyCount } = (await loadEngine()).importBackupJson(text, mode)
      toastManager.add({
        title: `已导入 ${favoritesCount} 条收藏、${historyCount} 条观看记录`,
        type: 'success',
      })
    } catch (error) {
      toastManager.add({
        title: '导入失败',
        description: error instanceof SyntaxError ? '备份文件不是有效的 JSON 文件' : error instanceof Error ? error.message : undefined,
        type: 'error',
      })
    }
  }

  return (
    <PageSection description="管理本机浏览器中的收藏、观看记录和备份文件" title="本地数据">
      <SegmentedList>
        <SegmentedListItem
          description="导出为 JSON 文件，可用于换浏览器或手动备份"
          icon={<CloudDownloadIcon />}
          title="导出本地备份"
          trailing={
            <Button onClick={handleExport} size="sm" type="button" variant="secondary">
              导出
            </Button>
          }
        />
        <SegmentedListItem
          description="从备份文件恢复收藏、观看记录与偏好"
          icon={<CloudUploadIcon />}
          title="导入本地备份"
          trailing={
            <>
              <input
                accept="application/json,.json"
                className="hidden"
                onChange={handleFileChange}
                ref={fileRef}
                type="file"
              />
              <Button onClick={() => fileRef.current?.click()} size="sm" type="button" variant="secondary">
                导入
              </Button>
            </>
          }
        />
        <SegmentedListItem
          description={`共 ${history.length} 条记录`}
          title="清除观看历史"
          trailing={
            <ConfirmButton
              confirmLabel="清除"
              description={`只会删除这台浏览器里的 ${history.length} 条观看记录和进度，不影响任何录播文件，删除后无法恢复。`}
              disabled={history.length === 0}
              onConfirm={clearHistory}
              title="清除观看历史？"
            />
          }
        />
        <SegmentedListItem
          description={`共 ${favorites.length} 条收藏`}
          title="清除全部收藏"
          trailing={
            <ConfirmButton
              confirmLabel="清除"
              description={`只会删除这台浏览器里的 ${favorites.length} 条收藏，不影响任何录播文件，删除后无法恢复。`}
              disabled={favorites.length === 0}
              onConfirm={clearFavorites}
              title="清除全部收藏？"
            />
          }
        />
        <SegmentedListItem
          description="线路、倍速、弹幕等设置恢复为初始值，不影响外观、收藏和观看记录"
          title="重置播放与弹幕偏好"
          trailing={
            <Button onClick={handleReset} size="sm" type="button" variant="secondary">
              重置
            </Button>
          }
        />
      </SegmentedList>

      <Dialog onOpenChange={(open) => !open && setImportText(null)} open={importText !== null}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>导入本地备份</DialogTitle>
            <DialogDescription>选择导入方式，收藏、观看记录与偏好都会一并恢复。</DialogDescription>
          </DialogHeader>
          <DialogFooter className="sm:flex-wrap">
            <Button onClick={() => void handleImport('replace')} type="button" variant="outline">
              替换本机数据
            </Button>
            <Button onClick={() => void handleImport('merge')} type="button">
              与现有数据合并（推荐）
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </PageSection>
  )
}

export function SettingsPage({ probePath }: { probePath: string | null }) {
  return (
    <div className="flex flex-col gap-10">
      <AppearanceSection />
      <PlaybackSection probePath={probePath} />
      <DanmakuSection />
      <SyncSection />
      <LocalDataSection />
    </div>
  )
}
