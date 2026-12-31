import type { SearchSchemaInput } from '@tanstack/react-router'
import { createFileRoute } from '@tanstack/react-router'

import { authEventsPageQueryOptions } from '@/api/auth-events'
import { startForRoute } from '@/lib/route-query'
import type { PagedSearch } from '@/lib/search-params'
import { pagedSearchParsers, parseSearch } from '@/lib/search-params'

import { AuthLogPage } from './-auth-log-page'

// page/size 进 URL search(同 users 路由)。非法、缺失都回默认(菜单跳本页可省 search)。
// 不用 zod,原因见 lib/search-params.ts。
function validateAuthLogSearch(search: Partial<PagedSearch> & SearchSchemaInput): PagedSearch {
  return parseSearch<PagedSearch>(search, pagedSearchParsers)
}

export const Route = createFileRoute('/admin/_shell/auth-log')({
  component: AuthLogPage,
  validateSearch: validateAuthLogSearch,
  // 下面那张事件表先发出去,不等(见 lib/route-query.ts)。只管进页那一次:之后的搜索词、结果筛选不在地址里,这里不知道。
  // 统计和近期事件不在这里取:它们要和事件流同时开始,早取的话中间的事件两边都没有。
  loaderDeps: ({ search }) => search,
  loader: ({ cause, context, deps, preload }) => {
    // 图表的代码和页面的一起下,不等页面的到了才发现要它们(见 components/lazy-part.tsx)。
    void Promise.allSettled([import('./-auth-log/activity-plot'), import('./-auth-log/reason-pie')])
    if (cause !== 'stay') {
      const options = authEventsPageQueryOptions({ ...deps, outcome: 'all', q: '' })
      startForRoute(context.queryClient, options, { preload })
    }
  },
  staticData: {
    titleKey: 'titles.adminAuthLog',
    menuTitleKey: 'titles.adminAuthLog',
    icon: 'fingerprint',
    groupKey: 'menuGroups.admin',
    order: 3,
    // 安全审计页,准入随 audit:read(超管与系统所有者才有,与后端 auth-events 端点一致);无元数据会 fail-closed。
    accessPolicyKeys: ['listAuthEvents'],
  },
})
