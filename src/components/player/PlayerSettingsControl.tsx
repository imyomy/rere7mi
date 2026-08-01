import { useEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { useAppStore } from '../../store/appStore';
import { radius } from '../../styles/tokens/radius.stylex';
import { PLAYBACK_RATES } from '../../types';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import { ArrowLeftIcon, CheckIcon, ChevronRightIcon, SettingsIcon } from '../ui/icons';

type SettingsView = 'root' | 'speed';

const styles = stylex.create({
  root: {
    position: 'relative',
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
  panel: {
    position: 'absolute',
    left: '50%',
    transform: 'translateX(-50%)',
    bottom: 'calc(100% + 10px)',
    zIndex: 5,
    // Explicit width (not just min-width): the panel is absolutely positioned
    // with a shrink-to-fit width, where width:100% rows collapse to content
    // while block rows stretch — making rows uneven.
    width: 232,
    display: 'flex',
    flexDirection: 'column',
    paddingTop: 6,
    paddingBottom: 6,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'solid',
    // Reuse plyr's menu skin vars: the player overlay is always dark, so the
    // popover stays dark (and light text) regardless of the site theme.
    borderColor: 'var(--plyr-menu-border-color, rgba(255, 255, 255, 0.14))',
    backgroundColor: 'var(--plyr-menu-background, rgba(20, 18, 31, 0.92))',
    backdropFilter: 'blur(12px)',
    boxShadow: '0 12px 32px rgba(0, 0, 0, 0.6)',
    color: 'var(--plyr-menu-color, #f4f3fb)',
  },
  header: {
    paddingTop: 4,
    paddingBottom: 6,
    textAlign: 'center',
    fontSize: 11,
    letterSpacing: '0.08em',
    color: 'rgba(244, 243, 251, 0.45)',
    userSelect: 'none',
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    paddingTop: 8,
    paddingBottom: 8,
    paddingLeft: 14,
    paddingRight: 14,
    borderStyle: 'none',
    backgroundColor: 'transparent',
    color: 'inherit',
    fontFamily: 'inherit',
    fontSize: 13,
    textAlign: 'left',
    cursor: 'pointer',
    transitionProperty: 'background-color',
    transitionDuration: '150ms',
    ':hover': {
      backgroundColor: 'rgba(255, 255, 255, 0.08)',
    },
    ':focus-visible': {
      outline: '2px solid',
      outlineColor: 'var(--plyr-color-main, #ff6fa5)',
      outlineOffset: -2,
    },
  },
  rowStatic: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    width: '100%',
    paddingTop: 8,
    paddingBottom: 8,
    paddingLeft: 14,
    paddingRight: 14,
    fontSize: 13,
  },
  rowValue: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    fontSize: 12,
    color: 'rgba(244, 243, 251, 0.45)',
  },
  divider: {
    height: 1,
    marginLeft: 14,
    marginRight: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  optionRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    paddingTop: 8,
    paddingBottom: 8,
    paddingLeft: 14,
    paddingRight: 14,
    borderStyle: 'none',
    backgroundColor: 'transparent',
    color: 'inherit',
    fontFamily: 'inherit',
    fontSize: 13,
    textAlign: 'left',
    cursor: 'pointer',
    transitionProperty: 'background-color',
    transitionDuration: '150ms',
    ':hover': {
      backgroundColor: 'rgba(255, 255, 255, 0.08)',
    },
    ':focus-visible': {
      outline: '2px solid',
      outlineColor: 'var(--plyr-color-main, #ff6fa5)',
      outlineOffset: -2,
    },
  },
  check: {
    color: 'var(--plyr-color-main, #ff6fa5)',
  },
});

function formatRate(rate: number): string {
  return `${rate}×`;
}

/**
 * Unified player settings control rendered inside the plyr control bar
 * (mounted via portal into .plyr__controls by VideoPlayer). A gear trigger
 * opens a dark two-level menu: 播放速度 (preset rates) and 循环播放.
 * Danmaku settings live in their own standalone control (DanmakuSizeControl).
 * Note: plyr's settings menu only accepts built-in options, so a custom
 * popover is kept instead — styled with plyr's menu vars to match.
 */
export function PlayerSettingsControl() {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<SettingsView>('root');
  const rootRef = useRef<HTMLDivElement | null>(null);

  const playbackRate = useAppStore((state) => state.playbackRate);
  const setPlaybackRate = useAppStore((state) => state.setPlaybackRate);
  const loopPlayback = useAppStore((state) => state.loopPlayback);
  const setLoopPlayback = useAppStore((state) => state.setLoopPlayback);

  // Reset to the root view whenever the menu closes.
  useEffect(() => {
    if (!open) setView('root');
  }, [open]);

  // Close the menu on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // preventDefault lets the web-fullscreen handler skip its own Escape
        // binding while a menu is open.
        event.preventDefault();
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} {...stylex.props(styles.root)}>
      <button
        type="button"
        aria-label="播放器设置"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        {...stylex.props(styles.trigger)}
      >
        <SettingsIcon />
      </button>
      {open && (
        <div role="dialog" aria-label="播放器设置" {...stylex.props(styles.panel)}>
          {view === 'root' && (
            <>
              <div {...stylex.props(styles.header)}>设置</div>
              <button
                type="button"
                onClick={() => setView('speed')}
                {...stylex.props(styles.row)}
              >
                <span>播放速度</span>
                <span {...stylex.props(styles.rowValue)}>
                  {formatRate(playbackRate)}
                  <ChevronRightIcon width={14} height={14} />
                </span>
              </button>
              <div {...stylex.props(styles.divider)} />
              <div {...stylex.props(styles.rowStatic)}>
                <span>循环播放</span>
                <ToggleSwitch
                  checked={loopPlayback}
                  onCheckedChange={setLoopPlayback}
                  ariaLabel="循环播放"
                />
              </div>
            </>
          )}
          {view === 'speed' && (
            <>
              <button
                type="button"
                onClick={() => setView('root')}
                {...stylex.props(styles.row)}
              >
                <span {...stylex.props(styles.rowValue)}>
                  <ArrowLeftIcon width={14} height={14} />
                </span>
                <span>播放速度</span>
                <span />
              </button>
              <div {...stylex.props(styles.divider)} />
              {PLAYBACK_RATES.map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => setPlaybackRate(rate)}
                  {...stylex.props(styles.optionRow)}
                >
                  <span>{formatRate(rate)}</span>
                  {playbackRate === rate && (
                    <CheckIcon width={14} height={14} {...stylex.props(styles.check)} />
                  )}
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
