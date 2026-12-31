import type {
  DefaultError,
  QueryClient,
  QueryExecuteOptions,
  QueryKey,
} from '@tanstack/react-query'
import { noop } from '@tanstack/react-query'
import type { ParsedLocation } from '@tanstack/react-router'
import { redirect } from '@tanstack/react-router'

import { myPermissionsQueryOptions } from '@/api/auth'
import type { UserResponse } from '@/generated/api-types'
import { adminGetMe, getMe } from '@/generated/client'
import { declaresAccessPolicy, isStaticDataGranted } from '@/lib/access-control'
import { openedWithAdminSession } from '@/lib/admin-session'
import {
  ADMIN_NO_TENANT_ROUTE,
  ApiErrorClass,
  AUTH_PROBE_HEADER,
  LOGIN_ROUTE,
  TENANT_REQUIRED_CODE,
} from '@/lib/api-client'
import { globalRouter } from '@/lib/global-router'
import { queryKeys } from '@/lib/query-keys'
import { PUBLIC_SITE } from '@/site'

const ACCOUNT_GONE_CODE = 'not_found'

/**
 * 守卫只吃目标 location 的 pathname/search——结构化最小类型,测试免造完整
 * ParsedLocation。匹配链在这里(路由树之外的模块)用 matchRoutes 现算:
 * 非弃用重载 (pathname, search) 返回 MakeRouteMatchUnion,该类型引整棵
 * 路由树,在路由文件的 initializer 里消费会 TS7022 自引用。
 */
export type GuardLocation = Pick<ParsedLocation, 'pathname' | 'search'>

// 缓存三态:UserResponse=已登录;null=显式匿名(登出 / 终态 401 写入,免探针直转登录);
// undefined=未知,发探针。staleTime 走 QueryClient 全局默认(5min),不另设真源。

/**
 * 缓存里有数据就立刻用(哪怕已过期),同时在后台再验;缓存里没有才等请求。
 * 即已弃用的 ensureQueryData({ revalidateIfStale: true }),按 query-core 的弃用说明
 * 改用 queryClient.query,两步与原实现一一对应:
 * - 有缓存 → 不带 staleTime 再调一次:按 QueryClient 默认 staleTime 判断,过期才真的
 *   发请求,结果写回缓存,失败吞掉(原 prefetchQuery);新鲜则零请求。
 * - staleTime: 'static' → 有数据永不重取、直接返回缓存(上一步的后台请求还在途也不等它);
 *   没有数据才发请求并等它。
 */
function cachedOrFetched<TQueryFnData, TQueryKey extends QueryKey>(
  queryClient: QueryClient,
  options: QueryExecuteOptions<TQueryFnData, DefaultError, TQueryFnData, TQueryFnData, TQueryKey>,
): Promise<TQueryFnData> {
  if (queryClient.getQueryData(options.queryKey) !== undefined) {
    void queryClient.query(options).catch(noop)
  }
  return queryClient.query({ ...options, staleTime: 'static' })
}

/**
 * 要重新登录的两种情况:会话没了(401);会话还在、账号已经没了(404 `not_found`:注销、换了数据库),
 * 令牌过期之前后端都认它。只认带着后端错误码的 404,接口没通时网关给的 404 不算。
 */
function isSignedOut(error: unknown): boolean {
  return (
    error instanceof ApiErrorClass &&
    (error.status === 401 || (error.status === 404 && error.code === ACCOUNT_GONE_CODE))
  )
}

/**
 * admin 区准入闸(_shell beforeLoad)。两级:
 * 1) 登录/角色门:探针 = adminGetMe(后端 gate:当前租户角色或平台角色里有后台权限),
 *    前端不自行推角色——200 放行 / 401 和「账号没了」转登录 / 403 tenant_required 转「还没加入任何组织」/
 *    其余 403 转全屏 403。
 * 2) 细粒度权限门:匹配链上声明了 accessPolicyKeys/anyOf 的路由,按有效权限集
 *    (getMyPermissions)判定,缺权限转壳内 /admin/403。见下方注释与 access-control.ts。
 * 探针带 AUTH_PROBE_HEADER:刷新梯照常续期重试,但终态 401 不做命令式跳转,
 * redirect 单一归属这里——hover 预加载跑到本函数时,抛出的 redirect 会被
 * preload 语义吞掉,用户不会被悬停拽走。
 * 探针与权限集都走 cachedOrFetched:缓存过期时即刻放行、后台再验,
 * 壳内导航不被探针往返阻塞;真正的会话死亡由下一个真实 API 调用的刷新梯兜底。
 */
