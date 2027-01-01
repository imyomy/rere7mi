import { createServerFn } from '@tanstack/react-start'
import { getVibrationMetaUrl } from '@/lib/upstream'
import type {
  ArchiveListQuery,
  ArchiveListResult,
  ArchiveSortBy,
  LiveRecord,
  LiveSession,
  LiveSessionListItem,
  OverviewStats,
  QuickSearchResult,
  RecordDetailResult,
  SortOrder,
  VibrationMetaPayload,
} from '@/lib/upstream'
import { getArchiveIndex } from './manifest'
import type { ArchiveIndex } from './manifest'

const DEFAULT_PAGE_SIZE = 30
const MAX_PAGE_SIZE = 100
const QUICK_SEARCH_LIMIT = 6

/* ---------- 纯查询：便于单测 ---------- */

/** `YYYY-MM-DD` → `YYYYMMDD`，方便直接与 `record.date` 做字符串比较。 */
const normalizeDate = (value?: string) => value?.replaceAll('-', '')

const matches = (needle: string, ...fields: string[]) =>
  !needle || fields.some((field) => field.toLowerCase().includes(needle))

const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
  allowed.find((item) => item === value)

const positiveInt = (value: number | undefined, fallback: number) => {
  const n = Math.floor(Number(value))
  return n >= 1 ? n : fallback
}

const toSessionSummary = (session: LiveSession) => ({
  key: session.key,
  title: session.title,
  date: session.date,
  primaryRecordPath: session.primaryRecordPath,
})

const stripParts = ({ parts: _parts, ...summary }: LiveSession): LiveSessionListItem => summary

type SessionComparator = (a: LiveSession, b: LiveSession) => number
type RecordComparator = (a: LiveRecord, b: LiveRecord) => number

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

const sessionSorts: Record<ArchiveSortBy, SessionComparator> = {
  date: (a, b) => cmp(a.date, b.date) || cmp(a.startTime, b.startTime) || cmp(a.key, b.key),
  title: (a, b) => a.title.localeCompare(b.title),
  size: (a, b) => a.totalSize - b.totalSize,
  parts: (a, b) => a.partCount - b.partCount,
}

const recordSorts: Record<Exclude<ArchiveSortBy, 'parts'>, RecordComparator> = {
  date: (a, b) => cmp(a.date, b.date) || cmp(a.time, b.time) || cmp(a.filename, b.filename),
  title: (a, b) => a.title.localeCompare(b.title),
  size: (a, b) => a.fileSize - b.fileSize,
}

export function queryArchiveList(index: ArchiveIndex, query: ArchiveListQuery): ArchiveListResult {
  const view = query.view ?? 'sessions'
  const needle = query.search?.trim().toLowerCase() ?? ''
  const start = normalizeDate(query.startDate)
  const end = normalizeDate(query.endDate)
  const inRange = (date: string) => (!start || date >= start) && (!end || date <= end)

  const sessions = view === 'sessions'
    ? index.sessions.filter((session) => {
        const inFilters =
          (!query.year || session.year === query.year) &&
          inRange(session.date)
        if (!inFilters) return false
        return (
          matches(needle, session.title, session.key, session.date) ||
          session.parts.some((part) => matches(needle, part.filename))
        )
      })
    : []
  const files = view === 'files'
    ? index.records.filter(
        (record) =>
          (!query.year || record.year === query.year) &&
          inRange(record.date) &&
          matches(needle, record.title, record.filename, record.date, record.sessionKey),
      )
    : []

  const sortBy = query.sortBy ?? 'date'
  // `parts` 对单个文件没有意义，文件视图下退回按时间排序
  const filesSortBy = sortBy === 'parts' ? 'date' : sortBy
  const order: SortOrder = query.sortOrder ?? (sortBy === 'title' ? 'asc' : 'desc')
  const sort = <T>(list: T[], asc: (a: T, b: T) => number) => {
    list.sort(order === 'asc' ? asc : (a, b) => asc(b, a))
    return list
  }
  if (!(sortBy === 'date' && order === 'desc')) sort(sessions, sessionSorts[sortBy])
  if (!(filesSortBy === 'date' && order === 'desc')) sort(files, recordSorts[filesSortBy])

  const total = view === 'sessions' ? sessions.length : files.length
  const page = positiveInt(query.page, 1)
  const pageSize = Math.min(positiveInt(query.pageSize, DEFAULT_PAGE_SIZE), MAX_PAGE_SIZE)
  const offset = (page - 1) * pageSize
  const slice = <T>(list: T[]) => list.slice(offset, offset + pageSize)

  return {
    view,
    sessions: slice(sessions).map(stripParts),
    files: slice(files),
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
    availableYears: index.availableYears,
    generatedAt: index.overview.generatedAt,
    totalSessions: index.sessions.length,
    totalFiles: index.records.length,
  }
}

