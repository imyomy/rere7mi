import * as stylex from '@stylexjs/stylex';

export const breakpoints = stylex.defineConsts({
  mobile: '@media (max-width: 640px)',
  tablet: '@media (min-width: 641px) and (max-width: 1080px)',
  desktop: '@media (min-width: 1081px)',
});
