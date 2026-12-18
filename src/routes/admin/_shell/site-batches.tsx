import { GlobeIcon } from '@gedatou/cadenza-icons'
import type { SearchSchemaInput } from '@tanstack/react-router'
import { createFileRoute } from '@tanstack/react-router'

import type { PagedSearch } from '@/lib/search-params'
import { pagedSearchParsers, parseSearch, stringOr } from '@/lib/search-params'

import { SiteBatchesPage } from './-site-batches-page'

interface SiteBatchesSearch extends PagedSearch {
  /** 正在看的那一批。 */
  batch?: string | undefined
}

// 非法 / 缺失一律回默认值。不用 zod,原因见 lib/search-params.ts。
function validateSiteBatchesSearch(
  search: Partial<SiteBatchesSearch> & SearchSchemaInput,
): SiteBatchesSearch {
  return parseSearch<SiteBatchesSearch>(search, {
    batch: value => stringOr(value, undefined),
    ...pagedSearchParsers,
  })
}

export const Route = createFileRoute('/admin/_shell/site-batches')({
  component: SiteBatchesPage,
  validateSearch: validateSiteBatchesSearch,
  staticData: {
    titleKey: 'titles.adminSiteBatches',
    menuTitleKey: 'titles.adminSiteBatches',
    icon: GlobeIcon,
    groupKey: 'menuGroups.ops',
    order: 2,
    // 页面先要读设置(反代白名单),再列历史:两个操作都是 ops:manage。
    accessPolicyKeys: ['getPanelSettings', 'listSiteBatches'],
  },
})
