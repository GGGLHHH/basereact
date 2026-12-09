import type { PageInfo } from '@/generated/api-types'

export interface OffsetPage {
  limit: number
  page: number
  total: number
}

// ACL:后端 PageInfo(判别联合 offset|cursor)→ 数字分页器(DataPagination/DataTable)
// 要的扁平 {page, limit, total}。把「union 窄化 + 字段改名 size→limit + total 可空兜 0」
// 收敛到一处,免每个列表页手搓 `'total' in pageInfo` 那套。
//
// 数字分页器只服务 offset 列表;cursor(has_more/next_cursor,无页码/总数)表达不了
// → fail-loud,dev 期立刻抓误用。info 为 undefined(加载中/无数据)兜零集,让
// 分页器停在首页空态(DataPagination 视 total=0 为「未加载完」,不踩 page)。
export function toDataPagination(info: PageInfo | undefined): OffsetPage {
  if (!info) {
    return { limit: 20, page: 1, total: 0 }
  }
  if (info.mode !== 'offset') {
    throw new Error(`toDataPagination: 数字分页器只支持 offset 模式,收到 mode=${info.mode}`)
  }
  return { limit: info.size, page: info.page, total: info.total ?? 0 }
}

/** 列表查询的结果,按表格要的形状:这一页的行 + 加载 / 失败状态 + 总数。 */
export interface PagedTableState<T> {
  data: T[]
  /** 没有任何可显示的数据、而且最近一次请求失败了。后台重取失败但手上还有旧数据时是 false(继续显示旧数据)。 */
  isError: boolean
  isLoading: boolean
  onRetry: () => void
  total: number
}

/** 分页条的受控值与回调。 */
export interface PagedTableControls {
  limit: number
  page: number
  onLimitChange: (limit: number) => void
  onPageChange: (page: number) => void
}

export type PagedTableProps<T> = PagedTableState<T> & PagedTableControls

interface PagedQuery<T> {
  data: { items: T[], page_info: PageInfo } | undefined
  isError: boolean
  isPending: boolean
  refetch: () => Promise<unknown>
}

/** 分页列表的 useQuery 结果 → 表格 props,整个展开给表格:`<UserTable {...pagedTableState(users)} />`。 */
export function pagedTableState<T>(query: PagedQuery<T>): PagedTableState<T> {
  return {
    data: query.data?.items ?? [],
    isError: query.isError && query.data === undefined,
    isLoading: query.isPending,
    onRetry: () => void query.refetch(),
    total: toDataPagination(query.data?.page_info).total,
  }
}

/**
 * 翻页 / 改每页行数 → 对 search(或局部 state)的补丁。改每页行数回第 1 页。
 * `update` 必须是**合并**补丁(`{ ...prev, ...patch }`):整体替换会把搜索词和筛选条件一起抹掉。
 */
export function pageHandlers(
  update: (patch: { page: number, size?: number }) => void,
): Pick<PagedTableControls, 'onLimitChange' | 'onPageChange'> {
  return {
    onLimitChange: size => update({ page: 1, size }),
    onPageChange: page => update({ page }),
  }
}
