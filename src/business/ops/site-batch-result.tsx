import type { DataTableColumn } from '@gedatou/cadenza-ui'
import {
  Badge,
  Button,
  DataTable,
  DataTableError,
  DataTableLoadingOverlay,
  DataTableRetry,
  Progress,
} from '@gedatou/cadenza-ui'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { useSiteBatch } from '@/api/ops'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { SiteBatchDomain, SiteBatchDomainStatus } from '@/generated/api-types'

import type { SiteBatchDraft } from './site-batch'
import {
  BATCH_STATUS_KEYS,
  CDN_OUTCOME_KEYS,
  CERTIFICATE_OUTCOME_KEYS,
  DOMAIN_STATUS_KEYS,
  HTTPS_OUTCOME_KEYS,
  SITE_OUTCOME_KEYS,
  batchProgress,
  failedDomains,
  retryDraft,
} from './site-batch'

const STATUS_VARIANT = {
  failed: 'destructive',
  running: 'secondary',
  succeeded: 'default',
  waiting: 'outline',
} as const satisfies Record<
  SiteBatchDomainStatus,
  'default' | 'destructive' | 'outline' | 'secondary'
>

interface SiteBatchResultProps {
  id: string
  onClose: () => void
  onRetry: (draft: SiteBatchDraft) => void
}

/** 一批的进度与每个域名的结果。跑着的时候自动刷新。 */
export function SiteBatchResult({ id, onClose, onRetry }: SiteBatchResultProps) {
  const { t } = useTranslation('common')
  const query = useSiteBatch(id)
  const batch = query.data
  const failed = batch === undefined ? [] : failedDomains(batch)
  const throughCloudflare = batch?.cdn === 'cloudflare'

  const columns = useMemo<DataTableColumn<SiteBatchDomain>[]>(
    () => [
      {
        cell: item => item.domain,
        header: t('ops.batch.columns.domain'),
        id: 'domain',
        rowHeader: true,
      },
      {
        cell: item => (
          <Badge variant={STATUS_VARIANT[item.status]}>{t(DOMAIN_STATUS_KEYS[item.status])}</Badge>
        ),
        header: t('ops.batch.columns.status'),
        id: 'status',
      },
      {
        cell: item =>
          item.certificate === null || item.certificate === undefined
            ? '—'
            : t(CERTIFICATE_OUTCOME_KEYS[item.certificate]),
        header: t('ops.batch.columns.certificate'),
        id: 'certificate',
      },
      {
        cell: item =>
          item.site === null || item.site === undefined ? '—' : t(SITE_OUTCOME_KEYS[item.site]),
        header: t('ops.batch.columns.site'),
        id: 'site',
      },
      {
        cell: item =>
          item.https === null || item.https === undefined ? '—' : t(HTTPS_OUTCOME_KEYS[item.https]),
        header: t('ops.batch.columns.https'),
        id: 'https',
      },
      // 只有走 CDN 的批次才有这一列。
      ...(throughCloudflare
        ? [
            {
              cell: (item: SiteBatchDomain) =>
                item.cdn === null || item.cdn === undefined ? '—' : t(CDN_OUTCOME_KEYS[item.cdn]),
              header: t('ops.batch.columns.cdn'),
              id: 'cdn',
            },
          ]
        : []),
      {
        cell: item => (
          <div className='min-w-64 text-sm wrap-break-word whitespace-normal'>{item.note}</div>
        ),
        header: t('ops.batch.columns.note'),
        id: 'note',
      },
    ],
    [t, throughCloudflare],
  )

  return (
    <Card>
      <CardHeader className='flex flex-row items-start justify-between gap-4'>
        <div className='flex flex-col gap-1'>
          <CardTitle className='flex items-center gap-2'>
            {t('ops.batch.result.title')}
            {batch === undefined ? null : (
              <Badge variant={batch.status === 'interrupted' ? 'destructive' : 'secondary'}>
                {t(BATCH_STATUS_KEYS[batch.status])}
              </Badge>
            )}
          </CardTitle>
          {batch === undefined ? null : (
            <CardDescription>
              {t('ops.batch.result.description', {
                account: batch.submitted_by,
                proxy: batch.proxy,
              })}
            </CardDescription>
          )}
        </div>
        <div className='flex gap-2'>
          {batch !== undefined && batch.status !== 'running' && failed.length > 0 ? (
            <Button size='sm' onClick={() => onRetry(retryDraft(batch))}>
              {t('ops.batch.actions.retryFailed', { total: failed.length })}
            </Button>
          ) : null}
          <Button size='sm' variant='outline' onClick={onClose}>
            {t('ops.batch.actions.close')}
          </Button>
        </div>
      </CardHeader>
      <CardContent className='flex flex-col gap-4'>
        {batch?.status === 'running' ? <Progress value={batchProgress(batch)} /> : null}
        <DataTable
          aria-label={t('ops.batch.result.tableLabel')}
          className='max-h-135'
          columns={columns}
          isError={query.isError && batch === undefined}
          isLoading={query.isPending}
          items={batch?.domains ?? []}
          onRetry={() => void query.refetch()}
        >
          <DataTableLoadingOverlay>{t('loading.loading')}</DataTableLoadingOverlay>
          <DataTableError>
            {t('loading.failed')}
            <DataTableRetry>{t('action.retry')}</DataTableRetry>
          </DataTableError>
        </DataTable>
      </CardContent>
    </Card>
  )
}
