import { MANIFEST_URL } from '@/lib/upstream'
import type {
  LiveRecord,
  LiveSession,
  LiveSessionListItem,
  OverviewStats,
  RawManifestFile,
  RawManifestResponse,
  YearlyStat,
} from '@/lib/upstream'

export interface RecordEntry {
  record: LiveRecord
  session: LiveSession
  partIndex: number
}

export interface ArchiveIndex {
  /** 按 `date + startTime` 降序。 */
  sessions: LiveSession[]
  /** 按 `date + time` 降序。 */
  records: LiveRecord[]
  recordMap: Map<string, RecordEntry>
  sessionIndexMap: Map<string, number>
  /** 降序。 */
  availableYears: string[]
  overview: OverviewStats
}

export const PREBUILT_ARCHIVE_URL =
  'https://raw.githubusercontent.com/imyomy/rere7mi/data/archive.json'

/** `[relativePath, dateDelta ("" 与场次同日), time, fileSize, title? (与场次同标题时省略)]` */
export type CompactPart =
  | [string, string, string, number]
  | [string, string, string, number, string]

/** `[key, title, date, startTime, endTime, totalSize, parts]` */
export type CompactSession = [string, string, string, string, string, number, CompactPart[]]

export interface CompactArchive {
  v: 1
  g: string
  /** 已按场次时间降序排列。 */
  s: CompactSession[]
}

const CACHE_TTL_MS = 5 * 60 * 1000

// 任一路径段以 `.` 开头（`.deleted/…`、`.video_transcode_tmp/…`）都视为隐藏文件
const isCleanEntry = (file: RawManifestFile) =>
  !!file.relative_path &&
  !/(^|\/)\./.test(file.relative_path) &&
  file.date !== '00000000' &&
  /^\d{8}$/.test(file.date)

/**
 * `<YYYYMMDD>_…` 是一场直播一个的专用目录，直接用目录名；
 * 其余（`21452505-七海Nana7mi`、`YouTube` 这类杂项目录或根目录文件）按 `日期_标题` 区分不同的直播。
 */
const sessionKeyOf = (file: RawManifestFile): string => {
  const slash = file.relative_path.indexOf('/')
  if (slash === -1) return `${file.date}_${file.title}`
  const folder = file.relative_path.slice(0, slash)
  return /^\d{8}_/.test(folder) ? folder : `${folder}/${file.date}_${file.title}`
}

const toRecord = (file: RawManifestFile): LiveRecord => ({
  relativePath: file.relative_path,
  filename: file.filename,
  sessionKey: sessionKeyOf(file),
  date: file.date,
  time: file.time,
  year: file.date.slice(0, 4),
  month: file.date.slice(4, 6),
  title: file.title,
  fileSize: file.file_size,
  format: file.relative_path.toLowerCase().endsWith('.mp4') ? 'mp4' : 'flv',
})

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

const byRecordTimeAsc = (a: LiveRecord, b: LiveRecord) =>
  cmp(a.date, b.date) || cmp(a.time, b.time) || cmp(a.filename, b.filename)
const byRecordTimeDesc = (a: LiveRecord, b: LiveRecord) =>
  cmp(b.date, a.date) || cmp(b.time, a.time) || cmp(b.filename, a.filename)
const toSessionListItem = ({ parts: _parts, ...summary }: LiveSession): LiveSessionListItem =>
  summary

const bySessionTimeDesc = (a: LiveSession, b: LiveSession) =>
  cmp(b.date, a.date) || cmp(b.startTime, a.startTime) || cmp(b.key, a.key)

