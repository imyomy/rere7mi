import { useEffect, useMemo, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { AppHeader } from '../components/AppHeader';
import { GlassButton } from '../components/ui/GlassButton';
import { SelectField } from '../components/ui/SelectField';
import { ClockIcon, SearchIcon } from '../components/ui/icons';
import { navigateTo } from '../hooks/useUrlState';
import { useAppStore } from '../store/appStore';
import { colors } from '../styles/tokens/colors.stylex';
import { radius } from '../styles/tokens/radius.stylex';
import { spacing } from '../styles/tokens/spacing.stylex';
import { typography } from '../styles/tokens/typography.stylex';
import { formatDate, formatPlaybackTime, formatTime } from '../utils/format';
import {
  clearHistory,
  getHistoryList,
  removeHistory,
  RESUME_END_MARGIN_SECONDS,
  type PlaybackHistoryEntry,
} from '../utils/playbackHistory';

const styles = stylex.create({
  page: {
    display: 'flex',
    flexDirection: 'column',
    minHeight: '100vh',
  },
  main: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 1080,
    marginLeft: 'auto',
    marginRight: 'auto',
    paddingTop: spacing.xxl,
    paddingBottom: spacing.xxxl,
    paddingLeft: spacing.xl,
    paddingRight: spacing.xl,
    display: 'flex',
    flexDirection: 'column',
    gap: spacing.lg,
  },
  toolbar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  toolbarRight: {
    display: 'flex',
    alignItems: 'center',
    gap: spacing.md,
  },
  title: {
    display: 'flex',
    alignItems: 'center',
    gap: spacing.sm,
    fontSize: typography.lg,
    fontWeight: 700,
    margin: 0,
  },
  searchWrap: {
    position: 'relative',
    maxWidth: 420,
  },
  searchIcon: {
    position: 'absolute',
    top: '50%',
    marginTop: -8,
    left: 11,
    color: colors.textMuted,
    pointerEvents: 'none',
  },
  searchInput: {
    width: '100%',
    height: 38,
    paddingLeft: 34,
    paddingRight: 12,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 13,
    fontFamily: 'inherit',
    outlineStyle: 'none',
    transitionProperty: 'border-color',
    transitionDuration: '150ms',
    ':focus-visible': {
      borderColor: colors.accent,
    },
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: spacing.md,
  },
  card: {
    display: 'flex',
    alignItems: 'center',
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    backgroundColor: colors.surfaceCard,
    cursor: 'pointer',
    transitionProperty: 'background-color, border-color',
    transitionDuration: '150ms',
    ':hover': {
      backgroundColor: colors.surfaceStrong,
      borderColor: colors.borderStrong,
    },
    ':focus-visible': {
      outline: '2px solid',
      outlineColor: colors.accent,
      outlineOffset: 2,
    },
  },
  info: {
    flexGrow: 1,
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  },
  cardTitle: {
    fontSize: typography.md,
    fontWeight: 600,
    margin: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  meta: {
    fontSize: typography.sm,
    color: colors.textSecondary,
  },
  progressWrap: {
    display: 'flex',
    alignItems: 'center',
    gap: spacing.md,
    maxWidth: 340,
  },
  progressTrack: {
    flexGrow: 1,
    height: 4,
    borderRadius: 999,
    backgroundColor: colors.surfaceStrong,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: colors.accent,
  },
  statusText: {
    fontSize: typography.sm,
    color: colors.textSecondary,
    whiteSpace: 'nowrap',
  },
  actions: {
    display: 'flex',
    alignItems: 'center',
    gap: spacing.sm,
    flexShrink: 0,
  },
  actionButton: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: 32,
    paddingLeft: 14,
    paddingRight: 14,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    color: colors.text,
    fontFamily: 'inherit',
    fontSize: 13,
    cursor: 'pointer',
    transitionProperty: 'background-color, border-color',
    transitionDuration: '150ms',
    ':hover': {
      backgroundColor: colors.surfaceStrong,
      borderColor: colors.borderStrong,
    },
    ':focus-visible': {
      outline: '2px solid',
      outlineColor: colors.accent,
      outlineOffset: 2,
    },
  },
  panel: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    paddingTop: spacing.xxxl,
    paddingBottom: spacing.xxxl,
    paddingLeft: spacing.xl,
    paddingRight: spacing.xl,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    backgroundColor: colors.surface,
    backdropFilter: 'blur(20px) saturate(140%)',
    textAlign: 'center',
  },
  panelTitle: {
    fontSize: typography.lg,
    fontWeight: 650,
    margin: 0,
  },
  panelText: {
    fontSize: typography.md,
    color: colors.textSecondary,
    margin: 0,
    maxWidth: 420,
    lineHeight: 1.6,
  },
});

function statusOf(entry: PlaybackHistoryEntry): string {
  if (entry.duration > 0 && entry.position >= entry.duration - RESUME_END_MARGIN_SECONDS) {
    return '已看完';
  }
  if (entry.position > 0) return `上次看到 ${formatPlaybackTime(entry.position)}`;
  return '未开始';
}

