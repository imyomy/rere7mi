import {
  DANMAKU_SCALE_STORAGE_KEY,
  DANMAKU_STORAGE_KEY,
  LOOP_PLAYBACK_STORAGE_KEY,
  MAX_DANMAKU_SCALE,
  MIN_DANMAKU_SCALE,
  PLAYBACK_RATES,
  PLAYBACK_RATE_STORAGE_KEY,
  THEME_STORAGE_KEY,
  type Theme,
} from '../types';
import {
  readHistoryMap,
  replaceHistoryMap,
  type PlaybackHistoryEntry,
} from './playbackHistory';

export const SYNC_CODE_KEY = 'nana7mi-sync-code';
export const SYNC_META_KEY = 'nana7mi-sync-meta';
export const SYNC_CRED_KEY = 'nana7mi-sync-credentials';
export const SYNC_INTERVAL_KEY = 'nana7mi-sync-interval';

/**
 * Cloudflare credentials the user brings so the site can proxy KV reads and
 * writes on their behalf (BYO credentials). Stored in localStorage only;
 * the token should be scoped to a single KV namespace.
 */
export interface SyncCredentials {
  accountId: string;
  namespaceId: string;
  token: string;
}

/** Auto-sync cadence presets (seconds), selectable in the sync dialog. */
export const SYNC_INTERVAL_OPTIONS = [30, 60, 300, 900, 1800, 3600] as const;
export const DEFAULT_SYNC_INTERVAL_SECONDS = 60;

/** Sync payload schema version (must match the server's validation). */
export const SYNC_SCHEMA_VERSION = 1 as const;

/** Settings synced between devices (mirrors the appStore slices). */
export interface SyncSettings {
  theme: Theme;
  showDanmaku: boolean;
  danmakuScale: number;
  playbackRate: number;
  loopPlayback: boolean;
}

/** Wire format stored on the server / exchanged between devices. */
export interface SyncPayload {
  v: typeof SYNC_SCHEMA_VERSION;
  history: Record<string, PlaybackHistoryEntry>;
  historyChangedAt: number;
  settings: SyncSettings;
  settingsChangedAt: number;
}

/**
 * Device-local sync bookkeeping. The changedAt counters drive merge
 * decisions; the hashes let the engine detect local changes without diffing
 * the full payload every poll.
 */
export interface SyncMeta {
  code: string;
  initialized: boolean;
  historyChangedAt: number;
  settingsChangedAt: number;
  lastHistoryHash: string;
  lastSettingsHash: string;
  lastPushAt: number;
  lastSyncedAt: number;
}

export interface SyncRemoteState {
  payload: SyncPayload;
  savedAt: number;
}

export type SyncFetchResult =
  | { ok: true; data: SyncRemoteState | null } // null = code never synced
  | { ok: false; status: number; message?: string }; // 0 = network error

