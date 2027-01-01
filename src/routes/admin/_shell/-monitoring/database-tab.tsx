import type { DataTableColumn } from '@gedatou/cadenza-ui'
import type { TFunction } from 'i18next'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Hint } from '@/components/hint'
import { Card } from '@/components/ui/card'
import type {
  Assessment,
  DependenciesReport,
  DependencyCheck,
  InstanceReport,
  IssueCode,
  LockWait,
  PoolStatus,
  StatementStats,
  TableSize,
} from '@/generated/api-types'

import { bytes, duration, ms, num, pct, signedBytes } from './format'
import { HEALTH_OF } from './health'
import { dependencyName } from './names'
import { NUMBER_COLUMN, SimpleTable } from './simple-table'
import type { Statement } from './statement-dialog'
import { StatementDialog } from './statement-dialog'
import type { Health } from './status'
import { StatusMark } from './status'
import { UsageBar } from './usage-bar'

interface StatementRow extends StatementStats {
  isMonitoring: boolean
}

interface Fact {
  key: string
  name: string
  value: string
  health: Health | null
}

export function DatabaseDetails({
  dependencies,
  assessment,
  instances,
}: {
  dependencies: DependenciesReport
  assessment: Assessment
  instances: InstanceReport[]
}) {
  const { t } = useTranslation('common')
  const { database } = dependencies
  const pools = useMemo(() => instances.flatMap(one => one.pools), [instances])

  const [shown, setShown] = useState<Statement[] | null>(null)
  // 监控自己的放最后,不和业务的抢位置。
  const statements = useMemo((): StatementRow[] => {
    const report = database?.statements
    if (report == null) return []
    const rows = report.statements.map(row => ({ ...row, isMonitoring: false }))
    return report.monitoring.calls === 0
      ? rows
      : [
          ...rows,
          {
            ...report.monitoring,
            isMonitoring: true,
            query: t('monitoring.database.statements.monitoring'),
          },
        ]
  }, [database?.statements, t])

  const facts = useMemo((): Fact[] => {
    if (database == null) return []
    const healthOf = (code: IssueCode): Health => {
      const issue = assessment.issues.find(one => one.code === code)
      return issue === undefined ? 'ok' : HEALTH_OF[issue.status]
    }
    const longest = database.waiting[0]?.waited_secs
    return [
      {
        key: 'connections',
        name: t('monitoring.database.connections'),
        value: `${num(database.connections)} / ${num(database.max_connections)}`,
        health: healthOf('connections_high'),
      },
      {
        key: 'waiting',
        name: t('monitoring.database.lockWaiters'),
        value:
          longest === undefined
            ? num(database.lock_waiters)
            : t('monitoring.database.lockWaitersLongest', {
                count: database.lock_waiters,
                value: duration(longest),
              }),
        health: healthOf('lock_waiting'),
      },
      {
        key: 'transaction',
        name: t('monitoring.database.longestTransaction'),
        value:
          database.longest_transaction_secs == null
            ? '—'
            : duration(database.longest_transaction_secs),
        health: healthOf('transaction_too_long'),
      },
      {
        key: 'cache',
        name: t('monitoring.database.cacheHit'),
        value: database.cache_hit_ratio == null ? '—' : pct(database.cache_hit_ratio),
        health: null,
      },
      {
        key: 'size',
        name: t('monitoring.database.size'),
        value:
          dependencies.database_growth_bytes == null
            ? bytes(database.size_bytes)
            : t('monitoring.database.sizeWithGrowth', {
                growth: signedBytes(dependencies.database_growth_bytes),
                value: bytes(database.size_bytes),
              }),
        health: null,
      },
    ]
  }, [assessment, database, dependencies.database_growth_bytes, t])

  const columns = useMemo(
    () => ({
      facts: factColumns(t),
      locks: lockColumns(t),
      pools: poolColumns(t),
      statements: statementColumns(t),
      tables: tableColumns(t),
    }),
    [t],
  )

  return (
    <>
      {database == null ? (
        <Card className='p-6 text-center text-sm text-muted-foreground'>
          {t('monitoring.database.missing')}
        </Card>
      ) : (
        <>
          {database.sees_all_sessions ? null : (
            <Card className='p-4 text-sm text-muted-foreground'>
              {t('monitoring.database.limited')}
            </Card>
          )}
          <SimpleTable
            columns={columns.facts}
            empty=''
            getRowId={row => row.key}
            items={facts}
            title='Postgres'
          />
          {database.waiting.length === 0 ? null : (
            <SimpleTable
              columns={columns.locks}
              empty=''
              getRowId={row => `${row.waited_secs} ${row.query}`}
              items={database.waiting}
              title={t('monitoring.database.locks.title')}
              onRowAction={row =>
                setShown([
                  { title: t('monitoring.database.locks.query'), text: row.query },
                  ...(row.blocked_by == null
                    ? []
                    : [{ title: t('monitoring.database.locks.blockedBy'), text: row.blocked_by }]),
                ])
              }
            />
          )}
          <SimpleTable
            columns={columns.statements}
            empty={t(
              database.statements == null
                ? 'monitoring.database.statements.disabled'
                : 'monitoring.database.statements.empty',
            )}
            extra={
              database.statements == null
                ? null
                : t('monitoring.database.statements.window', {
                    value: duration(database.statements.window_secs),
                  })
            }
            getRowId={row => row.query}
            items={statements}
            title={t('monitoring.database.statements.title')}
            onRowAction={row => {
              if (!row.isMonitoring) {
                setShown([{ title: t('monitoring.database.statements.query'), text: row.query }])
              }
            }}
          />
          <StatementDialog
            statements={shown}
            title={t('monitoring.database.statements.full')}
            onClose={() => setShown(null)}
          />
        </>
      )}
      <div className='grid grid-cols-1 gap-4 xl:grid-cols-2'>
        <SimpleTable
          columns={columns.pools}
          empty={t('monitoring.pools.empty')}
          getRowId={row => `${row.name} ${pools.indexOf(row)}`}
          items={pools}
          title={t('monitoring.pools.title')}
        />
        {database == null ? null : (
          <SimpleTable
            columns={columns.tables}
            empty=''
            getRowId={row => row.name}
            items={database.largest_tables}
            title={t('monitoring.database.tables.title')}
          />
        )}
      </div>
      <OtherDependencies dependencies={dependencies} instances={instances} />
    </>
  )
}

