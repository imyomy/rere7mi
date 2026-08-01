import { create } from 'zustand';
import { fetchManifest } from '../api/client';
import { readSyncCode, readSyncEndpoint, readSyncIntervalSeconds } from '../utils/sync';
import {
  DANMAKU_SCALE_STORAGE_KEY,
  DANMAKU_STORAGE_KEY,
  LOOP_PLAYBACK_STORAGE_KEY,
  MAX_DANMAKU_SCALE,
  MIN_DANMAKU_SCALE,
  PLAYBACK_RATE_STORAGE_KEY,
  PLAYBACK_RATES,
  THEME_STORAGE_KEY,
  type Filters,
  type Manifest,
  type PlaybackRate,
  type Theme,
} from '../types';

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

/** Sync engine state surfaced to the UI (see src/hooks/useSyncEngine.ts). */
export type SyncStatus = 'off' | 'idle' | 'syncing' | 'error' | 'unavailable';

export const DEFAULT_FILTERS: Filters = {
  search: '',
  startDate: '',
  endDate: '',
  sortBy: 'date',
  sortOrder: 'desc',
  page: 1,
};

interface AppState {
  manifest: Manifest | null;
  status: LoadStatus;
  error: string | null;
  filters: Filters;
  showDanmaku: boolean;
  theme: Theme;
  danmakuScale: number;
  playbackRate: PlaybackRate;
  loopPlayback: boolean;
  syncStatus: SyncStatus;
  syncCode: string;
  syncEndpoint: string;
  /** Auto-sync interval in seconds (see SYNC_INTERVAL_OPTIONS). */
  syncInterval: number;
  syncLastSyncedAt: number;
  syncError: string | null;
  /** Bumped when a synced merge lands, so history views refresh. */
  syncHistoryRev: number;
  loadManifest: (force?: boolean) => Promise<void>;
  setFilters: (partial: Partial<Filters>) => void;
  setShowDanmaku: (show: boolean) => void;
  setTheme: (theme: Theme) => void;
  setDanmakuScale: (scale: number) => void;
  setPlaybackRate: (rate: PlaybackRate) => void;
  setLoopPlayback: (loop: boolean) => void;
  setSyncState: (
    partial: Partial<
      Pick<
        AppState,
        | 'syncStatus'
        | 'syncCode'
        | 'syncEndpoint'
        | 'syncInterval'
        | 'syncLastSyncedAt'
        | 'syncError'
        | 'syncHistoryRev'
      >
    >,
  ) => void;
}

function filtersEqual(a: Filters, b: Filters): boolean {
  return (
    a.search === b.search &&
    a.startDate === b.startDate &&
    a.endDate === b.endDate &&
    a.sortBy === b.sortBy &&
    a.sortOrder === b.sortOrder &&
    a.page === b.page
  );
}

function readStorage(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function initialTheme(): Theme {
  const stored = readStorage(THEME_STORAGE_KEY);
  if (stored === 'light' || stored === 'dark') return stored;
  // First visit: follow the OS preference until the user picks a theme.
  if (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: light)').matches
  ) {
    return 'light';
  }
  return 'dark';
}

function initialPlaybackRate(): PlaybackRate {
  const raw = readStorage(PLAYBACK_RATE_STORAGE_KEY);
  const stored = Number(raw);
  return PLAYBACK_RATES.includes(stored as PlaybackRate) ? (stored as PlaybackRate) : 1;
}

function initialLoopPlayback(): boolean {
  return readStorage(LOOP_PLAYBACK_STORAGE_KEY) === 'true';
}

function initialDanmakuScale(): number {
  const raw = readStorage(DANMAKU_SCALE_STORAGE_KEY);
  if (raw === null) return 1;
  const stored = Number(raw);
  if (!Number.isFinite(stored)) return 1;
  return Math.min(MAX_DANMAKU_SCALE, Math.max(MIN_DANMAKU_SCALE, stored));
}

export const useAppStore = create<AppState>()((set, get) => ({
  manifest: null,
  status: 'idle',
  error: null,
  filters: DEFAULT_FILTERS,
  showDanmaku: typeof localStorage !== 'undefined'
    ? localStorage.getItem(DANMAKU_STORAGE_KEY) !== 'false'
    : true,
  theme: initialTheme(),
  danmakuScale: initialDanmakuScale(),
  playbackRate: initialPlaybackRate(),
  loopPlayback: initialLoopPlayback(),
  syncStatus: 'off',
  syncCode: readSyncCode(),
  syncEndpoint: readSyncEndpoint(),
  syncInterval: readSyncIntervalSeconds(),
  syncLastSyncedAt: 0,
  syncError: null,
  syncHistoryRev: 0,
  loadManifest: async (force = false) => {
    const { status } = get();
    if (!force && (status === 'loading' || status === 'ready')) return;
    set({ status: 'loading', error: null });
    try {
      const manifest = await fetchManifest();
      set({ manifest, status: 'ready' });
    } catch (err) {
      set({ status: 'error', error: err instanceof Error ? err.message : '清单加载失败' });
    }
  },
  setFilters: (partial) =>
    set((state) => {
      const next = { ...state.filters, ...partial };
      // No-op when nothing changed so URL <-> store syncing cannot loop.
      return filtersEqual(next, state.filters) ? state : { filters: next };
    }),
  setShowDanmaku: (show) => {
    try {
      localStorage.setItem(DANMAKU_STORAGE_KEY, String(show));
    } catch {
      // private mode etc. — the in-memory value still applies
    }
    set({ showDanmaku: show });
  },
  setTheme: (theme) => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // private mode etc. — the in-memory value still applies
    }
    set({ theme });
  },
  setDanmakuScale: (scale) => {
    // Round to two decimals so typed percentages stay clean.
    const next = Math.min(
      MAX_DANMAKU_SCALE,
      Math.max(MIN_DANMAKU_SCALE, Math.round(scale * 100) / 100),
    );
    try {
      localStorage.setItem(DANMAKU_SCALE_STORAGE_KEY, String(next));
    } catch {
      // private mode etc. — the in-memory value still applies
    }
    set({ danmakuScale: next });
  },
  setPlaybackRate: (rate) => {
    try {
      localStorage.setItem(PLAYBACK_RATE_STORAGE_KEY, String(rate));
    } catch {
      // private mode etc. — the in-memory value still applies
    }
    set({ playbackRate: rate });
  },
  setLoopPlayback: (loop) => {
    try {
      localStorage.setItem(LOOP_PLAYBACK_STORAGE_KEY, String(loop));
    } catch {
      // private mode etc. — the in-memory value still applies
    }
    set({ loopPlayback: loop });
  },
  setSyncState: (partial) => set(partial),
}));