// No look-alike chars (0/O, 1/I/L) so codes are easy to type across devices.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const SYNC_CODE_LENGTH = 8;
export const SYNC_CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{${SYNC_CODE_LENGTH}}$`);

export function generateSyncCode(): string {
  let code = '';
  for (let i = 0; i < SYNC_CODE_LENGTH; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

export function normalizeSyncCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isValidSyncCode(code: string): boolean {
  return SYNC_CODE_RE.test(code);
}

/** "ABCD1234" -> "ABCD-1234" for display. */
export function formatSyncCode(code: string): string {
  return code.length === SYNC_CODE_LENGTH
    ? `${code.slice(0, 4)}-${code.slice(4)}`
    : code;
}

export function hashOf(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  }
  return (hash >>> 0).toString(36);
}

function readStorage(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // private mode / quota exceeded — sync metadata just won't persist
  }
}

export function readSyncCode(): string {
  return readStorage(SYNC_CODE_KEY) ?? '';
}

export function writeSyncCode(code: string): void {
  writeStorage(SYNC_CODE_KEY, code);
}

export function readSyncCredentials(): SyncCredentials {
  try {
    const raw = readStorage(SYNC_CRED_KEY);
    if (!raw) return { accountId: '', namespaceId: '', token: '' };
    const parsed = JSON.parse(raw) as Partial<SyncCredentials>;
    return {
      accountId: typeof parsed.accountId === 'string' ? parsed.accountId.trim() : '',
      namespaceId: typeof parsed.namespaceId === 'string' ? parsed.namespaceId.trim() : '',
      token: typeof parsed.token === 'string' ? parsed.token.trim() : '',
    };
  } catch {
    return { accountId: '', namespaceId: '', token: '' };
  }
}

export function writeSyncCredentials(credentials: SyncCredentials): void {
  writeStorage(SYNC_CRED_KEY, JSON.stringify(credentials));
}

export function hasSyncCredentials(): boolean {
  const credentials = readSyncCredentials();
  return Boolean(credentials.accountId && credentials.namespaceId && credentials.token);
}

export function readSyncIntervalSeconds(): number {
  const value = Number(readStorage(SYNC_INTERVAL_KEY));
  return (SYNC_INTERVAL_OPTIONS as readonly number[]).includes(value)
    ? value
    : DEFAULT_SYNC_INTERVAL_SECONDS;
}

export function writeSyncIntervalSeconds(seconds: number): void {
  writeStorage(SYNC_INTERVAL_KEY, String(seconds));
}

export function readSyncMeta(): SyncMeta {
  try {
    const raw = readStorage(SYNC_META_KEY);
    if (!raw) return defaultMeta();
    const parsed = JSON.parse(raw) as Partial<SyncMeta>;
    return {
      code: typeof parsed.code === 'string' ? parsed.code : '',
      initialized: parsed.initialized === true,
      historyChangedAt: numberOr(parsed.historyChangedAt, 0),
      settingsChangedAt: numberOr(parsed.settingsChangedAt, 0),
      lastHistoryHash: typeof parsed.lastHistoryHash === 'string' ? parsed.lastHistoryHash : '',
      lastSettingsHash: typeof parsed.lastSettingsHash === 'string' ? parsed.lastSettingsHash : '',
      lastPushAt: numberOr(parsed.lastPushAt, 0),
      lastSyncedAt: numberOr(parsed.lastSyncedAt, 0),
    };
  } catch {
    return defaultMeta();
  }
}

export function writeSyncMeta(meta: SyncMeta): void {
  writeStorage(SYNC_META_KEY, JSON.stringify(meta));
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function defaultMeta(): SyncMeta {
  return {
    code: '',
    initialized: false,
    historyChangedAt: 0,
    settingsChangedAt: 0,
    lastHistoryHash: '',
    lastSettingsHash: '',
    lastPushAt: 0,
    lastSyncedAt: 0,
  };
}

/** Current persisted settings (mirrors appStore initializers). */
export function readSyncSettings(): SyncSettings {
  const theme = readStorage(THEME_STORAGE_KEY);
  const scaleRaw = readStorage(DANMAKU_SCALE_STORAGE_KEY);
  const scale = Number(scaleRaw);
  const rateRaw = readStorage(PLAYBACK_RATE_STORAGE_KEY);
  const rate = Number(rateRaw);
  return {
    theme:
      theme === 'light' || theme === 'dark'
        ? theme
        : typeof window !== 'undefined' &&
            window.matchMedia &&
            window.matchMedia('(prefers-color-scheme: light)').matches
          ? 'light'
          : 'dark',
    showDanmaku: readStorage(DANMAKU_STORAGE_KEY) !== 'false',
    danmakuScale: Number.isFinite(scale)
      ? Math.min(MAX_DANMAKU_SCALE, Math.max(MIN_DANMAKU_SCALE, scale))
      : 1,
    playbackRate: PLAYBACK_RATES.includes(rate as (typeof PLAYBACK_RATES)[number])
      ? rate
      : 1,
    loopPlayback: readStorage(LOOP_PLAYBACK_STORAGE_KEY) === 'true',
  };
}

/** Persist synced settings to localStorage (store setters mirror them). */
export function writeSyncSettings(settings: SyncSettings): void {
  writeStorage(THEME_STORAGE_KEY, settings.theme);
  writeStorage(DANMAKU_STORAGE_KEY, String(settings.showDanmaku));
  writeStorage(DANMAKU_SCALE_STORAGE_KEY, String(settings.danmakuScale));
  writeStorage(PLAYBACK_RATE_STORAGE_KEY, String(settings.playbackRate));
  writeStorage(LOOP_PLAYBACK_STORAGE_KEY, String(settings.loopPlayback));
}

export function buildLocalPayload(meta: SyncMeta): SyncPayload {
  return {
    v: SYNC_SCHEMA_VERSION,
    history: readHistoryMap(),
    historyChangedAt: meta.historyChangedAt,
    settings: readSyncSettings(),
    settingsChangedAt: meta.settingsChangedAt,
  };
}

/**
 * Detect local changes since the last pushed/applied state and bump the
 * matching changedAt counter. Runs at the start of every sync cycle so the
 * merge sees an up-to-date "this device changed at" timestamp.
 */
export function detectLocalChanges(meta: SyncMeta): { meta: SyncMeta; changed: boolean } {
  const historyHash = hashOf(JSON.stringify(readHistoryMap()));
  const settingsHash = hashOf(JSON.stringify(readSyncSettings()));
  const next = { ...meta };
  let changed = false;
  if (historyHash !== meta.lastHistoryHash) {
    next.historyChangedAt = Date.now();
    next.lastHistoryHash = historyHash;
    changed = true;
  }
  if (settingsHash !== meta.lastSettingsHash) {
    next.settingsChangedAt = Date.now();
    next.lastSettingsHash = settingsHash;
    changed = true;
  }
  return { meta: next, changed };
}

/**
 * Merge two payloads into one.
 * - History: per-entry max updatedAt. Before initialization (first link) the
 *   result is a pure union so nothing is lost; afterwards deletions propagate:
 *   entries missing on the side that changed history more recently are
 *   dropped unless they were re-watched after that change.
 * - Settings: the side with the newer settingsChangedAt wins as a whole.
 */
export function mergePayloads(
  local: SyncPayload,
  remote: SyncPayload,
  initialized: boolean,
): SyncPayload {
  const history: Record<string, PlaybackHistoryEntry> = { ...remote.history };
  for (const [path, entry] of Object.entries(local.history)) {
    const existing = history[path];
    if (!existing || entry.updatedAt > existing.updatedAt) history[path] = entry;
  }
  if (initialized) {
    if (local.historyChangedAt > remote.historyChangedAt) {
      for (const [path, entry] of Object.entries(remote.history)) {
        if (!local.history[path] && entry.updatedAt <= local.historyChangedAt) {
          delete history[path];
        }
      }
    } else {
      for (const [path, entry] of Object.entries(local.history)) {
        if (!remote.history[path] && entry.updatedAt <= remote.historyChangedAt) {
          delete history[path];
        }
      }
    }
  }
  return {
    v: SYNC_SCHEMA_VERSION,
    history,
    historyChangedAt: Math.max(local.historyChangedAt, remote.historyChangedAt),
    settings:
      local.settingsChangedAt > remote.settingsChangedAt ? local.settings : remote.settings,
    settingsChangedAt: Math.max(local.settingsChangedAt, remote.settingsChangedAt),
  };
}

/** Write a merged payload to localStorage (history + settings). */
export function applyPayload(payload: SyncPayload): void {
  replaceHistoryMap(payload.history);
  writeSyncSettings(payload.settings);
}

/** Shared proxy request body (see functions/api/sync.ts). */
interface SyncProxyBody {
  accountId: string;
  namespaceId: string;
  token: string;
  code: string;
  payload?: SyncPayload;
}

async function readError(response: Response): Promise<string | undefined> {
  try {
    const body = (await response.json()) as { error?: string };
    return typeof body.error === 'string' ? body.error : undefined;
  } catch {
    return undefined;
  }
}

/** Fetch the remote payload via the same-origin proxy; never-synced = null. */
export async function fetchRemotePayload(code: string): Promise<SyncFetchResult> {
  const { accountId, namespaceId, token } = readSyncCredentials();
  const body: SyncProxyBody = { accountId, namespaceId, token, code };
  try {
    const response = await fetch('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
    if (response.ok) {
      const data = (await response.json()) as { ok: true; data: SyncRemoteState | null };
      return { ok: true, data: data.data };
    }
    return { ok: false, status: response.status, message: await readError(response) };
  } catch {
    return { ok: false, status: 0 };
  }
}

export type SyncPushResult =
  | { ok: true; savedAt: number }
  | { ok: false; status: number; message?: string };

/** Push the payload via the same-origin proxy; the server stamps savedAt. */
export async function pushPayload(
  code: string,
  payload: SyncPayload,
  options: { keepalive?: boolean } = {},
): Promise<SyncPushResult> {
  const { accountId, namespaceId, token } = readSyncCredentials();
  const body: SyncProxyBody = { accountId, namespaceId, token, code, payload };
  try {
    const response = await fetch('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
      keepalive: options.keepalive === true,
    });
    if (response.ok) {
      const data = (await response.json().catch(() => ({}))) as { savedAt?: number };
      return { ok: true, savedAt: typeof data.savedAt === 'number' ? data.savedAt : Date.now() };
    }
    return { ok: false, status: response.status, message: await readError(response) };
  } catch {
    return { ok: false, status: 0 };
  }
}
