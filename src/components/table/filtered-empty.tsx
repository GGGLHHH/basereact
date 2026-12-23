import { Button } from '@gedatou/cadenza-ui'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * 空表里的话,放在 `DataTableEmpty` 里:有筛选条件时是「没有符合条件的」加一个清除,
 * 没有条件时是 children(「还没有……」)。
 */
export function FilteredEmpty({
  children,
  filtered,
  onClear,
}: {
  children: ReactNode
  filtered: boolean
  onClear: () => void
}) {
  const { t } = useTranslation('common')
  return filtered ? (
    <span className='flex flex-col items-center gap-3'>
      {t('filters.noMatch')}
      <Button size='sm' variant='outline' onClick={onClear}>
        {t('filters.clear')}
      </Button>
    </span>
  ) : (
    children
  )
}
