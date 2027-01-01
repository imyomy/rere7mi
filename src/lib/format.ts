const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'] as const

function splitBytes(bytes: number): [value: number, unit: string] {
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024
    unit++
  }
  return [value, BYTE_UNITS[unit]]
}

/** 人类可读的字节数，例如 `743.3 MB`。 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const [value, unit] = splitBytes(bytes)
  return `${value.toFixed(1)} ${unit}`
}

/** 窄列使用的短格式，例如 `743.3M`、`1.2G`。 */
export function formatCompactBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0B'
  const [value, unit] = splitBytes(bytes)
  return `${value.toFixed(1)}${unit[0]}`
}

/** `20240119` → `2024-01-19`；非 8 位数字时原样返回。 */
export function formatDate(yyyymmdd: string): string {
  if (!/^\d{8}$/.test(yyyymmdd)) return yyyymmdd
  return `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`
}

/** `195638` → `19:56:38`；非 6 位数字时原样返回。 */
export function formatTime(hhmmss: string): string {
  if (!/^\d{6}$/.test(hhmmss)) return hhmmss
  return `${hhmmss.slice(0, 2)}:${hhmmss.slice(2, 4)}:${hhmmss.slice(4, 6)}`
}

/** 秒数转为 `m:ss` 或 `h:mm:ss`，例如 `65` → `1:05`。 */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

const numberFormat = new Intl.NumberFormat('zh-CN')

/** 千位分组，例如 `9044` → `9,044`。 */
export function formatCount(n: number): string {
  return numberFormat.format(Number.isFinite(n) ? n : 0)
}
