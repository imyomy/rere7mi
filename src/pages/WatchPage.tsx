import { Tooltip } from '@base-ui/react/tooltip';
import * as stylex from '@stylexjs/stylex';
import { AppHeader } from '../components/AppHeader';
import { VideoPlayer } from '../components/player/VideoPlayer';
import { GlassButton } from '../components/ui/GlassButton';
import { ArrowLeftIcon, ChevronLeftIcon, ChevronRightIcon, RefreshIcon } from '../components/ui/icons';
import { applyFiltersToParams } from '../hooks/useFilterUrlSync';
import { useRecordDanmaku } from '../hooks/useRecordDanmaku';
import { useSortedRecords } from '../hooks/useRecords';
import { navigateTo, useUrlParams } from '../hooks/useUrlState';
import { useAppStore } from '../store/appStore';
import { colors } from '../styles/tokens/colors.stylex';
import { radius } from '../styles/tokens/radius.stylex';
import { spacing } from '../styles/tokens/spacing.stylex';
import { typography } from '../styles/tokens/typography.stylex';
import type { ManifestFile } from '../types';
import { formatDate, formatSize, formatTime } from '../utils/format';

interface WatchPageProps {
  record: string; // raw relative_path (already decoded by URLSearchParams)
}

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
    paddingTop: spacing.xl,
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
    gap: spacing.md,
  },
  title: {
    fontSize: typography.xl,
    fontWeight: 700,
    lineHeight: 1.4,
    margin: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  backButton: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 36,
    height: 36,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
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
  tooltipPopup: {
    paddingTop: 6,
    paddingBottom: 6,
    paddingLeft: 10,
    paddingRight: 10,
    borderRadius: radius.sm,
    backgroundColor: colors.overlayBg,
    backdropFilter: 'blur(12px)',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    color: colors.text,
    fontSize: 12,
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.4)',
    zIndex: 60,
  },
  meta: {
    display: 'flex',
    flexDirection: 'column',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    backgroundColor: colors.surface,
    backdropFilter: 'blur(18px) saturate(140%)',
  },
  metaRow: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  badge: {
    display: 'inline-flex',
    alignItems: 'center',
    height: 26,
    paddingLeft: 10,
    paddingRight: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceStrong,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    fontSize: 12,
    color: colors.textSecondary,
    whiteSpace: 'nowrap',
  },
  filename: {
    fontSize: typography.xs,
    color: colors.textMuted,
    margin: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  metaText: {
    fontSize: typography.sm,
    color: colors.textSecondary,
    margin: 0,
    lineHeight: 1.6,
  },
  danmakuNote: {
    fontSize: typography.sm,
    color: colors.textMuted,
    margin: 0,
  },
  nav: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    flexWrap: 'wrap',
  },
  navItem: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 2,
    minWidth: 0,
    flexGrow: 1,
  },
  navNext: {
    alignItems: 'flex-end',
    textAlign: 'right',
  },
  navLabel: {
    fontSize: typography.xs,
    color: colors.textMuted,
  },
  navText: {
    fontSize: typography.sm,
    color: colors.textSecondary,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    maxWidth: '100%',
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
    maxWidth: 480,
    lineHeight: 1.6,
    wordBreak: 'break-all',
  },
});

function goToRecord(record: ManifestFile): void {
  // Keep the list context (search/page/sort) in every record link so the
  // back button and deep links return to the same filtered page.
  const params = new URLSearchParams();
  params.set('record', record.relative_path);
  applyFiltersToParams(params, useAppStore.getState().filters);
  navigateTo(`/?${params.toString()}`);
}

