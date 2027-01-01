import {
  Blend,
  DynamicScheme,
  Hct,
  Variant,
  argbFromHex,
  hexFromArgb,
} from '@material/material-color-utilities'
import {
  normalizeHexColor,
  sanitizeContrastLevel,
} from '@/lib/monet-config'
import type { MonetConfig } from '@/lib/monet-config'

export {
  DEFAULT_MONET_CONFIG,
  MONET_CSS_VAR_KEYS,
  MONET_SEED_PRESETS,
  applyMonetCssVars,
  isValidHexColor,
  normalizeHexColor,
  sanitizeContrastLevel,
  sanitizeMonetConfig,
} from '@/lib/monet-config'
export type { MonetConfig, MonetSeedPreset } from '@/lib/monet-config'

function harmonizeHex(baseHex: string, sourceArgb: number): string {
  return hexFromArgb(Blend.harmonize(argbFromHex(baseHex), sourceArgb))
}

export function generateMonetCssVars(
  config: MonetConfig,
  isDark: boolean,
): Record<string, string> {
  const sourceHex = normalizeHexColor(config.seedColor)
  const sourceArgb = argbFromHex(sourceHex)
  const contrastLevel = sanitizeContrastLevel(config.contrastLevel)

  const scheme = new DynamicScheme({
    sourceColorHct: Hct.fromInt(sourceArgb),
    variant: Variant.EXPRESSIVE,
    isDark,
    contrastLevel,
    specVersion: '2025',
    platform: 'phone',
  })

  const onSurface = hexFromArgb(scheme.onSurface)
  const onSurfaceVariant = hexFromArgb(scheme.onSurfaceVariant)
  const surfaceBright = hexFromArgb(scheme.surfaceBright)
  const surfaceLow = hexFromArgb(scheme.surfaceContainerLow)
  const surfaceContainer = hexFromArgb(scheme.surfaceContainer)
  const surfaceHigh = hexFromArgb(scheme.surfaceContainerHigh)
  const primary = hexFromArgb(scheme.primary)
  const onPrimary = hexFromArgb(scheme.onPrimary)
  const primaryContainer = hexFromArgb(scheme.primaryContainer)
  const onPrimaryContainer = hexFromArgb(scheme.onPrimaryContainer)
  const secondary = hexFromArgb(scheme.secondary)
  const tertiary = hexFromArgb(scheme.tertiary)
  const tertiaryContainer = hexFromArgb(scheme.tertiaryContainer)
  const outline = hexFromArgb(scheme.outline)
  const outlineVariant = hexFromArgb(scheme.outlineVariant)
  const error = hexFromArgb(scheme.error)

  // 页面用较深的底，列表项和面板用较亮的 surfaceBright，靠深浅而非边框分层。
  const card = surfaceBright
  const sidebar = isDark ? surfaceLow : surfaceHigh
  // 不用 EXPRESSIVE 的 secondaryContainer：它与主题色不同色相，会多出一种鲜艳颜色。
  const tonal = `color-mix(in srgb, ${primary} 14%, transparent)`
  const hover = `color-mix(in srgb, ${onSurface} 8%, transparent)`
  const border = isDark
    ? `color-mix(in srgb, ${outlineVariant} 56%, transparent)`
    : `color-mix(in srgb, ${outlineVariant} 72%, transparent)`
  const input = isDark
    ? `color-mix(in srgb, ${outline} 42%, transparent)`
    : `color-mix(in srgb, ${outline} 35%, transparent)`
  const sidebarBorder = isDark
    ? `color-mix(in srgb, ${outlineVariant} 48%, transparent)`
    : `color-mix(in srgb, ${outlineVariant} 64%, transparent)`

  return {
    '--background': surfaceContainer,
    '--foreground': onSurface,
    '--card': card,
    '--card-foreground': onSurface,
    '--popover': card,
    '--popover-foreground': onSurface,
    '--primary': primary,
    '--primary-foreground': onPrimary,
    '--secondary': tonal,
    '--secondary-foreground': onSurface,
    '--muted': surfaceHigh,
    '--muted-foreground': onSurfaceVariant,
    '--accent': hover,
    '--accent-foreground': onSurface,
    '--selected': primaryContainer,
    '--selected-foreground': onPrimaryContainer,
    '--border': border,
    '--input': input,
    '--ring': primary,
    '--sidebar': sidebar,
    '--sidebar-foreground': onSurfaceVariant,
    '--sidebar-primary': primary,
    '--sidebar-primary-foreground': onPrimary,
    '--sidebar-accent': hover,
    '--sidebar-accent-foreground': onSurface,
    '--sidebar-border': sidebarBorder,
    '--sidebar-ring': primary,
    '--code': card,
    '--code-highlight': surfaceHigh,
    '--chart-1': primary,
    '--chart-2': tertiary,
    '--chart-3': secondary,
    '--chart-4': primaryContainer,
    '--chart-5': tertiaryContainer,
    '--success': harmonizeHex('#10b981', sourceArgb),
    '--success-foreground': harmonizeHex(
      isDark ? '#34d399' : '#047857',
      sourceArgb,
    ),
    '--warning': harmonizeHex('#f59e0b', sourceArgb),
    '--warning-foreground': harmonizeHex(
      isDark ? '#fbbf24' : '#b45309',
      sourceArgb,
    ),
    '--info': harmonizeHex('#3b82f6', sourceArgb),
    '--info-foreground': harmonizeHex(
      isDark ? '#60a5fa' : '#1d4ed8',
      sourceArgb,
    ),
    '--destructive': error,
    '--destructive-foreground': error,
  }
}


