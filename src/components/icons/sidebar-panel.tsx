import * as m from 'motion/react-m'
import { useId } from 'react'
import type { ReactElement, SVGProps } from 'react'
import { SPRING_FAST } from '@/lib/motion'
import { cn } from '@/lib/utils'

/** 图标状态动效的公共属性；首次渲染直接显示当前状态，不播放入场。 */
const ICON_MOTION = {
  initial: false,
  transition: SPRING_FAST,
} as const

export interface SidebarPanelIconProps extends SVGProps<SVGSVGElement> {
  open?: boolean
}

/** 侧边栏双色块图标：大外角配小内角与 2px 缝隙，随展开/收起弹性滑动。 */
export function SidebarPanelIcon({
  open = true,
  className,
  ...props
}: SidebarPanelIconProps): ReactElement {
  const clipId = useId()

  return (
    <svg
      aria-hidden="true"
      className={cn('shrink-0', className)}
      viewBox="0 0 24 24"
      {...props}
    >
      <defs>
        <clipPath id={clipId}>
          <rect height="17" rx="5.5" width="19" x="2.5" y="3.5" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <m.g
          {...ICON_MOTION}
          animate={{ x: open ? 0 : -3.1 }}
        >
          <rect
            fill="currentColor"
            fillOpacity="0.95"
            height="17"
            rx="1.8"
            width="10.8"
            x="-1"
            y="3.5"
          />
          <rect
            fill="currentColor"
            fillOpacity="0.3"
            height="17"
            rx="1.8"
            width="13.5"
            x="11.8"
            y="3.5"
          />
        </m.g>
      </g>
    </svg>
  )
}
