import { Link, useRouterState } from '@tanstack/react-router'
import type { ComponentType } from 'react'
import {
  ArchiveIcon,
  FavoritesIcon,
  HistoryIcon,
  OverviewIcon,
  SettingsIcon,
} from '@/components/icons'
import { Logo } from '@/components/icons/logo'
import type { StatefulIconProps } from '@/components/icons/shared'
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar'

interface NavItem {
  label: string
  to: '/' | '/overview' | '/favorites' | '/history' | '/settings'
  icon: ComponentType<StatefulIconProps>
  isActive: (pathname: string) => boolean
}

const MAIN_ITEMS: NavItem[] = [
  {
    label: '录播',
    to: '/',
    icon: ArchiveIcon,
    isActive: (pathname) => pathname === '/' || pathname.startsWith('/watch'),
  },
  {
    label: '概览',
    to: '/overview',
    icon: OverviewIcon,
    isActive: (pathname) => pathname.startsWith('/overview'),
  },
  {
    label: '收藏',
    to: '/favorites',
    icon: FavoritesIcon,
    isActive: (pathname) => pathname.startsWith('/favorites'),
  },
  {
    label: '观看历史',
    to: '/history',
    icon: HistoryIcon,
    isActive: (pathname) => pathname.startsWith('/history'),
  },
]

export function AppSidebar() {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const { setOpenMobile } = useSidebar()

  const renderItems = (items: NavItem[]) =>
    items.map((item) => {
      const active = item.isActive(pathname)
      return (
        <SidebarMenuItem key={item.to}>
          <SidebarMenuButton
            isActive={active}
            render={<Link onClick={() => setOpenMobile(false)} to={item.to} />}
            tooltip={item.label}
          >
            <item.icon active={active} />
            <span>{item.label}</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      )
    })

  return (
    <Sidebar collapsible="icon" variant="inset">
      {/* 切换按钮固定在第一行最左侧，展开和收起时都不移动 */}
      <SidebarHeader className="h-16 shrink-0 flex-row items-center overflow-hidden pt-2">
        <SidebarTrigger className="max-md:hidden" />
        <Link
          className="flex min-w-0 items-center gap-2 rounded-lg px-1 font-heading font-semibold text-foreground text-sm outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring group-data-[collapsible=icon]:hidden"
          onClick={() => setOpenMobile(false)}
          to="/"
        >
          <Logo />
          <span className="truncate">Rere7mi</span>
        </Link>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>{renderItems(MAIN_ITEMS)}</SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup className="mt-auto">
          <SidebarGroupContent>
            <SidebarMenu>
              {renderItems([
                {
                  label: '设置',
                  to: '/settings',
                  icon: SettingsIcon,
                  isActive: (path) => path.startsWith('/settings'),
                },
              ])}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarRail />
    </Sidebar>
  )
}
