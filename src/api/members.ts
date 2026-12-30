import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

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
import { addToPages, patchRow, refetchAfterWrite, removeFromPages } from '@/lib/paged-cache'
import { queryKeys } from '@/lib/query-keys'

// 本租户成员(租户级 members:read / members:admin)。租户来自 token,请求里不带 tenant_id。
// 列表读的是搜索投影,写完约 1 秒才跟上:先用返回值补好缓存,页面当场就对,等投影跟上再重取校正(lib/paged-cache.ts)。

/** 成员变了要重取的列表。平台管理员可能也看过同一个租户的「租户管理 → 成员」,那边一起。 */
const MEMBER_LISTS = [queryKeys.members.lists(), queryKeys.tenants.allMembers()]

export function useMembers(request?: ListMembersQuery) {
  return useQuery({
    // 翻页 / 搜索时保留上一页行,避免整表闪空。只在同一个组织里生效:切换组织时全部查询被
    // resetQueries 清成无数据(lib/session-sync.ts),后台壳又按组织 id 重新挂载页面(-shell-layout.tsx),
    // 新的 observer 没有「上一页」可留,旧组织的行不会被当成占位显示出来。
    placeholderData: keepPreviousData,
    queryFn: () => listMembersApi({ query: request }),
    queryKey: queryKeys.members.list(request),
  })
}

/** 按用户名把已有账号加进本租户。404 account_not_found / 409 已是成员由调用方按 code 提示。 */
export function useAddMember() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (request: AddMemberRequest) => addMemberApi({ body: request }),
    onSuccess: member => {
      const newestBy = 'added_at' satisfies MemberSortField
      addToPages(queryClient, queryKeys.members.lists(), member, { newestBy })
      refetchAfterWrite(queryClient, MEMBER_LISTS)
    },
  })
}

/** 改本租户里的角色(全量替换)。返回更新后的成员。 */
export function useSetMemberRoles() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ userId, roles }: { userId: string; roles: TenantRoleName[] }) =>
      setMemberRolesApi({ body: { roles }, path: { user_id: userId } }),
    onSuccess: member => {
      patchRow(queryClient, queryKeys.members.lists(), member.id, savedOver(member))
      refetchAfterWrite(queryClient, MEMBER_LISTS)
    },
  })
}

/** 移出本租户(账号本身不删;他在本租户的会话被吊销)。 */
export function useRemoveMember() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (userId: string) => removeMemberApi({ path: { user_id: userId } }),
    onSuccess: (_data, userId) => {
      removeFromPages(queryClient, queryKeys.members.lists(), userId)
      refetchAfterWrite(queryClient, MEMBER_LISTS)
    },
  })
}
