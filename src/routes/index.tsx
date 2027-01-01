import { createFileRoute, redirect } from '@tanstack/react-router'
import { ArchivePage } from '@/features/archive/archive-page'
import type { ArchiveSortBy, ArchiveView, SortOrder } from '@/lib/upstream'
import { fetchArchiveList } from '@/server/records'

export interface ArchiveSearch {
  view?: ArchiveView
  search?: string
  year?: string
  startDate?: string
  endDate?: string
  sortBy?: ArchiveSortBy
  sortOrder?: SortOrder
  page?: number
  record?: string
}

const VIEWS: readonly ArchiveView[] = ['sessions', 'files']
const SORT_FIELDS: readonly ArchiveSortBy[] = ['date', 'title', 'size', 'parts']
const SORT_ORDERS: readonly SortOrder[] = ['asc', 'desc']

const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
  allowed.find((item) => item === value)

function parseText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed !== '' ? trimmed : undefined
}

function parseExact(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined
}

function parseYear(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isInteger(value)) {
    const str = String(value)
    return /^\d{4}$/.test(str) ? str : undefined
  }
  const str = parseText(value)
  return str && /^\d{4}$/.test(str) ? str : undefined
}

function parseDate(value: unknown): string | undefined {
  const str = parseText(value)
  return str && /^\d{4}-\d{2}-\d{2}$/.test(str) ? str : undefined
}

function parsePage(value: unknown): number | undefined {
  const raw = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  if (!Number.isFinite(raw)) return undefined
  const page = Math.floor(raw)
  return page > 1 ? page : undefined
}

export const Route = createFileRoute('/')({
  validateSearch: (raw: Record<string, unknown>): ArchiveSearch => {
    const result: ArchiveSearch = {}
    const view = oneOf(raw.view, VIEWS)
    if (view && view !== 'sessions') result.view = view
    const search = parseText(raw.search)
    if (search) result.search = search
    const year = parseYear(raw.year)
    if (year) result.year = year
    const startDate = parseDate(raw.startDate)
    if (startDate) result.startDate = startDate
    const endDate = parseDate(raw.endDate)
    if (endDate) result.endDate = endDate
    const sortBy = oneOf(raw.sortBy, SORT_FIELDS)
    if (sortBy && sortBy !== 'date') result.sortBy = sortBy
    const sortOrder = oneOf(raw.sortOrder, SORT_ORDERS)
    if (sortOrder) result.sortOrder = sortOrder
    const page = parsePage(raw.page)
    if (page) result.page = page
    const record = parseExact(raw.record)
    if (record) result.record = record
    return result
  },
  beforeLoad: ({ search }) => {
    if (search.record) {
      throw redirect({
        to: '/watch',
        search: { record: search.record },
        replace: true,
      })
    }
  },
  loaderDeps: ({ search }) => ({
    view: search.view,
    search: search.search,
    year: search.year,
    startDate: search.startDate,
    endDate: search.endDate,
    sortBy: search.sortBy,
    sortOrder: search.sortOrder,
    page: search.page,
  }),
  loader: ({ deps }) => fetchArchiveList({ data: deps }),
  head: () => ({ meta: [{ title: '录播 · Rere7mi' }] }),
  component: () => <ArchivePage result={Route.useLoaderData()} search={Route.useSearch()} />,
})
