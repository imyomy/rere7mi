import * as m from 'motion/react-m'
import { useId } from 'react'
import type { ReactElement } from 'react'
import { cn } from '@/lib/utils'
import { ICON_MOTION, type StatefulIconProps } from './shared'

const REEL_HOLE_ANGLES = [0, 72, 144, 216, 288] as const

/** 录播图标：半透明底盘配带五个齿孔的实心胶片盘，激活态转 36°。 */
export function ArchiveIcon({
  active = false,
  className,
  ...props
}: StatefulIconProps): ReactElement {
  const maskId = useId()

  return (
    <svg
      aria-hidden="true"
      className={cn('shrink-0', className)}
      viewBox="0 0 24 24"
      {...props}
    >
      <defs>
        <mask id={maskId}>
          <rect fill="white" height="24" width="24" />
          <circle cx="12" cy="12" fill="black" r="1.9" />
          {REEL_HOLE_ANGLES.map((angle) => (
            <circle
              cx="12"
              cy="7.4"
              fill="black"
              key={angle}
              r="1.55"
              transform={`rotate(${angle} 12 12)`}
            />
          ))}
        </mask>
      </defs>
      <circle
        cx="12"
        cy="12"
        fill="currentColor"
        fillOpacity={active ? 0.42 : 0.3}
        r="9"
      />
      <m.g
        {...ICON_MOTION}
        // 齿孔每 72° 重合一次，转 36° 才能看出区别
        animate={{ rotate: active ? 36 : 0 }}
        style={{ transformOrigin: '12px 12px' }}
      >
        <circle
          cx="12"
          cy="12"
          fill="currentColor"
          fillOpacity="0.95"
          mask={`url(#${maskId})`}
          r="9"
        />
      </m.g>
    </svg>
  )
}

/** 概览图标：四格方块中的实心格，激活态沿对角线滑到右下并与半透明格交换。 */
export function OverviewIcon({
  active = false,
  className,
  ...props
}: StatefulIconProps): ReactElement {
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
          <rect height="19" rx="5.5" width="19" x="2.5" y="2.5" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <m.rect
          {...ICON_MOTION}
          animate={{ x: active ? 10.25 : 0, y: active ? 10.25 : 0 }}
          fill="currentColor"
          fillOpacity="0.95"
          height="8.75"
          rx="2.6"
          width="8.75"
          x="2.5"
          y="2.5"
        />
        <m.rect
          {...ICON_MOTION}
          animate={{ x: active ? -10.25 : 0, y: active ? -10.25 : 0 }}
          fill="currentColor"
          fillOpacity="0.3"
          height="8.75"
          rx="2.6"
          width="8.75"
          x="12.75"
          y="12.75"
        />
        <rect
          fill="currentColor"
          fillOpacity="0.3"
          height="8.75"
          rx="2.6"
          width="8.75"
          x="12.75"
          y="2.5"
        />
        <rect
          fill="currentColor"
          fillOpacity="0.3"
          height="8.75"
          rx="2.6"
          width="8.75"
          x="2.5"
          y="12.75"
        />
      </g>
    </svg>
  )
}

/** 收藏图标：半透明书页配实心书签，激活态书签向下滑入页面。 */
export function FavoritesIcon({
  active = false,
  className,
  ...props
}: StatefulIconProps): ReactElement {
  return (
    <svg
      aria-hidden="true"
      className={cn('shrink-0', className)}
      viewBox="0 0 24 24"
      {...props}
    >
      <rect
        fill="currentColor"
        fillOpacity="0.3"
        height="19"
        rx="4"
        width="15"
        x="4.5"
        y="2.5"
      />
      <m.path
        {...ICON_MOTION}
        animate={{ y: active ? 1.5 : 0 }}
        d="M9.5 4.5C9.5 3.95 9.95 3.5 10.5 3.5H13.5C14.05 3.5 14.5 3.95 14.5 4.5V15.5L12 13.3L9.5 15.5V4.5Z"
        fill="currentColor"
        fillOpacity="0.95"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="1.4"
      />
    </svg>
  )
}

/** 观看历史图标：半透明表盘底圆配实心指针，激活态分针逆时针回溯 45°。 */
export function HistoryIcon({
  active = false,
  className,
  ...props
}: StatefulIconProps): ReactElement {
  return (
    <svg
      aria-hidden="true"
      className={cn('shrink-0', className)}
      viewBox="0 0 24 24"
      {...props}
    >
      <circle
        cx="12"
        cy="12"
        fill="currentColor"
        fillOpacity="0.3"
        r="9"
      />
      <m.g
        {...ICON_MOTION}
        animate={{ rotate: active ? -45 : 0 }}
        style={{ transformOrigin: '12px 12px' }}
      >
        <line
          stroke="currentColor"
          strokeLinecap="round"
          strokeOpacity="0.95"
          strokeWidth="2.1"
          x1="12"
          x2="12"
          y1="12"
          y2="7.2"
        />
      </m.g>
      <line
        stroke="currentColor"
        strokeLinecap="round"
        strokeOpacity="0.95"
        strokeWidth="2.1"
        x1="12"
        x2="15.4"
        y1="12"
        y2="14"
      />
      <circle cx="12" cy="12" fill="currentColor" fillOpacity="0.95" r="1.3" />
    </svg>
  )
}

/** 设置图标：柔和圆角八瓣外盘配实心内核，激活态转 22.5° 并加深外盘。 */
export function SettingsIcon({
  active = false,
  className,
  ...props
}: StatefulIconProps): ReactElement {
  const maskId = useId()

  return (
    <svg
      aria-hidden="true"
      className={cn('shrink-0', className)}
      viewBox="0 0 24 24"
      {...props}
    >
      <defs>
        <mask id={maskId}>
          <rect fill="white" height="24" width="24" />
          <circle cx="12" cy="12" fill="black" r="5.3" />
        </mask>
      </defs>
      <g mask={`url(#${maskId})`}>
        <m.g
          {...ICON_MOTION}
          // 外盘每 45° 重合一次，转 22.5° 才能看出区别
          animate={{ opacity: active ? 0.55 : 0.34, rotate: active ? 22.5 : 0 }}
        >
          <rect
            fill="currentColor"
            height="15"
            rx="4.2"
            width="15"
            x="4.5"
            y="4.5"
          />
          <rect
            fill="currentColor"
            height="15"
            rx="4.2"
            transform="rotate(45 12 12)"
            width="15"
            x="4.5"
            y="4.5"
          />
        </m.g>
      </g>
      <circle cx="12" cy="12" fill="currentColor" fillOpacity="0.95" r="3.4" />
    </svg>
  )
}
