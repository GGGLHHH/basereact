// 路由 validateSearch 用的 URL search 规整工具,零依赖。
//
// 路由文件里不要为 search 校验引 zod:createFileRoute 的参数(validateSearch 在内)留在路由树里,
// 随入口块在每个页面的首屏加载 —— 匹配路由时要同步校验 search,自动代码拆分只拆得走 component。
// 路由文件一引 zod,整个 zod(minify 后约 79 KB,gzip 后 22 KB)就进了首屏。search 里只有分页、筛选
// 这几样,用下面的函数规整就够;表单校验用 zod/mini,它跟着表单所在页面的懒加载块走。
//
// 约定:非法值一律回落到默认值,不抛错误页;没声明的键丢弃。

import { objectKeys } from '@/lib/object-keys'

/**
 * 按 parsers 逐键规整 search,返回只含这些键的新对象。
 * 规整结果是 undefined 的键:输入里带了这个键才保留(值为 undefined),没带就不出现 ——
 * 可选参数缺失时结果里没有这个键。
 */
export function parseSearch<T extends object>(
  search: object,
  parsers: { [K in keyof T]-?: (value: unknown) => T[K] },
): T {
  const input: Record<string, unknown> = { ...search }
  const result: Partial<T> = {}
  for (const key of objectKeys(parsers)) {
    const value = parsers[key](input[key])
    if (value !== undefined || key in input) {
      result[key] = value
    }
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- parsers 覆盖 T 的每个键,上面的循环逐键填过了
  return result as T
}

/** 安全整数且落在 [min, max] 内才取用;缺失、非数字、小数、越界都回 fallback。 */
export function intInRange(
  value: unknown,
  { fallback, max = Number.MAX_SAFE_INTEGER, min }: { fallback: number; max?: number; min: number },
): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    return fallback
  }
  return value >= min && value <= max ? value : fallback
}

/** 数字分页列表的 search:页码 + 每页行数。 */
export interface PagedSearch {
  page: number
  size: number
}

/**
 * 分页 search 的默认值。解析(下面的 pagedSearchParsers)与路由的 `stripSearchParams` 用同一份 ——
 * 两处对不上的话,URL 里的默认参数就清不掉。
 */
export const PAGED_SEARCH_DEFAULTS: PagedSearch = { page: 1, size: 20 }

/** 给 {@link parseSearch} 展开用的 page / size 两键。size 上限对齐后端 clamp [1,100]。 */
export const pagedSearchParsers: { [K in keyof PagedSearch]: (value: unknown) => number } = {
  page: value => intInRange(value, { fallback: PAGED_SEARCH_DEFAULTS.page, min: 1 }),
  size: value => intInRange(value, { fallback: PAGED_SEARCH_DEFAULTS.size, max: 100, min: 1 }),
}

/** 是 options 之一才取用,否则回 fallback。 */
export function oneOf<const T extends string>(
  value: unknown,
  options: readonly T[],
  fallback: T,
): T {
  return options.find(option => option === value) ?? fallback
}

/** 字符串原样取用(不 trim,空串也算),其余回 fallback。 */
export function stringOr<F extends string | undefined>(value: unknown, fallback: F): string | F {
  return typeof value === 'string' ? value : fallback
}

/** 去掉首尾空白后非空的字符串才取用(取 trim 后的值),否则 undefined。 */
export function nonBlank(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined
  }
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

/** 数组且每一项都是 options 之一才取用(有一项不合法就整体作废),否则 undefined。 */
export function arrayOf<const T extends string>(
  value: unknown,
  options: readonly T[],
): T[] | undefined {
  if (!Array.isArray(value)) {
    return undefined
  }
  const items = value.map((item: unknown) => options.find(option => option === item))
  return items.every(item => item !== undefined) ? items : undefined
}
