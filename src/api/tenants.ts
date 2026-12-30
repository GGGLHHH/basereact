import type { QueryClient } from '@tanstack/react-query'
import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import { savedOver } from '@/api/users'
import type {
  AdminUserView,
  CreateTenantRequest,
  ListTenantMembersQuery,
  ListTenantsQuery,
  MemberSortField,
  MemberView,
  Page_TenantView,
  TenantRoleName,
  TenantView,
  UpdateTenantRequest,
} from '@/generated/api-types'
import {
  createTenant as createTenantApi,
  getTenant as getTenantApi,
  listTenantMembers as listTenantMembersApi,
  listTenants as listTenantsApi,
  putTenantMember as putTenantMemberApi,
  removeTenantMember as removeTenantMemberApi,
  updateTenant as updateTenantApi,
} from '@/generated/client'
import { addToPages, patchRow, refetchAfterWrite, removeFromPages } from '@/lib/paged-cache'
import { queryKeys } from '@/lib/query-keys'

// 平台租户管理(平台级 tenants:admin)。先用返回值补好缓存,页面当场就对,再取一次校正。组织列表和详情读源表,没有滞后;
// 成员列表读的是搜索投影,写完约 1 秒才跟上,等它跟上再重取(lib/paged-cache.ts)。

function patchTenantInLists(queryClient: QueryClient, tenant: TenantView): void {
  queryClient.setQueriesData<Page_TenantView>({ queryKey: queryKeys.tenants.lists() }, old =>
    old ? { ...old, items: old.items.map(t => (t.id === tenant.id ? tenant : t)) } : old,
  )
}

/** 某个组织的成员变了:重取它的成员表,还有本租户的「成员」页 —— 不确定是不是同一个组织,一起。 */
function tenantMembersChanged(queryClient: QueryClient, tenantId: string): void {
  refetchAfterWrite(queryClient, [queryKeys.tenants.members(tenantId), queryKeys.members.lists()])
  markMyTenantsStale(queryClient)
}

// 平台管理员自己也可能是这个组织的成员:组织切换器里的名字可能受影响。
function markMyTenantsStale(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: queryKeys.auth.tenants(), refetchType: 'none' })
}

export function useTenants(request?: ListTenantsQuery) {
  return useQuery({
    placeholderData: keepPreviousData,
    queryFn: () => listTenantsApi({ query: request }),
    queryKey: queryKeys.tenants.list(request),
  })
}

// 详情预取(路由 loader)与页面 hook 共用同一 queryFn / key。
export function tenantQueryOptions(id: string) {
  return queryOptions({
    queryFn: () => getTenantApi({ path: { id } }),
    queryKey: queryKeys.tenants.detail(id),
  })
}

export function useTenant(id: string) {
  return useQuery(tenantQueryOptions(id))
}

export function useCreateTenant() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (request: CreateTenantRequest) => createTenantApi({ body: request }),
    onSuccess: tenant => {
      queryClient.setQueryData(queryKeys.tenants.detail(tenant.id), tenant)
      void queryClient.invalidateQueries({ queryKey: queryKeys.tenants.lists() })
    },
  })
}

/** 改名 / 停用 / 恢复(PUT 全量:name + status)。 */
export function useUpdateTenant() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, request }: { id: string; request: UpdateTenantRequest }) =>
      updateTenantApi({ body: request, path: { id } }),
    onSuccess: tenant => {
      patchTenantInLists(queryClient, tenant)
      queryClient.setQueryData(queryKeys.tenants.detail(tenant.id), tenant)
      void queryClient.invalidateQueries({
        queryKey: queryKeys.tenants.lists(),
        refetchType: 'none',
      })
      markMyTenantsStale(queryClient)
    },
  })
}

export function useTenantMembers(tenantId: string, request?: ListTenantMembersQuery) {
  return useQuery({
    placeholderData: keepPreviousData,
    queryFn: () => listTenantMembersApi({ path: { id: tenantId }, query: request }),
    queryKey: queryKeys.tenants.memberList(tenantId, request),
  })
}

/** 列表接口一页最多给这么多。 */
const MAX_PAGE_SIZE = 100

/**
 * 这个账号在这个租户里的成员资料;不是成员 → null。没有按账号查的接口,按用户名搜出来再认 id。
 * 名字太常见、搜出来的一页装不下时,没看见他不等于他不在:抛错,调用方按「没查成」处理。
 */
export async function findTenantMember(
  tenantId: string,
  { id, username }: Pick<AdminUserView, 'id' | 'username'>,
): Promise<MemberView | null> {
  const { items } = await listTenantMembersApi({
    path: { id: tenantId },
    query: { page: 1, q: username, size: MAX_PAGE_SIZE, with_total: false },
  })
  const found = items.find(member => member.id === id)
  if (found === undefined && items.length === MAX_PAGE_SIZE) {
    throw new Error(`too many matches to tell whether ${username} is a member`)
  }
  return found ?? null
}

/** 设某账号在某租户里的角色;不是成员就加进去(PUT,全量替换角色)。 */
export function usePutTenantMember() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      tenantId,
      userId,
      roles,
    }: {
      tenantId: string
      userId: string
      roles: TenantRoleName[]
    }) => putTenantMemberApi({ body: { roles }, path: { id: tenantId, user_id: userId } }),
    onSuccess: (member, { tenantId }) => {
      const members = queryKeys.tenants.members(tenantId)
      // 哪一页都没有他:当新加的放进去。
      if (!patchRow(queryClient, members, member.id, savedOver(member))) {
        const newestBy = 'added_at' satisfies MemberSortField
        addToPages(queryClient, members, member, { newestBy })
      }
      tenantMembersChanged(queryClient, tenantId)
    },
  })
}

export function useRemoveTenantMember() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ tenantId, userId }: { tenantId: string; userId: string }) =>
      removeTenantMemberApi({ path: { id: tenantId, user_id: userId } }),
    onSuccess: (_data, { tenantId, userId }) => {
      removeFromPages(queryClient, queryKeys.tenants.members(tenantId), userId)
      tenantMembersChanged(queryClient, tenantId)
    },
  })
}
