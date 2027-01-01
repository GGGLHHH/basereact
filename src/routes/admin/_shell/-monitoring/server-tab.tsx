import type { DataTableColumn } from '@gedatou/cadenza-ui'
import type { TFunction } from 'i18next'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { Card } from '@/components/ui/card'
import type {
  ContainerState,
  ContainerStatus,
  DiskUsage,
  ServerReport,
} from '@/generated/api-types'

import { bytes, duration, num, secondsSince, signedBytes } from './format'
import { NUMBER_COLUMN, SimpleTable } from './simple-table'
import type { Health } from './status'
import { StatusMark } from './status'
import { UsageBar } from './usage-bar'

const CONTAINER_HEALTH: Record<ContainerState, Health> = {
  running: 'ok',
  unhealthy: 'down',
  restarting: 'down',
  stopped: 'down',
}

/** 没有服务器数据时说清楚为什么没有。 */
export function ServerMissing({ server }: { server: ServerReport }) {
  const { t } = useTranslation('common')
  return (
    <Card className='p-6 text-center text-sm text-muted-foreground'>
      {t(server.configured ? 'monitoring.server.waiting' : 'monitoring.server.notConfigured')}
    </Card>
  )
}

export function ServerDetails({ server }: { server: ServerReport }) {
  const { t } = useTranslation('common')
  const { report, disk_growth: growth, disk_days_left: daysLeft } = server
  const usageColumns = useMemo((): DataTableColumn<DiskUsage>[] => {
    const total = report?.disk.total_bytes ?? 1
    return [
      {
        id: 'kind',
        header: t('monitoring.server.usage.kind'),
        rowHeader: true,
        cell: row => t(`monitoring.server.usage.kinds.${row.kind}`),
      },
      {
        id: 'bar',
        header: t('monitoring.server.usage.share'),
        cell: row => <UsageBar ratio={row.bytes / total} />,
      },
      {
        id: 'bytes',
        header: t('monitoring.server.usage.size'),
        width: 90,
        className: NUMBER_COLUMN,
        cell: row => bytes(row.bytes),
      },
      {
        id: 'growth',
        header: t('monitoring.server.usage.week'),
        width: 100,
        className: NUMBER_COLUMN,
        cell: row => signedBytes(growth.find(one => one.kind === row.kind)?.bytes),
      },
    ]
  }, [growth, report, t])
  const containerColumns = useMemo(() => containersColumns(t), [t])
  if (report == null) return <ServerMissing server={server} />
  const { disk, backup_disk: backupDisk } = report

  return (
    <>
      <p className='text-sm text-muted-foreground'>
        {t('monitoring.server.summary', {
          cores: report.cpu_count,
          disk: bytes(disk.total_bytes),
          memory: bytes(report.memory_total_bytes),
          uptime: duration(secondsSince(report.booted_at)),
        })}
        {backupDisk == null
          ? null
          : ` · ${t('monitoring.server.backupDisk', {
              total: bytes(backupDisk.total_bytes),
              used: bytes(backupDisk.used_bytes),
            })}`}
      </p>
      <div className='grid grid-cols-1 gap-4 2xl:grid-cols-5'>
        <div className='min-w-0 2xl:col-span-2'>
          <SimpleTable
            columns={usageColumns}
            empty={t('monitoring.server.usage.empty')}
            extra={
              daysLeft == null
                ? t('monitoring.server.usage.left', { value: bytes(disk.available_bytes) })
                : t('monitoring.server.usage.leftDays', {
                    count: Math.max(1, Math.round(daysLeft)),
                    value: bytes(disk.available_bytes),
                  })
            }
            getRowId={row => row.kind}
            items={report.disk_usage ?? []}
            title={t('monitoring.server.usage.title')}
          />
        </div>
        <div className='min-w-0 2xl:col-span-3'>
          <SimpleTable
            columns={containerColumns}
            empty={t('monitoring.server.containers.empty')}
            getRowId={row => row.name}
            items={report.containers}
            title={t('monitoring.server.containers.title')}
          />
        </div>
      </div>
    </>
  )
}

function containersColumns(t: TFunction): DataTableColumn<ContainerStatus>[] {
  return [
    {
      id: 'name',
      header: t('monitoring.server.containers.name'),
      rowHeader: true,
      cell: row => <span className='font-mono text-xs'>{row.name}</span>,
    },
    {
      id: 'state',
      header: t('monitoring.server.containers.state'),
      width: 110,
      cell: row => (
        <StatusMark
          health={CONTAINER_HEALTH[row.state]}
          label={t(`monitoring.server.containers.states.${row.state}`)}
        />
      ),
    },
    {
      id: 'cpu',
      header: 'CPU',
      width: 72,
      className: NUMBER_COLUMN,
      cell: row => (row.cpu_percent == null ? '—' : `${row.cpu_percent.toFixed(1)}%`),
    },
    {
      id: 'memory',
      header: t('monitoring.server.containers.memory'),
      width: 150,
      className: NUMBER_COLUMN,
      cell: row =>
        row.memory_bytes == null
          ? '—'
          : `${bytes(row.memory_bytes)} / ${
              row.memory_limit_bytes == null
                ? t('monitoring.server.containers.unlimited')
                : bytes(row.memory_limit_bytes)
            }`,
    },
    {
      id: 'uptime',
      header: t('monitoring.instance.uptime'),
      width: 90,
      className: NUMBER_COLUMN,
      cell: row => (row.state === 'stopped' ? '—' : duration(secondsSince(row.started_at))),
    },
    {
      id: 'restarts',
      header: t('monitoring.server.containers.restarts'),
      width: 100,
      className: NUMBER_COLUMN,
      cell: row => num(row.restarts),
    },
  ]
}
