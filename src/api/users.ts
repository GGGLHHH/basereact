import type { QueryClient, QueryKey } from '@tanstack/react-query'
import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import type {
  AdminUserView,
  CreateUserRequest,
  ListUsersQuery,
  UpdateUserRequest,
} from '@/generated/api-types'
import {
  createUser as createUserApi,
  deleteUser as deleteUserApi,
  getUser as getUserApi,
  listUsers as listUsersApi,
  resetUserPassword as resetUserPasswordApi,
  setUserRoles as setUserRolesApi,
  updateUser as updateUserApi,
} from '@/generated/client'
import { defined } from '@/lib/defined'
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
import type { BaseInfiniteListOptions } from '@/lib/use-infinite-list'
import { useInfiniteCursorList } from '@/lib/use-infinite-list'

// 写完先用返回的服务器真值补缓存(列表里的行 + 详情),页面当场就对,再取一次校正:
// - 列表、选人的下拉读的是搜索投影,写完约 1 秒才跟上,等它跟上再重取(lib/paged-cache.ts)。
// - 详情读源表,没有滞后:只标旧、**不立即重取**(refetchType: 'none')—— 编辑页正挂着它,重取只会把刚补的再取一遍。

/** 列着账号的:账号列表、选人的下拉。 */
const ACCOUNT_LISTS = [queryKeys.users.lists(), queryKeys.users.options()]
/** 上面也有账号的名字、邮箱、头像、平台角色的:本租户的成员,平台「租户管理」里各组织的成员。 */
const MEMBER_LISTS = [queryKeys.members.lists(), queryKeys.tenants.allMembers()]

/** 组件列表上有创建人的用户名。它读源表,没有滞后,等下次进去再取。 */
function creatorNamesChanged(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: queryKeys.widgets.lists(), refetchType: 'none' })
}

/**
 * 用写接口返回的行换掉列表里的那一行。显示名和头像属于资料,这些接口并不改它们,返回的可能是空的
 * (后端分进程部署时,管账号的进程查不到资料):空着就留原来的。
 */
export function savedOver<T extends Pick<AdminUserView, 'avatar_url' | 'display_name'>>(
  saved: T,
): (row: T) => T {
  return row => ({
    ...saved,
    avatar_url: saved.avatar_url ?? row.avatar_url ?? null,
    display_name: saved.display_name ?? row.display_name ?? null,
  })
}

/** 改好了一个账号(账号字段、角色,还有资料里的显示名和头像):列表里的行和详情当场跟上。 */
export function accountChanged(
  queryClient: QueryClient,
  id: string,
  patch: (user: AdminUserView) => AdminUserView,
): void {
  const detail = queryKeys.users.detail(id)
  const known = queryClient.getQueryData<AdminUserView>(detail)
  patchRow(queryClient, queryKeys.users.lists(), id, patch, known)
  queryClient.setQueryData<AdminUserView>(detail, known && patch(known))
  void queryClient.invalidateQueries({ queryKey: detail, refetchType: 'none' })
  refetchAfterWrite(queryClient, [...ACCOUNT_LISTS, ...MEMBER_LISTS])
}

/** 一个账号的几种写(账号字段、角色、资料、删除)谁先谁后,记在这一行上(见 startWrite)。 */
export function accountRow(id: string): QueryKey {
  return ['account', id]
}

/** 账号变了,手上的结果却是旧的(后发起的写已经先回来了),不拿它补:详情现取一份,列表照常等投影跟上。 */
export function accountOutdated(queryClient: QueryClient, id: string): void {
  void queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(id) })
  refetchAfterWrite(queryClient, [...ACCOUNT_LISTS, ...MEMBER_LISTS])
}

/** 账号存好了,用返回的整个账号补缓存。编辑页上账号和角色各存各的,返回的却都是整个账号:先发起的可能后回来。 */
function accountSaved(queryClient: QueryClient, user: AdminUserView, write: number): void {
  if (isLatestAnswer(queryClient, accountRow(user.id), write)) {
    accountChanged(queryClient, user.id, savedOver(user))
  } else {
    accountOutdated(queryClient, user.id)
  }
}

// 列表、详情的 options 由页面 hook 和路由 loader 共用:同一个 key、同一个请求(见 lib/route-query.ts)。
export function usersQueryOptions(request?: ListUsersQuery) {
  return queryOptions({
    queryFn: async ({ client, meta, queryKey, signal }) =>
      catchUp(client, queryKey, await listUsersApi({ query: request, signal }, probeHeaders(meta))),
    queryKey: queryKeys.users.list(request),
  })
}

export function useUsers(request?: ListUsersQuery, options?: { enabled?: boolean }) {
  return useQuery({
    ...usersQueryOptions(request),
    enabled: options?.enabled ?? true,
    // 翻页/改页长时保留上一页行,避免整表闪空 + loading 覆盖层(新 key 时 isPlaceholderData 而非 isPending)。
    placeholderData: keepPreviousData,
  })
}

