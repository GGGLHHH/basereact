import type { UserSortField } from '@/generated/api-types'

// 账号表能点表头排序的列(列 id = 后端的 sort_by)。后端还支持用户名 / 邮箱 / 显示名,表上没开,URL 里也不认。
// 单独成文件、只引类型:路由的 validateSearch 用它,它随入口块首屏加载。

/** 账号表的可排序列。 */
export const USER_SORT_FIELDS = [
  'created_at',
  'updated_at',
] as const satisfies readonly UserSortField[]

export type UserTableSortField = (typeof USER_SORT_FIELDS)[number]
