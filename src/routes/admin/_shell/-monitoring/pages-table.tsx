import type { DataTableColumn } from '@gedatou/cadenza-ui'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import type { PageStats } from '@/generated/api-types'

import { num, seconds } from './format'
import { NUMBER_COLUMN, SimpleTable } from './simple-table'

/** 各页面:多少人打开、要多久、报了多少错。 */
export function PagesTable({ pages }: { pages: PageStats[] }) {
  const { t } = useTranslation('common')
  const columns = useMemo(
    (): DataTableColumn<PageStats>[] => [
      {
        id: 'page',
        header: t('monitoring.pages.page'),
        rowHeader: true,
        cell: row => (
          <span className='font-mono text-xs'>
            {row.page === 'other' ? t('monitoring.pages.other') : row.page}
          </span>
        ),
      },
      {
        id: 'visits',
        header: t('monitoring.pages.visits'),
        width: 100,
        className: NUMBER_COLUMN,
        cell: row => num(row.visits),
      },
      {
        id: 'load',
        header: t('monitoring.pages.load'),
        width: 130,
        className: NUMBER_COLUMN,
        cell: row => seconds(row.p75_ms),
      },
      {
        id: 'errors',
        header: t('monitoring.pages.errors'),
        width: 110,
        className: NUMBER_COLUMN,
        cell: row => num(row.errors),
      },
    ],
    [t],
  )
  return (
    <SimpleTable
      columns={columns}
      empty={t('monitoring.pages.empty')}
      extra={t('monitoring.pages.note')}
      getRowId={row => row.page}
      items={pages}
      maxHeight={360}
      title={t('monitoring.pages.title')}
    />
  )
}
