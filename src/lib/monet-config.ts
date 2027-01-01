export interface MonetConfig {
  enabled: boolean
  seedColor: string
  contrastLevel: number
}

export interface MonetSeedPreset {
  name: string
  hex: string
}

export const DEFAULT_MONET_CONFIG: MonetConfig = {
  enabled: true,
  seedColor: '#0d8a96',
  contrastLevel: 0,
}

export const MONET_SEED_PRESETS: readonly MonetSeedPreset[] = [
  { name: '苔绿', hex: '#2e7d5b' },
  { name: '靛蓝', hex: '#4f6df5' },
  { name: '青瓷', hex: '#0d8a96' },
  { name: '琥珀', hex: '#c97b2c' },
  { name: '珊瑚', hex: '#d95b43' },
  { name: '玫瑰', hex: '#c94c7a' },
  { name: '紫罗兰', hex: '#7c5cdb' },
  { name: '岩灰', hex: '#64748b' },
]

const VALID_HEX_REGEX = /^#[0-9a-fA-F]{6}$/

export const MONET_CSS_VAR_KEYS = [
  '--background',
  '--foreground',
  '--card',
  '--card-foreground',
  '--popover',
  '--popover-foreground',
  '--primary',
  '--primary-foreground',
  '--secondary',
  '--secondary-foreground',
  '--muted',
  '--muted-foreground',
  '--accent',
  '--accent-foreground',
  '--selected',
  '--selected-foreground',
  '--border',
  '--input',
  '--ring',
  '--sidebar',
  '--sidebar-foreground',
  '--sidebar-primary',
  '--sidebar-primary-foreground',
  '--sidebar-accent',
  '--sidebar-accent-foreground',
  '--sidebar-border',
  '--sidebar-ring',
  '--code',
  '--code-highlight',
  '--chart-1',
  '--chart-2',
  '--chart-3',
  '--chart-4',
  '--chart-5',
  '--success',
  '--success-foreground',
  '--warning',
  '--warning-foreground',
  '--info',
  '--info-foreground',
  '--destructive',
  '--destructive-foreground',
] as const

export function normalizeHexColor(value: string): string {
  const trimmed = value.trim()
  if (VALID_HEX_REGEX.test(trimmed)) {
    return trimmed.toLowerCase()
  }
  return DEFAULT_MONET_CONFIG.seedColor
}

export function isValidHexColor(value: string): boolean {
  return VALID_HEX_REGEX.test(value.trim())
}

export function sanitizeContrastLevel(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_MONET_CONFIG.contrastLevel
  }
  return Math.min(1, Math.max(0, value))
}

export function sanitizeMonetConfig(raw: unknown): MonetConfig {
  if (typeof raw !== 'object' || raw === null) {
    return { ...DEFAULT_MONET_CONFIG }
  }
  const obj = raw as Record<string, unknown>
  return {
    enabled:
      typeof obj.enabled === 'boolean'
        ? obj.enabled
        : DEFAULT_MONET_CONFIG.enabled,
    seedColor:
      typeof obj.seedColor === 'string'
        ? normalizeHexColor(obj.seedColor)
        : DEFAULT_MONET_CONFIG.seedColor,
    contrastLevel: sanitizeContrastLevel(obj.contrastLevel),
  }
}

export function applyMonetCssVars(vars: Record<string, string> | null): void {
  if (typeof document === 'undefined') return
  const style = document.documentElement.style
  if (!vars) {
    for (const key of MONET_CSS_VAR_KEYS) {
      style.removeProperty(key)
    }
    return
  }
  for (const [key, value] of Object.entries(vars)) {
    style.setProperty(key, value)
  }
}
