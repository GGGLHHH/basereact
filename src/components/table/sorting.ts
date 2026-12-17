import type { SortDescriptor } from '@gedatou/cadenza-ui'

import type { SortOrder } from '@/generated/api-types'

// 后端列表的排序(`sort_by` + `order`)↔ 表格表头的 sortDescriptor。排序本身是后端的事:表格只显示当前排序、
// 把表头点击翻译成新的 search,真正的顺序由后端按 sort_by / order 返回(offset 和 cursor 两种分页同序)。
// 只引类型:路由的 validateSearch 会用到这里的常量,它随入口块首屏加载。

/** 排序方向的全部取值(URL search 规整用,见 lib/search-params 的 `oneOf`)。 */
export const SORT_ORDERS = ['asc', 'desc'] as const satisfies readonly SortOrder[]

/** 列表的排序:排序字段 + 方向(URL search / 请求 query 同名同形)。 */
export interface ListSort<F extends string> {
  sort_by: F
  order: SortOrder
}

/**
 * 排序 → 表头的 sortDescriptor(列 id 就是 sort_by 的值)。排序字段不在表的可排序列里
 * (如成员表默认按账号创建时间排,表上没有这一列)→ undefined,表头不标排序。
 */
export function toSortDescriptor(
  sort: ListSort<string>,
  sortableColumns: readonly string[],
): SortDescriptor | undefined {
  if (!sortableColumns.includes(sort.sort_by)) {
    return undefined
  }
  return {
    column: sort.sort_by,
    direction: sort.order === 'asc' ? 'ascending' : 'descending',
  }
}

/**
 * 表头点击 → 对 search 的补丁:新的排序 + 回第 1 页(换了顺序,原来的页码没有意义)。
 * 不在 `sortableColumns` 里的列忽略(表格只会对标了 sortable 的列发事件,这里再守一道)。
 * `update` 同 pageHandlers,必须是**合并**补丁。
 */
export function sortChangeHandler<F extends string>(
  sortableColumns: readonly F[],
  update: (patch: ListSort<F> & { page: number }) => void,
): (descriptor: SortDescriptor) => void {
  return descriptor => {
    const column = sortableColumns.find(field => field === descriptor.column)
    if (column === undefined) {
      return
    }
    update({
      order: descriptor.direction === 'ascending' ? 'asc' : 'desc',
      page: 1,
      sort_by: column,
    })
  }
}
