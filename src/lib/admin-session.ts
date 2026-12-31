import { createIsomorphicFn } from '@tanstack/react-start'
import { getRequestHeader } from '@tanstack/react-start/server'

/** 后端给后台会话写的两个 httponly cookie(baserust 的 `AuthSurface::Admin`)。访问令牌到期后只剩刷新令牌。 */
const ADMIN_SESSION_COOKIES = new Set(['admin_access_token', 'admin_refresh_token'])

/** 服务端把结果写在 `<html>` 的这个属性上,有就是带了(见 routes/-root-document.tsx)。 */
export const ADMIN_SESSION_ATTRIBUTE = 'data-admin-session'

/** `Cookie` 请求头里有没有后台会话。只看有没有:不解析、不验证,过期的、伪造的也算有。 */
export function hasAdminSession(cookieHeader: string | undefined): boolean {
  return (cookieHeader ?? '')
    .split(';')
    .some(pair => ADMIN_SESSION_COOKIES.has(pair.split('=', 1)[0]?.trim() ?? ''))
}

/**
 * 整页打开时,那次请求带没带后台会话。没带的人一定会被守卫送去登录页,用不着替他抢先下后台页面、发后台请求。
 *
 * 只用来省事,不能拿来放行:真正的判定在守卫和后端。说的也只是打开那一刻:之后在页面里登录、登出都不会改它,
 * 有一页画完了(路由器的 `resolvedLocation` 有值)就别再看它。
 * 浏览器读不到 httponly cookie,照服务端写在 `<html>` 上的来。
 */
export const openedWithAdminSession = createIsomorphicFn()
  .server(() => hasAdminSession(getRequestHeader('cookie')))
  .client(() => document.documentElement.hasAttribute(ADMIN_SESSION_ATTRIBUTE))
