/**
 * 页面属于哪一边:`/admin` 开头的是后台,其余都算公开站(落点见 src/site.ts)。全屏的 `/403` 也是后台的:
 * 只有后台守卫把人带去那里,上面的组织切换器要换的是后台会话。
 * 会话结束、没有租户时往哪跳,都按这个分。
 */
export function isAdminPath(pathname: string): boolean {
  return pathname === '/403' || pathname === '/admin' || pathname.startsWith('/admin/')
}

/**
 * 前台、后台各一个会话(后端各一对 httponly cookie):同一个浏览器里前台登录 A、后台登录 B 互不覆盖,
 * 一边登出也不碰另一边。
 */
export type AuthSurface = 'admin' | 'frontend'

/**
 * 告诉后端这个请求用哪一边的会话(baserust `auth_surface`)。后台页面也调前台 / 公开接口(我的租户、
 * 切换组织、刷新、登出……),光看接口路径分不出来。api-client 按所在页面给每个请求带上;
 * `<img>`、EventSource 带不了头,后端按来源页(Referer)认。
 */
export const AUTH_SURFACE_HEADER = 'x-auth-surface'

export function surfaceOf(pathname: string): AuthSurface {
  return isAdminPath(pathname) ? 'admin' : 'frontend'
}
