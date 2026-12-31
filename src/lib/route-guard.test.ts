import { QueryClient } from '@tanstack/react-query'
import { isRedirect } from '@tanstack/react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { PUBLIC_SITE } from '@/site'

import { ApiErrorClass, AUTH_PROBE_HEADER } from './api-client'
import { queryKeys } from './query-keys'
import {
  requireAdmin,
  requireAdminGuest,
  requireUser,
  requireUserGuest,
  warmUpAdmin,
} from './route-guard'

const mocks = vi.hoisted(() => ({
  adminGetMe: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  getMe: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  getMyPermissions: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  loadRouteChunk: vi.fn<(route: unknown) => Promise<void> | undefined>(),
  matchRoutes: vi.fn<(...args: unknown[]) => unknown>(),
  openedWithAdminSession: vi.fn<() => boolean>(),
  state: {} as { resolvedLocation?: { pathname: string } | undefined },
}))

vi.mock('@/lib/admin-session', () => ({ openedWithAdminSession: mocks.openedWithAdminSession }))

// route-guard 经 @/api/auth 引 myPermissionsQueryOptions,auth.ts 的其余
// generated 导入也走这个 mock,缺一个命名导出就是 import 期报错——全部补上。
vi.mock('@/generated/client', () => ({
  adminGetMe: mocks.adminGetMe,
  adminLogin: vi.fn(),
  changePassword: vi.fn(),
  deleteMe: vi.fn(),
  getMe: mocks.getMe,
  getMyPermissions: mocks.getMyPermissions,
  listMyTenants: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  logoutAll: vi.fn(),
  register: vi.fn(),
  switchTenant: vi.fn(),
}))

// 守卫在模块内用 matchRoutes 现算匹配链;测试注入假体控制链上的 staticData。
vi.mock('@/lib/global-router', () => ({
  globalRouter: {
    instance: {
      loadRouteChunk: mocks.loadRouteChunk,
      matchRoutes: mocks.matchRoutes,
      // 路由表:测试里拿 id 本身当路由。
      routesById: new Proxy({}, { get: (_target, id) => id }),
      state: mocks.state,
    },
  },
}))

// GuardLocation 只要 pathname/search;匹配结果全由 mock 的 matchRoutes 决定。
const adminHome = { pathname: '/admin/home', search: {} }

// 镜像 getRouter 的默认值:staleTime 决定探针复用,retry 决定失败即终态。
function freshClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 5 * 60 * 1000 } },
  })
}

// 早于默认 staleTime(5min)的写入时间:让种进缓存的数据一上来就是「过期」的。
function staleAt(): number {
  return Date.now() - 10 * 60 * 1000
}

async function caught(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise
    return undefined
  } catch (error) {
    return error
  }
}

function redirectTarget(error: unknown): string | undefined {
  if (!isRedirect(error)) {
    return undefined
  }
  return (error as { options: { to?: string } }).options.to
}

beforeEach(() => {
  mocks.adminGetMe.mockReset()
  mocks.getMe.mockReset()
  mocks.getMyPermissions.mockReset()
  mocks.loadRouteChunk.mockReset()
  mocks.matchRoutes.mockReset()
  mocks.matchRoutes.mockReturnValue([])
})

