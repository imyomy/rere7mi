import { useMemo } from 'react';
import * as stylex from '@stylexjs/stylex';
import { applyFiltersToParams } from '../hooks/useFilterUrlSync';
import { navigateTo } from '../hooks/useUrlState';
import { colors } from '../styles/tokens/colors.stylex';
import { radius } from '../styles/tokens/radius.stylex';
import { spacing } from '../styles/tokens/spacing.stylex';
import { typography } from '../styles/tokens/typography.stylex';
import type { Filters, ManifestFile } from '../types';
import { formatDate, formatSize, formatTime } from '../utils/format';

interface RecordCardProps {
  record: ManifestFile;
  filters: Filters;
}

const styles = stylex.create({
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    backgroundColor: colors.surfaceCard,
    textDecoration: 'none',
    transitionProperty: 'border-color, background-color',
    transitionDuration: '180ms',
    cursor: 'pointer',
    ':hover': {
      borderColor: 'rgba(255, 111, 165, 0.45)',
      backgroundColor: colors.surfaceStrong,
    },
    ':focus-visible': {
      outline: '2px solid',
      outlineColor: colors.accent,
      outlineOffset: 2,
    },
  },
  top: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  dateBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    height: 22,
    paddingLeft: 8,
    paddingRight: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'rgba(255, 111, 165, 0.35)',
    color: colors.accentText,
    fontSize: typography.xs,
    fontWeight: 600,
  },
  size: {
    fontSize: typography.xs,
    color: colors.textMuted,
    whiteSpace: 'nowrap',
  },
  title: {
    fontSize: typography.md,
    fontWeight: 650,
    lineHeight: 1.4,
    color: colors.text,
  },
  footer: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  time: {
    fontSize: typography.xs,
    color: colors.textSecondary,
    fontVariantNumeric: 'tabular-nums',
  },
  watch: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    fontSize: typography.sm,
    color: colors.accent,
    fontWeight: 600,
  },
});

export function RecordCard({ record, filters }: RecordCardProps) {
  // Carry the current list context (search/page/sort) in the deep link so the
  // watch page's back button can return to the same filtered page.
  const href = useMemo(() => {
    const params = new URLSearchParams();
    params.set('record', record.relative_path);
    applyFiltersToParams(params, filters);
    return `/?${params.toString()}`;
  }, [record, filters]);
  const titleClass = stylex.props(styles.title).className;
  return (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault();
        navigateTo(href);
      }}
      {...stylex.props(styles.card)}
    >
      <div {...stylex.props(styles.top)}>
        <span {...stylex.props(styles.dateBadge)}>{formatDate(record.date)}</span>
        <span {...stylex.props(styles.size)}>{formatSize(record.file_size)}</span>
      </div>
      <h3 className={`clamp-2 ${titleClass}`}>
        {record.title || '未命名直播'}
      </h3>
      <div {...stylex.props(styles.footer)}>
        <span {...stylex.props(styles.time)}>{formatTime(record.time)}</span>
        <span {...stylex.props(styles.watch)}>▶ 观看</span>
      </div>
    </a>
  );
}
