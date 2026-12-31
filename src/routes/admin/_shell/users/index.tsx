import type { SearchSchemaInput } from '@tanstack/react-router'
import { createFileRoute, stripSearchParams } from '@tanstack/react-router'

import { usersQueryOptions } from '@/api/users'
import { FILTERABLE_ROLE_NAMES } from '@/business/user/roles'
import type { UserTableSortField } from '@/business/user/sort'
import { USER_SORT_FIELDS } from '@/business/user/sort'
import type { ListSort } from '@/components/table/sorting'
import { SORT_ORDERS } from '@/components/table/sorting'
import type { RoleName } from '@/generated/api-types'
import { defined } from '@/lib/defined'
import { startForRoute } from '@/lib/route-query'
import type { PagedSearch } from '@/lib/search-params'
import {
  arrayOf,
  nonBlank,
  oneOf,
  PAGED_SEARCH_DEFAULTS,
  pagedSearchParsers,
  parseSearch,
} from '@/lib/search-params'

import { UsersPage } from './-users-page'

interface UsersSearch extends PagedSearch, ListSort<UserTableSortField> {
  q?: string | undefined
  role?: RoleName[] | undefined
}

// 默认排序 = 后端默认(创建时间倒序)。解析与 stripSearchParams 用同一份,地址栏不出现默认值。
const USERS_SEARCH_DEFAULTS: PagedSearch & ListSort<UserTableSortField> = {
  ...PAGED_SEARCH_DEFAULTS,
  order: 'desc',
  sort_by: 'created_at',
}

// 非法、缺失一律回默认值,不抛错误页(缺失也回默认:跨路由 navigate 到本页时 search 可省)。
// q = 用户名 + 显示名模糊搜索(投影后端;未配 search
// 后端时后端会 422)。不用 zod,原因见 lib/search-params.ts。
function validateUsersSearch(search: Partial<UsersSearch> & SearchSchemaInput): UsersSearch {
  return parseSearch<UsersSearch>(search, {
    ...pagedSearchParsers,
    order: value => oneOf(value, SORT_ORDERS, USERS_SEARCH_DEFAULTS.order),
    q: nonBlank,
    // role 过滤存角色名(RoleName):筛选候选是固定的平台角色闭集(不拉 /roles 目录,那只列可授出的),
    // 名字既是选择器的键,也直接喂后端 filter。取值来自生成的 RoleName(由穷尽表派生),隐藏的角色(系统所有者)不收。
    role: value => arrayOf(value, FILTERABLE_ROLE_NAMES),
    sort_by: value => oneOf(value, USER_SORT_FIELDS, USERS_SEARCH_DEFAULTS.sort_by),
  })
}

// /admin/users 落地内容(父 route.tsx 的 Outlet 里)。菜单/面包屑标题挂在父
// route.tsx,本 index 不设 titleKey,避免同路径重复出现。分页 search 只在此声明,
// 建号/详情/编辑不继承(它们不需要 page/size)。
export const Route = createFileRoute('/admin/_shell/users/')({
  component: UsersPage,
  validateSearch: validateUsersSearch,
  search: {
    // 等于默认值的 page/size/排序从 URL 剥掉,地址栏不显示冗余默认参数。
    middlewares: [stripSearchParams(USERS_SEARCH_DEFAULTS)],
  },
  // 列表先发出去,不等:代码块还在下、页面还没画的时候请求已经在路上了(见 lib/route-query.ts)。
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps, preload }) =>
    startForRoute(context.queryClient, usersQueryOptions(defined(deps)), { preload }),
})