describe('requireAdmin', () => {
  it('probes with AUTH_PROBE_HEADER, returns me, and reuses the fresh cache', async () => {
    const me = { id: 'u1', roles: ['admin'], username: 'root' }
    mocks.adminGetMe.mockResolvedValue(me)
    const queryClient = freshClient()

    await expect(requireAdmin(queryClient, adminHome)).resolves.toStrictEqual({ me })
    await expect(requireAdmin(queryClient, adminHome)).resolves.toStrictEqual({ me })

    // 第二次命中新鲜缓存,探针只发一次;探针必须带 AUTH_PROBE_HEADER
    // (刷新梯终态 401 才不会命令式跳转)。
    expect(mocks.adminGetMe).toHaveBeenCalledTimes(1)
    const requestOptions = mocks.adminGetMe.mock.calls[0]?.[1] as
      | { headers?: Record<string, string> }
      | undefined
    expect(requestOptions?.headers?.[AUTH_PROBE_HEADER]).toBe('1')
  })

  it('redirects to login on 401 and writes the explicit-anonymous marker', async () => {
    mocks.adminGetMe.mockRejectedValue(new ApiErrorClass('unauthorized', { status: 401 }))
    const queryClient = freshClient()

    const error = await caught(requireAdmin(queryClient, adminHome))
    expect(redirectTarget(error)).toBe('/admin/login')
    expect(queryClient.getQueryData(queryKeys.admin.auth.me())).toBeNull()

    // 后续访问零网络直转登录。
    const again = await caught(requireAdmin(queryClient, adminHome))
    expect(redirectTarget(again)).toBe('/admin/login')
    expect(mocks.adminGetMe).toHaveBeenCalledTimes(1)
  })

  it('redirects to login when the account behind the session is gone', async () => {
    mocks.adminGetMe.mockRejectedValue(
      new ApiErrorClass('gone', { code: 'not_found', status: 404 }),
    )
    const queryClient = freshClient()
    expect(redirectTarget(await caught(requireAdmin(queryClient, adminHome)))).toBe('/admin/login')
    expect(queryClient.getQueryData(queryKeys.admin.auth.me())).toBeNull()
  })

  it('does not take a 404 from a gateway for a missing account', async () => {
    const error = new ApiErrorClass('Not Found', { status: 404 })
    mocks.adminGetMe.mockRejectedValue(error)
    await expect(requireAdmin(freshClient(), adminHome)).rejects.toBe(error)
  })

  it('no_tenant_user_sees_empty_state', async () => {
    // 没有任何有效成员关系、也没有平台角色:后台准入探针 403 tenant_required →
    // 「还没加入任何组织」页,而不是笼统的 403。
    mocks.adminGetMe.mockRejectedValue(
      new ApiErrorClass('A current tenant is required', { code: 'tenant_required', status: 403 }),
    )

    const error = await caught(requireAdmin(freshClient(), adminHome))
    expect(redirectTarget(error)).toBe('/admin/no-tenant')
  })

  it('redirects to the fullscreen 403 page on 403', async () => {
    mocks.adminGetMe.mockRejectedValue(new ApiErrorClass('forbidden', { status: 403 }))

    const error = await caught(requireAdmin(freshClient(), adminHome))
    expect(redirectTarget(error)).toBe('/403')
  })

  it('skips the network probe when the cache says explicitly anonymous', async () => {
    const queryClient = freshClient()
    queryClient.setQueryData(queryKeys.admin.auth.me(), null)

    const error = await caught(requireAdmin(queryClient, adminHome))
    expect(redirectTarget(error)).toBe('/admin/login')
    expect(mocks.adminGetMe).not.toHaveBeenCalled()
  })

  it('rethrows non-auth errors untouched', async () => {
    const boom = new ApiErrorClass('server exploded', { status: 500 })
    mocks.adminGetMe.mockRejectedValue(boom)

    const error = await caught(requireAdmin(freshClient(), adminHome))
    expect(error).toBe(boom)
  })

  it('returns a stale cached me at once and revalidates it in the background', async () => {
    const stale = { id: 'u1', roles: ['admin'], username: 'root' }
    const fresh = { id: 'u1', roles: ['admin'], username: 'renamed' }
    let finishProbe: (value: unknown) => void = () => {}
    mocks.adminGetMe.mockReturnValue(
      new Promise(resolve => {
        finishProbe = resolve
      }),
    )
    const queryClient = freshClient()
    queryClient.setQueryData(queryKeys.admin.auth.me(), stale, { updatedAt: staleAt() })

    // 探针还悬着,守卫已经拿缓存里的用户放行:壳内导航不被探针往返阻塞。
    await expect(requireAdmin(queryClient, adminHome)).resolves.toStrictEqual({ me: stale })
    expect(mocks.adminGetMe).toHaveBeenCalledTimes(1)

    // 后台再验落地后写回缓存。
    finishProbe(fresh)
    await vi.waitFor(() => {
      expect(queryClient.getQueryData(queryKeys.admin.auth.me())).toStrictEqual(fresh)
    })
  })

  it('swallows a failed background revalidation and keeps the cached me', async () => {
    const stale = { id: 'u1', roles: ['admin'], username: 'root' }
    mocks.adminGetMe.mockRejectedValue(new ApiErrorClass('unauthorized', { status: 401 }))
    const queryClient = freshClient()
    queryClient.setQueryData(queryKeys.admin.auth.me(), stale, { updatedAt: staleAt() })

    // 后台再验的 401 不归守卫管(没有重定向,也不冒成未处理的 rejection):
    // 真正的会话死亡由下一个真实 API 调用的刷新梯兜底。
    await expect(requireAdmin(queryClient, adminHome)).resolves.toStrictEqual({ me: stale })
    await vi.waitFor(() => {
      expect(queryClient.isFetching()).toBe(0)
    })
    expect(mocks.adminGetMe).toHaveBeenCalledTimes(1)
    expect(queryClient.getQueryData(queryKeys.admin.auth.me())).toStrictEqual(stale)
  })

  it('never fetches permissions when no matched route declares access', async () => {
    mocks.adminGetMe.mockResolvedValue({ id: 'u1', roles: ['admin'], username: 'root' })
    mocks.matchRoutes.mockReturnValue([{ staticData: { titleKey: 'adminHome' } }])

    // 懒取:未声明的路由零额外请求。
    await requireAdmin(freshClient(), adminHome)
    expect(mocks.getMyPermissions).not.toHaveBeenCalled()
  })

  it('fetches permissions with the probe header and passes a granted chain', async () => {
    mocks.adminGetMe.mockResolvedValue({ id: 'u1', roles: ['admin'], username: 'root' })
    // adminListWidgets = widgets:read AND 后台准入(admin:login 或任一平台级权限):租户管理员两权齐即放行。
    mocks.getMyPermissions.mockResolvedValue({
      permissions: ['widgets:read', 'admin:login'],
      roles: ['admin'],
    })
    mocks.matchRoutes.mockReturnValue([
      { staticData: {} },
      { staticData: { accessPolicyKeys: ['adminListWidgets'] } },
    ])
    const queryClient = freshClient()
    const adminWidgets = { pathname: '/admin/widgets', search: {} }

    await expect(requireAdmin(queryClient, adminWidgets)).resolves.toMatchObject({
      me: { id: 'u1' },
    })

    // 匹配链按目标 location 现算(非弃用重载:pathname + search)。
    expect(mocks.matchRoutes).toHaveBeenCalledWith('/admin/widgets', {})
    expect(mocks.getMyPermissions).toHaveBeenCalledTimes(1)
    const requestOptions = mocks.getMyPermissions.mock.calls[0]?.[1] as
      | { headers?: Record<string, string> }
      | undefined
    expect(requestOptions?.headers?.[AUTH_PROBE_HEADER]).toBe('1')

    // 新鲜缓存复用:第二次导航不重发权限请求。
    await requireAdmin(queryClient, adminWidgets)
    expect(mocks.getMyPermissions).toHaveBeenCalledTimes(1)
  })

  it('judges by stale cached permissions at once and revalidates them in the background', async () => {
    mocks.adminGetMe.mockResolvedValue({ id: 'u1', roles: ['admin'], username: 'root' })
    mocks.getMyPermissions.mockResolvedValue({ permissions: ['contents:read'], roles: ['ops'] })
    mocks.matchRoutes.mockReturnValue([{ staticData: { accessPolicyKeys: ['adminListWidgets'] } }])
    const queryClient = freshClient()
    queryClient.setQueryData(
      queryKeys.admin.auth.permissions(),
      { permissions: ['widgets:read', 'admin:login'], roles: ['admin'] },
      { updatedAt: staleAt() },
    )

    // 本次导航按缓存里(已过期)的权限集判定 → 放行;后台取回的新权限集留给下一次导航。
    await expect(requireAdmin(queryClient, adminHome)).resolves.toMatchObject({ me: { id: 'u1' } })
    expect(mocks.getMyPermissions).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => {
      expect(queryClient.getQueryData(queryKeys.admin.auth.permissions())).toStrictEqual({
        permissions: ['contents:read'],
        roles: ['ops'],
      })
    })

    const error = await caught(requireAdmin(queryClient, adminHome))
    expect(redirectTarget(error)).toBe('/admin/403')
    expect(mocks.getMyPermissions).toHaveBeenCalledTimes(1)
  })

  it('redirects to the in-shell 403 when a declared policy is not granted', async () => {
    mocks.adminGetMe.mockResolvedValue({ id: 'u1', roles: ['admin'], username: 'root' })
    mocks.getMyPermissions.mockResolvedValue({ permissions: ['contents:read'], roles: ['ops'] })
    mocks.matchRoutes.mockReturnValue([{ staticData: { accessPolicyKeys: ['adminListWidgets'] } }])

    const error = await caught(requireAdmin(freshClient(), adminHome))
    expect(redirectTarget(error)).toBe('/admin/403')
  })

  // 用户、组织两个区就是这样:父层声明一份,子页再声明自己的。
  it.each([
    ['both policies', ['users:admin', 'tenants:admin'], undefined],
    ['the policy of the parent only', ['users:admin'], '/admin/403'],
    ['the policy of the child only', ['tenants:admin'], '/admin/403'],
  ])('lets into a nested page only with %s granted', async (_name, permissions, target) => {
    mocks.adminGetMe.mockResolvedValue({ id: 'u1', roles: ['admin'], username: 'root' })
    mocks.getMyPermissions.mockResolvedValue({ permissions, roles: [] })
    mocks.matchRoutes.mockReturnValue([
      { staticData: {} },
      { staticData: { accessPolicyKeys: ['listUsers'] } },
      { staticData: { accessPolicyKeys: ['listTenants'] } },
    ])

    const error = await caught(requireAdmin(freshClient(), adminHome))
    expect(redirectTarget(error) ?? error).toBe(target)
  })

  it('treats a 401 from the permissions fetch as session death', async () => {
    mocks.adminGetMe.mockResolvedValue({ id: 'u1', roles: ['admin'], username: 'root' })
    mocks.getMyPermissions.mockRejectedValue(new ApiErrorClass('unauthorized', { status: 401 }))
    mocks.matchRoutes.mockReturnValue([{ staticData: { accessPolicyKeys: ['adminListWidgets'] } }])
    const queryClient = freshClient()

    const error = await caught(requireAdmin(queryClient, adminHome))
    expect(redirectTarget(error)).toBe('/admin/login')
    expect(queryClient.getQueryData(queryKeys.admin.auth.me())).toBeNull()
  })
})

