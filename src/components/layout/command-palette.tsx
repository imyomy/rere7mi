import { useRouter } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import type { ComponentType, KeyboardEvent, SVGProps } from 'react'
import {
  ArchiveIcon,
  FavoritesIcon,
  OverviewIcon,
  SettingsIcon,
  ThemeToggleIcon,
} from '@/components/icons'
import {
  Command,
  CommandCollection,
  CommandDialog,
  CommandDialogPopup,
  CommandEmpty,
  CommandFooter,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPanel,
  CommandSeparator,
} from '@/components/ui/command'
import { Kbd } from '@/components/ui/kbd'
import { Spinner } from '@/components/ui/spinner'
import { formatDate, formatTime } from '@/lib/format'
import { useTheme } from '@/lib/theme'
import type { QuickSearchResult } from '@/lib/upstream'
import { searchQuickArchive } from '@/server/records'

const SEARCH_DEBOUNCE_MS = 250
const RESULT_LIMIT = 8

interface CommandEntry {
  kind: 'command'
  id: string
  label: string
  keywords: string
  icon: ComponentType<SVGProps<SVGSVGElement>>
  onSelect: () => void
}

interface RecordEntry {
  kind: 'session' | 'file'
  id: string
  label: string
  subtitle: string
  record: string
}

type PaletteItem = CommandEntry | RecordEntry

interface PaletteGroup {
  id: string
  value: string
  items: PaletteItem[]
}

function LightThemeIcon(props: SVGProps<SVGSVGElement>) {
  return <ThemeToggleIcon {...props} mode="light" />
}

function DarkThemeIcon(props: SVGProps<SVGSVGElement>) {
  return <ThemeToggleIcon {...props} mode="dark" />
}

function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])

  return debounced
}

/** 导航与外观命令在本地按关键字过滤；录播结果由服务端匹配，不再二次过滤。 */
function isCommandEntry(item: unknown): item is CommandEntry {
  return typeof item === 'object' && item !== null && 'kind' in item && item.kind === 'command'
}

function matchesItem(item: unknown, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q || !isCommandEntry(item)) return true
  return `${item.label} ${item.keywords}`.toLowerCase().includes(q)
}

function itemToLabel(item: unknown): string {
  return typeof item === 'object' && item !== null && 'label' in item
    ? String(item.label)
    : ''
}