interface OtherDependency {
  name: string
  check: DependencyCheck
  usage: string
}

function OtherDependencies({
  dependencies: { nats, redis },
  instances,
}: {
  dependencies: DependenciesReport
  instances: InstanceReport[]
}) {
  const { t } = useTranslation('common')
  const items = useMemo((): OtherDependency[] => {
    const usage: Record<string, string> = {
      nats:
        nats == null
          ? ''
          : t('monitoring.dependencies.natsUsage', {
              consumers: nats.consumers,
              size: bytes(nats.storage_bytes),
              streams: nats.streams,
            }),
      redis:
        redis == null
          ? ''
          : [
              redis.memory_limit_bytes == null
                ? bytes(redis.memory_bytes)
                : `${bytes(redis.memory_bytes)} / ${bytes(redis.memory_limit_bytes)}`,
              redis.hit_ratio == null
                ? null
                : t('monitoring.dependencies.hitRatio', { value: pct(redis.hit_ratio, 0) }),
              redis.evicted_keys === 0
                ? null
                : t('monitoring.dependencies.evicted', { value: num(redis.evicted_keys) }),
            ]
              .filter(part => part !== null)
              .join(' · '),
    }
    const checks = instances
      .flatMap(one => one.checks)
      .filter(check => ['nats', 'object_storage', 'redis'].includes(check.name))
    // 两个进程连的是同一个:有一边不通就按不通算。
    const byName = new Map<string, DependencyCheck>()
    for (const check of checks) {
      if (byName.get(check.name)?.ok !== false) byName.set(check.name, check)
    }
    return [...byName.values()].map(check => ({
      check,
      name: check.name,
      usage: usage[check.name] ?? '',
    }))
  }, [instances, nats, redis, t])
  const columns = useMemo(
    (): DataTableColumn<OtherDependency>[] => [
      {
        id: 'name',
        header: t('monitoring.dependencies.name'),
        rowHeader: true,
        cell: row => dependencyName(t, row.name),
      },
      {
        id: 'status',
        header: t('monitoring.parts.status'),
        width: 140,
        cell: ({ check }) => (
          <Hint text={check.error}>
            <span>
              <StatusMark
                health={check.ok ? 'ok' : check.required === false ? 'warn' : 'down'}
                label={check.ok ? `${check.latency_ms} ms` : t('monitoring.deps.down')}
              />
            </span>
          </Hint>
        ),
      },
      {
        id: 'usage',
        header: t('monitoring.parts.now'),
        cell: row => <span className='text-sm'>{row.usage || '—'}</span>,
      },
    ],
    [t],
  )
  return (
    <SimpleTable
      columns={columns}
      empty={t('monitoring.deps.none')}
      getRowId={row => row.name}
      items={items}
      title={t('monitoring.dependencies.title')}
    />
  )
}