/** 纯函数：把上游 manifest 转成可直接查询的索引，不依赖网络。 */
export function buildArchiveIndex(raw: RawManifestResponse): ArchiveIndex {
  const groups = new Map<string, LiveRecord[]>()
  for (let i = 0; i < raw.files.length; i++) {
    const file = raw.files[i]
    if (!isCleanEntry(file)) continue
    const record = toRecord(file)
    const parts = groups.get(record.sessionKey)
    if (parts) parts.push(record)
    else groups.set(record.sessionKey, [record])
  }

  const sessions: LiveSession[] = []
  const records: LiveRecord[] = []
  const yearly = new Map<string, YearlyStat>()
  const statOf = (year: string) => {
    let stat = yearly.get(year)
    if (!stat) yearly.set(year, (stat = { year, sessions: 0, files: 0, totalSize: 0 }))
    return stat
  }
  let totalSizeBytes = 0

  for (const [key, parts] of groups) {
    if (parts.length > 1) parts.sort(byRecordTimeAsc)
    let totalSize = 0
    let title = ''
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]
      totalSize += part.fileSize
      if (!title && part.title) title = part.title
      records.push(part)
      const stat = statOf(part.year)
      stat.files++
      stat.totalSize += part.fileSize
    }
    const first = parts[0]
    const last = parts[parts.length - 1]
    const session: LiveSession = {
      key,
      title,
      date: first.date,
      year: first.year,
      month: first.month,
      startTime: first.time,
      endTime: last.time,
      totalSize,
      partCount: parts.length,
      primaryRecordPath: first.relativePath,
      parts,
    }
    sessions.push(session)
    statOf(session.year).sessions++
    totalSizeBytes += totalSize
  }

  sessions.sort(bySessionTimeDesc)
  records.sort(byRecordTimeDesc)

  const recordMap = new Map<string, RecordEntry>()
  const sessionIndexMap = new Map<string, number>()
  for (let i = 0; i < sessions.length; i++) {
    const session = sessions[i]
    sessionIndexMap.set(session.key, i)
    const parts = session.parts
    for (let j = 0; j < parts.length; j++) {
      const record = parts[j]
      recordMap.set(record.relativePath, { record, session, partIndex: j })
    }
  }

  const earliest = records[records.length - 1]
  const latest = records[0]
  const overview: OverviewStats = {
    totalSessions: sessions.length,
    totalFiles: records.length,
    totalSizeBytes,
    earliestDate: earliest?.date ?? '',
    latestDate: latest?.date ?? '',
    generatedAt: raw.generated_at,
    yearlyStats: [...yearly.values()].sort((a, b) => cmp(b.year, a.year)),
    latestSessions: sessions.slice(0, 8).map(toSessionListItem),
    largestSessions: [...sessions].sort((a, b) => b.totalSize - a.totalSize).slice(0, 5).map(toSessionListItem),
  }

  return {
    sessions,
    records,
    recordMap,
    sessionIndexMap,
    availableYears: overview.yearlyStats.map((stat) => stat.year),
    overview,
  }
}

/** 将已构建的索引编码为零冗余紧凑格式（供 GitHub Actions 预处理使用）。 */
export function encodeCompactArchive(index: ArchiveIndex): CompactArchive {
  const s: CompactSession[] = new Array(index.sessions.length)
  for (let i = 0; i < index.sessions.length; i++) {
    const session = index.sessions[i]
    const parts: CompactPart[] = new Array(session.parts.length)
    for (let j = 0; j < session.parts.length; j++) {
      const part = session.parts[j]
      const dateDelta = part.date === session.date ? '' : part.date
      parts[j] =
        part.title === session.title
          ? [part.relativePath, dateDelta, part.time, part.fileSize]
          : [part.relativePath, dateDelta, part.time, part.fileSize, part.title]
    }
    s[i] = [
      session.key,
      session.title,
      session.date,
      session.startTime,
      session.endTime,
      session.totalSize,
      parts,
    ]
  }
  return { v: 1, g: index.overview.generatedAt, s }
}

