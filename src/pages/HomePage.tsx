import { useEffect } from 'react';
import * as stylex from '@stylexjs/stylex';
import { AppHeader } from '../components/AppHeader';
import { FilterBar } from '../components/FilterBar';
import { Pagination } from '../components/Pagination';
import { RecordCard } from '../components/RecordCard';
import { GlassButton } from '../components/ui/GlassButton';
import { RefreshIcon } from '../components/ui/icons';
import { useSortedRecords } from '../hooks/useRecords';
import { useAppStore } from '../store/appStore';
import { colors } from '../styles/tokens/colors.stylex';
import { radius } from '../styles/tokens/radius.stylex';
import { spacing } from '../styles/tokens/spacing.stylex';
import { breakpoints } from '../styles/tokens/breakpoints.stylex';
import { typography } from '../styles/tokens/typography.stylex';
import { PAGE_SIZE } from '../types';

const styles = stylex.create({
  page: {
    display: 'flex',
    flexDirection: 'column',
    minHeight: '100vh',
  },
  main: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 1200,
    marginLeft: 'auto',
    marginRight: 'auto',
    paddingTop: spacing.xxl,
    paddingBottom: spacing.xxxl,
    paddingLeft: spacing.xl,
    paddingRight: spacing.xl,
    display: 'flex',
    flexDirection: 'column',
    gap: spacing.xl,
  },
  grid: {
    display: 'grid',
    gap: spacing.md,
    gridTemplateColumns: {
      default: 'repeat(1, minmax(0, 1fr))',
      [breakpoints.tablet]: 'repeat(2, minmax(0, 1fr))',
      [breakpoints.desktop]: 'repeat(3, minmax(0, 1fr))',
    },
  },
  skeleton: {
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  skeletonLine: {
    height: 14,
    borderRadius: 6,
    backgroundColor: colors.surfaceStrong,
  },
  skeletonTitle: {
    width: '70%',
    height: 18,
  },
  skeletonMeta: {
    width: '45%',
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

export default function HomePage() {
  const status = useAppStore((state) => state.status);
  const error = useAppStore((state) => state.error);
  const filters = useAppStore((state) => state.filters);
  const setFilters = useAppStore((state) => state.setFilters);
  const loadManifest = useAppStore((state) => state.loadManifest);
  const records = useSortedRecords();

  const totalPages = Math.max(1, Math.ceil(records.length / PAGE_SIZE));
  const page = Math.min(filters.page, totalPages);

  // Keep the URL page in range after filtering/sorting shrinks the result
  // set. Only clamp once the manifest is loaded: while loading, records is
  // empty so totalPages is 1, and clamping early would wipe ?page= from a
  // freshly-opened deep link.
  useEffect(() => {
    if (status === 'ready' && filters.page > totalPages) setFilters({ page: totalPages });
  }, [filters.page, totalPages, status, setFilters]);

  const pageRecords = records.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div {...stylex.props(styles.page)}>
      <AppHeader />
      <main {...stylex.props(styles.main)}>
        <FilterBar />

        {status === 'idle' || status === 'loading' ? (
          <div {...stylex.props(styles.grid)}>
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} {...stylex.props(styles.skeleton)}>
                <div {...stylex.props(styles.skeletonLine, styles.skeletonTitle)} />
                <div {...stylex.props(styles.skeletonLine)} />
                <div {...stylex.props(styles.skeletonLine, styles.skeletonMeta)} />
              </div>
            ))}
          </div>
        ) : status === 'error' ? (
          <div {...stylex.props(styles.panel)}>
            <p {...stylex.props(styles.panelTitle)}>清单加载失败</p>
            <p {...stylex.props(styles.panelText)}>{error ?? '请检查网络后重试'}</p>
            <GlassButton variant="accent" onClick={() => void loadManifest(true)}>
              <RefreshIcon />
              重试
            </GlassButton>
          </div>
        ) : records.length === 0 ? (
          <div {...stylex.props(styles.panel)}>
            <p {...stylex.props(styles.panelTitle)}>没有找到匹配的录播</p>
            <p {...stylex.props(styles.panelText)}>试试调整关键词或日期范围</p>
            <GlassButton
              variant="accent"
              onClick={() =>
                setFilters({
                  search: '',
                  startDate: '',
                  endDate: '',
                  sortBy: 'date',
                  sortOrder: 'desc',
                  page: 1,
                })
              }
            >
              清空筛选
            </GlassButton>
          </div>
        ) : (
          <>
            <div {...stylex.props(styles.grid)}>
              {pageRecords.map((record) => (
                <RecordCard key={record.relative_path} record={record} filters={filters} />
              ))}
            </div>
            <Pagination
              page={page}
              totalPages={totalPages}
              onChange={(nextPage) => setFilters({ page: nextPage })}
            />
          </>
        )}
      </main>
    </div>
  );
}
