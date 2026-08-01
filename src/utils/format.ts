/** 743342594 -> "709.0 MB" */
export function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '-';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = value >= 100 ? value.toFixed(0) : value.toFixed(1);
  return `${digits} ${units[unit]}`;
}

/** "20240119" -> "2024-01-19"; unknown dates render as 未知日期. */
export function formatDate(date: string): string {
  if (!date || date === '00000000') return '未知日期';
  return `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
}

/** "195638" -> "19:56:38" */
export function formatTime(time: string): string {
  if (!time || time.length !== 6) return '';
  return `${time.slice(0, 2)}:${time.slice(2, 4)}:${time.slice(4, 6)}`;
}

/** "YYYY-MM-DD" -> "YYYYMMDD" (manifest date format). */
export function toDateStamp(date: string): string {
  return date.replaceAll('-', '');
}
