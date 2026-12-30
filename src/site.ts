import type { LinkProps } from '@tanstack/react-router'

/**
 * 公开站(前台)的固定落点:首页、登录页、「还没加入任何组织」页。
 *
 * **项目自己的文件**(和 brand.tsx 一样):从底座起的新项目把公开站做在别的路径下时改这里,
 * 别去改 lib/api-client.ts、lib/session-sync.ts、lib/route-guard.ts —— 它们都按这里的地址跳转,
 * 底座以后改它们时,同步过来不会和项目的改动冲突。
 *
 * 哪些页面算公开站:`/admin` 开头的和全屏的 `/403` 是后台(会话结束去后台登录页),其余都算公开站(去这里的 `login`)。
 */
export const PUBLIC_SITE = {
  home: '/frontend/home',
  login: '/frontend/login',
  noTenant: '/frontend/no-tenant',
} as const satisfies Record<string, LinkProps['to']>