export default function WatchPage({ record }: WatchPageProps) {
  const status = useAppStore((state) => state.status);
  const manifest = useAppStore((state) => state.manifest);
  const loadManifest = useAppStore((state) => state.loadManifest);
  const sortedAll = useSortedRecords();
  const danmaku = useRecordDanmaku(record);
  const urlParams = useUrlParams();

  // Back to the list: current URL minus the record param (keeps ?page= and
  // any other list filters that the deep link carried).
  const listParams = new URLSearchParams(urlParams);
  listParams.delete('record');
  const listQuery = listParams.toString();
  const listHref = listQuery ? `/?${listQuery}` : '/';

  const current = manifest?.files.find((file) => file.relative_path === record) ?? null;
  const index = sortedAll.findIndex((file) => file.relative_path === record);
  const prev = index > 0 ? sortedAll[index - 1] : null;
  const next = index >= 0 && index < sortedAll.length - 1 ? sortedAll[index + 1] : null;

  const backTooltipClass = stylex.props(styles.tooltipPopup).className;
  const backButtonClass = stylex.props(styles.backButton).className;

  if (status === 'idle' || status === 'loading') {
    return (
      <div {...stylex.props(styles.page)}>
        <AppHeader />
        <main {...stylex.props(styles.main)}>
          <div {...stylex.props(styles.panel)}>
            <p {...stylex.props(styles.panelText)}>正在加载录播清单…</p>
          </div>
        </main>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div {...stylex.props(styles.page)}>
        <AppHeader />
        <main {...stylex.props(styles.main)}>
          <div {...stylex.props(styles.panel)}>
            <p {...stylex.props(styles.panelTitle)}>清单加载失败</p>
            <p {...stylex.props(styles.panelText)}>无法获取录播数据，请检查网络后重试</p>
            <GlassButton variant="accent" onClick={() => void loadManifest(true)}>
              <RefreshIcon />
              重试
            </GlassButton>
          </div>
        </main>
      </div>
    );
  }

  if (!current) {
    return (
      <div {...stylex.props(styles.page)}>
        <AppHeader />
        <main {...stylex.props(styles.main)}>
          <div {...stylex.props(styles.panel)}>
            <p {...stylex.props(styles.panelTitle)}>未找到该录播</p>
            <p {...stylex.props(styles.panelText)}>{record}</p>
            <GlassButton variant="accent" onClick={() => navigateTo(listHref)}>
              <ArrowLeftIcon />
              返回列表
            </GlassButton>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div {...stylex.props(styles.page)}>
      <AppHeader />
      <main {...stylex.props(styles.main)}>
        <div {...stylex.props(styles.toolbar)}>
          <Tooltip.Root>
            <Tooltip.Trigger
              className={backButtonClass}
              aria-label="返回列表"
              onClick={() => navigateTo(listHref)}
            >
              <ArrowLeftIcon />
            </Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Positioner sideOffset={8}>
                <Tooltip.Popup className={backTooltipClass}>返回列表</Tooltip.Popup>
              </Tooltip.Positioner>
            </Tooltip.Portal>
          </Tooltip.Root>
          <h1 {...stylex.props(styles.title)}>{current.title || '未命名直播'}</h1>
        </div>

        <VideoPlayer record={current} danmaku={danmaku} />

        <section {...stylex.props(styles.meta)}>
          <div {...stylex.props(styles.metaRow)}>
            <span {...stylex.props(styles.badge)}>{formatDate(current.date)}</span>
            <span {...stylex.props(styles.badge)}>{formatTime(current.time)}</span>
            <span {...stylex.props(styles.badge)}>{formatSize(current.file_size)}</span>
            {danmaku.recordInfo?.roomId && (
              <span {...stylex.props(styles.badge)}>直播间 {danmaku.recordInfo.roomId}</span>
            )}
          </div>
          <p {...stylex.props(styles.filename)} title={current.filename}>
            {current.filename}
          </p>
          {danmaku.status === 'ready' && (
            <p {...stylex.props(styles.metaText)}>
              {danmaku.stats.comments} 条弹幕 · SC ×{danmaku.stats.superChats} · 礼物 ×
              {danmaku.stats.gifts} · 上船 ×{danmaku.stats.guards}
            </p>
          )}
          {danmaku.status === 'loading' && (
            <p {...stylex.props(styles.danmakuNote)}>弹幕加载中…</p>
          )}
          {danmaku.status === 'error' && (
            <p {...stylex.props(styles.danmakuNote)}>弹幕加载失败，本场次无弹幕回放</p>
          )}
        </section>

        <div {...stylex.props(styles.nav)}>
          {prev ? (
            <GlassButton variant="ghost" onClick={() => goToRecord(prev)}>
              <span {...stylex.props(styles.navItem)}>
                <span {...stylex.props(styles.navLabel)}>上一场 · {formatDate(prev.date)}</span>
                <span {...stylex.props(styles.navText)}>{prev.title || '未命名直播'}</span>
              </span>
              <ChevronLeftIcon />
            </GlassButton>
          ) : (
            <span />
          )}
          {next ? (
            <GlassButton variant="ghost" onClick={() => goToRecord(next)}>
              <ChevronRightIcon />
              <span {...stylex.props(styles.navItem, styles.navNext)}>
                <span {...stylex.props(styles.navLabel)}>下一场 · {formatDate(next.date)}</span>
                <span {...stylex.props(styles.navText)}>{next.title || '未命名直播'}</span>
              </span>
            </GlassButton>
          ) : (
            <span />
          )}
        </div>
      </main>
    </div>
  );
}
