import type { DataTableColumn } from '@gedatou/cadenza-ui'
import {
  Badge,
  Button,
  DataTable,
  DataTableEmpty,
  DataTableError,
  DataTableLoadingOverlay,
  DataTableRetry,
} from '@gedatou/cadenza-ui'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { useSiteBatches } from '@/api/ops'
import { AppDataPagination } from '@/components/table/app-data-pagination'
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
  const state = pagedTableState(batches)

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
    <>
      <DataTable
        aria-label={t('ops.batch.history.tableLabel')}
        columns={columns}
        isError={state.isError}
        isLoading={state.isLoading}
        items={state.data}
        onRetry={state.onRetry}
      >
        <DataTableEmpty>{t('ops.batch.history.empty')}</DataTableEmpty>
        <DataTableLoadingOverlay>{t('loading.loading')}</DataTableLoadingOverlay>
        <DataTableError>
          {t('loading.failed')}
          <DataTableRetry>{t('action.retry')}</DataTableRetry>
        </DataTableError>
      </DataTable>
      <AppDataPagination
        count={state.data.length}
        limit={size}
        page={page}
        total={state.total}
        onLimitChange={onSizeChange}
        onPageChange={onPageChange}
      />
    </>
  )
}
