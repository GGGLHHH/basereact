import type { DataTableColumn } from '@gedatou/cadenza-ui'
import { Button, DataTable, DataTableEmpty } from '@gedatou/cadenza-ui'
import type { TFunction } from 'i18next'
import type { ReactNode } from 'react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { Card } from '@/components/ui/card'
import type {
  Assessment,
  HistoryRange,
  InstanceReport,
  PartStatus,
  ResourceUse,
} from '@/generated/api-types'
import { cn } from '@/lib/utils'

import type { CurvePoint } from './curve'
import { lastWhere } from './curve'
import type { SystemCurves } from './curves'
import { num, pct } from './format'
import { HEALTH_OF } from './health'
import { issueText } from './issue-text'
import { SectionTitle } from './section-title'
import type { Health } from './status'
import { StatusMark } from './status'
import type { MonitoringTab } from './tabs'
import { TAB_OF } from './tabs'

const VERDICT_TONE: Record<Health, string> = {
  ok: 'bg-auth-success/10',
  warn: 'bg-auth-warn/15',
  down: 'bg-auth-fail/10',
}

/** 结论:正不正常,有哪几件事要处理、去哪看。 */
export function Verdict({
  assessment,
  onOpen,
}: {
  assessment: Assessment
  onOpen: (tab: MonitoringTab) => void
}) {
  const { t } = useTranslation('common')
  const health = HEALTH_OF[assessment.status]
  return (
    <section aria-label={t('monitoring.verdict.title')}>
      <Card className='gap-0 overflow-hidden p-0'>
        <div className={cn('flex flex-wrap items-center gap-3 px-4 py-3.5', VERDICT_TONE[health])}>
          <StatusMark health={health} label={t(`monitoring.status.${assessment.status}`)} />
          <span className='text-base font-semibold'>
            {t(`monitoring.verdict.${assessment.status}`, { count: assessment.issues.length })}
          </span>
        </div>
        {assessment.issues.map(issue => {
          const { title, detail } = issueText(t, issue)
          return (
            <div
              key={`${issue.code} ${issue.subject ?? ''}`}
              className='flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-4 py-3'
            >
              <StatusMark
                className='w-20 shrink-0'
                health={HEALTH_OF[issue.status]}
                label={t(`monitoring.status.${issue.status}`)}
              />
              <div className='min-w-0 flex-1 basis-64'>
                <p className='text-sm font-medium'>{title}</p>
                {detail === null ? null : (
                  <p className='text-sm wrap-anywhere text-muted-foreground'>{detail}</p>
                )}
              </div>
              <Button size='sm' variant='outline' onClick={() => onOpen(TAB_OF[issue.part])}>
                {t('monitoring.verdict.open', { tab: t(`monitoring.tabs.${TAB_OF[issue.part]}`) })}
              </Button>
            </div>
          )
        })}
      </Card>
    </section>
  )
}

function Tile({
  label,
  value,
  unit,
  health = 'ok',
  notes,
}: {
  label: string
  value: string
  unit?: string
  health?: Health
  notes: (string | null)[]
}) {
  const { t } = useTranslation('common')
  return (
    <Card className='gap-1 p-4'>
      <div className='flex flex-wrap items-center gap-2 text-sm text-muted-foreground'>
        {label}
        {health === 'ok' ? null : (
          <StatusMark
            health={health}
            label={t(`monitoring.status.${health === 'warn' ? 'warning' : 'critical'}`)}
          />
        )}
      </div>
      <div className='text-2xl font-semibold'>
        {value}{' '}
        {unit === undefined ? null : (
          <span className='text-sm font-normal text-muted-foreground'>{unit}</span>
        )}
      </div>
      {notes.map(note =>
        note === null ? null : (
          <p key={note} className='text-xs text-muted-foreground'>
            {note}
          </p>
        ),
      )}
    </Card>
  )
}

function lastValue(points: CurvePoint[]): number | null {
  return lastWhere(points, point => point.value !== null)?.value ?? null
}

