import * as stylex from '@stylexjs/stylex';
import { colors } from '../styles/tokens/colors.stylex';
import { spacing } from '../styles/tokens/spacing.stylex';
import { GlassButton } from './ui/GlassButton';
import { ChevronLeftIcon, ChevronRightIcon } from './ui/icons';

interface PaginationProps {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}

const styles = stylex.create({
  row: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  ellipsis: {
    color: colors.textMuted,
    paddingLeft: 4,
    paddingRight: 4,
    userSelect: 'none',
  },
});

function getPageWindow(page: number, total: number): (number | '…')[] {
  const windowSize = 5;
  const start = Math.max(1, Math.min(page - Math.floor(windowSize / 2), total - windowSize + 1));
  const end = Math.min(total, start + windowSize - 1);
  const result: (number | '…')[] = [];
  if (start > 1) {
    result.push(1);
    if (start > 2) result.push('…');
  }
  for (let p = start; p <= end; p += 1) result.push(p);
  if (end < total) {
    if (end < total - 1) result.push('…');
    result.push(total);
  }
  return result;
}

export function Pagination({ page, totalPages, onChange }: PaginationProps) {
  if (totalPages <= 1) return null;
  const pages = getPageWindow(page, totalPages);
  return (
    <nav aria-label="分页" {...stylex.props(styles.row)}>
      <GlassButton
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
        aria-label="上一页"
      >
        <ChevronLeftIcon />
      </GlassButton>
      {pages.map((p, index) =>
        p === '…' ? (
          <span key={`ellipsis-${index}`} {...stylex.props(styles.ellipsis)}>
            …
          </span>
        ) : (
          <GlassButton
            key={p}
            variant={p === page ? 'accent' : 'default'}
            onClick={() => onChange(p)}
            aria-current={p === page ? 'page' : undefined}
          >
            {p}
          </GlassButton>
        ),
      )}
      <GlassButton
        disabled={page >= totalPages}
        onClick={() => onChange(page + 1)}
        aria-label="下一页"
      >
        <ChevronRightIcon />
      </GlassButton>
    </nav>
  );
}
