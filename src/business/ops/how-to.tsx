import { Button, Popover, PopoverPopup, PopoverTrigger } from '@gedatou/cadenza-ui'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

/** 标签右边的「如何获取」:第一次填才用得到的步骤,点开才看。 */
export function HowTo({ children }: { children: ReactNode }) {
  const { t } = useTranslation('common')
  return (
    <Popover>
      <PopoverTrigger
        render={<Button className='h-auto p-0 text-xs' size='sm' type='button' variant='link' />}
      >
        {t('ops.howTo')}
      </PopoverTrigger>
      <PopoverPopup align='end' className='max-w-80 text-sm'>
        {children}
      </PopoverPopup>
    </Popover>
  )
}
