import * as stylex from '@stylexjs/stylex';
import { radius } from '../../styles/tokens/radius.stylex';
import { WebFullscreenIcon } from '../ui/icons';

const styles = stylex.create({
  root: {
    display: 'flex',
    alignItems: 'center',
    paddingLeft: 4,
    paddingRight: 4,
    // Match plyr's video control color so the item blends into the bar.
    color: 'var(--plyr-video-control-color, rgba(244, 243, 251, 0.92))',
  },
  trigger: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    borderStyle: 'none',
    backgroundColor: 'transparent',
    color: 'inherit',
    cursor: 'pointer',
    transitionProperty: 'background-color',
    transitionDuration: '150ms',
    ':hover': {
      backgroundColor: 'var(--plyr-video-control-background-hover, rgba(255, 255, 255, 0.14))',
    },
    ':focus-visible': {
      outline: '2px solid',
      outlineColor: 'var(--plyr-color-main, #ff6fa5)',
      outlineOffset: 2,
    },
  },
});

interface WebFullscreenButtonProps {
  webFullscreen: boolean;
  onToggle: () => void;
}

/**
 * Bilibili-style webpage fullscreen toggle: fills the viewport without using
 * the native Fullscreen API. Mounted into the plyr control bar via portal.
 */
export function WebFullscreenButton({ webFullscreen, onToggle }: WebFullscreenButtonProps) {
  return (
    <div {...stylex.props(styles.root)}>
      <button
        type="button"
        aria-label={webFullscreen ? '退出网页全屏' : '网页全屏'}
        aria-pressed={webFullscreen}
        onClick={onToggle}
        {...stylex.props(styles.trigger)}
      >
        {/* Bigger than the default 16px icons so the two arrows read as a
            full-size control next to plyr's 18px native icons. */}
        <WebFullscreenIcon width={20} height={20} />
      </button>
    </div>
  );
}
