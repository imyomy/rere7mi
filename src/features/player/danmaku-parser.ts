/**
 * BililiveRecorder（mikufans 录播姬）弹幕 XML 解析。
 * 只依赖字符串扫描，可在 Web Worker 与 Bun 测试中直接运行，不使用 DOMParser。
 */

export type DanmakuMode = 'scroll' | 'bottom' | 'top'

export interface DanmakuItem {
  id: number
  time: number
  mode: DanmakuMode
  fontSize: number
  color: string
  userHash: string
  text: string
}

export interface SuperChatItem {
  id: number
  time: number
  user: string
  price: number
  text: string
}

export interface RecordXmlInfo {
  roomId?: string
  name?: string
  title?: string
  areaParent?: string
  areaChild?: string
  startTime?: string
}

export interface ParsedDanmakuData {
  info: RecordXmlInfo | null
  items: DanmakuItem[]
  superChats: SuperChatItem[]
}

const RECORD_INFO_RE = /<BililiveRecorderRecordInfo\b([^>]*?)\/?>/
const DANMAKU_RE = /<d\b([^>]*)>([^<]*)<\/d>/g
const DANMAKU_P_ATTR_RE = /(?:^|\s)p="([^"]*)"/
const SUPER_CHAT_RE = /<sc\b([^>]*)>([^<]*)<\/sc>/g
const ATTRIBUTE_RE = /([\w:-]+)\s*=\s*"([^"]*)"/g
const HEX_ENTITY_RE = /&#x([0-9a-f]+);/gi
const DEC_ENTITY_RE = /&#(\d+);/g
const MAX_CODE_POINT = 0x10ffff

/** 属性顺序不固定，因此先收集成表再取值。 */
function parseAttributes(source: string): Record<string, string> {
  const attributes: Record<string, string> = {}
  let match: RegExpExecArray | null
  ATTRIBUTE_RE.lastIndex = 0
  while ((match = ATTRIBUTE_RE.exec(source)) !== null) {
    attributes[match[1]] = match[2]
  }
  return attributes
}

function codePoint(value: string, radix: number): string {
  const code = parseInt(value, radix)
  return Number.isFinite(code) && code <= MAX_CODE_POINT ? String.fromCodePoint(code) : ''
}

export function unescapeXml(text: string): string {
  if (!text.includes('&')) return text
  return text
    .replace(HEX_ENTITY_RE, (_, hex: string) => codePoint(hex, 16))
    .replace(DEC_ENTITY_RE, (_, dec: string) => codePoint(dec, 10))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

function parseMode(raw: string | undefined): DanmakuMode {
  if (raw === '4') return 'bottom'
  if (raw === '5') return 'top'
  return 'scroll'
}

function parseColor(raw: string | undefined): string {
  return `#${(parseInt(raw ?? '', 10) >>> 0).toString(16).padStart(6, '0').slice(-6)}`
}

function parseRecordInfo(xml: string): RecordXmlInfo | null {
  const match = RECORD_INFO_RE.exec(xml)
  if (!match) return null
  const attributes = parseAttributes(match[1])
  const info: RecordXmlInfo = {}
  if (attributes.roomid !== undefined) info.roomId = unescapeXml(attributes.roomid)
  if (attributes.name !== undefined) info.name = unescapeXml(attributes.name)
  if (attributes.title !== undefined) info.title = unescapeXml(attributes.title)
  if (attributes.areanameparent !== undefined) info.areaParent = unescapeXml(attributes.areanameparent)
  if (attributes.areanamechild !== undefined) info.areaChild = unescapeXml(attributes.areanamechild)
  if (attributes.start_time !== undefined) info.startTime = unescapeXml(attributes.start_time)
  return info
}

export function parseBililiveXml(xml: string): ParsedDanmakuData {
  const items: DanmakuItem[] = []
  const superChats: SuperChatItem[] = []
  let match: RegExpExecArray | null

  DANMAKU_RE.lastIndex = 0
  while ((match = DANMAKU_RE.exec(xml)) !== null) {
    const pMatch = DANMAKU_P_ATTR_RE.exec(match[1])
    if (!pMatch) continue
    const text = unescapeXml(match[2])
    if (text.length === 0) continue
    const parts = pMatch[1].split(',')
    const time = Number.parseFloat(parts[0])
    if (Number.isNaN(time)) continue
    items.push({
      id: items.length,
      time,
      mode: parseMode(parts[1]),
      fontSize: Number.parseInt(parts[2], 10) || 25,
      color: parseColor(parts[3]),
      userHash: parts[6] || '',
      text,
    })
  }

  SUPER_CHAT_RE.lastIndex = 0
  while ((match = SUPER_CHAT_RE.exec(xml)) !== null) {
    const attributes = parseAttributes(match[1])
    const time = Number.parseFloat(attributes.ts ?? '')
    const price = Number.parseFloat(attributes.price ?? '')
    if (Number.isNaN(time) || Number.isNaN(price)) continue
    const text = unescapeXml(match[2])
    if (text.length === 0) continue
    superChats.push({
      id: superChats.length,
      time,
      user: unescapeXml(attributes.user ?? ''),
      price,
      text,
    })
  }

  items.sort((a, b) => a.time - b.time)
  superChats.sort((a, b) => a.time - b.time)
  // 排序后重新编号，让 id 与下标一致。
  items.forEach((item, index) => {
    item.id = index
  })
  superChats.forEach((item, index) => {
    item.id = index
  })
  return { info: parseRecordInfo(xml), items, superChats }
}

/** 二分查找第一个 `time >= timeSec` 的下标；所有元素都更早时返回 `items.length`。 */
export function findDanmakuStartIndex(items: readonly { time: number }[], timeSec: number): number {
  let low = 0
  let high = items.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (items[mid].time < timeSec) low = mid + 1
    else high = mid
  }
  return low
}
