import type { TooltipTriggerProps } from '@gedatou/cadenza-ui'
import { Tooltip, TooltipPopup, TooltipTrigger } from '@gedatou/cadenza-ui'
import type { ReactElement, ReactNode } from 'react'

interface HintProps extends Omit<TooltipTriggerProps, 'children' | 'render'> {
  /** 提示挂在这个元素上;它要收得下事件和 ref(原生标签、cadenza 的组件都行)。 */
  children: ReactElement
  /** 不传 = 不用提示。 */
  text: ReactNode
}

/**
 * 悬停、键盘聚焦时的提示。一律用它,不用原生的 `title`:那个样式不归我们管、出得慢,键盘和触屏也看不到。
 *
 * 只是补充说明:光有图标的按钮照样要写 `aria-label`。置灰的按钮收不到鼠标事件,外面包一层 `<span>` 再挂。
 */
export function Hint({ children, text, ...trigger }: HintProps) {
  return (
    <Tooltip disabled={text === undefined || text === null || text === ''}>
      <TooltipTrigger {...trigger} render={children} />
      <TooltipPopup className='wrap-anywhere'>{text}</TooltipPopup>
    </Tooltip>
  )
}
