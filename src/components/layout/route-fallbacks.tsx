import { Link, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { Logo } from '@/components/icons/logo'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'

interface StageProps {
  title: string
  description?: string
  children?: ReactNode
}

/** 应用壳内的居中提示区：品牌图形、标题与说明、一个主操作。 */
function Stage({ title, description, children }: StageProps) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 py-24 text-center">
      <Logo className="size-10 rounded-xl" />
      <div className="flex max-w-sm flex-col gap-1.5 text-balance">
        <h2 className="font-semibold text-lg tracking-tight">{title}</h2>
        {description && (
          <p className="text-muted-foreground text-sm leading-relaxed">
            {description}
          </p>
        )}
      </div>
      {children}
    </div>
  )
}

function RetryButton() {
  const router = useRouter()
  const [retrying, setRetrying] = useState(false)

  const handleRetry = async () => {
    setRetrying(true)
    try {
      await router.invalidate()
    } finally {
      setRetrying(false)
    }
  }

  return (
    <Button loading={retrying} onClick={handleRetry} type="button">
      重试
    </Button>
  )
}

export function FullPagePending() {
  return (
    <div
      aria-busy="true"
      className="flex flex-1 items-center justify-center py-24 text-muted-foreground"
    >
      <Spinner className="size-9 text-primary" variant="expressive" />
    </div>
  )
}

export function FullPageNotFound() {
  return (
    <Stage description="链接可能已失效，或地址输入有误。" title="页面不存在">
      <Button render={<Link to="/" />}>返回首页</Button>
    </Stage>
  )
}

export function FullPageError() {
  return (
    <Stage description="服务可能暂时不可用，请稍后重试。" title="页面加载失败">
      <RetryButton />
    </Stage>
  )
}
