import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import {
  DEFAULT_MONET_CONFIG,
  applyMonetCssVars,
  sanitizeMonetConfig,
} from '@/lib/monet-config'
import type { MonetConfig } from '@/lib/monet-config'
import {
  THEME_SYNC_EVENT,
  notifyAppearanceChanged,
  readStoredMonet,
  readStoredTheme,
} from '@/lib/storage'
import {
  DEFAULT_DARK_BG,
  DEFAULT_LIGHT_BG,
  MONET_CONFIG_STORAGE_KEY,
  MONET_VARS_CACHE_KEY,
  THEME_STORAGE_KEY,
} from '@/lib/theme-init'

export type ThemeMode = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

export {
  MONET_CONFIG_STORAGE_KEY,
  MONET_VARS_CACHE_KEY,
  THEME_STORAGE_KEY,
} from '@/lib/theme-init'

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect

function applyThemeColor(color: string): void {
  if (typeof document === 'undefined') return
  let meta = document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (!meta) {
    meta = document.createElement('meta')
    meta.name = 'theme-color'
    document.head.appendChild(meta)
  }
  if (meta.content !== color) meta.content = color
}

interface ThemeContextValue {
  theme: ThemeMode
  resolvedTheme: ResolvedTheme
  setTheme: (mode: ThemeMode) => void
  monet: MonetConfig
  setMonet: (patch: Partial<MonetConfig>) => void
  resetMonet: () => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

interface CachedMonetVars {
  light: Record<string, string>
  dark: Record<string, string>
}

function readCachedMonetVars(): CachedMonetVars | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(MONET_VARS_CACHE_KEY)
    if (!raw || raw === 'disabled') return null
    const parsed = JSON.parse(raw) as Partial<CachedMonetVars>
    if (parsed && parsed.light && parsed.dark) {
      return { light: parsed.light, dark: parsed.dark }
    }
  } catch {
    // ignore storage/parse errors
  }
  return null
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined') return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function applyThemeClass(resolved: ResolvedTheme): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (resolved === 'dark') {
    root.classList.add('dark')
  } else {
    root.classList.remove('dark')
  }
}

function applyCachedVarsOrFallback(
  config: MonetConfig,
  resolved: ResolvedTheme,
  cachedVars: CachedMonetVars | null,
): boolean {
  const fallbackBg = resolved === 'dark' ? DEFAULT_DARK_BG : DEFAULT_LIGHT_BG
  if (!config.enabled) {
    applyMonetCssVars(null)
    applyThemeColor(fallbackBg)
    try {
      window.localStorage.setItem(MONET_CONFIG_STORAGE_KEY, JSON.stringify(config))
      window.localStorage.setItem(MONET_VARS_CACHE_KEY, 'disabled')
    } catch {
      // ignore storage access errors
    }
    return true
  }
  if (cachedVars) {
    const activeVars = resolved === 'dark' ? cachedVars.dark : cachedVars.light
    applyMonetCssVars(activeVars)
    applyThemeColor(activeVars['--background'] || fallbackBg)
    return true
  }
  return false
}

async function generateAndPersistMonetVars(
  config: MonetConfig,
  resolved: ResolvedTheme,
  isStale: () => boolean,
): Promise<void> {
  const { generateMonetCssVars } = await import('@/lib/monet')
  if (isStale()) return
  const fallbackBg = resolved === 'dark' ? DEFAULT_DARK_BG : DEFAULT_LIGHT_BG
  const lightVars = generateMonetCssVars(config, false)
  const darkVars = generateMonetCssVars(config, true)
  const activeVars = resolved === 'dark' ? darkVars : lightVars
  applyMonetCssVars(activeVars)
  applyThemeColor(activeVars['--background'] || fallbackBg)
  try {
    window.localStorage.setItem(MONET_CONFIG_STORAGE_KEY, JSON.stringify(config))
    window.localStorage.setItem(
      MONET_VARS_CACHE_KEY,
      JSON.stringify({ light: lightVars, dark: darkVars }),
    )
  } catch {
    // ignore storage access errors
  }
}

