import type { MemberSortField } from '@/generated/api-types'

// 成员列表的排序字段(= 后端的 sort_by)。默认按账号创建时间倒序 —— 表上没有这一列,只有「加入时间」能点表头排。
// 非默认排序要后端接了 search 投影(没接的话后端 422,表格显示加载失败)。
// 单独成文件、只引类型:路由的 validateSearch 用它,它随入口块首屏加载。

/** 成员列表 URL 里认的排序字段。 */
export const MEMBER_SORT_FIELDS = [
  'created_at',
  'added_at',
] as const satisfies readonly MemberSortField[]

/** 成员表上能点表头排序的列。 */
export const MEMBER_SORTABLE_COLUMNS = ['added_at'] as const satisfies readonly MemberSortField[]