/** 第一屏的四个数。现在的数取自最近几分钟(后端下结论用的也是它),对比取自曲线的上一段。 */
export function KeyFigures({
  assessment,
  instances,
  curves,
  range,
}: {
  assessment: Assessment
  instances: InstanceReport[]
  curves: SystemCurves
  range: HistoryRange
}) {
  const { t } = useTranslation('common')
  const recent = instances.filter(one => one.reachable).map(one => one.recent)
  const requests = recent.reduce((sum, one) => sum + (one?.traffic.requests ?? 0), 0)
  const errors = recent.reduce((sum, one) => sum + (one?.traffic.errors_5xx ?? 0), 0)
  const minutes = Math.max(1, ...recent.map(one => (one?.window_secs ?? 0) / 60))
  const p95 = Math.max(0, ...recent.map(one => one?.traffic.p95_ms ?? 0))
  const healthOf = (code: 'error_rate_high' | 'response_slow') => {
    const issue = assessment.issues.find(one => one.code === code)
    return issue === undefined ? 'ok' : HEALTH_OF[issue.status]
  }
  const compared = (points: CurvePoint[], format: (value: number) => string) => {
    const before = lastValue(points)
    return before === null ? null : `${t(`monitoring.compared.${range}`)} ${format(before)}`
  }
  const [tightest, next] = assessment.tightest
  const tooFew = assessment.too_few_requests

  return (
    <div className='grid grid-cols-2 gap-4 xl:grid-cols-4'>
      <Tile
        label={t('monitoring.kpi.requests')}
        notes={[
          t('monitoring.kpi.requestsNote'),
          compared(curves.requests.previous, value => num(Math.round(value))),
        ]}
        unit={t('monitoring.units.perMinute')}
        value={num(Math.round(requests / minutes))}
      />
      <Tile
        health={healthOf('error_rate_high')}
        label={t('monitoring.kpi.errorRate')}
        notes={[
          t(tooFew && errors > 0 ? 'monitoring.kpi.tooFew' : 'monitoring.kpi.errorRateNote'),
          compared(curves.errors.previous, value => `${value.toFixed(1)}%`),
        ]}
        value={pct(requests > 0 ? errors / requests : 0)}
      />
      <Tile
        health={healthOf('response_slow')}
        label={t('monitoring.kpi.p95')}
        notes={[
          t(tooFew ? 'monitoring.kpi.tooFew' : 'monitoring.kpi.p95Note'),
          compared(curves.latency.previous, value => `${num(Math.round(value))} ms`),
        ]}
        unit='ms'
        value={requests > 0 ? num(Math.round(p95)) : '—'}
      />
      <Tile
        health={tightest !== undefined && tightest.ratio >= tightest.limit ? 'warn' : 'ok'}
        label={t('monitoring.kpi.tightest')}
        notes={[
          tightest === undefined
            ? null
            : t('monitoring.kpi.tightestNote', { value: pct(tightest.limit, 0) }),
          next === undefined
            ? null
            : t('monitoring.kpi.next', { value: `${resourceName(t, next)} ${pct(next.ratio, 0)}` }),
        ]}
        value={
          tightest === undefined ? '—' : `${resourceName(t, tightest)} ${pct(tightest.ratio, 0)}`
        }
      />
    </div>
  )
}

function resourceName(t: TFunction, resource: ResourceUse): string {
  return t(`monitoring.resources.${resource.kind}`, { subject: resource.subject ?? '' })
}

/** 各部分的状态,点一行去它的详情。 */
export function PartsTable({
  parts,
  readings,
  onOpen,
}: {
  parts: PartStatus[]
  /** 各部分现在的数,由页面按手上的数据给;没有就不写。 */
  readings: Partial<Record<PartStatus['part'], ReactNode>>
  onOpen: (tab: MonitoringTab) => void
}) {
  const { t } = useTranslation('common')
  const columns = useMemo(
    (): DataTableColumn<PartStatus>[] => [
      {
        id: 'part',
        header: t('monitoring.parts.part'),
        rowHeader: true,
        cell: row => t(`monitoring.parts.names.${row.part}`),
      },
      {
        id: 'status',
        header: t('monitoring.parts.status'),
        width: 120,
        cell: row => (
          <StatusMark health={HEALTH_OF[row.status]} label={t(`monitoring.status.${row.status}`)} />
        ),
      },
      {
        id: 'reading',
        header: t('monitoring.parts.now'),
        cell: row => <span className='text-sm'>{readings[row.part] ?? '—'}</span>,
      },
      {
        id: 'open',
        header: '',
        width: 100,
        className: 'text-right',
        cell: row => (
          <Button size='sm' variant='link' onClick={() => onOpen(TAB_OF[row.part])}>
            {t('monitoring.parts.open')}
          </Button>
        ),
      },
    ],
    [onOpen, readings, t],
  )
  return (
    <section className='flex min-w-0 flex-col gap-3'>
      <SectionTitle title={t('monitoring.parts.title')} />
      <DataTable
        aria-label={t('monitoring.parts.title')}
        columns={columns}
        getRowId={row => row.part}
        items={parts}
      >
        <DataTableEmpty>{t('monitoring.loading')}</DataTableEmpty>
      </DataTable>
    </section>
  )
}
