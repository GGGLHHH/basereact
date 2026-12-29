import { Button } from '@gedatou/cadenza-ui'
import type { ReactNode } from 'react'

import { Hint } from '@/components/hint'
import { PlayOnHover } from '@/components/icon-motion'
import { RowControl } from '@/components/table/row-control'
import { defined } from '@/lib/defined'

interface RowActionButtonProps {
  /** 图标(`size-4`);悬停时播放。 */
  icon: ReactNode
  /** 无障碍名称兼悬停提示。 */
  label: string
  onPress: () => void
  destructive?: boolean | undefined
  /** 这一行的请求还没回来:按钮转圈且点不动(不会连点出两次请求)。 */
  pending?: boolean | undefined
  /**
   * 这一行现在不能做这个操作的原因(如「还绑在分集上」):按钮置灰,原因作悬停提示和读屏说明。
   * 不传 = 可以点。
   */
  disabledReason?: string | undefined
}

/**
 * 表格行尾的图标按钮:点了不触发行点击 / 行激活(RowControl)。
 * 照成员表操作列的写法,收成一个组件给各个列表共用。
 */
export function RowActionButton({
  destructive = false,
  icon,
  label,
  disabledReason,
  onPress,
  pending,
}: RowActionButtonProps) {
  if (disabledReason !== undefined) {
    // 禁用的按钮收不到鼠标事件,悬停提示挂在外面一层上。
    return (
      <RowControl>
        <Hint text={disabledReason}>
          <span className='inline-flex'>
            <Button
              aria-description={disabledReason}
              aria-label={label}
              className={destructive ? 'text-destructive' : ''}
              disabled
              size='icon-sm'
              variant='ghost'
            >
              {icon}
            </Button>
          </span>
        </Hint>
      </RowControl>
    )
  }
  return (
    <RowControl>
      <PlayOnHover>
        <Hint text={label}>
          <Button
            aria-label={label}
            className={destructive ? 'text-destructive hover:text-destructive' : ''}
            {...defined({ pending })}
            onClick={() => onPress()}
            size='icon-sm'
            variant='ghost'
          >
            {icon}
          </Button>
        </Hint>
      </PlayOnHover>
    </RowControl>
  )
}
