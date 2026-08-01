export interface ManifestFile {
  relative_path: string;
  filename: string;
  date: string; // YYYYMMDD, some historical files are "00000000"
  time: string; // HHMMSS
  title: string;
  file_size: number; // bytes
}

export interface Manifest {
  generated_at: string;
  total_files: number;
  files: ManifestFile[];
}

export type SortBy = 'date' | 'title' | 'size';
export type SortOrder = 'asc' | 'desc';

export interface Filters {
  search: string;
  startDate: string; // YYYY-MM-DD or ''
  endDate: string; // YYYY-MM-DD or ''
  sortBy: SortBy;
  sortOrder: SortOrder;
  page: number;
}

/** Records per page, matching the upstream site's pagination. */
export const PAGE_SIZE = 50;

/**
 * CDN fallback order from the upstream site (cdn -> cdn3 -> cdn2).
 * As of 2026-08 only cdn3 is actually reachable.
 */
export const CDN_HOSTS = [
  'https://cdn.nana7mi.live',
  'https://cdn3.nana7mi.live',
  'https://cdn2.nana7mi.live',
] as const;

/** Same-origin manifest endpoint (dev: Vite proxy, prod: Pages Function). */
export const MANIFEST_URL = '/api/manifest';

export const DANMAKU_STORAGE_KEY = 'nana7mi-show-danmaku';

export type Theme = 'dark' | 'light';

/** Persisted theme preference (falls back to system preference on first visit). */
export const THEME_STORAGE_KEY = 'nana7mi-theme';

export const MIN_DANMAKU_SCALE = 0.3;
export const MAX_DANMAKU_SCALE = 1.5;
export const DANMAKU_SCALE_STEP = 0.1;
export const DANMAKU_SCALE_STORAGE_KEY = 'nana7mi-danmaku-scale';

/** Playback rate options shown in the player settings menu. */
export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
export type PlaybackRate = (typeof PLAYBACK_RATES)[number];
export const PLAYBACK_RATE_STORAGE_KEY = 'nana7mi-playback-rate';
export const LOOP_PLAYBACK_STORAGE_KEY = 'nana7mi-loop-playback';
export const PLAYBACK_HISTORY_KEY = 'nana7mi-playback-history';
