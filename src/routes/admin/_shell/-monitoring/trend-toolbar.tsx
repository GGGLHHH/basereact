import { ToggleGroup, ToggleGroupItem } from '@gedatou/cadenza-ui'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import type { HistoryRange } from '@/generated/api-types'

import { TREND_RANGES } from './ranges'

const VIEWS = ['plot', 'table'] as const
export type TrendView = (typeof VIEWS)[number]

/** 曲线上方的一行:看多久的、曲线还是表格、图例。`children` 放在时间范围后面。 */
export function TrendToolbar({
  range,
  onRangeChange,
  view,
  onViewChange,
  children,
}: {
  range: HistoryRange
  onRangeChange: (range: HistoryRange) => void
  view: TrendView
  onViewChange: (view: TrendView) => void
  children?: ReactNode
}) {
  const { t } = useTranslation('common')
  return (
    <div className='flex flex-wrap items-center gap-3'>
      <ToggleGroup
        aria-label={t('monitoring.charts.range')}
        value={[range]}
        onValueChange={value => {
          const next = TREND_RANGES.find(one => one === value[0])
          if (next !== undefined) onRangeChange(next)
        }}
        variant='outline'
        size='sm'
        spacing={0}
      >
        {TREND_RANGES.map(one => (
          <ToggleGroupItem key={one} value={one}>
            {t(`monitoring.range.${one}`)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {children}
      <ToggleGroup
        aria-label={t('monitoring.charts.view')}
        value={[view]}
        onValueChange={value => {
          const next = VIEWS.find(one => one === value[0])
          if (next !== undefined) onViewChange(next)
        }}
        variant='outline'
        size='sm'
        spacing={0}
      >
        {VIEWS.map(one => (
          <ToggleGroupItem key={one} value={one}>
            {t(`monitoring.charts.views.${one}`)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <div className='ms-auto flex flex-wrap items-center gap-4 text-xs text-muted-foreground'>
        <span className='flex items-center gap-1.5'>
          <span aria-hidden className='h-0.5 w-3.5 rounded-full bg-auth-accent' />
          {t('monitoring.charts.now')}
        </span>
        <span className='flex items-center gap-1.5'>
          <span aria-hidden className='h-0.5 w-3.5 rounded-full bg-muted-foreground/50' />
          {t(`monitoring.compared.${range}`)}
        </span>
        <span className='flex items-center gap-1.5'>
          <span aria-hidden className='h-3 w-px bg-foreground/60' />
          {t('monitoring.charts.markers')}
        </span>
      </div>
    </div>
  )
}
