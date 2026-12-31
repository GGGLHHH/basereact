import { LOGIN_ROUTE } from '@/lib/api-client'

interface ManifestRoute {
  preloads?: (string | { href: string })[]
}

/** 路由器上用得到的那几样:测试不用造整个路由器。 */
export interface RouterInRender {
  getMatchedRoutes: (
    pathname: string,
  ) => readonly [readonly { id: string }[], Record<string, string | undefined>, ...unknown[]]
  latestLocation: { pathname: string }
  ssr?: { manifest: { routes: Record<string, ManifestRoute | undefined> } | undefined } | undefined
  state: { matches: { ssr?: boolean | 'data-only' | undefined }[] }
}

/** 后台外壳:没有后台会话的人进不来,守卫会送去登录页(见 route-guard.ts)。 */
const ADMIN_SHELL_ROUTE = '/admin/_shell'

/**
 * 这次服务端渲染把页面留给了浏览器时(`ssr: false` 的子树,后台都是),浏览器接下来要画的那一页的代码块地址:
 * 当前地址匹配到的整条路由链;没有后台会话的人打开后台页面,看到的会是登录页,就列登录页的。
 * 服务端画全了的、画的是 404 的,没有要补的,是空的。
 */
export function clientRenderedChunks(router: RouterInRender, hasAdminSession: boolean): string[] {
  const routes = router.ssr?.manifest?.routes
  if (routes === undefined || !router.state.matches.some(match => match.ssr === false)) {
    return []
  }
  const [matched, params] = router.getMatchedRoutes(router.latestLocation.pathname)
  // 只对上了前面一段,剩下的没有路由认:画出来的是 404,对上的那些都用不着。
  if (params['**'] !== undefined) {
    return []
  }
  const isTurnedAway = !hasAdminSession && matched.some(route => route.id === ADMIN_SHELL_ROUTE)
  const [drawn] = isTurnedAway ? router.getMatchedRoutes(LOGIN_ROUTE) : [matched]
  return drawn
    .flatMap(route => routes[route.id]?.preloads ?? [])
    .map(link => (typeof link === 'string' ? link : link.href))
}
