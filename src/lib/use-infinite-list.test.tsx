// @vitest-environment happy-dom

import { act, cleanup } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { openTab, wait } from '@/testing/admin-lists'

import { defined } from './defined'
import type { BaseInfiniteListOptions } from './use-infinite-list'
import { useInfiniteCursorList } from './use-infinite-list'

const KEY = ['options']

/** 一个下拉:打开才取,每页两条,一共三页。 */
function picker({
  keepPages: initial,
  staleTime,
}: Pick<BaseInfiniteListOptions, 'keepPages' | 'staleTime'> = {}) {
  const asked: string[] = []
  const server = { isDown: false }
  async function read(cursor: string) {
    asked.push(cursor)
    if (server.isDown) {
      throw new Error('no answer')
    }
    const next = Number(cursor) + 1
    return {
      items: [`${cursor}a`, `${cursor}b`],
      nextCursor: next > 3 ? undefined : String(next),
    }
  }
  const tab = openTab()
  let toggle: (isOpen: boolean) => void = () => {}
  let keep: (keepPages: boolean) => void = () => {}
  const { result } = tab.mount(() => {
    const [isOpen, setIsOpen] = useState(false)
    const [keepPages, setKeepPages] = useState(initial)
    toggle = setIsOpen
    keep = setKeepPages
    return useInfiniteCursorList<string>({
      ...defined({ keepPages, staleTime }),
      enabled: isOpen,
      pageSize: 2,
      queryFn: ({ cursor = '1' }) => read(cursor),
      queryKey: KEY,
    })
  })
  return {
    ...tab,
    asked,
    close: () => act(() => toggle(false)),
    items: () => result.current.items,
    server,
    setKeepPages: (keepPages: boolean) => act(() => keep(keepPages)),
    more: async () => {
      act(() => result.current.onLoadMore())
      await wait(0)
    },
    open: async () => {
      act(() => toggle(true))
      await wait(0)
    },
  }
}

const THREE_PAGES = ['1a', '1b', '2a', '2b', '3a', '3b']

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('opening a picker again', () => {
  async function scrolledToTheEnd(options?: Parameters<typeof picker>[0]) {
    const list = picker(options)
    await list.open()
    await list.more()
    await list.more()
    expect(list.items()).toStrictEqual(THREE_PAGES)
    list.close()
    list.asked.length = 0
    return list
  }

  it('shows everything loaded so far while it is fresh, without a request', async () => {
    const { asked, items, open } = await scrolledToTheEnd()
    await open()
    expect(items()).toStrictEqual(THREE_PAGES)
    expect(asked).toStrictEqual([])
  })

  it('asks for the first page only once the data is out of date, not for every page in turn', async () => {
    const { asked, client, items, more, open } = await scrolledToTheEnd()
    void client.invalidateQueries({ queryKey: KEY, refetchType: 'none' })
    await open()
    expect(asked).toStrictEqual(['1'])
    expect(items()).toStrictEqual(['1a', '1b'])

    // 往下滚照样接着加载。
    await more()
    await more()
    expect(items()).toStrictEqual(THREE_PAGES)
    expect(asked).toStrictEqual(['1', '2', '3'])
  })

  it('treats data that has aged the same way', async () => {
    const { asked, open } = await scrolledToTheEnd()
    await wait(5 * 60_000)
    await open()
    expect(asked).toStrictEqual(['1'])
  })

  it('goes by the stale time of the list itself when it has one', async () => {
    const { asked, items, open } = await scrolledToTheEnd({ staleTime: 10 * 60_000 })
    await wait(9 * 60_000)
    await open()
    expect(items()).toStrictEqual(THREE_PAGES)
    expect(asked).toStrictEqual([])
  })

  it('goes on from the first page when asking for it again fails', async () => {
    const { client, items, more, open, server } = await scrolledToTheEnd()
    void client.invalidateQueries({ queryKey: KEY, refetchType: 'none' })
    server.isDown = true
    await open()
    expect(items()).toStrictEqual(['1a', '1b'])

    server.isDown = false
    await more()
    expect(items()).toStrictEqual(['1a', '1b', '2a', '2b'])
    // 哪一页是用哪个游标取的,一页对一个:多出来的会错位。
    expect(client.getQueryData(KEY)).toMatchObject({ pageParams: [undefined, '2'] })
  })

  it('does not shorten the list while it is being closed', async () => {
    const { client, close, items, more, open } = picker()
    await open()
    await more()
    void client.invalidateQueries({ queryKey: KEY, refetchType: 'none' })
    // 收起的动画里还看得到它。
    close()
    expect(items()).toStrictEqual(['1a', '1b', '2a', '2b'])
  })

  it('does not shorten the list on screen when the selection is cleared', async () => {
    const { client, items, open, setKeepPages } = await scrolledToTheEnd({ keepPages: true })
    await open()
    void client.invalidateQueries({ queryKey: KEY, refetchType: 'none' })
    setKeepPages(false)
    expect(items()).toStrictEqual(THREE_PAGES)
  })

  it('keeps every page when something on a later one may be selected', async () => {
    const { asked, items, open } = await scrolledToTheEnd({ keepPages: true })
    await wait(5 * 60_000)
    await open()
    // 裁掉的话,选中的那一项不在列表里:没有勾,也不会滚到它那里。
    expect(items()).toStrictEqual(THREE_PAGES)
    expect(asked).toStrictEqual(['1', '2', '3'])
  })
})
