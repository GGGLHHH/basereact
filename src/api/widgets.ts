import { useQuery } from '@tanstack/react-query'

import type { ListWidgetsQuery } from '@/generated/api-types'
import { listWidgets as listWidgetsApi } from '@/generated/client'
import { queryKeys } from '@/lib/query-keys'

export function useWidgets(request?: ListWidgetsQuery, options?: { enabled?: boolean }) {
  return useQuery({
    enabled: options?.enabled ?? true,
    queryFn: ({ signal }) => listWidgetsApi({ query: request, signal }),
    queryKey: queryKeys.widgets.list(request),
  })
}
