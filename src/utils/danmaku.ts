export type DanmakuMode = 'ltr' | 'rtl' | 'top' | 'bottom';

export interface DanmakuComment {
  text: string;
  mode: DanmakuMode;
  /** Video-relative time in seconds. */
  time: number;
  style?: Record<string, string>;
}

export interface DanmakuRecordInfo {
  roomId?: string;
  streamer?: string;
  title?: string;
  /** Recording start, epoch seconds. Used to place SC/gift/guard on the timeline. */
  startTime?: number;
}

export interface DanmakuStats {
  comments: number;
  superChats: number;
  gifts: number;
  guards: number;
}

export interface ParsedDanmaku {
  comments: DanmakuComment[];
  recordInfo: DanmakuRecordInfo | null;
  stats: DanmakuStats;
}

const CANVAS_OUTLINE: Record<string, string> = {
  strokeStyle: 'rgba(0, 0, 0, 0.85)',
  lineWidth: '3',
  textBaseline: 'bottom',
};

/**
 * Returns comments with font sizes (and stroke widths) scaled by `factor`.
 * Used by the player's danmaku size control; the canvas engine measures text
 * with `style.font`, so scaling the px value is enough to change the size.
 */
export function scaleDanmakuComments(
  comments: DanmakuComment[],
  factor: number,
): DanmakuComment[] {
  if (factor === 1) return comments;
  return comments.map((comment) => {
    if (!comment.style) return comment;
    const style: Record<string, string> = { ...comment.style };
    const font = style.font;
    if (font) {
      style.font = font.replace(
        /^([\d.]+)px/,
        (_, size: string) => `${Math.max(8, Math.round(Number(size) * factor))}px`,
      );
    }
    const lineWidth = Number(style.lineWidth);
    if (Number.isFinite(lineWidth)) {
      style.lineWidth = String(Math.max(1, Math.round(lineWidth * factor)));
    }
    return { ...comment, style };
  });
}

/** Bilibili decimal RGB (e.g. 16777215) -> "#ffffff". */
function toHexColor(dec: number): string {
  if (!Number.isFinite(dec) || dec <= 0) return '#ffffff';
  return `#${(dec >>> 0).toString(16).padStart(6, '0')}`;
}

/**
 * Parses the BililiveRecorder XML (compatible with Bilibili danmaku XML).
 * `<d p="time,mode,fontSize,color,tsMs,pool,uidHash,id">text</d>`
 * SC / gift / guard only carry epoch-ms timestamps, mapped to video time via
 * the record's start_time.
 */
export function parseDanmakuXml(xmlText: string): ParsedDanmaku {
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  if (doc.querySelector('parsererror')) throw new Error('弹幕 XML 解析失败');

  const recordInfo: DanmakuRecordInfo = {};
  const infoEl = doc.querySelector('BililiveRecorderRecordInfo');
  if (infoEl) {
    recordInfo.roomId = infoEl.getAttribute('roomid') ?? undefined;
    recordInfo.streamer = infoEl.getAttribute('name') ?? undefined;
    recordInfo.title = infoEl.getAttribute('title') ?? undefined;
    const start = Number(infoEl.getAttribute('start_time'));
    if (Number.isFinite(start) && start > 0) recordInfo.startTime = start;
  }

  const comments: DanmakuComment[] = [];
  const stats: DanmakuStats = { comments: 0, superChats: 0, gifts: 0, guards: 0 };

  const toVideoTime = (tsMs: number): number => {
    if (!recordInfo.startTime || !Number.isFinite(tsMs)) return 0;
    return Math.max(0, (tsMs - recordInfo.startTime * 1000) / 1000);
  };

  doc.querySelectorAll('d').forEach((el) => {
    const p = el.getAttribute('p');
    if (!p) return;
    const fields = p.split(',');
    const time = Number(fields[0]);
    if (!Number.isFinite(time)) return;
    const text = el.textContent?.trim();
    if (!text) return;

    const modeNum = Number(fields[1]);
    const mode: DanmakuMode = modeNum === 4 ? 'bottom' : modeNum === 5 ? 'top' : 'rtl';
    const fontSize = Math.min(40, Math.max(12, Number(fields[2]) || 25));
    stats.comments += 1;
    comments.push({
      time,
      mode,
      text,
      style: {
        font: `${fontSize}px sans-serif`,
        fillStyle: toHexColor(Number(fields[3])),
        ...CANVAS_OUTLINE,
      },
    });
  });

  doc.querySelectorAll('sc').forEach((el) => {
    const user = el.getAttribute('user') ?? '';
    const price = el.getAttribute('price') ?? '';
    const text = el.textContent?.trim();
    if (!user && !text) return;
    stats.superChats += 1;
    comments.push({
      time: toVideoTime(Number(el.getAttribute('ts'))),
      mode: 'top',
      text: [user && `💰 ${user}`, price && `¥${price}`, text].filter(Boolean).join(' · '),
      style: {
        font: '20px sans-serif',
        fillStyle: '#ffffff',
        strokeStyle: '#f0b90b',
        lineWidth: '3',
        textBaseline: 'bottom',
      },
    });
  });

  doc.querySelectorAll('gift').forEach((el) => {
    const user = el.getAttribute('user') ?? '未知用户';
    const giftName = el.getAttribute('giftname') ?? '礼物';
    const count = el.getAttribute('giftcount') ?? '1';
    stats.gifts += 1;
    comments.push({
      time: toVideoTime(Number(el.getAttribute('ts'))),
      mode: 'top',
      text: `🎁 ${user} 送出了 ${giftName} ×${count}`,
      style: {
        font: '16px sans-serif',
        fillStyle: '#ffd9a0',
        ...CANVAS_OUTLINE,
      },
    });
  });

  doc.querySelectorAll('guard').forEach((el) => {
    const user = el.getAttribute('user') ?? '未知用户';
    const level = el.getAttribute('level') ?? '';
    stats.guards += 1;
    comments.push({
      time: toVideoTime(Number(el.getAttribute('ts'))),
      mode: 'top',
      text: `⚓ ${user}${level ? ` 上船 Lv.${level}` : ' 上船'}`,
      style: {
        font: '16px sans-serif',
        fillStyle: '#ff9ec7',
        ...CANVAS_OUTLINE,
      },
    });
  });

  comments.sort((a, b) => a.time - b.time);
  return { comments, recordInfo, stats };
}
