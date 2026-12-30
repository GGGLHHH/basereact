// @vitest-environment happy-dom

import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Page_AuthEventRow } from '@/generated/api-types'
import { listAuthEvents } from '@/generated/client'
import { openTab, wait } from '@/testing/admin-lists'

import { useAuthEventsList } from './auth-events'

vi.mock('@/generated/client', () => ({ listAuthEvents: vi.fn(), statsAuthEvents: vi.fn() }))

beforeEach(() => {
  vi.useFakeTimers()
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
    expect(listAuthEvents).toHaveBeenCalledExactlyOnceWith({ query: { cursor: '', size: 80 } })
  })
})
