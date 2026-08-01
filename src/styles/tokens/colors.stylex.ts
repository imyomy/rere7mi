import * as stylex from '@stylexjs/stylex';

export const colors = stylex.defineVars({
  bg: '#0b0a14',
  // Frosted-glass surfaces that sit above the page backdrop (header, popups).
  bgGlass: 'rgba(11, 10, 20, 0.72)',
  // Opaque-ish popup/tooltip background rendered through base-ui portals.
  overlayBg: 'rgba(24, 21, 38, 0.95)',
  surface: 'rgba(255, 255, 255, 0.05)',
  surfaceCard: 'rgba(255, 255, 255, 0.07)',
  surfaceStrong: 'rgba(255, 255, 255, 0.1)',
  surfaceHover: 'rgba(255, 255, 255, 0.08)',
  border: 'rgba(255, 255, 255, 0.12)',
  borderStrong: 'rgba(255, 255, 255, 0.24)',
  text: '#f4f3fb',
  textSecondary: 'rgba(244, 243, 251, 0.66)',
  textMuted: 'rgba(244, 243, 251, 0.45)',
  accent: '#ff6fa5',
  accentViolet: '#8b7bff',
  accentMuted: '#b3748f',
  accentSoft: 'rgba(255, 111, 165, 0.16)',
  // Readable text on accentSoft fills (badges, accent buttons).
  accentText: '#ffc7dc',
  danger: '#ff5c7a',
  success: '#4ade80',
  onAccent: '#2a0a18',
  // Header search input elevation. Black drops are invisible on the dark
  // backdrop, so the dark theme uses a soft light glow instead.
  inputShadow:
    '0 3px 14px rgba(255, 255, 255, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.1)',
  inputShadowHover:
    '0 6px 22px rgba(255, 255, 255, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.12)',
});
