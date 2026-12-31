// @vitest-environment happy-dom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { MemberView } from '@/generated/api-types'
import { listMembers, removeMember } from '@/generated/client'
import { projectedList, wait } from '@/testing/admin-lists'

import { MembersPage } from './-members-page'

// 真实的成员页 + 真实的缓存,只换掉接口:写完之后页面上看得见的是什么。

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@tanstack/react-router', () => ({
  getRouteApi: () => ({
    useNavigate: () => vi.fn(),
    useSearch: () => ({ order: 'desc', page: 1, q: 'ada', size: 20, sort_by: 'created_at' }),
  }),
}))
vi.mock('@/generated/client', () => ({
  addMember: vi.fn(),
  listMembers: vi.fn(),
  removeMember: vi.fn(),
  setMemberRoles: vi.fn(),
}))
vi.mock('@/lib/use-current-session', () => ({ useCurrentUserId: () => 'me' }))
vi.mock('@/lib/use-access-policy', () => ({
  useMyPermissions: () => [],
  usePolicyGranted: () => true,
}))

const ada: MemberView = {
  avatar_url: null,
  display_name: 'Ada Lovelace',
  email: null,
  holds_platform_role: false,
  id: '01a20000-0000-7000-8000-000000000001',
  roles: ['user'],
  status: 'active',
  username: 'ada',
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('members page', () => {
  it('says that nothing matches after the only match was removed, instead of loading forever', async () => {
    const list = projectedList([ada])
    vi.mocked(listMembers).mockImplementation(async ({ query }) => list.read(query))
    vi.mocked(removeMember).mockImplementation(async () => {
      list.write(() => [])
    })
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MembersPage />
      </QueryClientProvider>,
    )
    await wait(0)
    expect(screen.getByText('Ada Lovelace')).toBeTruthy()

    fireEvent.click(screen.getByLabelText('Remove'))
    fireEvent.click(screen.getByRole('button', { name: 'Remove member' }))
    await wait(500)

    expect(screen.queryByText('Ada Lovelace')).toBeNull()
    expect(
      document.querySelector(
        '[data-slot="data-table"] [data-slot="loading-overlay"][data-loading]',
      ),
    ).toBeNull()
    expect(screen.getByText('Nothing matches')).toBeTruthy()
  })
})
