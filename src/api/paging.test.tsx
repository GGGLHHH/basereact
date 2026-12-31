// @vitest-environment happy-dom

import { act, cleanup } from '@testing-library/react'
import { useState } from 'react'
import type { Mock } from 'vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  listAuthEvents,
  listMembers,
  listTenantMembers,
  listTenants,
  listUsers,
  listWidgets,
} from '@/generated/client'
import { openTab, wait } from '@/testing/admin-lists'

import { useAuthEventsPage } from './auth-events'
import { useMembers } from './members'
import { useTenantMembers, useTenants } from './tenants'
import { useUsers } from './users'
import { useWidgets } from './widgets'

vi.mock('@/generated/client', () => ({
  listAuthEvents: vi.fn(),
  listMembers: vi.fn(),
  listTenantMembers: vi.fn(),
  listTenants: vi.fn(),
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

// 下一页回来之前留着这一页:不然整张表闪空、总数闪成 0,分页条跟着跳。
describe('turning a page', () => {
  const lists = [
    ['accounts', listUsers, (page: number) => useUsers({ page })],
    ['members', listMembers, (page: number) => useMembers({ page })],
    ['organizations', listTenants, (page: number) => useTenants({ page })],
    [
      'members of an organization',
      listTenantMembers,
      (page: number) => useTenantMembers('t1', { page }),
    ],
    ['widgets', listWidgets, (page: number) => useWidgets({ page })],
    [
      'auth events',
      listAuthEvents,
      (page: number) => useAuthEventsPage({ outcome: 'all', page, q: '', size: 20 }),
    ],
  ] as const

  it.each(lists)(
    'keeps the rows until the next ones are there: %s',
    async (_name, api, useList) => {
      const answers: ((rows: string) => void)[] = []
      ;(api as Mock<() => Promise<unknown>>).mockImplementation(
        () =>
          new Promise(resolve => {
            answers.push(resolve)
          }),
      )
      let turnTo: (page: number) => void = () => {}
      const { result } = openTab().mount(() => {
        const [page, setPage] = useState(1)
        turnTo = setPage
        const { data, isPending } = useList(page)
        return { data, isPending }
      })
      answers[0]?.('page 1')
      await wait(0)

      act(() => turnTo(2))
      expect(result.current).toStrictEqual({ data: 'page 1', isPending: false })
      answers[1]?.('page 2')
      await wait(0)
      expect(result.current).toStrictEqual({ data: 'page 2', isPending: false })
    },
  )
})
