import { createFileRoute } from '@tanstack/react-router'

import { userProfileQueryOptions } from '@/api/profile'
import { rolesQueryOptions } from '@/api/roles'
import { userQueryOptions } from '@/api/users'
import { queryForRoute, startForRoute } from '@/lib/route-query'

import { UserEditRoute } from './-user-edit-route'

// $userId_ 尾下划线:从详情去嵌套,编辑整屏替换详情(仍在 users 布局之下)。
export const Route = createFileRoute('/admin/_shell/users/$userId_/edit')({
  component: UserEditRoute,
  // 等账号(表单只在挂载时取初值);「角色」「资料」两个分区要的同时发出去,不等,它们各自显示加载。
  loader: ({ context: { queryClient }, params: { userId }, preload }) => {
    startForRoute(queryClient, rolesQueryOptions, { preload })
    startForRoute(queryClient, userProfileQueryOptions(userId), { preload })
    return queryForRoute(
      queryClient,
      { ...userQueryOptions(userId), staleTime: 'static' },
      { preload },
    )
  },
  staticData: {
    titleKey: 'titles.adminUserEdit',
    accessPolicyKeys: ['updateUser'],
  },
})
