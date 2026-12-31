import { keepPreviousData, queryOptions, useQuery } from '@tanstack/react-query'

import type { ListWidgetsQuery } from '@/generated/api-types'
import { listWidgets as listWidgetsApi } from '@/generated/client'
import { queryKeys } from '@/lib/query-keys'
import { probeHeaders } from '@/lib/route-query'

/** 页面 hook 和路由 loader 共用(见 lib/route-query.ts)。 */
export function widgetsQueryOptions(request?: ListWidgetsQuery) {
  return queryOptions({
    queryFn: ({ meta, signal }) => listWidgetsApi({ query: request, signal }, probeHeaders(meta)),
    queryKey: queryKeys.widgets.list(request),
  })
}

export function useWidgets(request?: ListWidgetsQuery, options?: { enabled?: boolean }) {
  return useQuery({
    ...widgetsQueryOptions(request),
    enabled: options?.enabled ?? true,
    // 翻页时保留上一页的行,整张表不闪空、总数不闪成 0。
    placeholderData: keepPreviousData,
  })
}