export function userQueryOptions(id: string) {
  return queryOptions({
    queryFn: ({ meta }) => getUserApi({ path: { id } }, probeHeaders(meta)),
    queryKey: queryKeys.users.detail(id),
  })
}

export function useUser(id: string, options?: { enabled?: boolean }) {
  return useQuery({
    ...userQueryOptions(id),
    enabled: options?.enabled ?? Boolean(id),
  })
}

export function useCreateUser() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (request: CreateUserRequest) => createUserApi({ body: request }),
    onSuccess: user => {
      addToPages(queryClient, queryKeys.users.lists(), user)
      refetchAfterWrite(queryClient, ACCOUNT_LISTS)
    },
  })
}

export function useUpdateUser() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, request }: { id: string; request: UpdateUserRequest }) =>
      updateUserApi({ body: request, path: { id } }),
    onMutate: startWrite,
    onSuccess: (user, _variables, write) => {
      accountSaved(queryClient, user, write)
      creatorNamesChanged(queryClient)
    },
  })
}

/**
 * 丢掉删掉的账号的详情缓存:留着的话,删除后浏览器后退,详情页的 loader 会从缓存把他又放出来。
 *
 * 详情正开着(就是在详情页里删的)就等它离开再丢。当场丢,页面在跳回列表之前会空一下,还会再取一次注定 404 的详情。
 */
function forgetUser(queryClient: QueryClient, id: string): void {
  const cache = queryClient.getQueryCache()
  const detail = cache.find({ exact: true, queryKey: queryKeys.users.detail(id) })
  if (detail === undefined) {
    return
  }
  if (detail.getObserversCount() === 0) {
    cache.remove(detail)
    return
  }
  const stop = cache.subscribe(({ query, type }) => {
    if (query === detail && type === 'observerRemoved' && detail.getObserversCount() === 0) {
      stop()
      cache.remove(detail)
    }
  })
}

export function useDeleteUser() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteUserApi({ path: { id } }),
    onMutate: startWrite,
    onSuccess: (_data, id, write) => {
      // 先发起、还没回来的保存,回来时别又把他补上去。
      isLatestAnswer(queryClient, accountRow(id), write)
      removeFromPages(queryClient, queryKeys.users.lists(), id)
      forgetUser(queryClient, id)
      refetchAfterWrite(queryClient, [...ACCOUNT_LISTS, ...MEMBER_LISTS])
      creatorNamesChanged(queryClient)
    },
  })
}

// 角色是独立端点(PUT /users/{id}/roles,全量替换)。返回更新后的 AdminUserView。
export function useSetUserRoles() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, roles }: { id: string; roles: string[] }) =>
      setUserRolesApi({ body: { roles }, path: { id } }),
    onMutate: startWrite,
    onSuccess: (user, _variables, write) => {
      accountSaved(queryClient, user, write)
    },
  })
}

// 管理员重置密码(POST /users/{id}/password,无需旧密码)。返回 void。
export function useResetUserPassword() {
  return useMutation({
    mutationFn: ({ id, newPassword }: { id: string; newPassword: string }) =>
      resetUserPasswordApi({ body: { new_password: newPassword }, path: { id } }),
  })
}

export interface UseInfiniteUserOptionsOptions extends BaseInfiniteListOptions {
  /** Username substring (ILIKE). Blank input is normalized to undefined. */
  search?: string | undefined
}

/**
 * Infinite user options for select-like UI, keyset (cursor) paginated.
 *
 * `list_users` picks its mode by the `cursor` param: an empty `cursor=` seeds the
 * first keyset page (`after=None`), then each response's `next_cursor` walks the
 * rest. The first page sends `cursor: ''` explicitly — the generic hook omits the
 * cursor when there's no page param, so we default it here. Search maps to
 * `username` (the safe substring filter — `q`/display-name search 422s without a
 * search backend).
 */
export function useInfiniteUserOptions(options: UseInfiniteUserOptionsOptions = {}) {
  const { search, ...rest } = options
  const trimmedSearch = search?.trim()
  const username = trimmedSearch === undefined || trimmedSearch === '' ? undefined : trimmedSearch

  return useInfiniteCursorList<AdminUserView, { username?: string | undefined }>({
    ...rest,
    queryKey: queryKeys.users.optionsInfiniteList({ username }),
    queryFn: ({ limit, cursor, signal, username: usernameParam }) =>
      listUsersApi({
        query: {
          size: limit,
          cursor: cursor ?? '',
          ...defined({ username: usernameParam }),
        },
        signal,
      }).then(res => ({
        items: res.items,
        nextCursor:
          res.page_info.mode === 'cursor' ? (res.page_info.next_cursor ?? undefined) : undefined,
      })),
    baseParams: { username },
  })
}
