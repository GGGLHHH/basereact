import type { QueryClient } from '@tanstack/react-query'
import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import { memberListsOf, memberRow } from '@/api/members'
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
  UserResponse,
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
import {
  addToPages,
  catchUp,
  isLatestAnswer,
  patchRow,
  refetchAfterWrite,
  removeFromPages,
  startWrite,
} from '@/lib/paged-cache'
import { queryKeys } from '@/lib/query-keys'
import { probeHeaders } from '@/lib/route-query'

// 平台租户管理(平台级 tenants:admin)。先用返回值补好缓存,页面当场就对,再取一次校正。组织列表和详情读源表,没有滞后;
// 成员列表读的是搜索投影,写完约 1 秒才跟上,等它跟上再重取(lib/paged-cache.ts)。

function patchTenantInLists(queryClient: QueryClient, tenant: TenantView): void {
  queryClient.setQueriesData<Page_TenantView>({ queryKey: queryKeys.tenants.lists() }, old =>
    old ? { ...old, items: old.items.map(t => (t.id === tenant.id ? tenant : t)) } : old,
  )
}

/** 「我的组织」变了,立刻重取:侧栏的切换器一直挂着,只标旧的话等不到「下次访问」。它读源表,没有滞后。 */
function myTenantsChanged(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: queryKeys.auth.tenants() })
}

/** 某个组织的成员变了:重取它的成员表,还有本租户的「成员」页 —— 不确定是不是同一个组织,一起。 */
function tenantMembersChanged(queryClient: QueryClient, tenantId: string, userId: string): void {
  refetchAfterWrite(queryClient, [queryKeys.tenants.members(tenantId), queryKeys.members.lists()])
  const me = queryClient.getQueryData<UserResponse | null>(queryKeys.admin.auth.me())
  if (me?.id === userId) {
    myTenantsChanged(queryClient)
  }
}

// 列表、详情的 options 由页面 hook 和路由 loader 共用:同一个 key、同一个请求(见 lib/route-query.ts)。
export function tenantsQueryOptions(request?: ListTenantsQuery) {
  return queryOptions({
    // 不接 signal:建好组织马上跳去详情,这时刚发出去的重取要让它跑完,返回时直接用。
    queryFn: ({ meta }) => listTenantsApi({ query: request }, probeHeaders(meta)),
    queryKey: queryKeys.tenants.list(request),
  })
}

export function useTenants(request?: ListTenantsQuery) {
  return useQuery({ ...tenantsQueryOptions(request), placeholderData: keepPreviousData })
}

export function tenantQueryOptions(id: string) {
  return queryOptions({
    queryFn: ({ meta }) => getTenantApi({ path: { id } }, probeHeaders(meta)),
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
      // 自己可能就在这个组织里:改了名、停用或恢复,切换器都要跟着变。
      myTenantsChanged(queryClient)
    },
  })
}

/** 组织详情里成员表一打开看的那一页(= 后端默认排序:账号创建时间倒序)。路由 loader 先取的也是它。 */
export const FIRST_MEMBERS_PAGE = {
  order: 'desc',
  page: 1,
  size: 20,
  sort_by: 'created_at',
} as const satisfies ListTenantMembersQuery

export function tenantMembersQueryOptions(tenantId: string, request?: ListTenantMembersQuery) {
  return queryOptions({
    queryFn: async ({ client, meta, queryKey, signal }) => {
      const path = { id: tenantId }
      const page = await listTenantMembersApi({ path, query: request, signal }, probeHeaders(meta))
      return catchUp(client, queryKey, page)
    },
    queryKey: queryKeys.tenants.memberList(tenantId, request),
  })
}

export function useTenantMembers(tenantId: string, request?: ListTenantMembersQuery) {
  return useQuery({
    ...tenantMembersQueryOptions(tenantId, request),
    placeholderData: keepPreviousData,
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

interface PutTenantMemberInput {
  /** 查过了,他原来不是成员。不给 = 已经是,或者没查成:哪一页都没有他时不当新加的,等重取。 */
  isNew?: boolean
  roles: TenantRoleName[]
  tenantId: string
  userId: string
}

/** 设某账号在某租户里的角色;不是成员就加进去(PUT,全量替换角色)。 */
export function usePutTenantMember() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ roles, tenantId, userId }: PutTenantMemberInput) =>
      putTenantMemberApi({ body: { roles }, path: { id: tenantId, user_id: userId } }),
    onMutate: startWrite,
    onSuccess: (member, { isNew = false, tenantId }, write) => {
      // 同一个人后发起的写已经先回来了:这份是旧的,只等重取。
      const isLatest = isLatestAnswer(queryClient, memberRow(tenantId, member.id), write)
      for (const members of isLatest ? memberListsOf(queryClient, tenantId) : []) {
        if (!patchRow(queryClient, members, member.id, savedOver(member)) && isNew) {
          const newestBy = 'added_at' satisfies MemberSortField
          addToPages(queryClient, members, member, { newestBy })
        }
      }
      tenantMembersChanged(queryClient, tenantId, member.id)
    },
  })
}

export function useRemoveTenantMember() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ tenantId, userId }: { tenantId: string; userId: string }) =>
      removeTenantMemberApi({ path: { id: tenantId, user_id: userId } }),
    onMutate: startWrite,
    onSuccess: (_data, { tenantId, userId }, write) => {
      const isLatest = isLatestAnswer(queryClient, memberRow(tenantId, userId), write)
      for (const members of isLatest ? memberListsOf(queryClient, tenantId) : []) {
        removeFromPages(queryClient, members, userId)
      }
      tenantMembersChanged(queryClient, tenantId, userId)
    },
  })
}
