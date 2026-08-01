import { create } from 'zustand';
import { fetchManifest } from '../api/client';
import {
  DANMAKU_SCALE_STORAGE_KEY,
  DANMAKU_STORAGE_KEY,
  MAX_DANMAKU_SCALE,
  MIN_DANMAKU_SCALE,
  THEME_STORAGE_KEY,
  type Filters,
  type Manifest,
  type Theme,
} from '../types';

export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error';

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
  loadManifest: (force?: boolean) => Promise<void>;
  setFilters: (partial: Partial<Filters>) => void;
  setShowDanmaku: (show: boolean) => void;
  setTheme: (theme: Theme) => void;
  setDanmakuScale: (scale: number) => void;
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
    // Round to one decimal so the persisted value stays clean.
    const next = Math.min(
      MAX_DANMAKU_SCALE,
      Math.max(MIN_DANMAKU_SCALE, Math.round(scale * 10) / 10),
    );
    try {
      localStorage.setItem(DANMAKU_SCALE_STORAGE_KEY, String(next));
    } catch {
      // private mode etc. — the in-memory value still applies
    }
    set({ danmakuScale: next });
  },
}));