/** 输入法组合期间让回车与 Esc 交给输入法处理，避免误选或误关。 */
function guardComposition(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== 'Enter' && event.key !== 'Escape') return
  if (event.nativeEvent.isComposing || event.keyCode === 229) {
    event.stopPropagation()
  }
}

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const router = useRouter()
  const { resolvedTheme, setTheme } = useTheme()
  const [query, setQuery] = useState('')
  const debouncedQuery = useDebouncedValue(query.trim(), SEARCH_DEBOUNCE_MS)

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        onOpenChange(!open)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onOpenChange])

  useEffect(() => {
    if (!open) setQuery('')
  }, [open])

  const search = useQuery({
    queryKey: ['quick-search', debouncedQuery],
    queryFn: async (): Promise<QuickSearchResult> =>
      searchQuickArchive({ data: { query: debouncedQuery } }),
    enabled: open && debouncedQuery.length > 0,
    staleTime: 60_000,
  })

  const groups = useMemo<PaletteGroup[]>(() => {
    const commands: PaletteGroup[] = [
      {
        id: 'navigation',
        value: '导航',
        items: [
          {
            kind: 'command',
            id: 'nav-archive',
            label: '录播',
            keywords: 'archive records live 录播 首页 直播',
            icon: ArchiveIcon,
            onSelect: () => void router.navigate({ to: '/' }),
          },
          {
            kind: 'command',
            id: 'nav-overview',
            label: '概览',
            keywords: 'overview dashboard stats 概览 统计',
            icon: OverviewIcon,
            onSelect: () => void router.navigate({ to: '/overview' }),
          },
          {
            kind: 'command',
            id: 'nav-favorites',
            label: '收藏',
            keywords: 'favorites bookmark star 收藏 喜欢',
            icon: FavoritesIcon,
            onSelect: () => void router.navigate({ to: '/favorites' }),
          },
          {
            kind: 'command',
            id: 'nav-settings',
            label: '设置',
            keywords: 'settings appearance monet 设置 外观 主题',
            icon: SettingsIcon,
            onSelect: () => void router.navigate({ to: '/settings' }),
          },
        ],
      },
      {
        id: 'appearance',
        value: '外观',
        items: [
          {
            kind: 'command',
            id: 'theme-toggle',
            label: resolvedTheme === 'dark' ? '切换到浅色外观' : '切换到深色外观',
            keywords: 'theme light dark 外观 浅色 深色 夜间',
            icon: resolvedTheme === 'dark' ? LightThemeIcon : DarkThemeIcon,
            onSelect: () => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark'),
          },
        ],
      },
    ]

    const data = debouncedQuery ? search.data : undefined
    if (!data) return commands

    const records: PaletteItem[] = [
      ...data.sessions.slice(0, RESULT_LIMIT).map<RecordEntry>((session) => ({
        kind: 'session',
        id: `session:${session.key}`,
        label: session.title,
        subtitle: `${formatDate(session.date)} · ${session.partCount} 个分段`,
        record: session.primaryRecordPath,
      })),
      ...data.files.slice(0, RESULT_LIMIT).map<RecordEntry>((file) => ({
        kind: 'file',
        id: `file:${file.relativePath}`,
        label: file.title,
        subtitle: `${formatDate(file.date)} ${formatTime(file.time)}`,
        record: file.relativePath,
      })),
    ]
    return records.length
      ? [{ id: 'records', value: '录播', items: records }, ...commands]
      : commands
  }, [debouncedQuery, search.data, resolvedTheme, router, setTheme])

  const handleSelect = (item: PaletteItem) => {
    onOpenChange(false)
    if (item.kind === 'command') {
      item.onSelect()
      return
    }
    void router.navigate({ to: '/watch', search: { record: item.record } })
  }

  const isSearching = debouncedQuery.length > 0 && search.isFetching
  const emptyText = isSearching
    ? '正在搜索录播…'
    : search.isError
      ? '搜索失败，请稍后重试'
      : '未找到匹配的结果'

  return (
    <CommandDialog onOpenChange={onOpenChange} open={open}>
      <CommandDialogPopup
        className="max-h-[min(30rem,75dvh)]"
        onKeyDownCapture={guardComposition}
      >
        <Command
          filter={matchesItem}
          items={groups}
          itemToStringValue={itemToLabel}
          onValueChange={(value, eventDetails) => {
            if (eventDetails.reason !== 'item-press') setQuery(value)
          }}
          value={query}
        >
          <CommandInput
            aria-label="搜索录播或命令"
            clearProps={{ 'aria-label': '清空搜索' }}
            placeholder="搜索直播标题、日期或命令"
            showClear
            {...(isSearching ? { startAddon: <Spinner className="size-4" /> } : {})}
          />
          <CommandPanel className="flex flex-col">
            <CommandEmpty>{emptyText}</CommandEmpty>
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <CommandList>
                {(group: PaletteGroup, index: number) => (
                  <div key={group.id}>
                    {index > 0 && <CommandSeparator />}
                    <CommandGroup items={group.items}>
                      <CommandGroupLabel>{group.value}</CommandGroupLabel>
                      <CommandCollection>
                        {(item: PaletteItem) => (
                          <CommandItem
                            key={item.id}
                            onClick={() => handleSelect(item)}
                            value={item}
                          >
                            {item.kind === 'command' ? (
                              <>
                                <item.icon aria-hidden="true" />
                                <span className="truncate">{item.label}</span>
                              </>
                            ) : (
                              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                <span className="truncate font-medium leading-snug" title={item.label}>
                                  {item.label}
                                </span>
                                <span
                                  className="truncate font-normal text-muted-foreground text-xs leading-snug"
                                  title={item.subtitle}
                                >
                                  {item.subtitle}
                                </span>
                              </span>
                            )}
                          </CommandItem>
                        )}
                      </CommandCollection>
                    </CommandGroup>
                  </div>
                )}
              </CommandList>
            </div>
          </CommandPanel>
          <CommandFooter>
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1">
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd>
                <span className="ms-0.5">选择</span>
              </span>
              <span className="flex items-center gap-1">
                <Kbd>↵</Kbd>
                <span className="ms-0.5">打开</span>
              </span>
            </div>
            <span className="flex items-center gap-1">
              <Kbd>Esc</Kbd>
              <span className="ms-0.5">关闭</span>
            </span>
          </CommandFooter>
        </Command>
      </CommandDialogPopup>
    </CommandDialog>
  )
}
