import type { DataTableColumn } from '@gedatou/cadenza-ui'
import type { TFunction } from 'i18next'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import type {
  BackupRun,
  InstanceReport,
  InstanceRole,
  ServerReport,
  TaskStatus,
} from '@/generated/api-types'

import { bytes, dayTime, duration, num, secondsSince } from './format'
import { processName, taskName } from './names'
import { NUMBER_COLUMN, SimpleTable } from './simple-table'
import { StatusMark } from './status'
import { BackgroundTables } from './tables'

/** 备份:成没成、什么时候的。 */
export function BackupsTable({ server }: { server: ServerReport | undefined }) {
  const { t } = useTranslation('common')
  const columns = useMemo(() => backupColumns(t), [t])
  const time = server?.report?.backup_time
  return (
    <SimpleTable
      columns={columns}
      empty={t(
        server?.configured === false
          ? 'monitoring.server.notConfigured'
          : 'monitoring.backups.empty',
      )}
      extra={
        server?.report == null
          ? null
          : time == null
            ? t('monitoring.backups.off')
            : t('monitoring.backups.schedule', { time })
      }
      getRowId={row => row.at}
      items={server?.backups ?? []}
      maxHeight={360}
      title={t('monitoring.backups.title')}
    />
  )
}

interface ProcessTask {
  role: InstanceRole
  task: TaskStatus
}

/** 后台任务:在不在跑、上次什么时候干的活;事件的发布和消费另列。 */
export function TasksTables({ instances }: { instances: InstanceReport[] }) {
  const { t } = useTranslation('common')
  const items = useMemo(
    () =>
      instances.flatMap(({ role, tasks }) =>
        (tasks ?? []).map((task): ProcessTask => ({ role, task })),
      ),
    [instances],
  )
  // 不缓存列:「上次」是拿现在比出来的,数据不变时它也在走。
  const columns = taskColumns(t, instances.length > 1)
  return (
    <>
      <SimpleTable
        columns={columns}
        empty={t('monitoring.loading')}
        getRowId={row => `${row.role} ${row.task.name}`}
        items={items}
        title={t('monitoring.tasks.title')}
      />
      <BackgroundTables instances={instances} />
    </>
  )
}

function backupColumns(t: TFunction): DataTableColumn<BackupRun>[] {
  return [
    {
      id: 'at',
      header: t('monitoring.logs.time'),
      rowHeader: true,
      width: 130,
      cell: row => dayTime(row.at),
    },
    {
      id: 'result',
      header: t('monitoring.backups.result'),
      width: 100,
      cell: row => (
        <StatusMark
          health={row.succeeded ? 'ok' : 'down'}
          label={t(row.succeeded ? 'monitoring.backups.succeeded' : 'monitoring.backups.failed')}
        />
      ),
    },
    {
      id: 'duration',
      header: t('monitoring.backups.duration'),
      width: 100,
      className: NUMBER_COLUMN,
      cell: row => duration(row.duration_secs),
    },
    {
      id: 'size',
      header: t('monitoring.server.usage.size'),
      width: 100,
      className: NUMBER_COLUMN,
      cell: row => bytes(row.bytes),
    },
    {
      id: 'detail',
      header: t('monitoring.backups.detail'),
      cell: row => (
        <span className='text-sm wrap-anywhere text-muted-foreground'>
          {row.error ?? t(`monitoring.backups.scopes.${row.scope}`)}
        </span>
      ),
    },
  ]
}

function taskColumns(t: TFunction, hasSeveralProcesses: boolean): DataTableColumn<ProcessTask>[] {
  const process: DataTableColumn<ProcessTask> = {
    id: 'process',
    header: t('monitoring.logs.instance'),
    width: 150,
    cell: row => <span className='text-sm'>{processName(t, row.role)}</span>,
  }
  return [
    {
      id: 'name',
      header: t('monitoring.tasks.name'),
      rowHeader: true,
      cell: row => {
        const name = taskName(t, row.task.name)
        return (
          <span className='flex flex-col'>
            {name}
            {name === row.task.name ? null : (
              <span className='font-mono text-xs font-normal text-muted-foreground'>
                {row.task.name}
              </span>
            )}
          </span>
        )
      },
    },
    ...(hasSeveralProcesses ? [process] : []),
    {
      id: 'state',
      header: t('monitoring.parts.status'),
      width: 110,
      cell: row => (
        <StatusMark
          health={row.task.running ? 'ok' : 'down'}
          label={t(row.task.running ? 'monitoring.tasks.running' : 'monitoring.tasks.stopped')}
        />
      ),
    },
    {
      id: 'last',
      header: t('monitoring.tasks.last'),
      width: 130,
      className: 'text-right',
      cell: row =>
        row.task.last_run_at == null
          ? '—'
          : t('monitoring.outbox.ago', { value: duration(secondsSince(row.task.last_run_at)) }),
    },
    {
      id: 'count',
      header: t('monitoring.tasks.count'),
      width: 100,
      className: NUMBER_COLUMN,
      cell: row => (row.task.last_count == null ? '—' : num(row.task.last_count)),
    },
    {
      id: 'restarts',
      header: t('monitoring.tasks.restarts'),
      width: 150,
      className: NUMBER_COLUMN,
      cell: row => num(row.task.restarts),
    },
  ]
}
