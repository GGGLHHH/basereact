// @vitest-environment happy-dom

import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { MemberView } from '@/generated/api-types'
import { listTenantMembers, removeTenantMember } from '@/generated/client'
import { openTab, projectedList, wait, write } from '@/testing/admin-lists'

import { useRemoveTenantMember, useTenantMembers } from './tenants'

vi.mock('@/generated/client', () => ({
  createTenant: vi.fn(),
  getTenant: vi.fn(),
  listTenantMembers: vi.fn(),
  listTenants: vi.fn(),
  putTenantMember: vi.fn(),
  removeTenantMember: vi.fn(),
  updateTenant: vi.fn(),
}))

// id 是 UUIDv7,按账号创建时间递增:数字越大账号越新。
function member(account: number, username: string): MemberView {
  return {
    avatar_url: `/${username}.png`,
    display_name: `${username} the member`,
    email: null,
    holds_platform_role: false,
    id: `01a20000-0000-7000-8000-00000000000${account}`,
    roles: ['user'],
    status: 'active',
    username,
  }
}

const ada = member(1, 'ada')
const eve = member(5, 'eve')

/** 组织详情里成员表的默认条件:按账号创建时间,新的在前。 */
const FIRST_PAGE = { order: 'desc', page: 1, size: 20, sort_by: 'created_at' } as const

function setup(rows: MemberView[]) {
  const list = projectedList(rows)
  vi.mocked(listTenantMembers).mockImplementation(async ({ query }) => list.read(query))
  return { list, ...openTab() }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('removing a member of an organization', () => {
  it('counts one less and brings up the next row', async () => {
    const { list, open, use } = setup([eve, ada])
    const page = await open(() => useTenantMembers('t1', { ...FIRST_PAGE, size: 1 }))
    expect(page.shown()).toStrictEqual({ names: ['eve'], total: 2 })
    vi.mocked(removeTenantMember).mockImplementation(async () => {
      list.write(rows => rows.filter(row => row.id !== eve.id))
    })

    const remove = use(useRemoveTenantMember)
    await write(() => remove.mutateAsync({ tenantId: 't1', userId: eve.id }))
    expect(page.shown()).toStrictEqual({ names: [], total: 1 })

    await wait(4 * 60_000)
    expect(page.shown()).toStrictEqual({ names: ['ada'], total: 1 })
  })
})
