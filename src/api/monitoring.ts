import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query'

import type { HistoryRange, Service, Severity } from '@/generated/api-types'
import { getMonitoring, getMonitoringHistory, listMonitoringLogs } from '@/generated/client'
import { defined } from '@/lib/defined'
import { queryKeys } from '@/lib/query-keys'
import { probeHeaders } from '@/lib/route-query'

/** 页面轮询间隔。后端每 15 秒存一个实时点,KPI / 表格是现算的,5 秒刷新足够"实时"。 */
const REFRESH_MS = 5000
/** 分钟级数据每分钟落一次盘,1 分钟刷新一次就够。 */
const HISTORY_REFRESH_MS = 60_000

// 报告、历史的 options 由页面 hook 和路由 loader 共用(见 lib/route-query.ts)。
// 过了一轮就算旧(staleTime = 轮询间隔):用全局的 5 分钟的话,离开再回来先看到几分钟前的数,要等下一轮才更新。
export const monitoringQueryOptions = queryOptions({
  queryKey: queryKeys.monitoring.report(),
  queryFn: ({ meta, signal }) => getMonitoring({ signal }, probeHeaders(meta)),
  staleTime: REFRESH_MS,
})

/** 实时报告:定时轮询;切到后台标签页时暂停(react-query 默认不在后台轮询)。 */
export function useMonitoring() {
  return useQuery({
    ...monitoringQueryOptions,
    refetchInterval: REFRESH_MS,
    placeholderData: keepPreviousData,
  })
}

export function monitoringHistoryQueryOptions(range: HistoryRange | null) {
  return queryOptions({
    queryKey: queryKeys.monitoring.history(range),
    queryFn: ({ meta, signal }) =>
      getMonitoringHistory({ query: range === null ? {} : { range }, signal }, probeHeaders(meta)),
    staleTime: HISTORY_REFRESH_MS,
  })
}

/** 历史(24 小时 ~ 1 年)。`range` 为空 = 不查(看实时 1 小时)。 */
export function useMonitoringHistory(range: HistoryRange | null) {
  return useQuery({
    ...monitoringHistoryQueryOptions(range),
    enabled: range !== null,
    refetchInterval: HISTORY_REFRESH_MS,
    placeholderData: keepPreviousData,
  })
}

export interface LogFilters {
  from?: string | undefined
  to?: string | undefined
  level?: Severity | undefined
  service?: Service | undefined
  q?: string | undefined
  requestId?: string | undefined
  page: number
  size: number
}

/** 日志:翻页 / 筛选时保留上一页数据(不闪);第一页 15 秒自动刷新,翻到后面就不刷(免得内容在眼前移位)。 */
export function useMonitoringLogs(f: LogFilters) {
  return useQuery({
    queryKey: queryKeys.monitoring.logs(f),
    queryFn: ({ signal }) =>
      listMonitoringLogs({
        query: defined({
          from: f.from,
          to: f.to,
          level: f.level,
          service: f.service,
          q: f.q,
          request_id: f.requestId,
          page: f.page,
          size: f.size,
        }),
        signal,
      }),
    refetchInterval: f.page === 1 && f.to === undefined ? 15_000 : false,
    placeholderData: keepPreviousData,
  })
}
