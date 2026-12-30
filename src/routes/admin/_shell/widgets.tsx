import { BlocksIcon } from '@gedatou/cadenza-icons'
import type { SearchSchemaInput } from '@tanstack/react-router'
import { createFileRoute } from '@tanstack/react-router'

import { widgetsQueryOptions } from '@/api/widgets'
import { startForRoute } from '@/lib/route-query'
import type { PagedSearch } from '@/lib/search-params'
import { pagedSearchParsers, parseSearch } from '@/lib/search-params'

import { WidgetsPage } from './-widgets-page'

// 非法/缺失一律回默认值,不抛错误页。
// 输入类型里 page/size 必填(跳到本页的调用方要显式给)。不用 zod,原因见 lib/search-params.ts。
function validateWidgetsSearch(search: PagedSearch & SearchSchemaInput): PagedSearch {
  return parseSearch<PagedSearch>(search, pagedSearchParsers)
}

export const Route = createFileRoute('/admin/_shell/widgets')({
  component: WidgetsPage,
  validateSearch: validateWidgetsSearch,
  // 列表先发出去,不等:代码块还在下、页面还没画的时候请求已经在路上了(见 lib/route-query.ts)。
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps, preload }) =>
    startForRoute(context.queryClient, widgetsQueryOptions(deps), { preload }),
  staticData: {
    titleKey: 'titles.adminWidgets',
    menuTitleKey: 'titles.adminWidgets',
    icon: BlocksIcon,
    groupKey: 'menuGroups.admin',
    // 准入随 adminListWidgets(租户级 widgets:read + 后台准入):缺权限时菜单不出现、直连进壳内 403。
    accessPolicyKeys: ['adminListWidgets'],
  },
})
