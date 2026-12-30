// @vitest-environment happy-dom

import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { MemberView } from '@/generated/api-types'
import { listMembers, removeMember } from '@/generated/client'
import { openTab, projectedList, wait, write } from '@/testing/admin-lists'

import { useMembers, useRemoveMember } from './members'

vi.mock('@/generated/client', () => ({
  addMember: vi.fn(),
  listMembers: vi.fn(),
  removeMember: vi.fn(),
  setMemberRoles: vi.fn(),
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
const bob = member(3, 'bob')
const eve = member(5, 'eve')

/** 成员页的默认条件:按账号创建时间,新的在前。 */
const FIRST_PAGE = { order: 'desc', page: 1, size: 20, sort_by: 'created_at' } as const

function setup(rows: MemberView[]) {
  const list = projectedList(rows)
  vi.mocked(listMembers).mockImplementation(async ({ query }) => list.read(query))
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

describe('removing a member', () => {
  it('counts one less, so the only match of a search leaves an empty list', async () => {
    const { list, open, use } = setup([eve, bob, ada])
    const page = await open(() => useMembers({ ...FIRST_PAGE, q: 'ada' }))
    expect(page.shown()).toStrictEqual({ names: ['ada'], total: 1 })
    vi.mocked(removeMember).mockImplementation(async () => {
      list.write(rows => rows.filter(row => row.id !== ada.id))
    })

    const remove = use(useRemoveMember)
    await write(() => remove.mutateAsync(ada.id))
    // 总数还是 1 的话,表格以为后面的行正在补上来,一直转圈。
    expect(page.shown()).toStrictEqual({ names: [], total: 0 })

    await wait(4 * 60_000)
    expect(page.shown()).toStrictEqual({ names: [], total: 0 })
  })

  it('brings up the next row', async () => {
    const { list, open, use } = setup([eve, bob, ada])
    const page = await open(() => useMembers({ ...FIRST_PAGE, size: 2 }))
    vi.mocked(removeMember).mockImplementation(async () => {
      list.write(rows => rows.filter(row => row.id !== eve.id))
    })

    const remove = use(useRemoveMember)
    await write(() => remove.mutateAsync(eve.id))
    expect(page.shown()).toStrictEqual({ names: ['bob'], total: 2 })

    await wait(4 * 60_000)
    expect(page.shown()).toStrictEqual({ names: ['bob', 'ada'], total: 2 })
  })
})
