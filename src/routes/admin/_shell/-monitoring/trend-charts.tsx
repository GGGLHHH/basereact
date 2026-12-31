import { DataTable, DataTableEmpty, ToggleGroup, ToggleGroupItem } from '@gedatou/cadenza-ui'
import type { ReactNode } from 'react'
import { useDeferredValue, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { lazyPart } from '@/components/lazy-part'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { HistoryRange, Marker } from '@/generated/api-types'

import type { Curve, CurveRow, Period } from './curve'
import { curveRows, lastWhere, placeMarkers } from './curve'
import { dayTime, hm } from './format'
import { TREND_RANGES } from './ranges'

const PLOT_SIZE = 'h-40 w-full'
const TrendPlot = lazyPart(() => import('./trend-plot'), { className: PLOT_SIZE })
const VIEWS = ['plot', 'table'] as const

interface TrendChartsProps {
  curves: Curve[]
  markers: Marker[]
  range: HistoryRange
  onRangeChange: (range: HistoryRange) => void
  /** 点了图上某个点:那一段时间是 [at, at + stepSecs)。 */
  onPick: (at: string, stepSecs: number) => void
  /** 覆盖的整段时间;还没取到时为空。 */
  period: Period | undefined
  isLoading: boolean
  /** 上方的提示(如「没配 ops 数据库,只有最近一段」)。 */
  notice?: ReactNode
}

/** 一组趋势图:每张一个指标、各用各的纵轴,带上一段时间的对比和发版 / 重启的标记。点一下跳到那段时间的日志。 */
export function TrendCharts({
  curves,
  markers,
  range,
  onRangeChange,
  onPick,
  period,
  isLoading,
  notice,
}: TrendChartsProps) {
  const { t } = useTranslation('common')
  const [view, setView] = useState<(typeof VIEWS)[number]>('plot')
  // 几张图画一遍,慢的机器上要零点几秒:页面其余的先露面(点了菜单马上有反应),紧接着在后台画它们。
  const drawsPlots = useDeferredValue(true, false)

  return (
    <section aria-label={t('monitoring.charts.title')} className='flex flex-col gap-3'>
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
        <ToggleGroup
          aria-label={t('monitoring.charts.view')}
          value={[view]}
          onValueChange={value => {
            const next = VIEWS.find(one => one === value[0])
            if (next !== undefined) setView(next)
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
      {notice != null ? <p className='text-xs text-muted-foreground'>{notice}</p> : null}
      <div className='grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-[repeat(auto-fit,minmax(22rem,1fr))]'>
        {curves.map(curve => (
          <TrendCard
            key={curve.key}
            curve={curve}
            isDrawn={drawsPlots}
            isLoading={isLoading}
            markers={markers}
            period={period}
            range={range}
            view={view}
            onPick={at => onPick(at, period?.stepSecs ?? 60)}
          />
        ))}
      </div>
    </section>
  )
}

function TrendCard({
  curve,
  markers,
  period,
  range,
  view,
  isDrawn,
  isLoading,
  onPick,
}: {
  curve: Curve
  markers: Marker[]
  period: Period | undefined
  range: HistoryRange
  view: (typeof VIEWS)[number]
  isDrawn: boolean
  isLoading: boolean
  onPick: (at: string) => void
}) {
  const { t } = useTranslation('common')
  const rows = useMemo(
    () => (period === undefined ? [] : curveRows(curve, period)),
    [curve, period],
  )
  const isEmpty = rows.every(row => row.value === null && row.previous === null)
  const placed = useMemo(() => placeMarkers(rows, markers), [rows, markers])
  const latest = lastWhere(curve.points, point => point.value !== null)?.value
  // 跨天的范围,横轴带日期。
  const tick = range === '1h' || range === '24h' ? hm : dayTime

  return (
    <Card className='gap-2 py-4'>
      <CardHeader className='flex items-baseline justify-between gap-3 px-4 pb-0'>
        <CardTitle className='text-sm font-medium'>{curve.title}</CardTitle>
        {latest == null ? null : (
          <span className='text-sm font-semibold tabular-nums'>
            {curve.format(latest)}{' '}
            <span className='text-xs font-normal text-muted-foreground'>{curve.unit}</span>
          </span>
        )}
      </CardHeader>
      <CardContent className='px-2 pt-0'>
        {isEmpty ? (
          <p className='grid h-40 place-items-center text-sm text-muted-foreground'>
            {isLoading ? t('monitoring.loading') : t('monitoring.charts.empty')}
          </p>
        ) : view === 'table' ? (
          <CurveTable curve={curve} rows={rows} range={range} />
        ) : isDrawn ? (
          <TrendPlot
            curve={curve}
            markerName={marker =>
              t(`monitoring.markers.${marker.kind}`, {
                label:
                  marker.kind === 'process_started'
                    ? t(`monitoring.roles.${processRole(marker.label)}`)
                    : marker.label,
              })
            }
            markers={placed}
            names={{
              now: t('monitoring.charts.now'),
              previous: t(`monitoring.compared.${range}`),
            }}
            rows={rows}
            tick={tick}
            onPick={onPick}
          />
        ) : (
          <div className={PLOT_SIZE} />
        )}
      </CardContent>
    </Card>
  )
}

function processRole(label: string): 'app' | 'idm' | 'combined' {
  return label === 'app' || label === 'idm' ? label : 'combined'
}

function CurveTable({
  curve,
  rows,
  range,
}: {
  curve: Curve
  rows: CurveRow[]
  range: HistoryRange
}) {
  const { t } = useTranslation('common')
  const columns = useMemo(() => {
    const show = (value: number | null) => (value === null ? '—' : curve.format(value))
    const number = 'text-right font-mono tabular-nums'
    return [
      {
        id: 'at',
        header: t('monitoring.charts.time'),
        rowHeader: true,
        cell: (row: CurveRow) => dayTime(row.at),
      },
      {
        id: 'value',
        header: t('monitoring.charts.now'),
        className: number,
        cell: (row: CurveRow) => show(row.value),
      },
      {
        id: 'previous',
        header: t(`monitoring.compared.${range}`),
        className: number,
        cell: (row: CurveRow) => show(row.previous),
      },
    ]
  }, [curve, range, t])
  const newestFirst = useMemo(() => [...rows].reverse(), [rows])
  return (
    <DataTable
      aria-label={curve.title}
      columns={columns}
      getRowId={row => row.at}
      items={newestFirst}
      maxHeight={160}
    >
      <DataTableEmpty>{t('monitoring.charts.empty')}</DataTableEmpty>
    </DataTable>
  )
}
