// @vitest-environment happy-dom

import { act, cleanup } from '@testing-library/react'
import { useState } from 'react'
import type { Mock } from 'vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  listAuthEvents,
  listMembers,
  listTenantMembers,
  listUsers,
  listWidgets,
} from '@/generated/client'
import { openTab, wait } from '@/testing/admin-lists'

import { useAuthEventsPage } from './auth-events'
import { useMembers } from './members'
import { useTenantMembers } from './tenants'
import { useInfiniteUserOptions, useUsers } from './users'
import { useWidgets } from './widgets'

vi.mock('@/generated/client', () => ({
  listAuthEvents: vi.fn(),
  listMembers: vi.fn(),
  listTenantMembers: vi.fn(),
  listUsers: vi.fn(),
  listWidgets: vi.fn(),
}))

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
})

// 搜索是整表扫,打字停顿一下就发一条:不停掉旧的,慢查询会一条条叠着跑,还占住浏览器的连接。
describe('a list request nobody waits for any more', () => {
  const lists = [
    ['accounts', listUsers, (q: string) => useUsers({ q })],
    ['account options', listUsers, (q: string) => useInfiniteUserOptions({ search: q })],
    ['members', listMembers, (q: string) => useMembers({ q })],
    ['members of an organization', listTenantMembers, (q: string) => useTenantMembers('t1', { q })],
    ['widgets', listWidgets, (q: string) => useWidgets({ page: q.length })],
    [
      'auth events',
      listAuthEvents,
      (q: string) => useAuthEventsPage({ outcome: 'all', page: 1, q, size: 20 }),
    ],
  ] as const

  it.each(lists)('is stopped: %s', async (_name, api, useList) => {
    const signals: (AbortSignal | undefined)[] = []
    const request = api as Mock<(options: { signal?: AbortSignal }) => Promise<unknown>>
    request.mockImplementation(({ signal }) => {
      signals.push(signal)
      return new Promise(() => {})
    })
    let type: (text: string) => void = () => {}
    const { unmount } = openTab().mount(() => {
      const [q, setQ] = useState('s')
      type = setQ
      useList(q)
    })
    await wait(0)
    act(() => type('sm'))
    await wait(0)
    // 换了条件:前一条停掉,新的照跑。
    expect(signals.map(signal => signal?.aborted)).toStrictEqual([true, false])

    // 页面离开了:也不用跑完。
    unmount()
    expect(signals.map(signal => signal?.aborted)).toStrictEqual([true, true])
  })
})
