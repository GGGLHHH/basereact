import type { SearchSchemaInput } from '@tanstack/react-router'
import { FingerprintIcon } from '@gedatou/cadenza-icons'
import { createFileRoute } from '@tanstack/react-router'

import { intInRange, parseSearch } from '@/lib/search-params'

import { AuthLogPage } from './-auth-log-page'

const TABLE_SIZE = 20

interface AuthLogSearch {
  page: number
  size: number
}

// page/size 进 URL search(同 users 路由)。非法、缺失都回默认(菜单跳本页可省 search);
// size 上限对齐分页器选项 [10..100]。不用 zod,原因见 lib/search-params.ts。
function validateAuthLogSearch(search: Partial<AuthLogSearch> & SearchSchemaInput): AuthLogSearch {
  return parseSearch<AuthLogSearch>(search, {
    page: value => intInRange(value, { fallback: 1, min: 1 }),
    size: value => intInRange(value, { fallback: TABLE_SIZE, max: 100, min: 1 }),
  })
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
