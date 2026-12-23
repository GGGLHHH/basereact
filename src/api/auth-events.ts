import { keepPreviousData, useQuery } from '@tanstack/react-query'

import type { AuthOutcome } from '@/generated/api-types'
import { listAuthEvents, statsAuthEvents } from '@/generated/client'

// 各取一次快照,不轮询:之后的事件由 SSE 逐条送来。

export const authEventKeys = {
  all: ['auth-events'] as const,
  lists: () => [...authEventKeys.all, 'list'] as const,
  stats: () => [...authEventKeys.all, 'stats'] as const,
}

/** dashboard 聚合(KPI/时序/分布)基线快照,取一次。之后的鲜度由 SSE 流叠加(useLiveStats)。 */
export function useAuthEventsStats() {
  return useQuery({
    queryKey: authEventKeys.stats(),
    queryFn: () => statsAuthEvents({}),
  })
}

/** 近期事件基线快照(**事件流初始种子**,喂 tape/KPI 叠加),取一次。keyset 首页,size 条。 */
export function useAuthEventsList(size = 80) {
  return useQuery({
    queryKey: [...authEventKeys.lists(), size],
    queryFn: () => listAuthEvents({ query: { size } }),
    placeholderData: keepPreviousData,
  })
}

/**
 * 事件表:**服务端**过滤(`q` 联合模糊搜 actor/identifier/ip 子串 + `outcome` 状态)+ offset 分页 + total。
 *  全历史检索,取代前端对近期流(≤200 条)的内存过滤/切片。`q`/`outcome` 为空即不过滤。
 */
export function useAuthEventsPage(f: {
  page: number
  size: number
  q: string
  outcome: 'all' | AuthOutcome
}) {
  const q = f.q.trim() || undefined
  const outcome = f.outcome === 'all' ? undefined : f.outcome
  return useQuery({
    queryKey: [...authEventKeys.lists(), 'page', f.page, f.size, q ?? '', outcome ?? ''],
    queryFn: () =>
      listAuthEvents({
        query: {
          page: f.page,
          size: f.size,
          with_total: true,
          ...(q !== undefined ? { q } : {}),
          ...(outcome !== undefined ? { outcome } : {}),
        },
      }),
    placeholderData: keepPreviousData,
  })
}