export async function requireAdmin(
  queryClient: QueryClient,
  location: GuardLocation,
): Promise<{ me: UserResponse }> {
  const cached = queryClient.getQueryData<UserResponse | null>(queryKeys.admin.auth.me())
  if (cached === null) {
    throw redirect({ to: LOGIN_ROUTE })
  }

  try {
    const me = await cachedOrFetched(queryClient, {
      queryFn: () => adminGetMe({}, { headers: { [AUTH_PROBE_HEADER]: '1' } }),
      queryKey: queryKeys.admin.auth.me(),
    })

    // 细粒度权限:匹配链上有声明才取权限集(懒取,未声明的路由零额外请求)。
    // 层间 AND,层内公式见 access-control.ts。缺权限进壳内 403(已登录,
    // 留导航);探针 403(非管理员)才去全屏 /403。403 页自身无声明,不会循环。
    // instance 在 getRouter 建 router 时登记,beforeLoad(admin 子树纯客户端)
    // 时必非 null;?? [] 是 SSR 语义上的死分支兜底。
    const declared = (globalRouter.instance?.matchRoutes(location.pathname, location.search) ?? [])
      .map(match => match.staticData)
      .filter(staticData => declaresAccessPolicy(staticData))
    if (declared.length > 0) {
      const { permissions } = await cachedOrFetched(queryClient, myPermissionsQueryOptions)
      if (!declared.every(staticData => isStaticDataGranted(staticData, permissions))) {
        throw redirect({ to: '/admin/403' })
      }
    }

    return { me }
  } catch (error) {
    const status = error instanceof ApiErrorClass ? error.status : undefined
    if (isSignedOut(error)) {
      // 显式匿名标记:后续 /admin/* 访问零网络直转登录(登录成功会清掉)。
      queryClient.setQueryData(queryKeys.admin.auth.me(), null)
      throw redirect({ to: LOGIN_ROUTE })
    }
    if (status === 403) {
      // 没有任何有效成员关系、也没有平台角色:不是「没权限」,是「还没加入组织」。
      if (error instanceof ApiErrorClass && error.code === TENANT_REQUIRED_CODE) {
        throw redirect({ to: ADMIN_NO_TENANT_ROUTE })
      }
      throw redirect({ to: '/403' })
    }
    throw error
  }
}

/**
 * 冷启动(整页打开、刚登录、刚切换组织)时,守卫判定的同时把进壳一定会用到的先发出去:有效权限集、这一页的代码块。
 * 一样样等的话是「账号 → 权限 → 代码块 → 页面自己的请求」四段串着走。
 *
 * 判定仍然只在 requireAdmin,先看账号再看权限,放不放行、去哪个页面都不受这里影响;这里失败了不管,它会照常再取。
 * 代码块晚一拍再发:HTTP/1.1 一个域名只有 6 条连接,几十个块先占上的话,账号和权限要排在它们后面。
 * 手上有权限集就什么都不做,平时的导航不多发请求。代价:带着已经失效的会话打开后台地址,会多一个 401 的权限请求。
 */
export function warmUpAdmin(queryClient: QueryClient, location: GuardLocation): void {
  const isAnonymous = queryClient.getQueryData(queryKeys.admin.auth.me()) === null
  if (isAnonymous || queryClient.getQueryData(myPermissionsQueryOptions.queryKey) !== undefined) {
    return
  }
  // 整页打开、那次请求又没带后台会话:守卫一定会送去登录页,不替它先取。
  if (globalRouter.instance?.state.resolvedLocation === undefined && !openedWithAdminSession()) {
    return
  }
  void queryClient.query(myPermissionsQueryOptions).catch(noop)
  setTimeout(() => {
    const router = globalRouter.instance
    for (const { routeId } of router?.matchRoutes(location.pathname, location.search) ?? []) {
      void router?.loadRouteChunk(router.routesById[routeId])?.catch(noop)
    }
  }, 0)
}

/**
 * 登录页 guest 闸:纯缓存判断,零网络零阻塞——登录页必须永远可达,
 * 匿名访客(绝大多数)不为一次注定失败的探针等待首屏。
 * 本 tab 已登录(缓存有用户)才重定向;冷缓存/新 tab 直接放行,
 * 已登录管理员重复登录无害(登录动作本身会去 /admin/home)。
 */
export function requireAdminGuest(queryClient: QueryClient): void {
  const cached = queryClient.getQueryData<UserResponse | null>(queryKeys.admin.auth.me())
  if (cached) {
    throw redirect({ to: '/admin/home' })
  }
}

/**
 * frontend(公开站)准入闸,挂在需登录的叶子(/frontend/about)。无权限层——
 * frontend surface 只有登录/匿名两态,细粒度权限归 admin。探针 = getMe(带
 * AUTH_PROBE_HEADER:刷新梯照常续期重试,但终态 401 只抛错,重定向单一归属这里,
 * 约束同 requireAdmin)。缓存三态同 admin:null=显式匿名直转登录,免探针。
 */
export async function requireUser(queryClient: QueryClient): Promise<{ me: UserResponse }> {
  const cached = queryClient.getQueryData<UserResponse | null>(queryKeys.auth.me())
  if (cached === null) {
    throw redirect({ to: PUBLIC_SITE.login })
  }

  try {
    const me = await cachedOrFetched(queryClient, {
      queryFn: () => getMe({}, { headers: { [AUTH_PROBE_HEADER]: '1' } }),
      queryKey: queryKeys.auth.me(),
    })
    return { me }
  } catch (error) {
    if (isSignedOut(error)) {
      queryClient.setQueryData(queryKeys.auth.me(), null)
      throw redirect({ to: PUBLIC_SITE.login })
    }
    throw error
  }
}

/**
 * frontend 登录页 guest 闸:纯缓存,零网络。本 tab 已登录才重定向去首页;
 * 冷缓存/匿名直接放行。SSR 安全(服务端缓存空,不误跳),登录页因此可保持 SSR。
 */
export function requireUserGuest(queryClient: QueryClient): void {
  const cached = queryClient.getQueryData<UserResponse | null>(queryKeys.auth.me())
  if (cached) {
    throw redirect({ to: PUBLIC_SITE.home })
  }
}
