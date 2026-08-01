import { useEffect } from 'react';
import { useAppStore } from '../store/appStore';
import type { PlaybackRate } from '../types';
import {
  applyPayload,
  buildLocalPayload,
  detectLocalChanges,
  fetchRemotePayload,
  hashOf,
  isValidSyncCode,
  mergePayloads,
  normalizeSyncCode,
  pushPayload,
  hasSyncCredentials,
  readSyncCode,
  readSyncMeta,
  writeSyncCode,
  writeSyncMeta,
  type SyncMeta,
  type SyncPayload,
} from '../utils/sync';

let busy = false;

const SYNC_ERROR_MESSAGES: Record<number, string> = {
  400: '同步请求参数有误',
  401: 'API Token 无效或已过期，请检查后重新填写',
  403: 'API Token 无权限访问该 KV 命名空间，请检查 Token 权限',
  404: 'KV 命名空间不存在或无访问权限',
  429: '触发 Cloudflare 限流，请稍后再试',
  502: '同步服务暂时不可用，请稍后再试',
};

function setSyncError(status: number, message?: string | null): void {
  const store = useAppStore.getState();
  if (status === 0) {
    store.setSyncState({ syncStatus: 'error', syncError: '网络错误，同步失败' });
    return;
  }
  store.setSyncState({
    syncStatus: 'error',
    syncError: SYNC_ERROR_MESSAGES[status] ?? message ?? `同步服务错误（${status}）`,
  });
}

async function pushLocal(
  payload: SyncPayload,
  meta: SyncMeta,
  keepalive = false,
): Promise<boolean> {
  const store = useAppStore.getState();
  const result = await pushPayload(readSyncCode(), payload, { keepalive });
  if (!result.ok) {
    setSyncError(result.status, result.message);
    return false;
  }
  const now = Date.now();
  writeSyncMeta({
    ...meta,
    lastPushAt: now,
    lastSyncedAt: now,
    lastHistoryHash: hashOf(JSON.stringify(payload.history)),
    lastSettingsHash: hashOf(JSON.stringify(payload.settings)),
  });
  store.setSyncState({ syncStatus: 'idle', syncLastSyncedAt: result.savedAt, syncError: null });
  return true;
}

/**
 * One full sync cycle: detect local changes, pull the remote payload, merge
 * (first link unions so nothing is lost), apply locally, then push the merged
 * result back so both sides converge. `flush` uses keepalive fetches for the
 * pagehide/visibility-hidden path.
 */
async function syncOnce(flush = false): Promise<void> {
  if (busy) return;
  const code = readSyncCode();
  if (!code) return;
  busy = true;
  const store = useAppStore.getState();
  try {
    if (!hasSyncCredentials()) {
      store.setSyncState({
        syncStatus: 'unavailable',
        syncError: '尚未配置同步凭证，请在同步设置中填写 Cloudflare 凭证',
      });
      return;
    }
    store.setSyncState({ syncStatus: 'syncing' });

    const detected = detectLocalChanges(readSyncMeta());
    if (detected.changed) writeSyncMeta(detected.meta);

    const result = await fetchRemotePayload(code);
    if (!result.ok) {
      setSyncError(result.status, result.message);
      return;
    }

    const meta = readSyncMeta();
    if (result.data === null) {
      // Code never synced before: this device seeds the remote store.
      await pushLocal(buildLocalPayload(meta), meta, flush);
      return;
    }

    const merged = mergePayloads(
      buildLocalPayload(meta),
      result.data.payload,
      meta.initialized,
    );
    applyPayload(merged);
    const nextMeta: SyncMeta = {
      ...meta,
      initialized: true,
      historyChangedAt: merged.historyChangedAt,
      settingsChangedAt: merged.settingsChangedAt,
      lastHistoryHash: hashOf(JSON.stringify(merged.history)),
      lastSettingsHash: hashOf(JSON.stringify(merged.settings)),
    };
    writeSyncMeta(nextMeta);

    // Mirror the merged settings/history into React state.
    const current = useAppStore.getState();
    current.setTheme(merged.settings.theme);
    current.setShowDanmaku(merged.settings.showDanmaku);
    current.setDanmakuScale(merged.settings.danmakuScale);
    current.setPlaybackRate(merged.settings.playbackRate as PlaybackRate);
    current.setLoopPlayback(merged.settings.loopPlayback);
    current.setSyncState({
      syncStatus: 'idle',
      syncLastSyncedAt: result.data.savedAt,
      syncError: null,
      syncHistoryRev: current.syncHistoryRev + 1,
    });

    await pushLocal(merged, nextMeta, flush);
  } finally {
    busy = false;
  }
}

/** Link this device to a sync code (immediately runs one sync cycle). */
export async function linkSync(rawCode: string): Promise<void> {
  const code = normalizeSyncCode(rawCode);
  const store = useAppStore.getState();
  if (!isValidSyncCode(code)) {
    store.setSyncState({ syncStatus: 'error', syncError: '同步码无效，请输入 8 位字母数字同步码' });
    return;
  }
  writeSyncCode(code);
  // Fresh link: union-merge so no data is lost on either side.
  writeSyncMeta({ ...readSyncMeta(), code, initialized: false });
  store.setSyncState({ syncStatus: 'syncing', syncCode: code, syncError: null });
  await syncOnce();
}

/** Unlink without touching local data. */
export function unlinkSync(): void {
  writeSyncCode('');
  writeSyncMeta({ ...readSyncMeta(), code: '', initialized: false });
  useAppStore.getState().setSyncState({
    syncStatus: 'off',
    syncCode: '',
    syncError: null,
    syncLastSyncedAt: 0,
  });
}

/** Manual "sync now" from the settings dialog. */
export async function syncNow(): Promise<void> {
  await syncOnce();
}

/**
 * Mounted once in App: sync immediately on entry, then every user-configured
 * interval (SYNC_INTERVAL_OPTIONS), and flush right away when the page is
 * hidden or being closed.
 */
export function useSyncEngine(): void {
  const intervalMs = useAppStore((state) => state.syncInterval) * 1000;

  useEffect(() => {
    void syncOnce();

    const interval = setInterval(() => {
      void syncOnce();
    }, intervalMs);

    const onVisibility = () => {
      void syncOnce(document.visibilityState !== 'visible');
    };
    const onPageHide = () => {
      void syncOnce(true);
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [intervalMs]);
}
