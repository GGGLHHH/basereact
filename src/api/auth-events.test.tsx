// @vitest-environment happy-dom

import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AuthStats, Page_AuthEventRow } from '@/generated/api-types'
import { listAuthEvents, statsAuthEvents } from '@/generated/client'
import { openTab, wait } from '@/testing/admin-lists'

import { useAuthEventsList, useAuthEventsPage, useAuthEventsStats } from './auth-events'

vi.mock('@/generated/client', () => ({ listAuthEvents: vi.fn(), statsAuthEvents: vi.fn() }))

beforeEach(() => {
  vi.useFakeTimers()
  vi.mocked(statsAuthEvents).mockResolvedValue({} as AuthStats)
  vi.mocked(listAuthEvents).mockResolvedValue({ items: [] } as unknown as Page_AuthEventRow)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('the snapshots behind the live events', () => {
  it('reads the latest events by cursor, which counts nothing', async () => {
    openTab().mount(() => useAuthEventsList(80))
    await wait(0)
    // 不给 cursor 就是数字分页:后端取完 80 条,还要把全表数一遍。
    expect(listAuthEvents).toHaveBeenCalledExactlyOnceWith({
      query: { cursor: '', size: 80 },
      signal: expect.any(AbortSignal) as AbortSignal,
    })
  })

  it('takes new ones every time the page is opened', async () => {
    const { mount } = openTab()
    const usePage = () => {
      useAuthEventsStats()
      useAuthEventsList(80)
      useAuthEventsPage({ outcome: 'all', page: 1, q: '', size: 20 })
    }
    const first = mount(usePage)
    await wait(0)
    first.unmount()

    // 离开期间的事件不在上次的快照里,新连上的事件流也不会补发。
    await wait(60_000)
    mount(usePage)
    await wait(0)
    expect(statsAuthEvents).toHaveBeenCalledTimes(2)
    // 事件流的种子两次;下面的表照旧 5 分钟内用缓存。
    expect(vi.mocked(listAuthEvents).mock.calls.map(([{ query }]) => query?.size)).toStrictEqual([
      80, 20, 80,
    ])
  })
})
