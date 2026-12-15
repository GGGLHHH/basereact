import { DataTableEmpty } from '@gedatou/cadenza-ui'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { PagedDataTable } from '@/components/table/paged-data-table'
import type { PagedTableProps } from '@/components/table/pagination'
import type { MemberView } from '@/generated/api-types'
import { defined } from '@/lib/defined'

import type { MemberRowActions } from './member-table-columns'
import { createMemberColumns } from './member-table-columns'

interface MemberTableProps extends MemberRowActions, PagedTableProps<MemberView> {
  /** 不撑满剩余高度时给固定上限(组织详情页里成员表下面还有别的内容)。 */
  maxHeight?: number | undefined
  /** 当前登录账号:自己那一行不出操作按钮。 */
  currentUserId?: string | undefined
}

// 纯展示:数据 / 分页 / 操作 handler 都由调用方注入。本租户「成员」页与平台「租户详情」共用。
// 没传操作 handler(无 members:admin)就没有操作列。
export function MemberTable({
  canManage,
  currentUserId,
  maxHeight,
  onEditRoles,
  onRemove,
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
      {...defined({ maxHeight })}
    >
      <DataTableEmpty>{t('members.empty')}</DataTableEmpty>
    </PagedDataTable>
  )
}
