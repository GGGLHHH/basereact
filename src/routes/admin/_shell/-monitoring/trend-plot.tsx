import { useId } from 'react'
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts'

import type { ChartConfig } from '@/components/ui/chart'
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart'
import type { HistoryPoint } from '@/generated/api-types'
import { cn } from '@/lib/utils'

import { hms } from './format'

/** 一张小图画什么。 */
export interface Series {
  key: string
  title: string
  pick: (p: HistoryPoint) => number | null
  color: string
  format: (v: number) => string
}

/** 趋势小图本身,由 trend-charts.tsx 按需加载。 */
export default function TrendPlot({
  series,
  history,
  tick,
  onPick,
}: {
  series: Series
  history: HistoryPoint[]
  tick: (iso: string) => string
  onPick?: ((at: string) => void) | undefined
}) {
  const gradientId = useId().replaceAll(':', '')
  const data = history.map(p => ({ t: p.at, value: series.pick(p) }))
  const config = { value: { label: series.title, color: series.color } } satisfies ChartConfig

  return (
    <ChartContainer config={config} className='aspect-auto! h-36 w-full'>
      <AreaChart
        data={data}
        margin={{ left: 0, right: 8, top: 6 }}
        className={cn(onPick !== undefined && 'cursor-pointer')}
        onClick={state => {
          const label = state?.activeLabel
          if (onPick !== undefined && typeof label === 'string') onPick(label)
        }}
      >
        <defs>
          <linearGradient id={gradientId} x1='0' y1='0' x2='0' y2='1'>
            <stop offset='0%' stopColor='var(--color-value)' stopOpacity={0.35} />
            <stop offset='100%' stopColor='var(--color-value)' stopOpacity={0.03} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} strokeDasharray='2 4' />
        <XAxis
          dataKey='t'
          tickLine={false}
          axisLine={false}
          tickMargin={6}
          minTickGap={48}
          tickFormatter={tick}
          className='font-mono text-[0.6rem]'
        />
        <YAxis
          width={36}
          tickLine={false}
          axisLine={false}
          tickCount={3}
          allowDecimals={false}
          tickFormatter={(v: number) => series.format(v)}
          className='font-mono text-[0.6rem]'
        />
        <ChartTooltip
          content={
            <ChartTooltipContent
              labelFormatter={v => (typeof v === 'string' ? hms(v) : v)}
              formatter={value => (
                <span className='flex w-full justify-between gap-3'>
                  <span className='text-muted-foreground'>{series.title}</span>
                  <span className='font-mono'>
                    {typeof value === 'number' ? series.format(value) : '—'}
                  </span>
                </span>
              )}
              className='font-mono'
            />
          }
        />
        <Area
          dataKey='value'
          type='monotone'
          stroke='var(--color-value)'
          fill={`url(#${gradientId})`}
          strokeWidth={2}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartContainer>
  )
}
