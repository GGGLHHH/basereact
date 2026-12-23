import { ChevronDownIcon } from '@gedatou/cadenza-icons'
import { Button } from '@gedatou/cadenza-ui'
import type { ComponentProps, ReactNode } from 'react'

import { HostHoverIcon } from '@/components/icon-motion'
import { cn } from '@/lib/utils'

type PickerTriggerProps = Omit<ComponentProps<typeof Button>, 'children'> & {
  /** 选中项后面淡色的补充(状态、时长……)。 */
  detail?: string | undefined
  /** 选中项的显示内容(通常是文字;也可以是和候选同款的一行);没选是 undefined,显示占位。 */
  label: ReactNode | undefined
  placeholder: string
}

/**
 * 选择器(InfiniteCombobox 等)的触发器:选中项或占位文字 + 下拉箭头。作为选择器的第一个 child 传进去,
 * 选择器把开合、焦点、`triggerId` 接到它身上(props 原样透传给 Button)。
 */
export function PickerTrigger({
  className,
  detail,
  label,
  placeholder,
  ...props
}: PickerTriggerProps) {
  return (
    <Button
      type='button'
      variant='outline'
      {...props}
      className={cn('justify-between gap-2', className)}
    >
      <span className={cn('min-w-0 truncate', label === undefined && 'text-muted-foreground')}>
        {label ?? placeholder}
      </span>
      <span className='flex shrink-0 items-center gap-2'>
        {detail === undefined ? null : (
          <span className='text-xs text-muted-foreground'>{detail}</span>
        )}
        <HostHoverIcon className='size-4 opacity-50' icon={ChevronDownIcon} />
      </span>
    </Button>
  )
}
