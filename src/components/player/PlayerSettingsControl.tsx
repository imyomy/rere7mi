import { useEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { useAppStore } from '../../store/appStore';
import { radius } from '../../styles/tokens/radius.stylex';
import {
  DANMAKU_SCALE_STEP,
  MAX_DANMAKU_SCALE,
  MIN_DANMAKU_SCALE,
  PLAYBACK_RATES,
} from '../../types';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronRightIcon,
  MinusIcon,
  PlusIcon,
  SettingsIcon,
} from '../ui/icons';

type SettingsView = 'root' | 'danmaku' | 'speed';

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
    right: 0,
    bottom: 'calc(100% + 10px)',
    zIndex: 5,
    minWidth: 224,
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
    width: '100%',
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
    width: '100%',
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
  sizeControl: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
  },
  stepButton: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 24,
    height: 24,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'rgba(255, 255, 255, 0.18)',
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    color: '#f4f3fb',
    fontFamily: 'inherit',
    cursor: 'pointer',
    transitionProperty: 'background-color, border-color',
    transitionDuration: '150ms',
    ':hover': {
      backgroundColor: 'rgba(255, 255, 255, 0.14)',
      borderColor: 'rgba(255, 255, 255, 0.3)',
    },
    ':focus-visible': {
      outline: '2px solid',
      outlineColor: 'var(--plyr-color-main, #ff6fa5)',
      outlineOffset: 2,
    },
    ':disabled': {
      opacity: 0.4,
      cursor: 'not-allowed',
    },
  },
  inputWrap: {
    display: 'flex',
    alignItems: 'center',
    height: 26,
    paddingLeft: 8,
    paddingRight: 8,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    transitionProperty: 'border-color',
    transitionDuration: '150ms',
    ':focus-within': {
      borderColor: 'var(--plyr-color-main, #ff6fa5)',
    },
  },
  input: {
    width: 36,
    padding: 0,
    borderStyle: 'none',
    outline: 'none',
    backgroundColor: 'transparent',
    color: '#f4f3fb',
    fontSize: 13,
    fontVariantNumeric: 'tabular-nums',
    textAlign: 'right',
  },
  percent: {
    marginLeft: 2,
    fontSize: 12,
    color: 'rgba(244, 243, 251, 0.45)',
  },
});

function formatRate(rate: number): string {
  return `${rate}×`;
}

/**
 * Unified player settings control rendered inside the plyr control bar
 * (mounted via portal into .plyr__controls by VideoPlayer). A gear trigger
 * opens a dark two-level menu:
 *   root  → 弹幕设置 (switch + font size) / 播放速度 (preset rates) / 循环播放
 * Note: plyr's settings menu only accepts built-in options, so a custom
 * popover is kept instead — styled with plyr's menu vars to match.
 */
export function PlayerSettingsControl() {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<SettingsView>('root');
  const rootRef = useRef<HTMLDivElement | null>(null);

  const showDanmaku = useAppStore((state) => state.showDanmaku);
  const setShowDanmaku = useAppStore((state) => state.setShowDanmaku);
  const danmakuScale = useAppStore((state) => state.danmakuScale);
  const setDanmakuScale = useAppStore((state) => state.setDanmakuScale);
  const playbackRate = useAppStore((state) => state.playbackRate);
  const setPlaybackRate = useAppStore((state) => state.setPlaybackRate);
  const loopPlayback = useAppStore((state) => state.loopPlayback);
  const setLoopPlayback = useAppStore((state) => state.setLoopPlayback);
  // Pending text typed in the size input; null means "show the store value".
  const [draft, setDraft] = useState<string | null>(null);

  // Reset to the root view + uncommitted input whenever the menu closes.
  useEffect(() => {
    if (!open) {
      setView('root');
      setDraft(null);
    }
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

  const commitDraft = () => {
    if (draft === null) return;
    const parsed = Number(draft);
    if (Number.isFinite(parsed) && draft !== '') {
      setDanmakuScale(parsed / 100);
    }
    setDraft(null);
  };

  const inputValue = draft ?? String(Math.round(danmakuScale * 100));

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
                onClick={() => setView('danmaku')}
                {...stylex.props(styles.row)}
              >
                <span>弹幕设置</span>
                <span {...stylex.props(styles.rowValue)}>
                  {showDanmaku ? '开' : '关'}
                  <ChevronRightIcon width={14} height={14} />
                </span>
              </button>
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
          {view === 'danmaku' && (
            <>
              <button
                type="button"
                onClick={() => setView('root')}
                {...stylex.props(styles.row)}
              >
                <span {...stylex.props(styles.rowValue)}>
                  <ArrowLeftIcon width={14} height={14} />
                </span>
                <span>弹幕设置</span>
                <span />
              </button>
              <div {...stylex.props(styles.divider)} />
              <div {...stylex.props(styles.rowStatic)}>
                <span>弹幕开关</span>
                <ToggleSwitch
                  checked={showDanmaku}
                  onCheckedChange={setShowDanmaku}
                  ariaLabel="弹幕开关"
                />
              </div>
              <div {...stylex.props(styles.divider)} />
              <div {...stylex.props(styles.rowStatic)}>
                <span>字号</span>
                <div {...stylex.props(styles.sizeControl)}>
                  <button
                    type="button"
                    aria-label="缩小弹幕"
                    disabled={danmakuScale <= MIN_DANMAKU_SCALE}
                    onClick={() => {
                      setDraft(null);
                      setDanmakuScale(danmakuScale - DANMAKU_SCALE_STEP);
                    }}
                    {...stylex.props(styles.stepButton)}
                  >
                    <MinusIcon />
                  </button>
                  <div {...stylex.props(styles.inputWrap)}>
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label="弹幕字号百分比"
                      value={inputValue}
                      onChange={(event) => {
                        // Keep digits only so the commit parse stays clean.
                        setDraft(event.target.value.replace(/[^\d]/g, '').slice(0, 3));
                      }}
                      onBlur={commitDraft}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.currentTarget.blur();
                        }
                      }}
                      {...stylex.props(styles.input)}
                    />
                    <span aria-hidden="true" {...stylex.props(styles.percent)}>
                      %
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label="放大弹幕"
                    disabled={danmakuScale >= MAX_DANMAKU_SCALE}
                    onClick={() => {
                      setDraft(null);
                      setDanmakuScale(danmakuScale + DANMAKU_SCALE_STEP);
                    }}
                    {...stylex.props(styles.stepButton)}
                  >
                    <PlusIcon />
                  </button>
                </div>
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
