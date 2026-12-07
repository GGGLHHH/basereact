import type { SearchSchemaInput } from '@tanstack/react-router'
import type { Service } from '@/generated/api-types'
import { ActivityIcon } from '@gedatou/cadenza-icons'
import { createFileRoute } from '@tanstack/react-router'

import { intInRange, oneOf, parseSearch, stringOr } from '@/lib/search-params'

import { MonitoringPage } from './-monitoring-page'

const TABS = ['overview', 'logs'] as const
const RANGES = ['1h', '24h', '7d', '30d', '90d', '1y'] as const
const LEVELS = ['all', 'ERROR'] as const
// 服务筛选的取值跟着生成的 Service 走(写错 / 后端改名就编译报错)
const SERVICE_FILTERS = ['all', 'app', 'idm', 'web'] as const satisfies readonly ('all' | Service)[]
const SPANS = ['1h', '24h', '7d', '15d'] as const

interface MonitoringSearch {
  tab: (typeof TABS)[number]
  range: (typeof RANGES)[number]
  level: (typeof LEVELS)[number]
  service: (typeof SERVICE_FILTERS)[number]
  q: string
  rid: string
  span: (typeof SPANS)[number]
  from?: string
  to?: string
  page: number
  size: number
}

// 标签页 / 时间范围 / 日志筛选都进 URL search:能分享、能后退,刷新不丢。非法、缺失都回默认。
// 不用 zod,原因见 lib/search-params.ts。
function validateMonitoringSearch(search: Partial<MonitoringSearch> & SearchSchemaInput): MonitoringSearch {
  return parseSearch<MonitoringSearch>(search, {
    tab: value => oneOf(value, TABS, 'overview'),
    range: value => oneOf(value, RANGES, '1h'),
    level: value => oneOf(value, LEVELS, 'all'),
    service: value => oneOf(value, SERVICE_FILTERS, 'all'),
    q: value => stringOr(value, ''),
    rid: value => stringOr(value, ''),
    span: value => oneOf(value, SPANS, '24h'),
    from: value => stringOr(value, undefined),
    to: value => stringOr(value, undefined),
    page: value => intInRange(value, { fallback: 1, min: 1 }),
    size: value => intInRange(value, { fallback: 20, max: 100, min: 1 }),
  })
}

export const Route = createFileRoute('/admin/_shell/monitoring')({
  component: MonitoringPage,
  validateSearch: validateMonitoringSearch,
  staticData: {
    titleKey: 'titles.adminMonitoring',
    menuTitleKey: 'titles.adminMonitoring',
    icon: ActivityIcon,
    groupKey: 'menuGroups.admin',
    order: 4,
    // 页面数据就是这个操作,准入随它(ops:read,superadmin 独占):缺权限时菜单不出现、直连进壳内 403。
    accessPolicyKeys: ['getMonitoring'],
  },
})