function findRecordEntry(index: ArchiveIndex, record: string) {
  const entry = index.recordMap.get(record)
  if (entry) return entry
  try {
    return index.recordMap.get(decodeURIComponent(record))
  } catch {
    return undefined
  }
}

export function queryRecordDetail(index: ArchiveIndex, record: string): RecordDetailResult | null {
  const entry = findRecordEntry(index, record)
  if (!entry) return null
  const { record: found, session, partIndex } = entry
  const sessionIndex = index.sessionIndexMap.get(session.key)
  if (sessionIndex === undefined) return null
  const neighbor = (list: LiveSession[], i: number) => (list[i] ? toSessionSummary(list[i]) : null)
  // index.sessions 按时间降序：索引越大时间越早
  return {
    record: found,
    session,
    partIndex,
    prevPart: session.parts[partIndex - 1] ?? null,
    nextPart: session.parts[partIndex + 1] ?? null,
    prevSession: neighbor(index.sessions, sessionIndex + 1),
    nextSession: neighbor(index.sessions, sessionIndex - 1),
  }
}

export function queryQuickSearch(index: ArchiveIndex, query: string, limit = QUICK_SEARCH_LIMIT): QuickSearchResult {
  const needle = query.trim().toLowerCase()
  if (!needle) return { sessions: index.sessions.slice(0, limit).map(stripParts), files: [] }
  return {
    sessions: index.sessions.filter((s) => matches(needle, s.title, s.key)).slice(0, limit).map(stripParts),
    files: index.records.filter((r) => matches(needle, r.title, r.filename)).slice(0, limit),
  }
}

export async function queryVibrationMeta(
  index: ArchiveIndex,
  record: string,
): Promise<VibrationMetaPayload | null> {
  if (!record) return null
  const entry = findRecordEntry(index, record)
  if (!entry) return null
  const response = await fetch(getVibrationMetaUrl(entry.record.relativePath), {
    headers: { Accept: 'application/json' },
  })
  if (response.status === 404 || !response.ok) return null
  return (await response.json()) as VibrationMetaPayload
}

/* ---------- Server Functions ---------- */

const asRecord = (input: unknown): Record<string, unknown> =>
  typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}

const optionalString = (value: unknown) => (typeof value === 'string' && value !== '' ? value : undefined)

export const fetchArchiveList = createServerFn({ method: 'GET' })
  .validator((input: unknown): ArchiveListQuery => {
    const data = asRecord(input)
    return {
      view: oneOf(data.view, ['sessions', 'files'] as const),
      search: optionalString(data.search),
      year: optionalString(data.year),
      startDate: optionalString(data.startDate),
      endDate: optionalString(data.endDate),
      sortBy: oneOf(data.sortBy, ['date', 'title', 'size', 'parts'] as const),
      sortOrder: oneOf(data.sortOrder, ['asc', 'desc'] as const),
      page: typeof data.page === 'number' ? data.page : undefined,
      pageSize: typeof data.pageSize === 'number' ? data.pageSize : undefined,
    }
  })
  .handler(async ({ data }): Promise<ArchiveListResult> => queryArchiveList(await getArchiveIndex(), data))

export const fetchRecordDetail = createServerFn({ method: 'GET' })
  .validator((input: unknown) => ({ record: optionalString(asRecord(input).record) ?? '' }))
  .handler(async ({ data }): Promise<RecordDetailResult | null> =>
    queryRecordDetail(await getArchiveIndex(), data.record),
  )

export const fetchOverviewStats = createServerFn({ method: 'GET' }).handler(
  async (): Promise<OverviewStats> => (await getArchiveIndex()).overview,
)

export const searchQuickArchive = createServerFn({ method: 'GET' })
  .validator((input: unknown) => {
    const data = asRecord(input)
    return {
      query: typeof data.query === 'string' ? data.query : '',
      limit: typeof data.limit === 'number' ? data.limit : undefined,
    }
  })
  .handler(async ({ data }): Promise<QuickSearchResult> =>
    queryQuickSearch(await getArchiveIndex(), data.query, data.limit ?? QUICK_SEARCH_LIMIT),
  )

export const fetchVibrationMeta = createServerFn({ method: 'GET' })
  .validator((input: unknown) => ({ record: optionalString(asRecord(input).record) ?? '' }))
  .handler(async ({ data }): Promise<VibrationMetaPayload | null> =>
    queryVibrationMeta(await getArchiveIndex(), data.record),
  )
