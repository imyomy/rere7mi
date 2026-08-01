import { useEffect, useState } from 'react';
import { danmakuUrl, fetchWithFallback } from '../api/client';
import { CDN_HOSTS } from '../types';
import {
  parseDanmakuXml,
  type DanmakuComment,
  type DanmakuRecordInfo,
  type DanmakuStats,
} from '../utils/danmaku';

export interface RecordDanmakuState {
  comments: DanmakuComment[];
  recordInfo: DanmakuRecordInfo | null;
  stats: DanmakuStats;
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
}

const EMPTY_STATS: DanmakuStats = { comments: 0, superChats: 0, gifts: 0, guards: 0 };

const IDLE: RecordDanmakuState = {
  comments: [],
  recordInfo: null,
  stats: EMPTY_STATS,
  status: 'idle',
  error: null,
};

/** Fetches + parses the danmaku XML for one record, with CDN fallback. */
export function useRecordDanmaku(relativePath: string): RecordDanmakuState {
  const [state, setState] = useState<RecordDanmakuState>(IDLE);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setState({ ...IDLE, status: 'loading' });

    void (async () => {
      try {
        const urls = CDN_HOSTS.map((host) => danmakuUrl(host, relativePath));
        const response = await fetchWithFallback(urls, controller.signal);
        const xml = await response.text();
        if (cancelled) return;
        const parsed = parseDanmakuXml(xml);
        setState({
          comments: parsed.comments,
          recordInfo: parsed.recordInfo,
          stats: parsed.stats,
          status: 'ready',
          error: null,
        });
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        setState({
          ...IDLE,
          status: 'error',
          error: err instanceof Error ? err.message : '弹幕加载失败',
        });
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [relativePath]);

  return state;
}
