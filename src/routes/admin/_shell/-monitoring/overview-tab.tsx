import { ChevronDownIcon, ChevronRightIcon } from '@gedatou/cadenza-icons'
import type { DataTableColumn } from '@gedatou/cadenza-ui'
import {
  Button,
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
  DataTable,
  DataTableEmpty,
  ScrollArea,
} from '@gedatou/cadenza-ui'
import type { TFunction } from 'i18next'
import type { ReactNode } from 'react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Card } from '@/components/ui/card'
import type {
  Assessment,
  HistoryRange,
  InstanceReport,
  Issue,
  IssueCode,
  OnlineUsers,
  PartStatus,
  ResourceUse,
} from '@/generated/api-types'
import { cn } from '@/lib/utils'

import type { CurvePoint } from './curve'
import { lastWhere } from './curve'
import type { OnlineCurves, SystemCurves } from './curves'
import { num, pct } from './format'
import { HEALTH_OF } from './health'
import { issueText } from './issue-text'
import type { ReadIssues } from './read-issues'
import { issueKey } from './read-issues'
import { SectionTitle } from './section-title'
import type { Side } from './side'
import { liveTraffic } from './side'
import type { Health } from './status'
import { StatusMark } from './status'
import type { MonitoringTab } from './tabs'
import { TAB_OF } from './tabs'

const VERDICT_TONE: Record<Health, string> = {
  ok: 'bg-auth-success/10',
  warn: 'bg-auth-warn/15',
  down: 'bg-auth-fail/10',
}

/** 去哪看这件事。任务为什么出错只有日志里有。 */
function tabOfIssue({ code, part }: Issue): MonitoringTab {
  return code === 'task_restarted' || code === 'task_stopped' ? 'logs' : TAB_OF[part]
}

/** 展开的已读列表最多这么高,再多就在里面滚。 */
const READ_MAX_HEIGHT = 'max-h-72'

function IssueRow({
  issue,
  read,
  onOpen,
  onRead,
}: {
  issue: Issue
  read: boolean
  onOpen: (tab: MonitoringTab, side?: Side) => void
  onRead: (issue: Issue, read: boolean) => void
}) {
  const { t } = useTranslation('common')
  const { title, detail } = issueText(t, issue)
  const target = tabOfIssue(issue)
  return (
    <div className='flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-4 py-3'>
      <StatusMark
        className='w-20 shrink-0'
        health={HEALTH_OF[issue.status]}
        label={t(`monitoring.status.${issue.status}`)}
      />
      <div className='min-w-0 flex-1 basis-64'>
        <p className={cn('text-sm font-medium', read && 'text-muted-foreground')}>{title}</p>
        {detail === null ? null : (
          <p className='text-sm wrap-anywhere text-muted-foreground'>{detail}</p>
        )}
      </div>
      <div className='flex gap-2'>
        <Button size='sm' variant='ghost' onClick={() => onRead(issue, !read)}>
          {t(read ? 'monitoring.verdict.markUnread' : 'monitoring.verdict.markRead')}
        </Button>
        <Button
          size='sm'
          variant='outline'
          onClick={() => onOpen(target, issue.audience ?? undefined)}
        >
          {t('monitoring.verdict.open', { tab: t(`monitoring.tabs.${target}`) })}
        </Button>
      </div>
    </div>
  )
}

