import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PROJECTION_LAG_MS, refetchAfterWrite, removeFromPages } from './paged-cache'

const LISTS = ['rows', 'list']

function page(ids: string[], total: number | null, size = 2) {
  return {
    items: ids.map(id => ({ id })),
    page_info: {
      mode: 'offset',
      page: 1,
      size,
      total,
      total_pages: total === null ? null : Math.ceil(total / size),
    },
  }
}

/** 缓存里放好几份列表,key 的最后一段是请求参数。 */
function cached(...pages: [request: object, page: object][]) {
  const client = new QueryClient()
  for (const [request, data] of pages) {
    client.setQueryData([...LISTS, request], data)
  }
  return {
    client,
    isStale: (request: object) => client.getQueryState([...LISTS, request])?.isInvalidated,
    shown: (request: object) => client.getQueryData([...LISTS, request]),
  }
}

/** 页面上开着的列表:每次请求都要手动给回答。 */
function openList(client: QueryClient, request: object) {
  const answers: ((page: object) => void)[] = []
  const stop = new QueryObserver(client, {
    queryFn: () =>
      new Promise<object>(resolve => {
        answers.push(resolve)
      }),
    queryKey: [...LISTS, request],
    staleTime: Infinity,
  }).subscribe(() => {})
  return { answers, stop }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('removeFromPages', () => {
  it('takes the row out and counts one less', () => {
    const { client, shown } = cached([{ page: 1 }, page(['a', 'b'], 5)])
    removeFromPages(client, LISTS, 'a')
    expect(shown({ page: 1 })).toStrictEqual(page(['b'], 4))
  })

  it('counts one less on the pages without conditions that do not show the row, too', () => {
    const second = { order: 'desc', page: 2, q: undefined, size: 2, sort_by: 'created_at' }
    const { client, shown } = cached([second, page(['c', 'd'], 5)])
    removeFromPages(client, LISTS, 'a')
    expect(shown(second)).toStrictEqual(page(['c', 'd'], 4))
  })

  it('leaves the count of a search alone when nobody knows whether the row matched', () => {
    const { client, shown } = cached([{ page: 1, q: 'c' }, page(['c'], 1)])
    removeFromPages(client, LISTS, 'a')
    expect(shown({ page: 1, q: 'c' })).toStrictEqual(page(['c'], 1))
  })

  it('does not make up a count the server did not give', () => {
    const { client, shown } = cached([{ page: 1 }, page(['a'], null)])
    removeFromPages(client, LISTS, 'a')
    expect(shown({ page: 1 })).toStrictEqual(page([], null))
  })

  it('stops a refetch that would bring the row back', async () => {
    const { client, shown } = cached([{ page: 1 }, page(['a', 'b'], 2)])
    const { answers, stop } = openList(client, { page: 1 })
    void client.invalidateQueries({ queryKey: LISTS })
    removeFromPages(client, LISTS, 'a')
    answers[0]?.(page(['a', 'b'], 2))
    await vi.advanceTimersByTimeAsync(0)
    expect(shown({ page: 1 })).toStrictEqual(page(['b'], 1))
    stop()
  })

  it('does not stop a page that has nothing to show yet', async () => {
    const { client, shown } = cached()
    const { answers, stop } = openList(client, { page: 3 })
    removeFromPages(client, LISTS, 'a')
    // 停掉就没有人再取了,页面一直空着。
    answers[0]?.(page(['c'], 5))
    await vi.advanceTimersByTimeAsync(0)
    expect(shown({ page: 3 })).toStrictEqual(page(['c'], 5))
    stop()
  })
})

describe('refetchAfterWrite', () => {
  it('leaves the lists fresh until the projection has caught up', () => {
    const { client, isStale } = cached([{ page: 1 }, page(['a'], 1)])
    client.setQueryData(['others'], [])
    refetchAfterWrite(client, [LISTS])
    // 这期间标旧的话,列表一挂上就去取,拿到的是写之前的样子。
    vi.advanceTimersByTime(PROJECTION_LAG_MS - 1)
    expect(isStale({ page: 1 })).toBe(false)

    vi.advanceTimersByTime(1)
    expect(isStale({ page: 1 })).toBe(true)
    expect(client.getQueryState(['others'])?.isInvalidated).toBe(false)
  })

  it('waits for the last of several writes, then asks for everything they touched once', async () => {
    const { client } = cached([{ page: 1 }, page(['a', 'b'], 2)])
    const { answers, stop } = openList(client, { page: 1 })
    refetchAfterWrite(client, [LISTS])
    await vi.advanceTimersByTimeAsync(PROJECTION_LAG_MS - 500)
    // 各等各的话,前一次到点时这一次写的还没跟上,取回来会把它冲掉。
    refetchAfterWrite(client, [[...LISTS, { page: 1 }], ['others']])
    await vi.advanceTimersByTimeAsync(PROJECTION_LAG_MS - 1)
    expect(answers).toHaveLength(0)

    await vi.advanceTimersByTimeAsync(1)
    expect(answers).toHaveLength(1)
    stop()
  })

  it('starts over after it has asked', () => {
    const { client, isStale } = cached([{ page: 1 }, page(['a'], 1)])
    refetchAfterWrite(client, [LISTS])
    vi.advanceTimersByTime(PROJECTION_LAG_MS)
    client.setQueryData([...LISTS, { page: 1 }], page(['a'], 1))

    refetchAfterWrite(client, [['others']])
    vi.advanceTimersByTime(PROJECTION_LAG_MS)
    expect(isStale({ page: 1 })).toBe(false)
  })
})
