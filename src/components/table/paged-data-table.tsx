import type { DataTableProps } from '@gedatou/cadenza-ui'
import { DataTableError, DataTableLoadingOverlay, DataTableRetry } from '@gedatou/cadenza-ui'
import { useTranslation } from 'react-i18next'

import { AppDataPagination } from './app-data-pagination'
import { AutoFitDataTable } from './auto-fit-data-table'
import type { PagedTableProps } from './pagination'

type PagedDataTableProps<T> = PagedTableProps<T> &
  Omit<DataTableProps<T>, 'isError' | 'isLoading' | 'items' | 'onRetry'>

/**
 * 数字分页的列表:表格 + 分页条,连同每个列表都要的加载 / 失败态。
 *
 * 失败态统一在这里接:请求失败显示「加载失败 + 重试」,不会落成空表文案(空表的意思是「真的没有数据」)。
 * 「没有数据」的文案各列表不同,由调用方用插槽给:`<DataTableEmpty>`。
 */
export function PagedDataTable<T>({
  children,
  data,
  isError,
  isLoading,
  limit,
  onLimitChange,
  onPageChange,
  onRetry,
  page,
  total,
  ...table
}: PagedDataTableProps<T>) {
  const { t } = useTranslation('common')

  return (
    <>
      <AutoFitDataTable<T>
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 泛型上的剩余属性,TypeScript 算不出就是 DataTableProps<T>
        {...(table as DataTableProps<T>)}
        isError={isError}
        // 有数据、这一页却是空的:这一页的刚删完,后面的正在补上来。
        isLoading={isLoading || (!isError && data.length === 0 && total > 0)}
        items={data}
        onRetry={onRetry}
      >
        {children}
        <DataTableLoadingOverlay>{t('loading.loading')}</DataTableLoadingOverlay>
        <DataTableError>
          {t('loading.failed')}
          <DataTableRetry>{t('action.retry')}</DataTableRetry>
        </DataTableError>
      </AutoFitDataTable>
      {/* 分页条是表格的兄弟节点(cadenza 的 DataTable 不管分页)。 */}
      <AppDataPagination
        count={data.length}
        limit={limit}
        page={page}
        total={total}
        onLimitChange={onLimitChange}
        onPageChange={onPageChange}
      />
    </>
  )
}