describe('warmUpAdmin', () => {
  const adminWidgets = { pathname: '/admin/widgets', search: {} }
  const me = { id: 'u1', roles: ['admin'], username: 'root' }
  const allowed = { permissions: ['widgets:read', 'admin:login'], roles: ['admin'] }

  function enter(queryClient: QueryClient) {
    warmUpAdmin(queryClient, adminWidgets)
    return requireAdmin(queryClient, adminWidgets)
  }

  beforeEach(() => {
    mocks.openedWithAdminSession.mockReturnValue(true)
    mocks.state.resolvedLocation = undefined
    mocks.matchRoutes.mockReturnValue([
      { routeId: '/admin/_shell', staticData: {} },
      { routeId: '/admin/_shell/widgets', staticData: { accessPolicyKeys: ['adminListWidgets'] } },
    ])
  })

  it('asks for the permissions and the page code together with the account, once each', async () => {
    let answerMe: (value: unknown) => void = () => {}
    mocks.adminGetMe.mockReturnValue(
      new Promise(resolve => {
        answerMe = resolve
      }),
    )
    mocks.getMyPermissions.mockResolvedValue(allowed)
    mocks.loadRouteChunk.mockResolvedValue(undefined)

    const entered = enter(freshClient())
    // 账号还没回来,权限已经在路上了;代码块让它们先走一步。
    expect(mocks.getMyPermissions).toHaveBeenCalledTimes(1)
    expect(mocks.loadRouteChunk).not.toHaveBeenCalled()
    await vi.waitFor(() => {
      expect(mocks.loadRouteChunk.mock.calls.map(([route]) => route)).toStrictEqual([
        '/admin/_shell',
        '/admin/_shell/widgets',
      ])
    })

    answerMe(me)
    await expect(entered).resolves.toStrictEqual({ me })
    expect(mocks.adminGetMe).toHaveBeenCalledTimes(1)
    expect(mocks.getMyPermissions).toHaveBeenCalledTimes(1)
    const requestOptions = mocks.getMyPermissions.mock.calls[0]?.[1] as
      | { headers?: Record<string, string> }
      | undefined
    expect(requestOptions?.headers?.[AUTH_PROBE_HEADER]).toBe('1')
  })

  it('does nothing for somebody known to be signed out', async () => {
    const queryClient = freshClient()
    queryClient.setQueryData(queryKeys.admin.auth.me(), null)
    expect(redirectTarget(await caught(enter(queryClient)))).toBe('/admin/login')
    await new Promise(resolve => {
      setTimeout(resolve, 5)
    })
    expect(mocks.getMyPermissions).not.toHaveBeenCalled()
    expect(mocks.loadRouteChunk).not.toHaveBeenCalled()
  })

  it('does nothing when the page was opened without a session', async () => {
    mocks.openedWithAdminSession.mockReturnValue(false)
    mocks.adminGetMe.mockRejectedValue(new ApiErrorClass('unauthorized', { status: 401 }))
    expect(redirectTarget(await caught(enter(freshClient())))).toBe('/admin/login')
    await new Promise(resolve => {
      setTimeout(resolve, 5)
    })
    expect(mocks.adminGetMe).toHaveBeenCalledTimes(1)
    expect(mocks.getMyPermissions).not.toHaveBeenCalled()
    expect(mocks.loadRouteChunk).not.toHaveBeenCalled()
  })

  it('gets ahead after a sign-in on that same page', async () => {
    // 标记说的是整页打开那一刻;后来登录了,它也不会变。
    mocks.openedWithAdminSession.mockReturnValue(false)
    mocks.state.resolvedLocation = { pathname: '/admin/login' }
    mocks.getMyPermissions.mockResolvedValue(allowed)
    warmUpAdmin(freshClient(), adminWidgets)
    expect(mocks.getMyPermissions).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(mocks.loadRouteChunk).toHaveBeenCalledTimes(2))
  })

  it('does nothing once the permissions are known, however old', async () => {
    mocks.adminGetMe.mockResolvedValue(me)
    const queryClient = freshClient()
    queryClient.setQueryData(queryKeys.admin.auth.permissions(), allowed, { updatedAt: staleAt() })
    warmUpAdmin(queryClient, adminWidgets)
    await new Promise(resolve => {
      setTimeout(resolve, 5)
    })
    expect(mocks.getMyPermissions).not.toHaveBeenCalled()
    expect(mocks.loadRouteChunk).not.toHaveBeenCalled()
  })

  // 并行只改变先后,不改变去哪、显示什么:每一种结局都和一个个等的时候一样。
  const unauthorized = new ApiErrorClass('unauthorized', { status: 401 })
  const forbidden = new ApiErrorClass('forbidden', { status: 403 })
  const noTenant = new ApiErrorClass('no tenant', { code: 'tenant_required', status: 403 })
  const gone = new ApiErrorClass('gone', { code: 'not_found', status: 404 })
  const down = new ApiErrorClass('server exploded', { status: 500 })
  const answers: [string, { me: unknown; permissions: unknown }][] = [
    ['let in', { me, permissions: allowed }],
    ['lets in with less', { me, permissions: { permissions: ['contents:read'], roles: ['ops'] } }],
    ['signed out', { me: unauthorized, permissions: unauthorized }],
    ['account gone', { me: gone, permissions: unauthorized }],
    ['not an admin', { me: forbidden, permissions: { permissions: [], roles: [] } }],
    ['not in any organization', { me: noTenant, permissions: noTenant }],
    ['session ends in between', { me, permissions: unauthorized }],
    ['account request fails', { me: down, permissions: allowed }],
    ['permission request fails', { me, permissions: down }],
    ['both fail', { me: down, permissions: down }],
  ]
  it.each(answers)('ends the same as without it: %s', async (_name, answer) => {
    const reply = async (value: unknown) => {
      if (value instanceof Error) {
        throw value
      }
      return value
    }
    mocks.adminGetMe.mockImplementation(() => reply(answer.me))
    mocks.getMyPermissions.mockImplementation(() => reply(answer.permissions))
    mocks.loadRouteChunk.mockRejectedValue(new Error('chunk is gone'))

    const outcome = async (run: (queryClient: QueryClient) => Promise<unknown>) => {
      const queryClient = freshClient()
      const [result] = await Promise.allSettled([run(queryClient)])
      const ended: unknown = result.status === 'fulfilled' ? result.value : result.reason
      return {
        account: queryClient.getQueryData(queryKeys.admin.auth.me()),
        ended: redirectTarget(ended) ?? ended,
        status: result.status,
      }
    }
    const alone = await outcome(queryClient => requireAdmin(queryClient, adminWidgets))
    expect(await outcome(enter)).toStrictEqual(alone)
  })
})

