import * as stylex from '@stylexjs/stylex';
import { useAppStore } from '../store/appStore';
import { breakpoints } from '../styles/tokens/breakpoints.stylex';
import { colors } from '../styles/tokens/colors.stylex';
import { radius } from '../styles/tokens/radius.stylex';
import { spacing } from '../styles/tokens/spacing.stylex';
import type { SortBy } from '../types';
import { GlassButton } from './ui/GlassButton';
import { SelectField } from './ui/SelectField';
import { ArrowDownIcon, ArrowUpIcon, CalendarIcon, RefreshIcon } from './ui/icons';

const SORT_OPTIONS: { value: SortBy; label: string }[] = [
  { value: 'date', label: '按日期' },
  { value: 'title', label: '按标题' },
  { value: 'size', label: '按大小' },
];

const styles = stylex.create({
  bar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
    gap: spacing.md,
  },
  dateWrap: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    // min-width:0 lets the wrap honour flex-basis 100% on mobile (its
    // min-content width would otherwise overflow the bar).
    minWidth: 0,
    flexShrink: 0,
    // On mobile the date range takes its own full row so the two inputs share
    // the width instead of overflowing the bar.
    flexBasis: {
      default: 'auto',
      [breakpoints.mobile]: '100%',
    },
  },
  fieldIcon: {
    color: colors.textMuted,
  },
  dateInput: {
    flexGrow: 1,
    minWidth: 0,
    height: 38,
    paddingLeft: 10,
    paddingRight: 10,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 13,
    fontFamily: 'inherit',
    outlineStyle: 'none',
    transitionProperty: 'background-color, border-color',
    transitionDuration: '150ms',
    ':hover': {
      backgroundColor: colors.surfaceStrong,
    },
    ':focus-visible': {
      borderColor: colors.accent,
      outline: '2px solid',
      outlineColor: 'rgba(255, 111, 165, 0.4)',
      outlineOffset: 1,
    },
  },
  dateSep: {
    fontSize: 12,
    color: colors.textMuted,
  },
});

export function FilterBar() {
  const filters = useAppStore((state) => state.filters);
  const setFilters = useAppStore((state) => state.setFilters);

  const hasActiveFilters = Boolean(
    filters.search ||
      filters.startDate ||
      filters.endDate ||
      filters.sortBy !== 'date' ||
      filters.sortOrder !== 'desc',
  );

  const reset = () =>
    setFilters({ search: '', startDate: '', endDate: '', sortBy: 'date', sortOrder: 'desc', page: 1 });

  return (
    <div {...stylex.props(styles.bar)}>
      <div {...stylex.props(styles.dateWrap)}>
        <CalendarIcon {...stylex.props(styles.fieldIcon)} />
        <input
          type="date"
          value={filters.startDate}
          max={filters.endDate || undefined}
          onChange={(event) => setFilters({ startDate: event.target.value, page: 1 })}
          aria-label="开始日期"
          {...stylex.props(styles.dateInput)}
        />
        <span {...stylex.props(styles.dateSep)}>至</span>
        <input
          type="date"
          value={filters.endDate}
          min={filters.startDate || undefined}
          onChange={(event) => setFilters({ endDate: event.target.value, page: 1 })}
          aria-label="结束日期"
          {...stylex.props(styles.dateInput)}
        />
      </div>
      <SelectField
        value={filters.sortBy}
        onValueChange={(sortBy) => setFilters({ sortBy, page: 1 })}
        options={SORT_OPTIONS}
        label="排序"
      />
      <GlassButton
        variant={filters.sortOrder === 'asc' ? 'accent' : 'default'}
        onClick={() =>
          setFilters({
            sortOrder: filters.sortOrder === 'asc' ? 'desc' : 'asc',
            page: 1,
          })
        }
        aria-label={filters.sortOrder === 'asc' ? '当前升序，点击切换为降序' : '当前降序，点击切换为升序'}
        title={filters.sortOrder === 'asc' ? '升序' : '降序'}
      >
        {filters.sortOrder === 'asc' ? <ArrowUpIcon /> : <ArrowDownIcon />}
        {filters.sortOrder === 'asc' ? '升序' : '降序'}
      </GlassButton>
      {/* Keep the button mounted so the toolbar never shifts when filters
          become active; disable it when there is nothing to reset. */}
      <GlassButton variant="ghost" onClick={reset} disabled={!hasActiveFilters}>
        <RefreshIcon />
        重置
      </GlassButton>
    </div>
  );
}
