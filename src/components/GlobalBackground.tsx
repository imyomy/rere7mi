import * as stylex from '@stylexjs/stylex';
import { colors } from '../styles/tokens/colors.stylex';

const styles = stylex.create({
  layer: {
    position: 'fixed',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    // Negative z-index paints the backdrop BELOW the app's static content
    // (cards, filter bar, ...). With z-index: 0 a fixed layer sits above
    // non-positioned content inside the app stacking context and would hide
    // everything behind an opaque background.
    zIndex: -1,
    pointerEvents: 'none',
    // Flat low-saturation backdrop on a fixed layer (NOT on <body>):
    // fixed-attachment backgrounds break backdrop-filter sampling in Chrome
    // and cause frosted surfaces to flicker/disappear.
    backgroundColor: colors.bg,
  },
});

/** Flat decorative backdrop behind the frosted-glass surfaces. */
export function GlobalBackground() {
  return <div aria-hidden="true" {...stylex.props(styles.layer)} />;
}
