import { useEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { useAppStore } from '../../store/appStore';
import { radius } from '../../styles/tokens/radius.stylex';
import { DANMAKU_SCALE_STEP, MAX_DANMAKU_SCALE, MIN_DANMAKU_SCALE } from '../../types';
import { ToggleSwitch } from '../ui/ToggleSwitch';
import { MinusIcon, PlusIcon } from '../ui/icons';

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
  // "弹" glyph badge so the control reads as an icon in the plyr bar.
  glyph: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 18,
    height: 18,
    borderRadius: 5,
    backgroundColor: 'rgba(255, 111, 165, 0.16)',
    color: '#ffc7dc',
    fontSize: 12,
    fontWeight: 700,
    lineHeight: 1,
  },
  panel: {
    position: 'absolute',
    left: '50%',
    transform: 'translateX(-50%)',
    bottom: 'calc(100% + 10px)',
    zIndex: 5,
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
  row: {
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
  divider: {
    height: 1,
    marginLeft: 14,
    marginRight: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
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

/**
 * Standalone danmaku control rendered inside the plyr control bar (mounted
 * via portal into .plyr__controls by VideoPlayer). The trigger is a "弹"
 * glyph button; clicking it opens a dark menu with the on/off switch and a
 * custom percentage input for font size (30–150%, clamped and persisted).
 */
export function DanmakuSizeControl() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const showDanmaku = useAppStore((state) => state.showDanmaku);
  const setShowDanmaku = useAppStore((state) => state.setShowDanmaku);
  const danmakuScale = useAppStore((state) => state.danmakuScale);
  const setDanmakuScale = useAppStore((state) => state.setDanmakuScale);
  // Pending text typed in the size input; null means "show the store value".
  const [draft, setDraft] = useState<string | null>(null);

  // Reset uncommitted input when the menu closes.
  useEffect(() => {
    if (!open) setDraft(null);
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
        aria-label="弹幕设置"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        {...stylex.props(styles.trigger)}
      >
        <span aria-hidden="true" {...stylex.props(styles.glyph)}>
          弹
        </span>
      </button>
      {open && (
        <div role="dialog" aria-label="弹幕设置" {...stylex.props(styles.panel)}>
          <div {...stylex.props(styles.row)}>
            <span>弹幕</span>
            <ToggleSwitch
              checked={showDanmaku}
              onCheckedChange={setShowDanmaku}
              ariaLabel="弹幕开关"
            />
          </div>
          <div {...stylex.props(styles.divider)} />
          <div {...stylex.props(styles.row)}>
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
        </div>
      )}
    </div>
  );
}
