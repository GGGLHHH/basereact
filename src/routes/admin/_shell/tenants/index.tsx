import type { SearchSchemaInput } from '@tanstack/react-router'
import { createFileRoute, stripSearchParams } from '@tanstack/react-router'

import { intInRange, parseSearch } from '@/lib/search-params'

import { TenantsPage } from './-tenants-page'

const SEARCH_DEFAULTS = { page: 1, size: 20 }

interface TenantsSearch {
  page: number
  size: number
}

// 非法、缺失一律回默认值;size 上限对齐后端 clamp [1,100]。不用 zod,原因见 lib/search-params.ts。
function validateTenantsSearch(search: Partial<TenantsSearch> & SearchSchemaInput): TenantsSearch {
  return parseSearch<TenantsSearch>(search, {
    page: value => intInRange(value, { fallback: SEARCH_DEFAULTS.page, min: 1 }),
    size: value => intInRange(value, { fallback: SEARCH_DEFAULTS.size, max: 100, min: 1 }),
  })
}

// /admin/tenants 落地内容。标题挂在父 route.tsx,本 index 不设 titleKey(免面包屑重复)。
export const Route = createFileRoute('/admin/_shell/tenants/')({
  component: TenantsPage,
  search: {
    middlewares: [stripSearchParams(SEARCH_DEFAULTS)],
  },
  validateSearch: validateTenantsSearch,
})
