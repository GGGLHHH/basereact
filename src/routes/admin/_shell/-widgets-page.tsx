import type { DataTableColumn } from '@gedatou/cadenza-ui'
import type { WidgetView } from '@/generated/api-types'
import { DataTableEmpty } from '@gedatou/cadenza-ui'
import { getRouteApi } from '@tanstack/react-router'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { useWidgets } from '@/api/widgets'

import { PagedDataTable } from '@/components/table/paged-data-table'
import { pagedTableState, pageHandlers } from '@/components/table/pagination'
import { formatDateTime } from '@/lib/datetime'

// 组件不在路由文件里,用 getRouteApi 按 id 取同一套类型安全 hooks(免与 ./widgets 互相 import)。
const route = getRouteApi('/admin/_shell/widgets')

export function WidgetsPage() {
  const search = route.useSearch()
  const { page, size } = search
  const navigate = route.useNavigate()
  // 翻页 / 搜索 / 筛选只换 search,留在原位(见 router.tsx 的滚动约定);合并补丁,别的条件不动。
  const update = (patch: Partial<typeof search>) =>
    void navigate({ resetScroll: false, search: prev => ({ ...prev, ...patch }) })
  const { t } = useTranslation('common')
  const widgets = useWidgets({ page, size })

  const columns = useMemo<DataTableColumn<WidgetView>[]>(
    () => [
      {
        id: 'name',
        header: t('widgets.columns.name'),
        rowHeader: true,
        cell: widget => widget.name,
      },
      {
        id: 'created_by',
        header: t('widgets.columns.createdBy'),
        cell: widget => widget.created_by_user?.username ?? '—',
      },
      {
        id: 'created_at',
        header: t('widgets.columns.createdAt'),
        cell: widget => formatDateTime(widget.created_at),
      },
      {
        id: 'updated_at',
        header: t('widgets.columns.updatedAt'),
        cell: widget => formatDateTime(widget.updated_at),
      },
    ],
    [t],
  )

  return (
    <PagedDataTable
      {...pagedTableState(widgets)}
      {...pageHandlers(update)}
      aria-label={t('widgets.tableLabel')}
      columns={columns}
      limit={size}
      page={page}
    >
      <DataTableEmpty>{t('widgets.empty')}</DataTableEmpty>
    </PagedDataTable>
  )
}
