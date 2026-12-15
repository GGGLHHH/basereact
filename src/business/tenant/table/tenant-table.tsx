import { DataTableEmpty } from '@gedatou/cadenza-ui'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { PagedDataTable } from '@/components/table/paged-data-table'
import type { PagedTableProps } from '@/components/table/pagination'
import type { TenantView } from '@/generated/api-types'
import { defined } from '@/lib/defined'

import type { TenantRowActions } from './tenant-table-columns'
import { createTenantColumns } from './tenant-table-columns'

interface TenantTableProps extends TenantRowActions, PagedTableProps<TenantView> {
  /** 整行点击(通常进详情)。操作列按钮各自截住事件,不误触。 */
  onRowClick?: ((tenant: TenantView) => void) | undefined
}

// 纯展示:数据 / 分页由调用方(路由,控 URL search)注入;操作 handler 也上提到调用方。
export function TenantTable({ onManage, onRowClick, onToggleStatus, ...paged }: TenantTableProps) {
  const { t } = useTranslation('common')
  const hasActions = Boolean(onManage || onToggleStatus)
  const columns = useMemo(
    () => createTenantColumns(t, hasActions ? { onManage, onToggleStatus } : undefined),
    [t, hasActions, onManage, onToggleStatus],
  )

  return (
    <PagedDataTable
      {...paged}
      aria-label={t('tenants.tableLabel')}
      columns={columns}
      {...defined({ onRowAction: onRowClick })}
    >
      <DataTableEmpty>{t('tenants.empty')}</DataTableEmpty>
    </PagedDataTable>
  )
}
