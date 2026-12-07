import type { SearchSchemaInput } from '@tanstack/react-router'
import { BlocksIcon } from '@gedatou/cadenza-icons'
import { createFileRoute } from '@tanstack/react-router'

import { intInRange, parseSearch } from '@/lib/search-params'

import { WidgetsPage } from './-widgets-page'

interface WidgetsSearch {
  page: number
  size: number
}

// 非法/缺失一律回默认值,不抛错误页;size 上限对齐后端 clamp [1,100]。
// 输入类型里 page/size 必填(跳到本页的调用方要显式给)。不用 zod,原因见 lib/search-params.ts。
function validateWidgetsSearch(search: WidgetsSearch & SearchSchemaInput): WidgetsSearch {
  return parseSearch<WidgetsSearch>(search, {
    page: value => intInRange(value, { fallback: 1, min: 1 }),
    size: value => intInRange(value, { fallback: 20, max: 100, min: 1 }),
  })
}

export const Route = createFileRoute('/admin/_shell/widgets')({
  component: WidgetsPage,
  validateSearch: validateWidgetsSearch,
  staticData: {
    titleKey: 'titles.adminWidgets',
    menuTitleKey: 'titles.adminWidgets',
    icon: BlocksIcon,
    groupKey: 'menuGroups.admin',
    // 准入随 adminListWidgets(租户级 widgets:read + 后台准入):缺权限时菜单不出现、直连进壳内 403。
    accessPolicyKeys: ['adminListWidgets'],
  },
})