/** 结论:正不正常,有哪几件事要处理、去哪看。读过的收在最下面,状态不因为读过就变好。 */
export function Verdict({
  assessment,
  readIssues: { isRead, setRead },
  onOpen,
}: {
  assessment: Assessment
  readIssues: ReadIssues
  onOpen: (tab: MonitoringTab, side?: Side) => void
}) {
  const { t } = useTranslation('common')
  const [showsRead, setShowsRead] = useState(false)
  const { issues, status } = assessment
  const health = HEALTH_OF[status]
  const unread = issues.filter(issue => !isRead(issue))
  const read = issues.filter(isRead)
  const allRead = unread.length === 0 && read.length > 0
  return (
    <section aria-label={t('monitoring.verdict.title')}>
      <Card className='gap-0 overflow-hidden p-0'>
        <div
          className={cn(
            'flex flex-wrap items-center gap-3 px-4 py-3.5',
            allRead && health === 'warn' ? 'bg-muted/50' : VERDICT_TONE[health],
          )}
        >
          <StatusMark health={health} label={t(`monitoring.status.${status}`)} />
          <span className='text-base font-semibold'>
            {allRead
              ? t('monitoring.verdict.allRead')
              : t(`monitoring.verdict.${status}`, { count: unread.length })}
          </span>
        </div>
        {unread.map(issue => (
          <IssueRow
            key={issueKey(issue)}
            issue={issue}
            read={false}
            onOpen={onOpen}
            onRead={setRead}
          />
        ))}
        {read.length === 0 ? null : (
          <Collapsible
            className='border-t border-border'
            open={showsRead}
            onOpenChange={setShowsRead}
          >
            <div className='px-2 py-1.5'>
              <CollapsibleTrigger
                render={
                  <Button className='group text-muted-foreground' size='sm' variant='ghost' />
                }
              >
                {t(showsRead ? 'monitoring.verdict.hideRead' : 'monitoring.verdict.showRead', {
                  count: read.length,
                })}
                <ChevronDownIcon className='transition-transform duration-200 group-data-panel-open:rotate-180' />
              </CollapsibleTrigger>
            </div>
            <CollapsiblePanel>
              <ScrollArea fade viewportClassName={READ_MAX_HEIGHT}>
                {read.map(issue => (
                  <IssueRow
                    key={issueKey(issue)}
                    issue={issue}
                    read
                    onOpen={onOpen}
                    onRead={setRead}
                  />
                ))}
              </ScrollArea>
            </CollapsiblePanel>
          </Collapsible>
        )}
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
  className,
  onOpen,
}: {
  label: string
  value: ReactNode
  unit?: string
  health?: Health
  notes: (string | null)[]
  className?: string
  /** 点整张卡片去哪;没有详情页的不给。 */
  onOpen?: () => void
}) {
  const { t } = useTranslation('common')
  return (
    <Card
      className={cn(
        'relative gap-1 p-4',
        onOpen !== undefined && 'transition-colors hover:bg-muted/50',
        className,
      )}
    >
      <div className='flex flex-wrap items-center gap-2 text-sm text-muted-foreground'>
        {onOpen === undefined ? (
          label
        ) : (
          // 按钮铺满整张卡片,读屏只念指标名。
          <button
            className='cursor-pointer outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset'
            type='button'
            onClick={onOpen}
          >
            {label}
          </button>
        )}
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

const TAB_OF_RESOURCE: Record<ResourceUse['kind'], MonitoringTab> = {
  disk: 'server',
  memory: 'server',
  cpu: 'server',
  connection_pool: 'database',
  database_connections: 'database',
}

/** 第一屏的几个数。现在的数取自最近几分钟(后端下结论用的也是它),对比取自曲线的上一段。 */
export function KeyFigures({
  assessment,
  instances,
  online,
  onlineBefore,
  curves,
  range,
  side,
  onOpen,
}: {
  assessment: Assessment
  instances: InstanceReport[]
  /** 空 = 还没数过。 */
  online: OnlineUsers | null | undefined
  onlineBefore: OnlineCurves
  curves: SystemCurves
  range: HistoryRange
  /** 请求的三个数看哪一边。 */
  side: Side
  onOpen: (tab: MonitoringTab) => void
}) {
  const { t } = useTranslation('common')
  const recent = instances.filter(one => one.reachable).map(one => liveTraffic(one, side)?.recent)
  const requests = recent.reduce((sum, one) => sum + (one?.traffic.requests ?? 0), 0)
  const openApp = () => onOpen('app')
  const errors = recent.reduce((sum, one) => sum + (one?.traffic.errors_5xx ?? 0), 0)
  const minutes = Math.max(1, ...recent.map(one => (one?.window_secs ?? 0) / 60))
  const p95 = Math.max(0, ...recent.map(one => one?.traffic.p95_ms ?? 0))
  const healthOf = (...codes: IssueCode[]) => {
    // 重的在前。
    const issue = assessment.issues.find(
      one => codes.includes(one.code) && (side === 'all' || one.audience === side),
    )
    return issue === undefined ? 'ok' : HEALTH_OF[issue.status]
  }
  const compared = (points: CurvePoint[], format: (value: number) => string) => {
    const before = lastValue(points)
    return before === null ? null : `${t(`monitoring.compared.${range}`)} ${format(before)}`
  }
  const before = {
    admin: lastValue(onlineBefore.admin.previous),
    frontend: lastValue(onlineBefore.frontend.previous),
  }
  const [tightest, next] = assessment.tightest

  return (
    <div className='grid grid-cols-2 gap-4 xl:grid-cols-5'>
      <Tile
        className='col-span-2 xl:col-span-1'
        label={t('monitoring.kpi.online')}
        notes={[
          before.frontend === null || before.admin === null
            ? null
            : `${t(`monitoring.compared.${range}`)} ${num(before.frontend)} / ${num(before.admin)}`,
        ]}
        value={
          online == null ? (
            '—'
          ) : (
            <span className='flex flex-wrap gap-x-4'>
              {(['frontend', 'admin'] as const).map(audience => (
                <span key={audience}>
                  {num(online[audience])}{' '}
                  <span className='text-sm font-normal text-muted-foreground'>
                    {t(`monitoring.sides.${audience}`)}
                  </span>
                </span>
              ))}
            </span>
          )
        }
      />
      <Tile
        label={t('monitoring.kpi.requests')}
        notes={[compared(curves.requests.previous, value => num(Math.round(value)))]}
        onOpen={openApp}
        unit={t('monitoring.units.perMinute')}
        value={num(Math.round(requests / minutes))}
      />
      <Tile
        health={healthOf('error_rate_high')}
        label={t('monitoring.kpi.errorRate')}
        notes={[compared(curves.errors.previous, value => `${value.toFixed(1)}%`)]}
        onOpen={openApp}
        value={pct(requests > 0 ? errors / requests : 0)}
      />
      <Tile
        health={healthOf('response_slow', 'requests_unanswered')}
        label={t('monitoring.kpi.p95')}
        notes={[compared(curves.latency.previous, value => `${num(Math.round(value))} ms`)]}
        onOpen={openApp}
        unit='ms'
        value={requests > 0 ? num(Math.round(p95)) : '—'}
      />
      <Tile
        health={tightest !== undefined && tightest.ratio >= tightest.limit ? 'warn' : 'ok'}
        label={t('monitoring.kpi.tightest')}
        {...(tightest === undefined
          ? {}
          : { onOpen: () => onOpen(TAB_OF_RESOURCE[tightest.kind]) })}
        notes={[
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
        width: 48,
        className: 'text-right',
        cell: () => <ChevronRightIcon className='inline size-4 text-muted-foreground' />,
      },
    ],
    [readings, t],
  )
  return (
    <section className='flex min-w-0 flex-col gap-3'>
      <SectionTitle title={t('monitoring.parts.title')} />
      <DataTable
        aria-label={t('monitoring.parts.title')}
        columns={columns}
        getRowId={row => row.part}
        items={parts}
        onRowAction={row => onOpen(TAB_OF[row.part])}
      >
        <DataTableEmpty>{t('monitoring.loading')}</DataTableEmpty>
      </DataTable>
    </section>
  )
}
