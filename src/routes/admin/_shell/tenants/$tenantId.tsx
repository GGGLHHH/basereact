import { createFileRoute } from '@tanstack/react-router'

import { FIRST_MEMBERS_PAGE, tenantMembersQueryOptions, tenantQueryOptions } from '@/api/tenants'
import { queryForRoute, startForRoute } from '@/lib/route-query'

import { TenantDetailRoute } from './-tenant-detail-route'

// 租户详情,/admin/tenants/$tenantId(挂在 tenants 布局之下,叶子)。
export const Route = createFileRoute('/admin/_shell/tenants/$tenantId')({
  component: TenantDetailRoute,
  // 进页前取详情:缓存里有就直接用(staleTime 'static' = ensureQueryData 的语义,ensureQueryData 本身已弃用)。
  // 成员表的第一页同时发出去,不等,那张卡片自己显示加载。
  loader: ({ context: { queryClient }, params: { tenantId }, preload }) => {
    startForRoute(queryClient, tenantMembersQueryOptions(tenantId, FIRST_MEMBERS_PAGE), { preload })
    return queryForRoute(
      queryClient,
      { ...tenantQueryOptions(tenantId), staleTime: 'static' },
      { preload },
    )
  },
  staticData: {
    titleKey: 'titles.adminTenantDetail',
    accessPolicyKeys: ['getTenant'],
  },
})
