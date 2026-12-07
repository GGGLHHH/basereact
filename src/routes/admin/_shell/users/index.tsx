import type { SearchSchemaInput } from '@tanstack/react-router'
import type { RoleName } from '@/generated/api-types'

import { createFileRoute, stripSearchParams } from '@tanstack/react-router'

import { ROLE_NAMES } from '@/business/user/roles'
import { arrayOf, intInRange, nonBlank, parseSearch } from '@/lib/search-params'

import { UsersPage } from './-users-page'

// 默认值单一来源:search 校验的默认值与 stripSearchParams 共用,避免两处漂移
// (否则 strip 的默认对不上校验的默认,URL 里默认参数就清不掉)。
const SEARCH_DEFAULTS = { page: 1, size: 20 }

interface UsersSearch {
  page: number
  size: number
  q?: string
  role?: RoleName[]
}

// 非法、缺失一律回默认值,不抛错误页(缺失也回默认:跨路由 navigate 到本页时 search 可省)。
// size 上限对齐后端 clamp [1,100]。q = 用户名 + 显示名模糊搜索(投影后端;未配 search
// 后端时后端会 422)。不用 zod,原因见 lib/search-params.ts。
function validateUsersSearch(search: Partial<UsersSearch> & SearchSchemaInput): UsersSearch {
  return parseSearch<UsersSearch>(search, {
    page: value => intInRange(value, { fallback: SEARCH_DEFAULTS.page, min: 1 }),
    size: value => intInRange(value, { fallback: SEARCH_DEFAULTS.size, max: 100, min: 1 }),
    q: nonBlank,
    // role 过滤存角色名(RoleName):筛选候选是固定的平台角色闭集(不拉 /roles 目录,那只列可授出的),
    // 名字既是选择器的键,也直接喂后端 filter。取值来自生成的 RoleName(ROLE_NAMES 由穷尽表派生)。
    role: value => arrayOf(value, ROLE_NAMES),
  })
}

// /admin/users 落地内容(父 route.tsx 的 Outlet 里)。菜单/面包屑标题挂在父
// route.tsx,本 index 不设 titleKey,避免同路径重复出现。分页 search 只在此声明,
// 建号/详情/编辑不继承(它们不需要 page/size)。
export const Route = createFileRoute('/admin/_shell/users/')({
  component: UsersPage,
  search: {
    // 等于默认值的 page/size 从 URL 剥掉,地址栏不显示冗余默认参数。
    middlewares: [stripSearchParams(SEARCH_DEFAULTS)],
  },
  validateSearch: validateUsersSearch,
})
