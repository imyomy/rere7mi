import type { ButtonHTMLAttributes } from 'react';
import * as stylex from '@stylexjs/stylex';
import { colors } from '../../styles/tokens/colors.stylex';
import { radius } from '../../styles/tokens/radius.stylex';

interface GlassButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'accent' | 'ghost';
}

const styles = stylex.create({
  base: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 36,
    paddingLeft: 14,
    paddingRight: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 13,
    fontFamily: 'inherit',
    lineHeight: 1,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    userSelect: 'none',
    transitionProperty: 'background-color, border-color, color, transform, box-shadow',
    transitionDuration: '150ms',
    ':hover': {
      backgroundColor: colors.surfaceStrong,
      borderColor: colors.borderStrong,
    },
    ':active': {
      transform: 'translateY(1px)',
    },
    ':disabled': {
      opacity: 0.45,
      cursor: 'not-allowed',
    },
    ':focus-visible': {
      outline: '2px solid',
      outlineColor: colors.accent,
      outlineOffset: 2,
    },
  },
  accent: {
    backgroundColor: colors.accentSoft,
    borderColor: 'rgba(255, 111, 165, 0.55)',
    color: colors.accentText,
    ':hover': {
      backgroundColor: 'rgba(255, 111, 165, 0.26)',
    },
  },
  ghost: {
    borderColor: 'transparent',
    backgroundColor: 'transparent',
    ':hover': {
      backgroundColor: colors.surface,
    },
  },
});

export function GlassButton({ variant = 'default', className, ...props }: GlassButtonProps) {
  return (
    <button
      type="button"
      className={className}
      {...stylex.props(
        styles.base,
        variant === 'accent' && styles.accent,
        variant === 'ghost' && styles.ghost,
      )}
      {...props}
    />
  );
}
