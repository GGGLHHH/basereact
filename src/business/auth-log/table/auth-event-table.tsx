import { DataTableEmpty } from '@gedatou/cadenza-ui'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import type { AuthEvent } from '@/business/auth-log/types'
import { FilteredEmpty } from '@/components/table/filtered-empty'
import { PagedDataTable } from '@/components/table/paged-data-table'
import type { PagedTableProps } from '@/components/table/pagination'

import { createAuthEventColumns } from './auth-event-table-columns'

// 单行高。视口 maxHeight 由它 + limit 推导:满页刚好铺满不内滚(翻页负责换页),不满页
// 自然收短不留空。嵌在 dashboard 中段不能用自适应高度(会量到视口底,表在页面很下面时
// 高度被压没),所以显式给高(给了 maxHeight 就不测量)。唯一写死值就是这一档行高。
const ROW_H = 44

// 纯展示:数据/分页由调用方(auth-log 路由)注入。
export function AuthEventTable({
  filtered,
  onClearFilters,
  ...props
}: PagedTableProps<AuthEvent> & {
  /** 有没有筛选条件:空表里的话不一样。 */
  filtered: boolean
  onClearFilters: () => void
}) {
  const { t } = useTranslation('common')
  const columns = useMemo(() => createAuthEventColumns(t), [t])

  return (
    <PagedDataTable
      {...props}
      aria-label={t('authLog.table.title')}
      columns={columns}
      maxHeight={40 + ROW_H * props.limit}
      // virtualized 必须显式开:cadenza 的 rowHeight 只在虚拟化下写进行高
      // (style blockSize),关着的话行是自然高度,上面这条按 ROW_H 推出来的
      // maxHeight 就对不上「满页刚好铺满不内滚」了。
      rowHeight={ROW_H}
      virtualized
    >
      <DataTableEmpty>
        <FilteredEmpty filtered={filtered} onClear={onClearFilters}>
          {t('authLog.table.empty')}
        </FilteredEmpty>
      </DataTableEmpty>
    </PagedDataTable>
  )
}
