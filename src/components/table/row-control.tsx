import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

import { stopRowActivation } from './stop-row-activation'

/**
 * 行里能点的东西(开关、按钮)外面包一层:点它、按键都不算点了这一行。
 * 光在按钮的 onClick 里拦不够:置灰、转圈的按钮自己不响应,点击会穿过它落到行上。所以要有自己的一块地方接住。
 */
export function RowControl({
  children,
  className,
  title,
}: {
  children: ReactNode
  className?: string
  title?: string | undefined
}) {
  return (
    <span
      className={cn('inline-flex', className)}
      role='presentation'
      title={title}
      onClick={event => event.stopPropagation()}
      onKeyDown={stopRowActivation}
    >
      {children}
    </span>
  )
}
