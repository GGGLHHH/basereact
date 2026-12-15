import { describe, expect, it, vi } from 'vitest'

import type { PageInfo } from '@/generated/api-types'

import { pagedTableState, pageHandlers, toDataPagination } from './pagination'

describe('toDataPagination', () => {
  it('maps offset PageInfo (size→limit, nullish total→0)', () => {
    expect(
      toDataPagination({ mode: 'offset', page: 2, size: 50, total: 137, total_pages: 3 }),
    ).toStrictEqual({ limit: 50, page: 2, total: 137 })
    // total 省略/为 null → 兜 0。
    expect(toDataPagination({ mode: 'offset', page: 1, size: 20 })).toStrictEqual({
      limit: 20,
      page: 1,
      total: 0,
    })
  })

  it('falls back to an empty first page when info is undefined (loading)', () => {
    expect(toDataPagination(undefined)).toStrictEqual({ limit: 20, page: 1, total: 0 })
  })

  it('throws on cursor mode — a numbered pager cannot represent it', () => {
    expect(() =>
      toDataPagination({ mode: 'cursor', has_more: true, limit: 20, next_cursor: 'x' }),
    ).toThrow(/offset/)
  })
})

describe('pagedTableState', () => {
  const pageInfo: PageInfo = { mode: 'offset', page: 1, size: 20, total: 2, total_pages: 1 }
  const refetch = vi.fn<() => Promise<unknown>>().mockResolvedValue(undefined)

  it('reports an error only when there is nothing to show', () => {
    expect(
      pagedTableState({ data: undefined, isError: true, isPending: false, refetch }),
    ).toMatchObject({ data: [], isError: true, total: 0 })
    // 后台重取失败、手上还有上一次的数据:继续显示它。
    expect(
      pagedTableState({
        data: { items: ['a', 'b'], page_info: pageInfo },
        isError: true,
        isPending: false,
        refetch,
      }),
    ).toMatchObject({ data: ['a', 'b'], isError: false, total: 2 })
  })

  it('retries by refetching', () => {
    pagedTableState({ data: undefined, isError: true, isPending: false, refetch }).onRetry()
    expect(refetch).toHaveBeenCalledOnce()
  })
})

describe('pageHandlers', () => {
  it('patches the page, and goes back to the first page when the size changes', () => {
    const update = vi.fn()
    const handlers = pageHandlers(update)
    handlers.onPageChange(3)
    handlers.onLimitChange(50)
    expect(update.mock.calls).toStrictEqual([[{ page: 3 }], [{ page: 1, size: 50 }]])
  })
})
