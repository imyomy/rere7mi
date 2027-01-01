import { useEffect, useRef, useState } from 'react'
import ArrowDownIcon from '~icons/material-symbols/arrow-downward-rounded'
import ArrowUpIcon from '~icons/material-symbols/arrow-upward-rounded'
import CloseIcon from '~icons/material-symbols/close-rounded'
import SearchIcon from '~icons/material-symbols/search-rounded'
import TuneIcon from '~icons/material-symbols/tune-rounded'
import { Button } from '@/components/ui/button'
import {
  ConnectedButtonGroup,
  ConnectedButtonGroupItem,
} from '@/components/ui/button-group'
import {
  Drawer,
  DrawerClose,
  DrawerFooter,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer'
import { Input } from '@/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'
import {
  Menu,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from '@/components/ui/menu'
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tooltip, TooltipPopup, TooltipTrigger } from '@/components/ui/tooltip'
import { formatCount } from '@/lib/format'
import type { ArchiveListResult, ArchiveSortBy, ArchiveView, SortOrder } from '@/lib/upstream'
import type { ArchiveSearch } from '@/routes/index'

interface FilterDraft {
  year?: string
  startDate?: string
  endDate?: string
}

interface ArchiveToolbarProps {
  result: ArchiveListResult
  search: ArchiveSearch
  onUpdate: (patch: Partial<ArchiveSearch>, options?: { replace?: boolean }) => void
  onClear: () => void
}

const SESSION_SORT_ITEMS: ReadonlyArray<{ value: ArchiveSortBy; label: string }> = [
  { value: 'date', label: '日期' },
  { value: 'title', label: '标题' },
  { value: 'size', label: '大小' },
  { value: 'parts', label: '分段数' },
]

const FILE_SORT_ITEMS: ReadonlyArray<{ value: ArchiveSortBy; label: string }> = [
  { value: 'date', label: '日期' },
  { value: 'title', label: '标题' },
  { value: 'size', label: '大小' },
]

function isArchiveSortBy(value: string): value is ArchiveSortBy {
  return value === 'date' || value === 'title' || value === 'size' || value === 'parts'
}

function isSortOrder(value: string): value is SortOrder {
  return value === 'asc' || value === 'desc'
}

function FilterDrawer({
  availableYears,
  values,
  onApply,
}: {
  availableYears: string[]
  values: FilterDraft
  onApply: (next: FilterDraft) => void
}) {
  const [draft, setDraft] = useState<FilterDraft>(values)
  const active = Boolean(values.year || values.startDate || values.endDate)
  const yearItems = [
    { value: '', label: '全部年份' },
    ...availableYears.map((year) => ({ value: year, label: `${year} 年` })),
  ]

  return (
    <Drawer
      onOpenChange={(open) => {
        if (open) setDraft(values)
      }}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <DrawerTrigger
              render={
                <Button
                  aria-label="筛选"
                  size="icon-sm"
                  variant={active ? 'default' : 'ghost'}
                />
              }
            />
          }
        >
          <TuneIcon aria-hidden="true" />
        </TooltipTrigger>
        <TooltipPopup>筛选</TooltipPopup>
      </Tooltip>
      <DrawerPopup className="mx-auto max-w-lg" showBar>
        <DrawerHeader>
          <DrawerTitle>筛选</DrawerTitle>
        </DrawerHeader>
        <DrawerPanel>
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-4">
              <span className="font-medium text-sm">年份</span>
              <Select
                items={yearItems}
                onValueChange={(value) =>
                  setDraft((prev) => ({ ...prev, year: value || undefined }))
                }
                value={draft.year ?? ''}
              >
                <SelectTrigger aria-label="筛选年份" className="w-full min-w-0">
                  <SelectValue placeholder="全部年份" />
                </SelectTrigger>
                <SelectPopup
                  alignItemWithTrigger={false}
                  className="w-(--anchor-width) max-w-(--available-width)"
                >
                  {yearItems.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            </div>
            <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-4">
              <label className="font-medium text-sm" htmlFor="archive-filter-start-date">
                开始日期
              </label>
              <Input
                aria-label="开始日期"
                id="archive-filter-start-date"
                onChange={(event) =>
                  setDraft((prev) => ({ ...prev, startDate: event.target.value || undefined }))
                }
                type="date"
                value={draft.startDate ?? ''}
              />
            </div>
            <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-4">
              <label className="font-medium text-sm" htmlFor="archive-filter-end-date">
                结束日期
              </label>
              <Input
                aria-label="结束日期"
                id="archive-filter-end-date"
                onChange={(event) =>
                  setDraft((prev) => ({ ...prev, endDate: event.target.value || undefined }))
                }
                type="date"
                value={draft.endDate ?? ''}
              />
            </div>
          </div>
        </DrawerPanel>
        <DrawerFooter className="flex-row items-center justify-between">
          <Button
            onClick={() => setDraft({ year: undefined, startDate: undefined, endDate: undefined })}
            variant="ghost"
          >
            重置
          </Button>
          <DrawerClose render={<Button onClick={() => onApply(draft)} />}>
            应用筛选
          </DrawerClose>
        </DrawerFooter>
      </DrawerPopup>
    </Drawer>
  )
}

export function ArchiveToolbar({ result, search, onUpdate, onClear }: ArchiveToolbarProps) {
  const view: ArchiveView = search.view ?? 'sessions'
  const urlQuery = search.search ?? ''
  const [query, setQuery] = useState(urlQuery)
  const composingRef = useRef(false)
  const timerRef = useRef<number | null>(null)
  const lastCommittedRef = useRef(urlQuery)

  useEffect(() => {
    if (urlQuery !== lastCommittedRef.current) {
      lastCommittedRef.current = urlQuery
      setQuery(urlQuery)
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
    }
  }, [urlQuery])

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    }
  }, [])

  const commitSearch = (raw: string) => {
    const trimmed = raw.trim()
    if (trimmed === lastCommittedRef.current) return
    lastCommittedRef.current = trimmed
    onUpdate({ search: trimmed || undefined, page: undefined }, { replace: true })
  }

  const scheduleSearch = (next: string) => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      commitSearch(next)
    }, 250)
  }

  const sortItems = view === 'sessions' ? SESSION_SORT_ITEMS : FILE_SORT_ITEMS
  const effectiveSortBy: ArchiveSortBy =
    view === 'files' && search.sortBy === 'parts' ? 'date' : (search.sortBy ?? 'date')
  const effectiveSortOrder: SortOrder =
    search.sortOrder ?? (effectiveSortBy === 'title' ? 'asc' : 'desc')
  const sortLabel = sortItems.find((item) => item.value === effectiveSortBy)?.label ?? '日期'
  const Arrow = effectiveSortOrder === 'asc' ? ArrowUpIcon : ArrowDownIcon

  const countText = `${formatCount(result.total)} ${view === 'sessions' ? '场' : '个文件'}`
  const filterValues: FilterDraft = {
    year: search.year,
    startDate: search.startDate,
    endDate: search.endDate,
  }
  const activeChips: Array<{ key: keyof FilterDraft; label: string; ariaLabel: string }> = []
  if (search.year) {
    activeChips.push({
      key: 'year',
      label: `${search.year} 年`,
      ariaLabel: `移除年份筛选：${search.year} 年`,
    })
  }
  if (search.startDate) {
    activeChips.push({
      key: 'startDate',
      label: `自 ${search.startDate}`,
      ariaLabel: `移除开始日期筛选：${search.startDate}`,
    })
  }
  if (search.endDate) {
    activeChips.push({
      key: 'endDate',
      label: `至 ${search.endDate}`,
      ariaLabel: `移除结束日期筛选：${search.endDate}`,
    })
  }
  const hasAnyFilter = Boolean(urlQuery || activeChips.length > 0)

  return (
    <div className="@container flex flex-col gap-2">
      <div className="flex flex-col gap-2 @4xl:flex-row @4xl:items-center @4xl:gap-4">
        <InputGroup className="@4xl:max-w-md" variant="pill">
          <InputGroupAddon>
            <SearchIcon aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            aria-label="搜索录播"
            onChange={(event) => {
              const next = event.target.value
              setQuery(next)
              if (!composingRef.current) scheduleSearch(next)
            }}
            onCompositionEnd={(event) => {
              composingRef.current = false
              scheduleSearch(event.currentTarget.value)
            }}
            onCompositionStart={() => {
              composingRef.current = true
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !composingRef.current) {
                if (timerRef.current !== null) {
                  window.clearTimeout(timerRef.current)
                  timerRef.current = null
                }
                commitSearch(query)
              }
            }}
            placeholder="搜索"
            type="search"
            value={query}
          />
          <InputGroupAddon
            align="inline-end"
            className="has-[>button]:me-0 has-[>button]:pe-1"
          >
            <span
              className="shrink-0 whitespace-nowrap text-muted-foreground text-xs tabular-nums"
              role="status"
            >
              {countText}
            </span>
            <FilterDrawer
              availableYears={result.availableYears}
              onApply={(next) =>
                onUpdate({
                  year: next.year,
                  startDate: next.startDate,
                  endDate: next.endDate,
                  page: undefined,
                })
              }
              values={filterValues}
            />
          </InputGroupAddon>
        </InputGroup>

        <div className="flex shrink-0 flex-wrap items-center gap-2 @4xl:grow @4xl:flex-nowrap">
          <Menu>
            <MenuTrigger
              render={
                <Button
                  aria-label={`排序：${sortLabel}，${effectiveSortOrder === 'asc' ? '升序' : '降序'}`}
                  className="@max-xl:px-2"
                  variant="ghost"
                />
              }
            >
              {sortLabel}
              <Arrow aria-hidden="true" />
            </MenuTrigger>
            <MenuPopup align="start">
              <MenuRadioGroup
                aria-label="排序方式"
                onValueChange={(value) => {
                  if (typeof value !== 'string' || !isArchiveSortBy(value)) return
                  onUpdate({
                    sortBy: value === 'date' ? undefined : value,
                    page: undefined,
                  })
                }}
                value={effectiveSortBy}
              >
                {sortItems.map((item) => (
                  <MenuRadioItem key={item.value} value={item.value}>
                    {item.label}
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
              <MenuSeparator />
              <MenuRadioGroup
                aria-label="排列顺序"
                onValueChange={(value) => {
                  if (typeof value !== 'string' || !isSortOrder(value)) return
                  onUpdate({
                    sortOrder: value,
                    page: undefined,
                  })
                }}
                value={effectiveSortOrder}
              >
                <MenuRadioItem value="desc">
                  <ArrowDownIcon aria-hidden="true" />
                  降序
                </MenuRadioItem>
                <MenuRadioItem value="asc">
                  <ArrowUpIcon aria-hidden="true" />
                  升序
                </MenuRadioItem>
              </MenuRadioGroup>
            </MenuPopup>
          </Menu>

          <div className="ms-auto">
            <ConnectedButtonGroup<ArchiveView>
              aria-label="浏览模式"
              onValueChange={(nextView) => {
                onUpdate({
                  view: nextView === 'sessions' ? undefined : nextView,
                  sortBy: nextView === 'files' && search.sortBy === 'parts' ? undefined : search.sortBy,
                  page: undefined,
                })
              }}
              size="sm"
              value={view}
            >
              <ConnectedButtonGroupItem value="sessions">按场次</ConnectedButtonGroupItem>
              <ConnectedButtonGroupItem value="files">全部文件</ConnectedButtonGroupItem>
            </ConnectedButtonGroup>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 px-1 text-muted-foreground text-xs empty:hidden">
        {activeChips.map((chip) => (
          <Button
            aria-label={chip.ariaLabel}
            className="min-w-0 max-w-full bg-primary/10 text-primary"
            key={chip.key}
            onClick={() => onUpdate({ [chip.key]: undefined, page: undefined })}
            size="sm"
            variant="ghost"
          >
            <span className="truncate">{chip.label}</span>
            <CloseIcon aria-hidden="true" />
          </Button>
        ))}
        {hasAnyFilter && (
          <Button onClick={onClear} size="sm" variant="ghost">
            清除
          </Button>
        )}
      </div>
    </div>
  )
}
