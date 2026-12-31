import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query'

import type { AuthOutcome } from '@/generated/api-types'
import { listAuthEvents, statsAuthEvents } from '@/generated/client'
import { queryKeys } from '@/lib/query-keys'
import { probeHeaders } from '@/lib/route-query'

// 统计和近期事件各取一次快照,不轮询:之后的事件由 SSE 逐条送来。每次打开页面都重新取(refetchOnMount: 'always'):
// 离开期间的事件不在上次的快照里,新连上的事件流也不会补发,用缓存就漏了。

/** dashboard 聚合(KPI/时序/分布)基线快照,取一次。之后的鲜度由 SSE 流叠加(useLiveStats)。 */
export function useAuthEventsStats() {
  return useQuery({
    queryKey: queryKeys.authEvents.stats(),
    queryFn: ({ signal }) => statsAuthEvents({ signal }),
    refetchOnMount: 'always',
  })
}

/**
 * 近期事件基线快照(**事件流初始种子**,喂 tape/KPI 叠加),取一次。
 * 明说要 cursor 首页:不给的话后端按数字分页,取完 `size` 条还要把全表数一遍,而这里用不到总数。
 */
export function useAuthEventsList(size = 80) {
  return useQuery({
    queryKey: queryKeys.authEvents.recent(size),
    queryFn: ({ signal }) => listAuthEvents({ query: { cursor: '', size }, signal }),
    placeholderData: keepPreviousData,
    refetchOnMount: 'always',
  })
}

interface AuthEventsPage {
  page: number
  size: number
  q: string
  outcome: 'all' | AuthOutcome
}

/** 页面 hook 和路由 loader 共用(见 lib/route-query.ts)。 */
export function authEventsPageQueryOptions(f: AuthEventsPage) {
  const q = f.q.trim() || undefined
  const outcome = f.outcome === 'all' ? undefined : f.outcome
  return queryOptions({
    queryKey: queryKeys.authEvents.list({ outcome, page: f.page, q, size: f.size }),
    queryFn: ({ meta, signal }) =>
      listAuthEvents(
        {
          query: {
            page: f.page,
            size: f.size,
            with_total: true,
            ...(q !== undefined ? { q } : {}),
            ...(outcome !== undefined ? { outcome } : {}),
          },
          signal,
        },
        probeHeaders(meta),
      ),
  })
}

/**
 * 事件表:**服务端**过滤(`q` 联合模糊搜 actor/identifier/ip 子串 + `outcome` 状态)+ offset 分页 + total。
 *  全历史检索,取代前端对近期流(≤200 条)的内存过滤/切片。`q`/`outcome` 为空即不过滤。
 */
export function useAuthEventsPage(f: AuthEventsPage) {
  return useQuery({ ...authEventsPageQueryOptions(f), placeholderData: keepPreviousData })
}
