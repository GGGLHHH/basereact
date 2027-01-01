import { useId } from 'react'
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceDot,
  ReferenceLine,
  XAxis,
  YAxis,
} from 'recharts'

import type { ChartConfig } from '@/components/ui/chart'
import { ChartContainer, ChartTooltip } from '@/components/ui/chart'
import { cn } from '@/lib/utils'

import type { Curve, CurveRow, PlacedMarker } from './curve'
import { isolatedPoints } from './curve'
import { dayTime } from './format'

interface TrendPlotProps {
  curve: Curve
  rows: CurveRow[]
  markers: PlacedMarker[]
  tick: (iso: string) => string
  /** 现在 / 上一段的名字,悬停时用。 */
  names: { now: string; previous: string }
  markerName: (marker: PlacedMarker['markers'][number]) => string
  onPick?: ((at: string) => void) | undefined
}

/** 趋势图本身,由 trend-charts.tsx 按需加载。 */
export default function TrendPlot({
  curve,
  rows,
  markers,
  tick,
  names,
  markerName,
  onPick,
}: TrendPlotProps) {
  const gradientId = useId().replaceAll(':', '')
  const config = {
    value: { label: names.now, color: 'var(--auth-accent)' },
    previous: { label: names.previous, color: 'var(--muted-foreground)' },
  } satisfies ChartConfig
  const isolated = isolatedPoints(rows)
  const top = Math.max(0, ...rows.flatMap(row => [row.value ?? 0, row.previous ?? 0]))
  // 离参考线还远就不画它:为了画它把曲线压成一条直线,反而什么都看不出来。
  const limit =
    curve.limit !== undefined && (curve.max !== undefined || top > curve.limit.value * 0.5)
      ? curve.limit
      : undefined

  const axisTop = curve.max ?? (limit === undefined ? top : Math.max(top, limit.value * 1.1))
  // 数字多宽就留多宽:「10,000」在固定的宽度里会被切掉开头。
  const axisWidth = Math.max(36, curve.format(axisTop).length * 7 + 8)

  return (
    <ChartContainer config={config} className='aspect-auto! h-40 w-full'>
      <ComposedChart
        data={rows}
        margin={{ left: 0, right: 8, top: 8 }}
        className={cn(onPick !== undefined && 'cursor-pointer')}
        onClick={state => {
          const label = state?.activeLabel
          if (onPick !== undefined && typeof label === 'string') onPick(label)
        }}
      >
        <defs>
          <linearGradient id={gradientId} x1='0' y1='0' x2='0' y2='1'>
            <stop offset='0%' stopColor='var(--color-value)' stopOpacity={0.25} />
            <stop offset='100%' stopColor='var(--color-value)' stopOpacity={0.03} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey='at'
          tickLine={false}
          axisLine={false}
          tickMargin={6}
          minTickGap={48}
          tickFormatter={tick}
          className='font-mono text-[0.6rem]'
        />
        <YAxis
          width={axisWidth}
          tickLine={false}
          axisLine={false}
          allowDecimals={curve.isCount !== true}
          tickCount={3}
          domain={[
            0,
            curve.max ?? (limit === undefined ? 'auto' : Math.max(top, limit.value * 1.1)),
          ]}
          tickFormatter={(value: number) => curve.format(value)}
          className='font-mono text-[0.6rem]'
        />
        <ChartTooltip
          content={({ active, label }) => {
            const row = active ? rows.find(({ at }) => at === label) : undefined
            if (row === undefined) return null
            return (
              <PointDetails
                curve={curve}
                row={row}
                names={names}
                events={markers.find(({ at }) => at === row.at)?.markers.map(markerName) ?? []}
              />
            )
          }}
        />
        <Line
          dataKey='previous'
          type='monotone'
          stroke='var(--color-previous)'
          strokeOpacity={0.45}
          strokeWidth={1.5}
          dot={false}
          activeDot={false}
          isAnimationActive={false}
        />
        <Area
          dataKey='value'
          type='monotone'
          stroke='var(--color-value)'
          fill={`url(#${gradientId})`}
          strokeWidth={2}
          isAnimationActive={false}
        />
        {rows
          .filter(({ at }) => isolated.has(at))
          .map(({ at, value }) => (
            <ReferenceDot
              key={at}
              fill='var(--color-value)'
              r={2.5}
              stroke='none'
              x={at}
              y={value ?? 0}
            />
          ))}
        {limit === undefined ? null : (
          <ReferenceLine
            y={limit.value}
            stroke='var(--muted-foreground)'
            strokeDasharray='6 4'
            label={{
              value: limit.label,
              position: limit.value > axisTop * 0.85 ? 'insideTopLeft' : 'insideBottomLeft',
              className: 'text-[0.6rem]',
            }}
          />
        )}
        {markers.map(({ at }) => (
          <ReferenceLine key={at} x={at} stroke='var(--foreground)' strokeOpacity={0.6} />
        ))}
      </ComposedChart>
    </ChartContainer>
  )
}

function PointDetails({
  curve,
  row,
  names,
  events,
}: {
  curve: Curve
  row: CurveRow
  names: TrendPlotProps['names']
  events: string[]
}) {
  const show = (value: number | null) =>
    value === null ? '—' : `${curve.format(value)} ${curve.unit}`
  return (
    <div className='grid gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs shadow-xl'>
      <span className='text-muted-foreground'>{dayTime(row.at)}</span>
      {(
        [
          ['value', names.now, 'bg-auth-accent'],
          ['previous', names.previous, 'bg-muted-foreground/50'],
        ] as const
      ).map(([key, name, tone]) => (
        <span key={key} className='flex items-center gap-2'>
          <span aria-hidden className={cn('h-0.5 w-3 rounded-full', tone)} />
          <span className='font-mono font-medium tabular-nums'>{show(row[key])}</span>
          <span className='text-muted-foreground'>{name}</span>
        </span>
      ))}
      {events.map(event => (
        <span key={event} className='flex items-center gap-2'>
          <span aria-hidden className='mx-1 h-3 w-px bg-foreground' />
          {event}
        </span>
      ))}
    </div>
  )
}
