import type { SortDescriptor } from '@gedatou/cadenza-ui'
import { DataTableEmpty } from '@gedatou/cadenza-ui'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { FilteredEmpty } from '@/components/table/filtered-empty'
import { PagedDataTable } from '@/components/table/paged-data-table'
import type { PagedTableProps } from '@/components/table/pagination'
import type { AdminUserView } from '@/generated/api-types'
import { defined } from '@/lib/defined'

import type { UserRowActions } from './user-table-columns'
import { createUserColumns } from './user-table-columns'

interface UserTableProps extends UserRowActions, PagedTableProps<AdminUserView> {
  /** 有没有筛选条件:空表里的话不一样。 */
  filtered?: boolean
  onClearFilters?: (() => void) | undefined
  /** 整行点击(通常跳详情)。操作列按钮各自 stopPropagation,不误触。 */
  onRowClick?: ((user: AdminUserView) => void) | undefined
  /** 当前排序(受控,来自 URL search);创建时间 / 更新时间两列可点表头排序。 */
  sortDescriptor?: SortDescriptor | undefined
  onSortChange?: ((descriptor: SortDescriptor) => void) | undefined
}

// 纯展示:数据/分页由调用方(路由,控 URL search)注入;操作 handler 也上提到调用方。
export function UserTable({
  filtered = false,
  onClearFilters,
  canManage,
  onDelete,
  onEdit,
  onRowClick,
  onSortChange,
  onView,
  sortDescriptor,
  ...paged
}: UserTableProps) {
  const { t } = useTranslation('common')
  const hasActions = Boolean(onView || onEdit || onDelete)
  const columns = useMemo(
    () => createUserColumns(t, hasActions ? { onView, onEdit, onDelete, canManage } : undefined),
    [t, hasActions, onView, onEdit, onDelete, canManage],
  )

  return (
    <PagedDataTable
      {...paged}
      aria-label={t('users.tableLabel')}
      columns={columns}
      {...defined({ onRowAction: onRowClick, onSortChange, sortDescriptor })}
    >
      <DataTableEmpty>
        <FilteredEmpty filtered={filtered} onClear={() => onClearFilters?.()}>
          {t('users.empty')}
        </FilteredEmpty>
      </DataTableEmpty>
    </PagedDataTable>
  )
}
