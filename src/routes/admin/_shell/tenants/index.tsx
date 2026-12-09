import type { SearchSchemaInput } from '@tanstack/react-router'
import type { PagedSearch } from '@/lib/search-params'
import { createFileRoute, stripSearchParams } from '@tanstack/react-router'

import { PAGED_SEARCH_DEFAULTS, pagedSearchParsers, parseSearch } from '@/lib/search-params'

import { TenantsPage } from './-tenants-page'

// 非法、缺失一律回默认值。不用 zod,原因见 lib/search-params.ts。
function validateTenantsSearch(search: Partial<PagedSearch> & SearchSchemaInput): PagedSearch {
  return parseSearch<PagedSearch>(search, pagedSearchParsers)
}

// /admin/tenants 落地内容。标题挂在父 route.tsx,本 index 不设 titleKey(免面包屑重复)。
export const Route = createFileRoute('/admin/_shell/tenants/')({
  component: TenantsPage,
  search: {
    middlewares: [stripSearchParams(PAGED_SEARCH_DEFAULTS)],
  },
  validateSearch: validateTenantsSearch,
})
