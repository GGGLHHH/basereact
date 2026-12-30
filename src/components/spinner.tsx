import type { ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

const TURN_SECONDS = 1.2
/** 从 12 点开始顺时针的八段。 */
const SEGMENTS = [
  'M12 2v4',
  'm16.2 7.8 2.9-2.9',
  'M18 12h4',
  'm16.2 16.2 2.9 2.9',
  'M12 18v4',
  'm4.9 19.1 2.9-2.9',
  'M2 12h4',
  'm4.9 4.9 2.9 2.9',
]

/**
 * 加载圈,播报的名称跟着界面语言。旁边已经有文字的传 `aria-hidden`。
 *
 * 样子和转速照 cadenza 的 `Spinner`,但用 CSS 画:页面占位(`pendingComponent`)在每个页面的首屏里,
 * 库里那个会把整个动画库带进去;而且 CSS 的在脚本接管之前就在转。系统开了「减少动画」时不转。
 */
export function Spinner({ className, ...props }: ComponentProps<'svg'>) {
  const { t } = useTranslation('common')
  return (
    <svg
      aria-label={t('loading.loading')}
      // 大小和库里一样固定 1rem。用 block / inline 写,在样式表里排在 size-* 后面:调用方的 size-* 不起作用。
      className={cn('block-4 inline-4', className)}
      data-slot='spinner'
      fill='none'
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- svg 上没有等价的标签,套一层 <output> 会改变外面的布局
      role='status'
      stroke='currentColor'
      strokeLinecap='round'
      strokeLinejoin='round'
      strokeWidth={2}
      viewBox='0 0 24 24'
      xmlns='http://www.w3.org/2000/svg'
      {...props}
    >
      {SEGMENTS.map((d, index) => (
        <path
          key={d}
          className='animate-spinner-segment motion-reduce:animate-none'
          d={d}
          style={{
            // 负的延迟:一出来就各在各的位置上,不用先等一圈。
            animationDelay: `${(-(SEGMENTS.length - 1 - index) * TURN_SECONDS) / SEGMENTS.length}s`,
          }}
        />
      ))}
    </svg>
  )
}