describe('requireAdminGuest', () => {
  it('redirects a same-tab authenticated admin to the admin home', () => {
    const queryClient = freshClient()
    queryClient.setQueryData(queryKeys.admin.auth.me(), {
      id: 'u1',
      roles: ['admin'],
      username: 'root',
    })

    let error: unknown
    try {
      requireAdminGuest(queryClient)
    } catch (error_) {
      error = error_
    }
    expect(redirectTarget(error)).toBe('/admin/home')
    expect(mocks.adminGetMe).not.toHaveBeenCalled()
  })

  it('lets cold-cache visitors through without any network probe', () => {
    // 登录页零阻塞:未知状态不发探针,直接放行。
    expect(() => requireAdminGuest(freshClient())).not.toThrow()
    expect(mocks.adminGetMe).not.toHaveBeenCalled()
  })

  it('lets explicitly-anonymous visitors through without a probe', () => {
    const queryClient = freshClient()
    queryClient.setQueryData(queryKeys.admin.auth.me(), null)

    expect(() => requireAdminGuest(queryClient)).not.toThrow()
    expect(mocks.adminGetMe).not.toHaveBeenCalled()
  })
})

describe('requireUser', () => {
  it('probes with AUTH_PROBE_HEADER, returns me, and reuses the fresh cache', async () => {
    const me = { id: 'u1', username: 'alice' }
    mocks.getMe.mockResolvedValue(me)
    const queryClient = freshClient()

    await expect(requireUser(queryClient)).resolves.toStrictEqual({ me })
    await expect(requireUser(queryClient)).resolves.toStrictEqual({ me })

    // 新鲜缓存复用:探针只发一次,且必带 AUTH_PROBE_HEADER。
    expect(mocks.getMe).toHaveBeenCalledTimes(1)
    const requestOptions = mocks.getMe.mock.calls[0]?.[1] as
      | { headers?: Record<string, string> }
      | undefined
    expect(requestOptions?.headers?.[AUTH_PROBE_HEADER]).toBe('1')
  })

  it('returns a stale cached me at once and revalidates it in the background', async () => {
    const stale = { id: 'u1', username: 'alice' }
    const fresh = { id: 'u1', username: 'alice2' }
    let finishProbe: (value: unknown) => void = () => {}
    mocks.getMe.mockReturnValue(
      new Promise(resolve => {
        finishProbe = resolve
      }),
    )
    const queryClient = freshClient()
    queryClient.setQueryData(queryKeys.auth.me(), stale, { updatedAt: staleAt() })

    await expect(requireUser(queryClient)).resolves.toStrictEqual({ me: stale })
    expect(mocks.getMe).toHaveBeenCalledTimes(1)

    finishProbe(fresh)
    await vi.waitFor(() => {
      expect(queryClient.getQueryData(queryKeys.auth.me())).toStrictEqual(fresh)
    })
  })

  it('swallows a failed background revalidation and keeps the cached me', async () => {
    const stale = { id: 'u1', username: 'alice' }
    mocks.getMe.mockRejectedValue(new ApiErrorClass('unauthorized', { status: 401 }))
    const queryClient = freshClient()
    queryClient.setQueryData(queryKeys.auth.me(), stale, { updatedAt: staleAt() })

    await expect(requireUser(queryClient)).resolves.toStrictEqual({ me: stale })
    await vi.waitFor(() => {
      expect(queryClient.isFetching()).toBe(0)
    })
    expect(mocks.getMe).toHaveBeenCalledTimes(1)
    expect(queryClient.getQueryData(queryKeys.auth.me())).toStrictEqual(stale)
  })

  it('redirects to the frontend login on 401 and writes the anonymous marker', async () => {
    mocks.getMe.mockRejectedValue(new ApiErrorClass('unauthorized', { status: 401 }))
    const queryClient = freshClient()

    const error = await caught(requireUser(queryClient))
    expect(redirectTarget(error)).toBe(PUBLIC_SITE.login)
    expect(queryClient.getQueryData(queryKeys.auth.me())).toBeNull()

    // 后续访问零网络直转登录。
    const again = await caught(requireUser(queryClient))
    expect(redirectTarget(again)).toBe(PUBLIC_SITE.login)
    expect(mocks.getMe).toHaveBeenCalledTimes(1)
  })

  it('redirects to login when the account behind the session is gone', async () => {
    mocks.getMe.mockRejectedValue(new ApiErrorClass('gone', { code: 'not_found', status: 404 }))
    const queryClient = freshClient()
    expect(redirectTarget(await caught(requireUser(queryClient)))).toBe(PUBLIC_SITE.login)
    expect(queryClient.getQueryData(queryKeys.auth.me())).toBeNull()
  })

  it('does not take a 404 from a gateway for a missing account', async () => {
    const error = new ApiErrorClass('Not Found', { status: 404 })
    mocks.getMe.mockRejectedValue(error)
    await expect(requireUser(freshClient())).rejects.toBe(error)
  })

  it('skips the network probe when the cache says explicitly anonymous', async () => {
    const queryClient = freshClient()
    queryClient.setQueryData(queryKeys.auth.me(), null)

    const error = await caught(requireUser(queryClient))
    expect(redirectTarget(error)).toBe(PUBLIC_SITE.login)
    expect(mocks.getMe).not.toHaveBeenCalled()
  })

  it('rethrows non-auth errors untouched', async () => {
    const boom = new ApiErrorClass('server exploded', { status: 500 })
    mocks.getMe.mockRejectedValue(boom)

    const error = await caught(requireUser(freshClient()))
    expect(error).toBe(boom)
  })
})

describe('requireUserGuest', () => {
  it('redirects a same-tab authenticated user to the frontend home', () => {
    const queryClient = freshClient()
    queryClient.setQueryData(queryKeys.auth.me(), { id: 'u1', username: 'alice' })

    let error: unknown
    try {
      requireUserGuest(queryClient)
    } catch (error_) {
      error = error_
    }
    expect(redirectTarget(error)).toBe(PUBLIC_SITE.home)
    expect(mocks.getMe).not.toHaveBeenCalled()
  })

  it('lets cold-cache and explicitly-anonymous visitors through without a probe', () => {
    expect(() => requireUserGuest(freshClient())).not.toThrow()

    const anon = freshClient()
    anon.setQueryData(queryKeys.auth.me(), null)
    expect(() => requireUserGuest(anon)).not.toThrow()
    expect(mocks.getMe).not.toHaveBeenCalled()
  })
})
