import { useState } from 'react';
import type { ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';
import { colors } from '../styles/tokens/colors.stylex';
import { radius } from '../styles/tokens/radius.stylex';
import { ExpandIcon } from './ui/icons';

export interface FabAction {
  key: string;
  label: string;
  icon: ReactNode;
  onClick: () => void;
}

interface FabProps {
  /** Secondary actions revealed when the FAB is expanded. */
  actions: FabAction[];
  ariaLabel?: string;
}

const popKeyframes = stylex.keyframes({
  from: { opacity: 0, transform: 'translateY(8px) scale(0.95)' },
  to: { opacity: 1, transform: 'translateY(0) scale(1)' },
});

const styles = stylex.create({
  root: {
    position: 'fixed',
    right: 24,
    bottom: 24,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: 10,
    zIndex: 50,
    '@media (max-width: 640px)': {
      right: 16,
      bottom: 16,
    },
  },
  actions: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: 8,
  },
  action: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    height: 36,
    paddingLeft: 12,
    paddingRight: 12,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    backgroundColor: colors.overlayBg,
    backdropFilter: 'blur(12px)',
    color: colors.text,
    fontSize: 13,
    fontFamily: 'inherit',
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
    animationName: popKeyframes,
    animationDuration: '160ms',
    animationTimingFunction: 'ease-out',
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
  },
  actionLabel: {
    fontSize: 12,
  },
  trigger: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 52,
    height: 52,
    borderRadius: '50%',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'rgba(255, 111, 165, 0.55)',
    backgroundColor: colors.accentSoft,
    color: colors.accentText,
    cursor: 'pointer',
    boxShadow: '0 10px 28px rgba(0, 0, 0, 0.4)',
    transitionProperty: 'background-color, transform',
    transitionDuration: '150ms',
    ':hover': {
      backgroundColor: 'rgba(255, 111, 165, 0.26)',
    },
    ':active': {
      transform: 'scale(0.94)',
    },
    ':focus-visible': {
      outline: '2px solid',
      outlineColor: colors.accent,
      outlineOffset: 2,
    },
  },
  triggerOpen: {
    transform: 'rotate(180deg)',
  },
});

/**
 * Floating action button with expandable secondary actions.
 * Pass actions as props so new entries (e.g. other shortcuts) can be added
 * without touching this component.
 */
export function Fab({ actions, ariaLabel = '快捷操作' }: FabProps) {
  const [open, setOpen] = useState(false);

  const run = (action: FabAction) => {
    setOpen(false);
    action.onClick();
  };

  return (
    <div {...stylex.props(styles.root)}>
      {open && (
        <div {...stylex.props(styles.actions)}>
          {actions.map((action) => (
            <button
              key={action.key}
              type="button"
              aria-label={action.label}
              onClick={() => run(action)}
              {...stylex.props(styles.action)}
            >
              {action.icon}
              <span {...stylex.props(styles.actionLabel)}>{action.label}</span>
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        {...stylex.props(styles.trigger, open && styles.triggerOpen)}
      >
        <ExpandIcon />
      </button>
    </div>
  );
}
