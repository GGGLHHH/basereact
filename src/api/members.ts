import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import { currentTenantId } from '@/api/auth'
import { savedOver } from '@/api/users'
import type {
  AddMemberRequest,
  ListMembersQuery,
  MemberSortField,
  TenantRoleName,
} from '@/generated/api-types'
import {
  addMember as addMemberApi,
  listMembers as listMembersApi,
  removeMember as removeMemberApi,
  setMemberRoles as setMemberRolesApi,
} from '@/generated/client'
import {
  addToPages,
  catchUp,
  patchRow,
  refetchAfterWrite,
  removeFromPages,
} from '@/lib/paged-cache'
import { queryKeys } from '@/lib/query-keys'
import { probeHeaders } from '@/lib/route-query'

// 本租户成员(租户级 members:read / members:admin)。租户来自 token,请求里不带 tenant_id。
// 列表读的是搜索投影,写完约 1 秒才跟上:先用返回值补好缓存,页面当场就对,等投影跟上再重取校正(lib/paged-cache.ts)。

/** 成员变了要重取的列表。平台管理员可能也看过同一个租户的「租户管理 → 成员」,那边一起。 */
const MEMBER_LISTS = [queryKeys.members.lists(), queryKeys.tenants.allMembers()]

/** 页面 hook 和路由 loader 共用(见 lib/route-query.ts)。 */
export function membersQueryOptions(request?: ListMembersQuery) {
  return queryOptions({
    queryFn: async ({ client, meta, queryKey, signal }) =>
      catchUp(
        client,
        queryKey,
        await listMembersApi({ query: request, signal }, probeHeaders(meta)),
      ),
    queryKey: queryKeys.members.list(request),
  })
}

export function useMembers(request?: ListMembersQuery) {
  return useQuery({
    ...membersQueryOptions(request),
    // 翻页 / 搜索时保留上一页行,避免整表闪空。只在同一个组织里生效:切换组织时全部查询被
    // resetQueries 清成无数据(lib/session-sync.ts),后台壳又按组织 id 重新挂载页面(-shell-layout.tsx),
    // 新的 observer 没有「上一页」可留,旧组织的行不会被当成占位显示出来。
    placeholderData: keepPreviousData,
  })
}

/**
 * 写成员的几个操作共用:`patch` 用返回的结果当场补好缓存,再等投影跟上重取。
 *
 * 成员列表的 key 不分组织(在哪个组织由会话定)。结果回来之前别的标签页可能已经切走了,缓存里是另一个组织的列表:
 * 那就不补,只重取。
 */
function useMemberWrite<TData, TVariables>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  patch: (data: TData, variables: TVariables) => void,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onMutate: () => currentTenantId(queryClient),
    onSuccess: (data, variables, tenantId) => {
      if (tenantId === currentTenantId(queryClient)) {
        patch(data, variables)
      }
      refetchAfterWrite(queryClient, MEMBER_LISTS)
    },
  })
}

/** 按用户名把已有账号加进本租户。404 account_not_found / 409 已是成员由调用方按 code 提示。 */
export function useAddMember() {
  const queryClient = useQueryClient()
  return useMemberWrite(
    (request: AddMemberRequest) => addMemberApi({ body: request }),
    member => {
      const newestBy = 'added_at' satisfies MemberSortField
      addToPages(queryClient, queryKeys.members.lists(), member, { newestBy })
    },
  )
}

/** 改本租户里的角色(全量替换)。返回更新后的成员。 */
export function useSetMemberRoles() {
  const queryClient = useQueryClient()
  return useMemberWrite(
    ({ userId, roles }: { userId: string; roles: TenantRoleName[] }) =>
      setMemberRolesApi({ body: { roles }, path: { user_id: userId } }),
    member => {
      patchRow(queryClient, queryKeys.members.lists(), member.id, savedOver(member))
    },
  )
}

/** 移出本租户(账号本身不删;他在本租户的会话被吊销)。 */
export function useRemoveMember() {
  const queryClient = useQueryClient()
  return useMemberWrite(
    (userId: string) => removeMemberApi({ path: { user_id: userId } }),
    (_data, userId) => removeFromPages(queryClient, queryKeys.members.lists(), userId),
  )
}
