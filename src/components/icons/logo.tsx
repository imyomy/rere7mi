import { cn } from '@/lib/utils'

/** 品牌图形：基于七海头像精修的圆角图标。 */
export function Logo({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex size-7 shrink-0 overflow-hidden rounded-[10px]',
        className,
      )}
    >
      <img
        alt=""
        className="size-full object-cover"
        decoding="async"
        src="/icon-192.png"
      />
    </span>
  )
}
