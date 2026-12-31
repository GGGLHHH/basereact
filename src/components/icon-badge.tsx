import { Badge } from '@gedatou/cadenza-ui'
import type { ComponentProps } from 'react'

import type { AnimatedIcon } from '@/components/icon-motion'
import { useHoverPlay } from '@/components/use-hover-play'
import { defined } from '@/lib/defined'
import { cn } from '@/lib/utils'

interface IconBadgeProps extends Omit<
  ComponentProps<typeof Badge>,
  'onPointerEnter' | 'onPointerLeave'
> {
  icon: AnimatedIcon
  iconClassName?: string
}

/** 前面带图标的徽章(角色、验证状态):悬停它时播放图标。 */
export function IconBadge({
  children,
  className,
  icon: Icon,
  iconClassName,
  ...badge
}: IconBadgeProps) {
  const { hover, playing } = useHoverPlay()
  return (
    <Badge {...badge} {...hover} className={cn('gap-1', className)}>
      <Icon {...defined({ animate: playing })} className={cn('size-3', iconClassName)} />
      {children}
    </Badge>
  )
}
