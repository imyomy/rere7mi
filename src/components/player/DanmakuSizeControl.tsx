import { useEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { useAppStore } from '../../store/appStore';
import { colors } from '../../styles/tokens/colors.stylex';
import { radius } from '../../styles/tokens/radius.stylex';
import { DANMAKU_SCALE_STEP, MAX_DANMAKU_SCALE, MIN_DANMAKU_SCALE } from '../../types';
import { MinusIcon, PlusIcon, TypeIcon } from '../ui/icons';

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
      outlineColor: 'rgba(255, 111, 165, 0.85)',
      outlineOffset: 2,
    },
  },
  panel: {
    position: 'absolute',
    right: 0,
    bottom: 'calc(100% + 10px)',
    zIndex: 5,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 8,
    paddingTop: 10,
    paddingBottom: 10,
    paddingLeft: 12,
    paddingRight: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    backgroundColor: colors.overlayBg,
    backdropFilter: 'blur(12px)',
    boxShadow: '0 12px 32px rgba(0, 0, 0, 0.45)',
    color: colors.text,
  },
  panelLabel: {
    fontSize: 11,
    color: colors.textMuted,
    whiteSpace: 'nowrap',
  },
  stepper: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
  },
  stepButton: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    cursor: 'pointer',
    transitionProperty: 'background-color, border-color',
    transitionDuration: '150ms',
    ':hover': {
      backgroundColor: colors.surfaceStrong,
      borderColor: colors.borderStrong,
    },
    ':focus-visible': {
      outline: '2px solid',
      outlineColor: colors.accent,
      outlineOffset: 2,
    },
    ':disabled': {
      opacity: 0.4,
      cursor: 'not-allowed',
    },
  },
  value: {
    minWidth: 42,
    textAlign: 'center',
    fontSize: 12,
    fontVariantNumeric: 'tabular-nums',
    color: colors.text,
    userSelect: 'none',
  },
});

/**
 * Danmaku font-size control rendered inside the plyr control bar
 * (mounted via portal into .plyr__controls by VideoPlayer). The trigger is a
 * single button; clicking it opens a popover with − / value / + steppers.
 */
export function DanmakuSizeControl() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const danmakuScale = useAppStore((state) => state.danmakuScale);
  const setDanmakuScale = useAppStore((state) => state.setDanmakuScale);

  // Close the popover on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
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
        aria-label="弹幕大小"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        {...stylex.props(styles.trigger)}
      >
        <TypeIcon />
      </button>
      {open && (
        <div role="dialog" aria-label="弹幕大小" {...stylex.props(styles.panel)}>
          <span {...stylex.props(styles.panelLabel)}>弹幕大小</span>
          <div {...stylex.props(styles.stepper)}>
            <button
              type="button"
              aria-label="缩小弹幕"
              disabled={danmakuScale <= MIN_DANMAKU_SCALE}
              onClick={() => setDanmakuScale(danmakuScale - DANMAKU_SCALE_STEP)}
              {...stylex.props(styles.stepButton)}
            >
              <MinusIcon />
            </button>
            <span {...stylex.props(styles.value)}>{Math.round(danmakuScale * 100)}%</span>
            <button
              type="button"
              aria-label="放大弹幕"
              disabled={danmakuScale >= MAX_DANMAKU_SCALE}
              onClick={() => setDanmakuScale(danmakuScale + DANMAKU_SCALE_STEP)}
              {...stylex.props(styles.stepButton)}
            >
              <PlusIcon />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
