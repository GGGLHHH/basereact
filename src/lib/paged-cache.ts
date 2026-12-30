import type { QueryClient, QueryKey } from '@tanstack/react-query'
import { partialMatchKey } from '@tanstack/react-query'

import type { PageInfo } from '@/generated/api-types'

// 分页列表写完之后,缓存里的每一页怎么跟上。什么写操作用哪几个见 .claude/skills/optimistic-cache-updates。

/**
 * 账号、成员列表读的是搜索投影,写完约 1 秒才跟上(后端的发件箱 1 秒轮一次,再投递、落库),多留一点。
 * 这期间去取,拿到的还是写之前的样子,而且算新鲜,几分钟内不会再取。
 */
export const PROJECTION_LAG_MS = 2500

interface CachedPage {
  items: { id: string }[]
  page_info: PageInfo
}

/** 列表请求里不影响「有哪些行」的参数;除了这些还给了别的,就是有筛选条件。 */
const PAGING_PARAMS: ReadonlySet<string> = new Set(['order', 'page', 'size', 'sort_by'])

/** 缓存 key 的最后一段是列表的请求参数。没有筛选的列表一定算着每一行;有筛选的,只有后端知道算没算。 */
function isFiltered(queryKey: QueryKey): boolean {
  const request = queryKey.at(-1)
  return (
    typeof request === 'object' &&
    request !== null &&
    Object.entries(request).some(([name, value]) => value !== undefined && !PAGING_PARAMS.has(name))
  )
}

function countBy(info: PageInfo, change: number): PageInfo {
  if (info.mode !== 'offset' || info.total == null) {
    return info
  }
  const total = Math.max(0, info.total + change)
  return { ...info, total, total_pages: Math.ceil(total / info.size) }
}

/**
 * 就地改 `queryKey` 下缓存着的每一页。正在重取的先停掉:它带回来的是写之前的样子,会盖掉刚改的
 * (该补的由 refetchAfterWrite 补)。还没有数据的不停,停了就没有人再取,页面一直空着。
 */
function patchPages(
  queryClient: QueryClient,
  queryKey: QueryKey,
  patch: (page: CachedPage, queryKey: QueryKey) => CachedPage,
): void {
  for (const query of queryClient.getQueryCache().findAll({ queryKey })) {
    if (query.state.data === undefined) {
      continue
    }
    void query.cancel({ revert: true })
    queryClient.setQueryData<CachedPage>(query.queryKey, page =>
      page === undefined ? page : patch(page, query.queryKey),
    )
  }
}

/**
 * 删掉的一行从每一页里拿掉,总数跟着减。总数不减的话,删空的一页会被当成「后面的行正在补上来」,一直转圈。
 */
export function removeFromPages(queryClient: QueryClient, queryKey: QueryKey, id: string): void {
  patchPages(queryClient, queryKey, (page, key) => {
    const items = page.items.filter(row => row.id !== id)
    const isCounted = items.length < page.items.length || !isFiltered(key)
    return { ...page, items, page_info: countBy(page.page_info, isCounted ? -1 : 0) }
  })
}

/** 等着投影跟上再重取的(每个 QueryClient 一份)。 */
const waiting = new WeakMap<
  QueryClient,
  { queryKeys: readonly QueryKey[]; timer: ReturnType<typeof setTimeout> }
>()

/**
 * 写完之后,读投影的列表(`queryKeys` 下的)等投影跟上再统一失效:正在看的重取一次,没在看的标旧。
 * 在那之前靠已经补好的缓存显示,不标旧 —— 标旧的列表一挂上就去取,拿到的是写之前的样子。
 *
 * 又写了一次就重新计时,攒着一起取:各等各的话,前一次到点时后一次写的还没跟上,取回来会把它冲掉。
 */
export function refetchAfterWrite(queryClient: QueryClient, queryKeys: readonly QueryKey[]): void {
  const before = waiting.get(queryClient)
  clearTimeout(before?.timer)
  const all = [...(before?.queryKeys ?? []), ...queryKeys]
  const timer = setTimeout(() => {
    waiting.delete(queryClient)
    void queryClient.invalidateQueries({
      predicate: query => all.some(queryKey => partialMatchKey(query.queryKey, queryKey)),
    })
  }, PROJECTION_LAG_MS)
  waiting.set(queryClient, { queryKeys: all, timer })
}