function progressOf(entry: PlaybackHistoryEntry): number {
  if (entry.duration <= 0) return 0;
  return Math.min(100, Math.max(0, (entry.position / entry.duration) * 100));
}

export default function HistoryPage() {
  const [entries, setEntries] = useState<PlaybackHistoryEntry[]>(() => getHistoryList());
  const [keyword, setKeyword] = useState('');
  const [sortMode, setSortMode] = useState<'recent' | 'oldest' | 'title'>('recent');
  const historyRev = useAppStore((state) => state.syncHistoryRev);

  // Refresh after a synced merge lands.
  useEffect(() => {
    setEntries(getHistoryList());
  }, [historyRev]);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    const list = kw
      ? entries.filter(
          (entry) =>
            entry.title.toLowerCase().includes(kw) || entry.path.toLowerCase().includes(kw),
        )
      : entries;
    const sorted = [...list];
    if (sortMode === 'oldest') sorted.sort((a, b) => a.updatedAt - b.updatedAt);
    else if (sortMode === 'title') sorted.sort((a, b) => a.title.localeCompare(b.title));
    return sorted;
  }, [entries, keyword, sortMode]);

  const openRecord = (path: string) => navigateTo(`/?record=${encodeURIComponent(path)}`);

  const onRemove = (path: string) => {
    removeHistory(path);
    setEntries(getHistoryList());
  };

  return (
    <div {...stylex.props(styles.page)}>
      <AppHeader />
      <main {...stylex.props(styles.main)}>
        <div {...stylex.props(styles.toolbar)}>
          <h1 {...stylex.props(styles.title)}>
            <ClockIcon />
            播放历史
          </h1>
          <div {...stylex.props(styles.toolbarRight)}>
            <SelectField
              value={sortMode}
              onValueChange={(value) => setSortMode(value)}
              options={[
                { value: 'recent', label: '最近播放' },
                { value: 'oldest', label: '最早播放' },
                { value: 'title', label: '标题排序' },
              ]}
            />
            {entries.length > 0 && (
              <GlassButton
                variant="accent"
                onClick={() => {
                  clearHistory();
                  setEntries([]);
                }}
              >
                清空历史
              </GlassButton>
            )}
          </div>
        </div>

        {entries.length > 0 && (
          <div {...stylex.props(styles.searchWrap)}>
            <SearchIcon {...stylex.props(styles.searchIcon)} />
            <input
              type="search"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="搜索标题或文件名"
              aria-label="搜索播放历史"
              {...stylex.props(styles.searchInput)}
            />
          </div>
        )}

        {entries.length === 0 ? (
          <div {...stylex.props(styles.panel)}>
            <p {...stylex.props(styles.panelTitle)}>暂无播放历史</p>
            <p {...stylex.props(styles.panelText)}>播放过的录播会出现在这里，支持继续上次进度</p>
            <GlassButton variant="accent" onClick={() => navigateTo('/')}>
              去逛逛
            </GlassButton>
          </div>
        ) : filtered.length === 0 ? (
          <div {...stylex.props(styles.panel)}>
            <p {...stylex.props(styles.panelTitle)}>没有匹配的历史</p>
            <p {...stylex.props(styles.panelText)}>换个关键词试试</p>
            <GlassButton variant="accent" onClick={() => setKeyword('')}>
              清空搜索
            </GlassButton>
          </div>
        ) : (
          <div {...stylex.props(styles.list)}>
            {filtered.map((entry) => (
              <div
                key={entry.path}
                role="button"
                tabIndex={0}
                onClick={() => openRecord(entry.path)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    openRecord(entry.path);
                  }
                }}
                {...stylex.props(styles.card)}
              >
                <div {...stylex.props(styles.info)}>
                  <p {...stylex.props(styles.cardTitle)}>{entry.title || entry.path}</p>
                  <p {...stylex.props(styles.meta)}>
                    {formatDate(entry.date)}
                    {entry.time ? ` · ${formatTime(entry.time)}` : ''}
                    {entry.duration > 0 ? ` · 时长 ${formatPlaybackTime(entry.duration)}` : ''}
                  </p>
                  <div {...stylex.props(styles.progressWrap)}>
                    <div {...stylex.props(styles.progressTrack)}>
                      <div
                        {...stylex.props(styles.progressFill)}
                        style={{ width: `${progressOf(entry)}%` }}
                      />
                    </div>
                    <span {...stylex.props(styles.statusText)}>{statusOf(entry)}</span>
                  </div>
                </div>
                <div
                  {...stylex.props(styles.actions)}
                  onClick={(event) => event.stopPropagation()}
                  onKeyDown={(event) => event.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => openRecord(entry.path)}
                    {...stylex.props(styles.actionButton)}
                  >
                    继续播放
                  </button>
                  <button
                    type="button"
                    aria-label="从历史中移除"
                    onClick={() => onRemove(entry.path)}
                    {...stylex.props(styles.actionButton)}
                  >
                    删除
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
