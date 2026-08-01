import type { ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { useAppStore } from '../store/appStore';
import { navigateTo, useUrlParams } from '../hooks/useUrlState';
import { breakpoints } from '../styles/tokens/breakpoints.stylex';
import { colors } from '../styles/tokens/colors.stylex';
import { radius } from '../styles/tokens/radius.stylex';
import { spacing } from '../styles/tokens/spacing.stylex';
import { HistoryNavButton } from './HistoryNavButton';
import { SyncNavButton } from './SyncNavButton';
import { SearchIcon } from './ui/icons';
import { ThemeToggle } from './ui/ThemeToggle';

interface AppHeaderProps {
  right?: ReactNode;
}

const styles = stylex.create({
  header: {
    position: 'sticky',
    top: 0,
    zIndex: 10,
    backgroundColor: colors.bgGlass,
    backdropFilter: 'blur(18px) saturate(150%)',
    borderBottomWidth: 1,
    borderBottomStyle: 'solid',
    borderBottomColor: colors.border,
  },
  inner: {
    display: 'grid',
    alignItems: 'center',
    gap: spacing.md,
    maxWidth: 1200,
    marginLeft: 'auto',
    marginRight: 'auto',
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
    paddingLeft: {
      default: spacing.xl,
      [breakpoints.mobile]: spacing.md,
    },
    paddingRight: {
      default: spacing.xl,
      [breakpoints.mobile]: spacing.md,
    },
    // 3-column grid keeps the search dead-centre at every width: equal 1fr
    // side columns on desktop; on mobile the search moves to its own
    // full-width centred row below the logo/buttons.
    // The middle track caps at 400px so the equal 1fr side columns always
    // have room for the header buttons (otherwise the right track clamps to
    // its content and the search drifts off-centre at ~641-705px widths).
    gridTemplateColumns: {
      default: '1fr minmax(180px, 400px) 1fr',
      [breakpoints.mobile]: '1fr auto 1fr',
    },
    gridTemplateAreas: {
      default: '"brand search right"',
      [breakpoints.mobile]: '"brand . right" "search search search"',
    },
  },
  brand: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    gridArea: 'brand',
    cursor: 'pointer',
    borderRadius: radius.sm,
    textDecoration: 'none',
    ':focus-visible': {
      outline: '2px solid',
      outlineColor: colors.accent,
      outlineOffset: 2,
    },
  },
  logoImg: {
    width: 30,
    height: 30,
    borderRadius: 9,
    objectFit: 'cover',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.borderStrong,
    boxShadow: '0 4px 14px rgba(0, 0, 0, 0.35)',
  },
  brandText: {
    fontSize: 17,
    fontWeight: 700,
    letterSpacing: '0.02em',
    color: colors.text,
  },
  brandSub: {
    fontSize: 11,
    letterSpacing: '0.18em',
    color: colors.textMuted,
    paddingTop: 3,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    display: 'none',
    // Only show once the side columns are wide enough to keep the search
    // perfectly centred (below this the logo alone is shown).
    '@media (min-width: 900px)': {
      display: 'inline',
    },
  },
  searchWrap: {
    position: 'relative',
    gridArea: 'search',
    width: '100%',
    maxWidth: 440,
    // Keep the input centred when maxWidth caps it on the full-width mobile row.
    justifySelf: 'center',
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
    minWidth: 0,
    height: 38,
    paddingLeft: 34,
    paddingRight: 12,
    borderWidth: 2,
    borderStyle: 'solid',
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 13,
    fontFamily: 'inherit',
    outlineStyle: 'none',
    boxShadow: colors.inputShadow,
    transitionProperty: 'background-color, border-color, box-shadow',
    transitionDuration: '150ms',
    ':hover': {
      backgroundColor: colors.surfaceStrong,
      boxShadow: colors.inputShadowHover,
    },
    ':focus-visible': {
      borderColor: colors.accent,
      outline: '2px solid',
      outlineColor: 'rgba(255, 111, 165, 0.4)',
      outlineOffset: 1,
    },
  },
  right: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gridArea: 'right',
    gap: spacing.md,
  },
});

export function AppHeader({ right }: AppHeaderProps) {
  const search = useAppStore((state) => state.filters.search);
  const setFilters = useAppStore((state) => state.setFilters);
  const params = useUrlParams();
  const isWatchPage = params.has('record');

  const onSearchChange = (value: string) => {
    setFilters({ search: value, page: 1 });
    // On the watch page, typing in the header search jumps back to the list.
    if (isWatchPage) navigateTo(`/?search=${encodeURIComponent(value)}`);
  };

  return (
    <header {...stylex.props(styles.header)}>
      <div {...stylex.props(styles.inner)}>
        <a
          href="/"
          aria-label="回到首页"
          onClick={(event) => {
            event.preventDefault();
            navigateTo('/');
          }}
          {...stylex.props(styles.brand)}
        >
          <img
            src="/logo.webp"
            alt=""
            width={30}
            height={30}
            {...stylex.props(styles.logoImg)}
          />
          <span {...stylex.props(styles.brandSub)}>NANA7MI LIVE</span>
        </a>
        <div {...stylex.props(styles.searchWrap)}>
          <SearchIcon {...stylex.props(styles.searchIcon)} />
          <input
            type="search"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            aria-label="搜索录播"
            {...stylex.props(styles.searchInput)}
          />
        </div>
        <div {...stylex.props(styles.right)}>
          {right}
          <HistoryNavButton />
          <SyncNavButton />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
