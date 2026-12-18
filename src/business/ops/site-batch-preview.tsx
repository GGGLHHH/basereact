import type { DataTableColumn } from '@gedatou/cadenza-ui'
import { Button, DataTable } from '@gedatou/cadenza-ui'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/feedback/confirm-dialog'
import type { DomainPreviewItem, SiteBatchPreviewResponse } from '@/generated/api-types'

import { Notice } from './notice'
import { CERTIFICATE_CHANGE_KEYS, countSitesToDelete } from './site-batch'

interface SiteBatchPreviewProps {
  preview: SiteBatchPreviewResponse
  /** 提交。抛错由确认框 toast。 */
  onConfirm: () => Promise<unknown>
}

/** 逐个域名列出现状和要做的事;会删除重建的网站标红,确认框里再说一遍。 */
export function SiteBatchPreview({ onConfirm, preview }: SiteBatchPreviewProps) {
  const { t } = useTranslation('common')
  const [confirming, setConfirming] = useState(false)
  const deletions = countSitesToDelete(preview)
  const total = preview.domains.length

  const columns = useMemo<DataTableColumn<DomainPreviewItem>[]>(
    () => [
      {
        cell: item => item.domain,
        header: t('ops.batch.columns.domain'),
        id: 'domain',
        rowHeader: true,
      },
      {
        cell: item => <SiteChanges item={item} />,
        header: t('ops.batch.columns.site'),
        id: 'site',
      },
      {
        cell: item => (
          <div className='whitespace-normal'>
            {t(CERTIFICATE_CHANGE_KEYS[item.certificate])}
            {item.shares_certificate_with.length > 0 ? (
              <div className='text-xs text-muted-foreground'>
                {t('ops.batch.preview.sharedWith', {
                  domains: item.shares_certificate_with.join(', '),
                })}
              </div>
            ) : null}
          </div>
        ),
        header: t('ops.batch.columns.certificate'),
        id: 'certificate',
      },
    ],
    [t],
  )

  return (
    <div className='flex flex-col gap-4'>
      <p className='text-sm'>
        {t('ops.batch.preview.summary', {
          account: preview.acme_account_email,
          proxy: preview.proxy,
          total,
        })}
      </p>
      {preview.cdn === 'cloudflare' ? (
        <Notice title={t('ops.batch.preview.cloudflare.title')}>
          {t('ops.batch.preview.cloudflare.description')}
        </Notice>
      ) : null}
      <DataTable
        aria-label={t('ops.batch.previewTableLabel')}
        className='max-h-135'
        columns={columns}
        items={preview.domains}
      />
      {preview.shared_certificates.map(certificate => (
        <p className='text-sm text-muted-foreground' key={certificate.domains.join()}>
          {certificate.still_needed_by.length > 0
            ? t('ops.batch.preview.sharedKept', {
                certificate: certificate.domains.join(' + '),
                domains: certificate.still_needed_by.join(', '),
              })
            : t('ops.batch.preview.sharedRemoved', {
                certificate: certificate.domains.join(' + '),
              })}
        </p>
      ))}
      {preview.invalid.length > 0 ? (
        <Notice title={t('ops.batch.preview.invalid')}>
          <ul>
            {preview.invalid.map(item => (
              <li key={item.raw}>
                <span className='font-mono break-all'>{item.raw}</span>: {item.reason}
              </li>
            ))}
          </ul>
        </Notice>
      ) : null}
      <div>
        <Button
          disabled={total === 0}
          variant={deletions > 0 ? 'destructive' : 'default'}
          onClick={() => setConfirming(true)}
        >
          {t('ops.batch.actions.submit')}
        </Button>
      </div>
      <ConfirmDialog
        confirmLabel={t('ops.batch.actions.submit')}
        description={
          deletions > 0
            ? t('ops.batch.confirm.withDeletions', { total: deletions })
            : t('ops.batch.confirm.withoutDeletions')
        }
        open={confirming}
        successMessage={t('ops.batch.submitted')}
        title={t('ops.batch.confirm.title', { total })}
        variant={deletions > 0 ? 'destructive' : 'default'}
        onConfirm={onConfirm}
        onOpenChange={setConfirming}
      />
    </div>
  )
}

function SiteChanges({ item }: { item: DomainPreviewItem }) {
  const { t } = useTranslation('common')
  if (item.sites.length === 0) {
    return t('ops.batch.preview.site.create')
  }
  return (
    <div className='whitespace-normal'>
      {item.sites.map(site => (
        <div key={site.name}>
          {site.change === 'delete' ? (
            <span className='text-destructive'>
              {t('ops.batch.preview.site.delete', { name: site.name })}
            </span>
          ) : (
            t('ops.batch.preview.site.split', {
              domains: site.other_domains.join(', '),
              name: site.name,
            })
          )}
        </div>
      ))}
    </div>
  )
}
