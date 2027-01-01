import type { SearchSchemaInput } from '@tanstack/react-router'
import { createFileRoute } from '@tanstack/react-router'

import {
  monitoringDependenciesQueryOptions,
  monitoringGaugesQueryOptions,
  monitoringHistoryQueryOptions,
  monitoringPagesQueryOptions,
  monitoringQueryOptions,
  monitoringServerQueryOptions,
} from '@/api/monitoring'
import type { Service } from '@/generated/api-types'
import { startForRoute } from '@/lib/route-query'
import type { PagedSearch } from '@/lib/search-params'
import { oneOf, pagedSearchParsers, parseSearch, stringOr } from '@/lib/search-params'

import { MonitoringPage } from './-monitoring-page'
import type { Side } from './-monitoring/side'
import type { MonitoringTab } from './-monitoring/tabs'

// 不从 -monitoring/tabs 引:路由文件随入口块走,引了它,页面的块就会反过来依赖入口块,每次发版都跟着改名。
// 少写一个的话,页面里换页签的 navigate 编译不过。
const TABS = [
  'overview',
  'app',
  'database',
  'server',
  'tasks',
  'logs',
] as const satisfies readonly MonitoringTab[]
const RANGES = ['1h', '24h', '7d', '30d', '90d', '1y'] as const
const SIDES = ['all', 'frontend', 'admin'] as const satisfies readonly Side[]
const LEVELS = ['all', 'ERROR'] as const
// 服务筛选的取值跟着生成的 Service 走(写错 / 后端改名就编译报错)
const SERVICE_FILTERS = ['all', 'app', 'idm', 'web'] as const satisfies readonly ('all' | Service)[]
const SPANS = ['1h', '24h', '7d', '15d'] as const

interface MonitoringSearch extends PagedSearch {
  tab: (typeof TABS)[number]
  range: (typeof RANGES)[number]
  side: (typeof SIDES)[number]
  level: (typeof LEVELS)[number]
  service: (typeof SERVICE_FILTERS)[number]
  q: string
  rid: string
  span: (typeof SPANS)[number]
  from?: string | undefined
  to?: string | undefined
}

// 标签页 / 时间范围 / 日志筛选都进 URL search:能分享、能后退,刷新不丢。非法、缺失都回默认。
// 不用 zod,原因见 lib/search-params.ts。
function validateMonitoringSearch(
  search: Partial<MonitoringSearch> & SearchSchemaInput,
): MonitoringSearch {
  return parseSearch<MonitoringSearch>(search, {
    tab: value => oneOf(value, TABS, 'overview'),
    range: value => oneOf(value, RANGES, '1h'),
    side: value => oneOf(value, SIDES, 'all'),
    level: value => oneOf(value, LEVELS, 'all'),
    service: value => oneOf(value, SERVICE_FILTERS, 'all'),
    q: value => stringOr(value, ''),
    rid: value => stringOr(value, ''),
    span: value => oneOf(value, SPANS, '24h'),
    from: value => stringOr(value, undefined),
    to: value => stringOr(value, undefined),
    ...pagedSearchParsers,
  })
}

export const Route = createFileRoute('/admin/_shell/monitoring')({
  component: MonitoringPage,
  validateSearch: validateMonitoringSearch,
  // 报告和曲线先发出去,不等(见 lib/route-query.ts)。
  loaderDeps: ({ search }) => ({ range: search.range, tab: search.tab }),
  loader: ({ context: { queryClient }, deps: { range, tab }, preload }) => {
    // 图表的代码和页面的一起下,不等页面的到了才发现要它(见 components/lazy-part.tsx)。
    void Promise.allSettled([import('./-monitoring/trend-plot')])
    startForRoute(queryClient, monitoringQueryOptions, { preload })
    if (tab === 'overview' || tab === 'app' || tab === 'database') {
      startForRoute(queryClient, monitoringHistoryQueryOptions(range), { preload })
    }
    if (tab === 'overview' || tab === 'app') {
      startForRoute(queryClient, monitoringPagesQueryOptions(range), { preload })
    }
    if (tab === 'database' || tab === 'server') {
      startForRoute(queryClient, monitoringGaugesQueryOptions(range, tab), { preload })
    }
    if (tab === 'overview') {
      startForRoute(queryClient, monitoringGaugesQueryOptions(range, 'users'), { preload })
    }
    if (tab === 'overview' || tab === 'database') {
      startForRoute(queryClient, monitoringDependenciesQueryOptions, { preload })
    }
    if (tab === 'overview' || tab === 'server' || tab === 'tasks') {
      startForRoute(queryClient, monitoringServerQueryOptions, { preload })
    }
  },
  staticData: {
    titleKey: 'titles.adminMonitoring',
    menuTitleKey: 'titles.adminMonitoring',
    icon: 'activity',
    groupKey: 'menuGroups.admin',
    order: 4,
    // 页面数据就是这个操作,准入随它(ops:read,系统所有者独占):缺权限时菜单不出现、直连进壳内 403。
    accessPolicyKeys: ['getMonitoring'],
  },
})