function persistMonetConfig(next: MonetConfig, prev: MonetConfig): void {
  const changed =
    next.enabled !== prev.enabled ||
    next.seedColor !== prev.seedColor ||
    next.contrastLevel !== prev.contrastLevel
  try {
    window.localStorage.setItem(MONET_CONFIG_STORAGE_KEY, JSON.stringify(next))
    if (changed) {
      if (next.enabled) {
        window.localStorage.removeItem(MONET_VARS_CACHE_KEY)
      } else {
        window.localStorage.setItem(MONET_VARS_CACHE_KEY, 'disabled')
      }
    }
  } catch {
    // ignore storage access errors
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>('system')
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>('light')
  const [monet, setMonetState] = useState<MonetConfig>(DEFAULT_MONET_CONFIG)
  const [hydrated, setHydrated] = useState(false)
  const monetRef = useRef<MonetConfig>(DEFAULT_MONET_CONFIG)

  useIsomorphicLayoutEffect(() => {
    const storedTheme = readStoredTheme()
    const storedMonet = readStoredMonet()
    const initialSystem = getSystemTheme()
    const initialResolved: ResolvedTheme =
      storedTheme === 'system' ? initialSystem : storedTheme

    monetRef.current = storedMonet
    setThemeState(storedTheme)
    setSystemTheme(initialSystem)
    setMonetState(storedMonet)
    applyThemeClass(initialResolved)
    applyCachedVarsOrFallback(storedMonet, initialResolved, readCachedMonetVars())
    setHydrated(true)

    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const handleChange = (event: MediaQueryListEvent) => {
      const nextSystem: ResolvedTheme = event.matches ? 'dark' : 'light'
      setSystemTheme(nextSystem)
    }
    const handleThemeSync = () => {
      const nextTheme = readStoredTheme()
      const nextMonet = readStoredMonet()
      const nextSystem = getSystemTheme()
      const nextResolved: ResolvedTheme =
        nextTheme === 'system' ? nextSystem : nextTheme
      monetRef.current = nextMonet
      setThemeState(nextTheme)
      setSystemTheme(nextSystem)
      setMonetState(nextMonet)
      applyThemeClass(nextResolved)
      applyCachedVarsOrFallback(nextMonet, nextResolved, readCachedMonetVars())
    }
    media.addEventListener('change', handleChange)
    window.addEventListener(THEME_SYNC_EVENT, handleThemeSync)
    return () => {
      media.removeEventListener('change', handleChange)
      window.removeEventListener(THEME_SYNC_EVENT, handleThemeSync)
    }
  }, [])

  const resolvedTheme: ResolvedTheme = theme === 'system' ? systemTheme : theme

  useEffect(() => {
    if (!hydrated) return
    let cancelled = false
    applyThemeClass(resolvedTheme)

    if (!monet.enabled) {
      applyCachedVarsOrFallback(monet, resolvedTheme, null)
      return
    }

    const storedConfig = readStoredMonet()
    const cachedVars = readCachedMonetVars()
    const configMatchesCache =
      cachedVars !== null &&
      storedConfig.enabled === monet.enabled &&
      storedConfig.seedColor === monet.seedColor &&
      storedConfig.contrastLevel === monet.contrastLevel

    if (configMatchesCache) {
      applyCachedVarsOrFallback(monet, resolvedTheme, cachedVars)
      return
    }

    void generateAndPersistMonetVars(monet, resolvedTheme, () => cancelled)
    return () => {
      cancelled = true
    }
  }, [hydrated, theme, resolvedTheme, monet])

  const setTheme = useCallback((mode: ThemeMode) => {
    setThemeState(mode)
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, mode)
    } catch {
      // ignore storage access errors
    }
    notifyAppearanceChanged()
  }, [])

  const setMonet = useCallback((patch: Partial<MonetConfig>) => {
    const prev = monetRef.current
    const next = sanitizeMonetConfig({ ...prev, ...patch })
    monetRef.current = next
    persistMonetConfig(next, prev)
    setMonetState(next)
    notifyAppearanceChanged()
  }, [])

  const resetMonet = useCallback(() => {
    const prev = monetRef.current
    const next = { ...DEFAULT_MONET_CONFIG }
    monetRef.current = next
    persistMonetConfig(next, prev)
    setMonetState(next)
    notifyAppearanceChanged()
  }, [])

  const value = useMemo<ThemeContextValue>(
    () => ({ theme, resolvedTheme, setTheme, monet, setMonet, resetMonet }),
    [theme, resolvedTheme, setTheme, monet, setMonet, resetMonet],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext)
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider.')
  }
  return context
}