/** 单遍快速水合紧凑索引：跳过正则清洗、分组 Map 与场次/分段排序。 */
export function hydrateCompactArchive(compact: CompactArchive): ArchiveIndex {
  const rawSessions = compact.s
  const sessions: LiveSession[] = new Array(rawSessions.length)
  const records: LiveRecord[] = []
  const recordMap = new Map<string, RecordEntry>()
  const sessionIndexMap = new Map<string, number>()
  const yearly = new Map<string, YearlyStat>()
  const statOf = (year: string) => {
    let stat = yearly.get(year)
    if (!stat) yearly.set(year, (stat = { year, sessions: 0, files: 0, totalSize: 0 }))
    return stat
  }
  let totalSizeBytes = 0

  for (let i = 0; i < rawSessions.length; i++) {
    const [key, sessionTitle, sessionDate, startTime, endTime, totalSize, rawParts] = rawSessions[i]
    const sessionYear = sessionDate.slice(0, 4)
    const sessionMonth = sessionDate.slice(4, 6)
    const parts: LiveRecord[] = new Array(rawParts.length)
    for (let j = 0; j < rawParts.length; j++) {
      const entry = rawParts[j]
      const relativePath = entry[0]
      const date = entry[1] || sessionDate
      const time = entry[2]
      const fileSize = entry[3]
      const title = entry[4] ?? sessionTitle
      const slash = relativePath.lastIndexOf('/')
      const year = date === sessionDate ? sessionYear : date.slice(0, 4)
      const month = date === sessionDate ? sessionMonth : date.slice(4, 6)
      const record: LiveRecord = {
        relativePath,
        filename: slash === -1 ? relativePath : relativePath.slice(slash + 1),
        sessionKey: key,
        date,
        time,
        year,
        month,
        title,
        fileSize,
        format: relativePath.toLowerCase().endsWith('.mp4') ? 'mp4' : 'flv',
      }
      parts[j] = record
      records.push(record)
      const stat = statOf(year)
      stat.files++
      stat.totalSize += fileSize
    }
    const session: LiveSession = {
      key,
      title: sessionTitle,
      date: sessionDate,
      year: sessionYear,
      month: sessionMonth,
      startTime,
      endTime,
      totalSize,
      partCount: parts.length,
      primaryRecordPath: parts[0]?.relativePath ?? '',
      parts,
    }
    sessions[i] = session
    sessionIndexMap.set(key, i)
    for (let j = 0; j < parts.length; j++) {
      recordMap.set(parts[j].relativePath, { record: parts[j], session, partIndex: j })
    }
    statOf(sessionYear).sessions++
    totalSizeBytes += totalSize
  }

  records.sort(byRecordTimeDesc)
  const earliest = records[records.length - 1]
  const latest = records[0]
  const overview: OverviewStats = {
    totalSessions: sessions.length,
    totalFiles: records.length,
    totalSizeBytes,
    earliestDate: earliest?.date ?? '',
    latestDate: latest?.date ?? '',
    generatedAt: compact.g,
    yearlyStats: [...yearly.values()].sort((a, b) => cmp(b.year, a.year)),
    latestSessions: sessions.slice(0, 8).map(toSessionListItem),
    largestSessions: [...sessions].sort((a, b) => b.totalSize - a.totalSize).slice(0, 5).map(toSessionListItem),
  }

  return {
    sessions,
    records,
    recordMap,
    sessionIndexMap,
    availableYears: overview.yearlyStats.map((stat) => stat.year),
    overview,
  }
}

type IndexSource = 'prebuilt' | 'upstream'

let cached:
  | { index: ArchiveIndex; fetchedAt: number; etag?: string; source: IndexSource }
  | undefined
let inflight: Promise<ArchiveIndex> | undefined

export function resetArchiveCacheForTest(): void {
  cached = undefined
  inflight = undefined
}

async function fetchPrebuiltIndex(): Promise<ArchiveIndex | null> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (cached?.source === 'prebuilt' && cached.etag) {
    headers['If-None-Match'] = cached.etag
  }
  const response = await fetch(PREBUILT_ARCHIVE_URL, { headers })
  if (response.status === 304 && cached?.source === 'prebuilt') {
    cached.fetchedAt = Date.now()
    return cached.index
  }
  if (!response.ok) return null
  const data = (await response.json()) as Partial<CompactArchive>
  if (data?.v !== 1 || !Array.isArray(data.s) || typeof data.g !== 'string') return null
  const index = hydrateCompactArchive(data as CompactArchive)
  cached = {
    index,
    fetchedAt: Date.now(),
    etag: response.headers.get('etag') ?? undefined,
    source: 'prebuilt',
  }
  return index
}

async function fetchUpstreamIndex(): Promise<ArchiveIndex> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (cached?.source === 'upstream' && cached.etag) {
    headers['If-None-Match'] = cached.etag
  }
  const response = await fetch(MANIFEST_URL, { headers })
  if (response.status === 304 && cached?.source === 'upstream') {
    cached.fetchedAt = Date.now()
    return cached.index
  }
  if (!response.ok) throw new Error(`Manifest request failed: ${response.status}`)
  const index = buildArchiveIndex((await response.json()) as RawManifestResponse)
  cached = {
    index,
    fetchedAt: Date.now(),
    etag: response.headers.get('etag') ?? undefined,
    source: 'upstream',
  }
  return index
}

async function loadIndex(): Promise<ArchiveIndex> {
  try {
    const prebuilt = await fetchPrebuiltIndex()
    if (prebuilt) return prebuilt
  } catch {
    // 预处理源不可用时静默回退到上游 manifest
  }
  return fetchUpstreamIndex()
}

/** 带缓存、并发去重的索引读取；刷新失败时回退到过期的旧缓存。 */
export function getArchiveIndex(): Promise<ArchiveIndex> {
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) return Promise.resolve(cached.index)
  if (inflight) return inflight
  const task = loadIndex().catch((error: unknown) => {
    if (cached) return cached.index
    throw error
  })
  const settle = () => {
    if (inflight === task) inflight = undefined
  }
  task.then(settle, settle)
  inflight = task
  return task
}
