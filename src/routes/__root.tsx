import { QueryClientProvider } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext,
  useMatches,
  useRouterState,
} from '@tanstack/react-router'
import { Suspense, lazy, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import SearchIcon from '~icons/material-symbols/search-rounded'
import { ThemeToggleIcon } from '@/components/icons'
import { AppSidebar } from '@/components/layout/app-sidebar'
import { TopBar } from '@/components/layout/top-bar'
import type { TopBarParent } from '@/components/layout/top-bar'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { ToastProvider } from '@/components/ui/toast'
import {
  Tooltip,
  TooltipPopup,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { MotionProvider } from '@/integrations/motion/provider'
import { SyncController } from '@/features/sync/sync-controller'
import { ThemeProvider, useTheme } from '@/lib/theme'
import { THEME_INIT_SCRIPT } from '@/lib/theme-init'
import appCss from '@/styles.css?url'

const CommandPalette = lazy(() =>
  import('@/components/layout/command-palette').then((mod) => ({
    default: mod.CommandPalette,
  })),
)

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient
}>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      {
        name: 'viewport',
        content: 'width=device-width, initial-scale=1, viewport-fit=cover',
      },
      { title: 'Rere7mi · Nana7mi Live Records' },
      {
        name: 'description',
        content: '七海 Nana7mi 直播录播档案馆：浏览、搜索与回看每一场直播录播。',
      },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'icon', href: '/favicon.ico', sizes: '16x16 32x32 48x48' },
      { rel: 'icon', href: '/favicon-32x32.png', type: 'image/png', sizes: '32x32' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png', sizes: '180x180' },
      { rel: 'manifest', href: '/site.webmanifest' },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
})

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="relative bg-background text-foreground antialiased">
        <div className="isolate min-h-dvh">{children}</div>
        <Scripts />
      </body>
    </html>
  )
}

const PAGE_TITLES: Record<string, string> = {
  '/': '录播',
  '/overview': '概览',
  '/favorites': '收藏',
  '/history': '观看历史',
  '/settings': '设置',
}

interface TopBarMeta {
  title: string
  parent?: TopBarParent
}

function resolveTopBarMeta(
  pathname: string,
  matches: ReadonlyArray<{ loaderData?: unknown }>,
): TopBarMeta {
  if (pathname === '/watch' || pathname.startsWith('/watch/')) {
    const leafData = matches.at(-1)?.loaderData
    const record = (leafData as { record?: { title?: string } } | undefined)?.record
    return {
      title: record?.title ?? '观看录播',
      parent: { label: '录播', to: '/' },
    }
  }
  return { title: PAGE_TITLES[pathname] ?? 'Rere7mi' }
}

/** 搜索快捷键在 Mac 上显示为 ⌘K；首帧先按服务端结果渲染，避免 hydration 不一致。 */
function useCommandShortcut() {
  const [shortcut, setShortcut] = useState('Ctrl K')

  useEffect(() => {
    if (/Mac|iPhone|iPad|iPod/.test(navigator.platform)) setShortcut('⌘K')
  }, [])

  return shortcut
}

function AppShell() {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const matches = useMatches()
  const { resolvedTheme, setTheme } = useTheme()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [paletteMounted, setPaletteMounted] = useState(false)
  const shortcut = useCommandShortcut()
  const meta = resolveTopBarMeta(pathname, matches)
  const themeLabel =
    resolvedTheme === 'dark' ? '切换为浅色外观' : '切换为深色外观'

  const openPalette = () => {
    setPaletteMounted(true)
    setPaletteOpen(true)
  }

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteMounted(true)
        setPaletteOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  return (
    <TooltipProvider>
      <SidebarProvider>
        <AppSidebar />

        <SidebarInset className="min-w-0">
          <TopBar parent={meta.parent} title={meta.title}>
            <Button
              className="hidden h-8 w-48 justify-between gap-2 text-muted-foreground sm:inline-flex lg:w-56"
              onClick={openPalette}
              size="sm"
              type="button"
              variant="secondary"
            >
              <span className="flex min-w-0 items-center gap-2">
                <SearchIcon aria-hidden="true" className="mx-0 size-4 shrink-0" />
                <span className="truncate">搜索</span>
              </span>
              <Kbd>{shortcut}</Kbd>
            </Button>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    aria-label="打开命令面板"
                    className="sm:hidden"
                    onClick={openPalette}
                    size="icon-sm"
                    type="button"
                    variant="ghost"
                  />
                }
              >
                <SearchIcon aria-hidden="true" />
              </TooltipTrigger>
              <TooltipPopup>搜索</TooltipPopup>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    aria-label={themeLabel}
                    onClick={() =>
                      setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')
                    }
                    size="icon-sm"
                    type="button"
                    variant="ghost"
                  />
                }
              >
                <ThemeToggleIcon
                  className="size-5"
                  mode={resolvedTheme === 'dark' ? 'light' : 'dark'}
                />
              </TooltipTrigger>
              <TooltipPopup>{themeLabel}</TooltipPopup>
            </Tooltip>
          </TopBar>

          {/* 与顶栏同宽的内容容器 */}
          <div
            className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 pt-6 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] sm:px-6 lg:px-8"
            data-slot="app-main"
            tabIndex={-1}
          >
            <Outlet />
          </div>
        </SidebarInset>

        {paletteMounted && (
          <Suspense fallback={null}>
            <CommandPalette onOpenChange={setPaletteOpen} open={paletteOpen} />
          </Suspense>
        )}
      </SidebarProvider>
    </TooltipProvider>
  )
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext()

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <MotionProvider>
          <ToastProvider>
            <SyncController />
            <AppShell />
          </ToastProvider>
        </MotionProvider>
      </ThemeProvider>
    </QueryClientProvider>
  )
}
