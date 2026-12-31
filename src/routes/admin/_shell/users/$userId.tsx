import { createFileRoute } from '@tanstack/react-router'

import { userQueryOptions } from '@/api/users'
import { queryForRoute } from '@/lib/route-query'

import { UserDetailRoute } from './-user-detail-route'

// 详情页,/admin/users/$userId(挂在 users 布局之下)。edit 用尾下划线段
// 从本路由去嵌套 → 编辑整屏替换详情而非套进来,故本路由是叶子(无 Outlet)。
export const Route = createFileRoute('/admin/_shell/users/$userId')({
  component: UserDetailRoute,
  // 进页前取详情,首帧即有数据;详情看过、还在缓存里就直接用(staleTime 'static'),零请求。
  loader: ({ context, params, preload }) =>
    queryForRoute(
      context.queryClient,
      { ...userQueryOptions(params.userId), staleTime: 'static' },
      { preload },
    ),
  staticData: {
    titleKey: 'titles.adminUserDetail',
    accessPolicyKeys: ['getUser'],
  },
})
