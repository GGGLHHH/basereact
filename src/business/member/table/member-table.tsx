import type { SortDescriptor } from '@gedatou/cadenza-ui'
import { DataTableEmpty } from '@gedatou/cadenza-ui'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { FilteredEmpty } from '@/components/table/filtered-empty'
import { PagedDataTable } from '@/components/table/paged-data-table'
import type { PagedTableProps } from '@/components/table/pagination'
import type { MemberView } from '@/generated/api-types'
import { defined } from '@/lib/defined'

import type { MemberRowActions } from './member-table-columns'
import { createMemberColumns } from './member-table-columns'

interface MemberTableProps extends MemberRowActions, PagedTableProps<MemberView> {
  /** 有没有筛选条件:空表里的话不一样。 */
  filtered?: boolean
  onClearFilters?: (() => void) | undefined
  /** 不撑满剩余高度时给固定上限(组织详情页里成员表下面还有别的内容)。 */
  maxHeight?: number | undefined
  /** 当前登录账号:自己那一行不出操作按钮。 */
  currentUserId?: string | undefined
  /** 当前排序(受控);「加入时间」列可点表头排序。默认排序(账号创建时间)不在表上,不标。 */
  sortDescriptor?: SortDescriptor | undefined
  onSortChange?: ((descriptor: SortDescriptor) => void) | undefined
}

// 纯展示:数据 / 分页 / 操作 handler 都由调用方注入。本租户「成员」页与平台「租户详情」共用。
// 没传操作 handler(无 members:admin)就没有操作列。
export function MemberTable({
  filtered = false,
  onClearFilters,
  canManage,
  currentUserId,
  maxHeight,
  onEditRoles,
  onRemove,
  onSortChange,
  sortDescriptor,
  ...paged
}: MemberTableProps) {
  const { t } = useTranslation('common')
  const hasActions = Boolean(onEditRoles || onRemove)
  const columns = useMemo(
    () =>
      createMemberColumns(
        t,
        hasActions ? { onEditRoles, onRemove, canManage } : undefined,
        currentUserId,
      ),
    [t, hasActions, onEditRoles, onRemove, canManage, currentUserId],
  )

  return (
    <PagedDataTable
      {...paged}
      aria-label={t('members.tableLabel')}
      columns={columns}
      {...defined({ maxHeight, onSortChange, sortDescriptor })}
    >
      <DataTableEmpty>
        <FilteredEmpty filtered={filtered} onClear={() => onClearFilters?.()}>
          {t('members.empty')}
        </FilteredEmpty>
      </DataTableEmpty>
    </PagedDataTable>
  )
}
