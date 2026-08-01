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

/** 3721 -> "1:02:01"; 812 -> "13:32" (for resume chips / history rows). */
export function formatPlaybackTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