/** 只露开头,点这一行看全文。 */
function Query({ text }: { text: string }) {
  return <code className='block truncate font-mono text-xs'>{text}</code>
}

function factColumns(t: TFunction): DataTableColumn<Fact>[] {
  return [
    { id: 'name', header: t('monitoring.database.item'), rowHeader: true, cell: row => row.name },
    {
      id: 'value',
      header: t('monitoring.parts.now'),
      cell: row => <span className='tabular-nums'>{row.value}</span>,
    },
    {
      id: 'health',
      header: t('monitoring.parts.status'),
      width: 120,
      cell: row =>
        row.health === null ? (
          '—'
        ) : (
          <StatusMark
            health={row.health}
            label={t(
              `monitoring.status.${({ ok: 'ok', warn: 'warning', down: 'critical' } as const)[row.health]}`,
            )}
          />
        ),
    },
  ]
}

function lockColumns(t: TFunction): DataTableColumn<LockWait>[] {
  return [
    {
      id: 'query',
      header: t('monitoring.database.locks.query'),
      rowHeader: true,
      maxWidth: 420,
      cell: row => <Query text={row.query} />,
    },
    {
      id: 'waited',
      header: t('monitoring.database.locks.waited'),
      width: 90,
      className: NUMBER_COLUMN,
      cell: row => duration(row.waited_secs),
    },
    {
      id: 'blocker',
      header: t('monitoring.database.locks.blockedBy'),
      maxWidth: 420,
      cell: row => (row.blocked_by == null ? '—' : <Query text={row.blocked_by} />),
    },
    {
      id: 'opened',
      header: t('monitoring.database.locks.blockerOpen'),
      width: 120,
      className: NUMBER_COLUMN,
      cell: row =>
        row.blocker_transaction_secs == null ? '—' : duration(row.blocker_transaction_secs),
    },
  ]
}

function statementColumns(t: TFunction): DataTableColumn<StatementRow>[] {
  return [
    {
      id: 'query',
      header: t('monitoring.database.statements.query'),
      rowHeader: true,
      maxWidth: 560,
      cell: row =>
        row.isMonitoring ? (
          <span className='text-muted-foreground'>{row.query}</span>
        ) : (
          <Query text={row.query} />
        ),
    },
    {
      id: 'calls',
      header: t('monitoring.db.calls'),
      width: 90,
      className: NUMBER_COLUMN,
      cell: row => num(row.calls),
    },
    {
      id: 'mean',
      header: t('monitoring.database.statements.mean'),
      width: 90,
      className: NUMBER_COLUMN,
      cell: row => ms(row.mean_ms),
    },
    {
      id: 'bar',
      header: t('monitoring.database.statements.share'),
      width: 160,
      cell: row => <UsageBar ratio={row.share} />,
    },
    {
      id: 'share',
      header: '',
      width: 64,
      className: NUMBER_COLUMN,
      cell: row => pct(row.share, 0),
    },
  ]
}

function poolColumns(t: TFunction): DataTableColumn<PoolStatus>[] {
  return [
    {
      id: 'name',
      header: t('monitoring.pools.name'),
      rowHeader: true,
      cell: row => <span className='font-mono text-xs'>{row.name}</span>,
    },
    {
      id: 'bar',
      header: t('monitoring.pools.usageShare'),
      cell: row => (
        <UsageBar isHigh={row.in_use >= row.max * 0.8} ratio={row.in_use / Math.max(row.max, 1)} />
      ),
    },
    {
      id: 'inUse',
      header: t('monitoring.pools.inUse'),
      width: 110,
      className: NUMBER_COLUMN,
      cell: row => `${row.in_use} / ${row.max}`,
    },
  ]
}

function tableColumns(t: TFunction): DataTableColumn<TableSize>[] {
  return [
    {
      id: 'name',
      header: t('monitoring.database.tables.name'),
      rowHeader: true,
      cell: row => <span className='font-mono text-xs'>{row.name}</span>,
    },
    {
      id: 'rows',
      header: t('monitoring.database.tables.rows'),
      width: 110,
      className: NUMBER_COLUMN,
      cell: row => (row.rows == null ? '—' : num(row.rows)),
    },
    {
      id: 'size',
      header: t('monitoring.server.usage.size'),
      width: 100,
      className: NUMBER_COLUMN,
      cell: row => bytes(row.bytes),
    },
  ]
}
