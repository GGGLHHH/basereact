import { queryOptions, useQuery } from '@tanstack/react-query'

import type { RoleView } from '@/generated/api-types'
import { listRoles as listRolesApi } from '@/generated/client'
import { queryKeys } from '@/lib/query-keys'
import { probeHeaders } from '@/lib/route-query'
import type { BaseInfiniteListOptions } from '@/lib/use-infinite-list'
import { useInfiniteCursorList } from '@/lib/use-infinite-list'

// 全量角色目录(小而有界,单页返回)。用于按名→id 映射(编辑页回填用户当前角色)。
// 页面 hook 和路由 loader 共用(见 lib/route-query.ts)。
export const rolesQueryOptions = queryOptions({
  queryFn: ({ meta }) => listRolesApi({}, probeHeaders(meta)).then(res => res.items),
  queryKey: queryKeys.roles.list(),
})

export function useRoles(options?: { enabled?: boolean }) {
  return useQuery({ ...rolesQueryOptions, enabled: options?.enabled ?? true })
}

/**
 * 无限角色候选(游标),给 role-infinite-select。后端一次返回全量存活角色
 * (has_more=false),故实际单页;无服务端角色搜索,过滤在前端做(见 role-infinite-select)。
 */
export function useInfiniteRoleOptions(options: BaseInfiniteListOptions = {}) {
  return useInfiniteCursorList<RoleView>({
    ...options,
    queryKey: queryKeys.roles.optionsInfiniteList(),
    queryFn: ({ limit, cursor, signal }) =>
      listRolesApi({ query: { cursor: cursor ?? '', size: limit }, signal }).then(res => ({
        items: res.items,
        nextCursor:
          res.page_info.mode === 'cursor' ? (res.page_info.next_cursor ?? undefined) : undefined,
      })),
  })
}
