import type { DataTableColumn } from '@gedatou/cadenza-ui'
import { Badge, Button, DataTableEmpty } from '@gedatou/cadenza-ui'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { useSiteBatches } from '@/api/ops'
import { PagedDataTable } from '@/components/table/paged-data-table'
import { pagedTableState } from '@/components/table/pagination'
import type { SiteBatchSummaryItem } from '@/generated/api-types'
import { formatDateTime } from '@/lib/datetime'

import { BATCH_STATUS_KEYS } from './site-batch'

interface SiteBatchHistoryProps {
  page: number
  selected: string | undefined
  size: number
  onPageChange: (page: number) => void
  onSizeChange: (size: number) => void
  onSelect: (id: string) => void
}

/** 提交过的批次,新的在前。有批次在跑时 2 秒刷新一次。 */
export function SiteBatchHistory({
  onPageChange,
  onSelect,
  onSizeChange,
  page,
  selected,
  size,
}: SiteBatchHistoryProps) {
  const { t } = useTranslation('common')
  const batches = useSiteBatches({ page, size })

  const columns = useMemo<DataTableColumn<SiteBatchSummaryItem>[]>(
    () => [
      {
        cell: batch => formatDateTime(batch.created_at),
        header: t('ops.batch.history.createdAt'),
        id: 'created_at',
        rowHeader: true,
      },
      {
        cell: batch => batch.submitted_by,
        header: t('ops.batch.history.submittedBy'),
        id: 'submitted_by',
      },
      {
        cell: batch => <span className='font-mono text-sm'>{batch.proxy}</span>,
        header: t('ops.batch.fields.proxy.label'),
        id: 'proxy',
      },
      {
        cell: batch => (
          <Badge variant={batch.status === 'interrupted' ? 'destructive' : 'secondary'}>
            {t(BATCH_STATUS_KEYS[batch.status])}
          </Badge>
        ),
        header: t('ops.batch.columns.status'),
        id: 'status',
      },
      {
        cell: batch =>
          t('ops.batch.history.countsValue', {
            failed: batch.failed,
            succeeded: batch.succeeded,
            total: batch.total,
          }),
        header: t('ops.batch.history.counts'),
        id: 'counts',
      },
      {
        cell: batch => (
          <Button
            size='sm'
            variant={batch.id === selected ? 'default' : 'outline'}
            onClick={() => onSelect(batch.id)}
          >
            {t('ops.batch.actions.view')}
          </Button>
        ),
        header: '',
        id: 'actions',
      },
    ],
    [onSelect, selected, t],
  )

  return (
    <PagedDataTable
      {...pagedTableState(batches)}
      aria-label={t('ops.batch.history.tableLabel')}
      columns={columns}
      limit={size}
      maxHeight={480}
      page={page}
      onLimitChange={onSizeChange}
      onPageChange={onPageChange}
    >
      <DataTableEmpty>{t('ops.batch.history.empty')}</DataTableEmpty>
    </PagedDataTable>
  )
}
