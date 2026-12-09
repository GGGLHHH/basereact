import type { SearchSchemaInput } from '@tanstack/react-router'
import type { PagedSearch } from '@/lib/search-params'
import { FingerprintIcon } from '@gedatou/cadenza-icons'
import { createFileRoute } from '@tanstack/react-router'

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
  staticData: {
    titleKey: 'titles.adminAuthLog',
    menuTitleKey: 'titles.adminAuthLog',
    icon: FingerprintIcon,
    groupKey: 'menuGroups.admin',
    order: 3,
    // 安全审计页,准入随 audit:read(superadmin 独占,与后端 auth-events 端点一致);无元数据会 fail-closed。
    accessPolicyKeys: ['listAuthEvents'],
  },
})
