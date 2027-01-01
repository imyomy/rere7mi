export const STORAGE_ORIGIN = 'https://storage.nana7mi.live'
export const MANIFEST_URL = `${STORAGE_ORIGIN}/manifest`

export type CdnId = 'cdn3' | 'cdn' | 'cdn2'

export interface CdnNode {
  id: CdnId
  label: string
  shortLabel: string
  url: string
  priority: number
}

export const CDN_NODES: readonly CdnNode[] = [
  { id: 'cdn3', label: '线路 1 (Cloudflare)', shortLabel: 'CDN3', url: 'https://cdn3.nana7mi.live', priority: 1 },
  { id: 'cdn', label: '线路 2 (主节点)', shortLabel: 'CDN1', url: 'https://cdn.nana7mi.live', priority: 2 },
  { id: 'cdn2', label: '线路 3 (备用)', shortLabel: 'CDN2', url: 'https://cdn2.nana7mi.live', priority: 3 },
]

export interface RawManifestFile {
  relative_path: string
  filename: string
  date: string
  time: string
  title: string
  file_size: number
}

export interface RawManifestResponse {
  generated_at: string
  total_files: number
  files: RawManifestFile[]
}

export interface LiveRecord {
  relativePath: string
  filename: string
  sessionKey: string
  date: string
  time: string
  year: string
  month: string
  title: string
  fileSize: number
  format: 'flv' | 'mp4'
}

export interface LiveSession {
  key: string
  title: string
  date: string
  year: string
  month: string
  startTime: string
  endTime: string
  totalSize: number
  partCount: number
  primaryRecordPath: string
  parts: LiveRecord[]
}

/** 列表与概览用的轻量场次摘要，不含完整 `parts` 以减小 SSR 脱水体积。 */
export type LiveSessionListItem = Omit<LiveSession, 'parts'>

export type ArchiveView = 'sessions' | 'files'
export type ArchiveSortBy = 'date' | 'title' | 'size' | 'parts'
export type SortOrder = 'asc' | 'desc'

export interface ArchiveListQuery {
  view?: ArchiveView
  search?: string
  year?: string
  startDate?: string
  endDate?: string
  sortBy?: ArchiveSortBy
  sortOrder?: SortOrder
  page?: number
  pageSize?: number
}

export interface ArchiveListResult {
  view: ArchiveView
  sessions: LiveSessionListItem[]
  files: LiveRecord[]
  total: number
  page: number
  pageSize: number
  totalPages: number
  availableYears: string[]
  generatedAt: string
  totalSessions: number
  totalFiles: number
}

export interface SessionSummary {
  key: string
  title: string
  date: string
  primaryRecordPath: string
}

export interface RecordDetailResult {
  record: LiveRecord
  session: LiveSession
  partIndex: number
  prevPart: LiveRecord | null
  nextPart: LiveRecord | null
  prevSession: SessionSummary | null
  nextSession: SessionSummary | null
}

export interface YearlyStat {
  year: string
  sessions: number
  files: number
  totalSize: number
}

export interface OverviewStats {
  totalSessions: number
  totalFiles: number
  totalSizeBytes: number
  earliestDate: string
  latestDate: string
  generatedAt: string
  yearlyStats: YearlyStat[]
  latestSessions: LiveSessionListItem[]
  largestSessions: LiveSessionListItem[]
}

export interface QuickSearchResult {
  sessions: LiveSessionListItem[]
  files: LiveRecord[]
}

export interface VibrationMetaPayload {
  version?: number
  extracted_at?: string
  complete?: boolean
  events?: Array<{
    start_ms: number
    end_ms: number
    l: number
    r: number
  }>
}

/** 逐段编码路径中的中文和特殊字符，保留 `/` 分隔符。 */
export function encodeRelativePath(relativePath: string): string {
  return relativePath.split('/').map(encodeURIComponent).join('/')
}

/** 去掉最后一个扩展名；没有扩展名时原样返回。 */
export function stripExtension(path: string): string {
  const dot = path.lastIndexOf('.')
  return dot === -1 ? path : path.slice(0, dot)
}

/** 按优先级返回节点；指定 `preferred` 时将其提到首位。 */
export function getOrderedCdnNodes(preferred: CdnId | 'auto' = 'auto'): CdnNode[] {
  const nodes = [...CDN_NODES].sort((a, b) => a.priority - b.priority)
  if (preferred === 'auto') return nodes
  return [...nodes.filter((node) => node.id === preferred), ...nodes.filter((node) => node.id !== preferred)]
}

export function getVideoUrls(
  relativePath: string,
  preferred: CdnId | 'auto' = 'auto',
): Array<{ node: CdnNode; url: string }> {
  const path = encodeRelativePath(relativePath)
  return getOrderedCdnNodes(preferred).map((node) => ({ node, url: `${node.url}/${path}` }))
}

export function getDanmakuUrls(
  relativePath: string,
  preferred: CdnId | 'auto' = 'auto',
): Array<{ node: CdnNode; url: string }> {
  const path = `${encodeRelativePath(stripExtension(relativePath))}.xml`
  return getOrderedCdnNodes(preferred).map((node) => ({ node, url: `${node.url}/${path}` }))
}

export function getVibrationMetaUrl(relativePath: string): string {
  return `${STORAGE_ORIGIN}/${encodeRelativePath(stripExtension(relativePath))}.meta`
}
