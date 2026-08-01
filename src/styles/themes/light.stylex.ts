import * as stylex from '@stylexjs/stylex';
import { colors } from '../tokens/colors.stylex';

/**
 * Light color scheme for the palette in colors.stylex.
 * Applied as a class on <html> (see App.tsx) so portal popups inherit it too.
 * Keep in sync with colors.stylex when adding/removing tokens.
 */
export const lightTheme = stylex.createTheme(colors, {
  bg: '#ecebf1',
  bgGlass: 'rgba(255, 255, 255, 0.72)',
  overlayBg: 'rgba(255, 255, 255, 0.96)',
  surface: 'rgba(255, 255, 255, 0.66)',
  surfaceCard: 'rgba(255, 255, 255, 0.85)',
  surfaceStrong: 'rgba(0, 0, 0, 0.05)',
  surfaceHover: 'rgba(0, 0, 0, 0.04)',
  border: 'rgba(20, 16, 42, 0.12)',
  borderStrong: 'rgba(20, 16, 42, 0.2)',
  text: '#221f33',
  textSecondary: 'rgba(34, 31, 51, 0.7)',
  textMuted: 'rgba(34, 31, 51, 0.5)',
  accent: '#d6336c',
  accentViolet: '#6d5ae0',
  accentMuted: '#a8627f',
  accentSoft: 'rgba(214, 51, 108, 0.12)',
  accentText: '#c2185b',
  danger: '#e11d48',
  success: '#16a34a',
  onAccent: '#ffffff',
  inputShadow:
    '0 4px 14px rgba(20, 16, 42, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.7)',
  inputShadowHover:
    '0 6px 20px rgba(20, 16, 42, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.8)',
});
