import { PLAYBACK_HISTORY_KEY } from '../types';

export interface PlaybackHistoryEntry {
  path: string; // manifest relative_path
  title: string;
  date: string; // YYYYMMDD
  time: string; // HHMMSS
  duration: number; // seconds (0 when unknown)
  position: number; // last playback position in seconds
  updatedAt: number; // epoch ms
}

/** Minimum position worth resuming from. */
export const RESUME_MIN_SECONDS = 5;
/** Treat positions within this margin of the end as "watched". */
export const RESUME_END_MARGIN_SECONDS = 10;
/** Throttle for progress persistence during playback. */
export const PROGRESS_SAVE_INTERVAL_MS = 5_000;

const MAX_ENTRIES = 100;

/** Raw history map (path -> entry), used by the sync engine for bulk I/O. */
export function readHistoryMap(): Record<string, PlaybackHistoryEntry> {
  try {
    const raw =
      typeof localStorage === 'undefined' ? null : localStorage.getItem(PLAYBACK_HISTORY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, PlaybackHistoryEntry>;
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

function writeMap(map: Record<string, PlaybackHistoryEntry>): void {
  try {
    localStorage.setItem(PLAYBACK_HISTORY_KEY, JSON.stringify(map));
  } catch {
    // private mode / quota exceeded — history just won't persist
  }
}

/** Replace the whole history map (e.g. applying a synced merge). */
export function replaceHistoryMap(map: Record<string, PlaybackHistoryEntry>): void {
  const entries = Object.values(map).sort((a, b) => b.updatedAt - a.updatedAt);
  const trimmed: Record<string, PlaybackHistoryEntry> = {};
  for (const entry of entries.slice(0, MAX_ENTRIES)) trimmed[entry.path] = entry;
  writeMap(trimmed);
}

/** History entries, most recently played first. */
export function getHistoryList(): PlaybackHistoryEntry[] {
  return Object.values(readHistoryMap()).sort((a, b) => b.updatedAt - a.updatedAt);
}

/** One record's history entry, or null when never played. */
export function getHistoryEntry(path: string): PlaybackHistoryEntry | null {
  return readHistoryMap()[path] ?? null;
}

/**
 * Upsert one record's history entry. Titles/dates are stored on the entry so
 * the history page renders without waiting for the manifest. Keeps only the
 * most recent MAX_ENTRIES records.
 */
export function updateHistory(
  path: string,
  patch: {
    title?: string;
    date?: string;
    time?: string;
    duration?: number;
    position?: number;
  },
): void {
  const map = readHistoryMap();
  const prev = map[path] ?? {
    path,
    title: '',
    date: '',
    time: '',
    duration: 0,
    position: 0,
    updatedAt: 0,
  };
  map[path] = { ...prev, ...patch, updatedAt: Date.now() };

  const entries = Object.values(map).sort((a, b) => b.updatedAt - a.updatedAt);
  if (entries.length > MAX_ENTRIES) {
    for (const entry of entries.slice(MAX_ENTRIES)) delete map[entry.path];
  }
  writeMap(map);
}

export function removeHistory(path: string): void {
  const map = readHistoryMap();
  if (!(path in map)) return;
  delete map[path];
  writeMap(map);
}

export function clearHistory(): void {
  try {
    localStorage.removeItem(PLAYBACK_HISTORY_KEY);
  } catch {
    // ignore
  }
}
