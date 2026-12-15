import { UsersRoundIcon } from '@gedatou/cadenza-icons'
import type { SearchSchemaInput } from '@tanstack/react-router'
import { createFileRoute, stripSearchParams } from '@tanstack/react-router'

import type { PagedSearch } from '@/lib/search-params'
import {
  nonBlank,
  PAGED_SEARCH_DEFAULTS,
  pagedSearchParsers,
  parseSearch,
} from '@/lib/search-params'

import { MembersPage } from './-members-page'

interface MembersSearch extends PagedSearch {
  q?: string | undefined
}

// 非法、缺失一律回默认值。
// q = 用户名 + 显示名模糊搜索(走 search 投影;未接 search 后端时后端 422)。
// 不用 zod,原因见 lib/search-params.ts。
function validateMembersSearch(search: Partial<MembersSearch> & SearchSchemaInput): MembersSearch {
  return parseSearch<MembersSearch>(search, {
    ...pagedSearchParsers,
    q: nonBlank,
  })
}

// 本租户「成员」页(取代原来的后台「用户」页,spec §4.5)。单页、无子路由,所以是叶子而不是
// section:菜单标题、准入、search 校验都挂在这一个路由上。准入 = listMembers(租户级
// members:read + 后台准入);平台上下文(没有当前租户)没有 members:read,菜单自然隐藏。
// 写操作(加人 / 改角色 / 移除)要 members:admin,页面里按钮级判断。
export const Route = createFileRoute('/admin/_shell/members')({
  component: MembersPage,
  validateSearch: validateMembersSearch,
  search: {
    middlewares: [stripSearchParams(PAGED_SEARCH_DEFAULTS)],
  },
  staticData: {
    titleKey: 'titles.adminMembers',
    menuTitleKey: 'titles.adminMembers',
    icon: UsersRoundIcon,
    groupKey: 'menuGroups.admin',
    accessPolicyKeys: ['listMembers'],
  },
})
