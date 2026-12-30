// @vitest-environment happy-dom

import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AdminUserView } from '@/generated/api-types'
import { deleteUser, listUsers } from '@/generated/client'
import { openTab, projectedList, wait, write } from '@/testing/admin-lists'

import { useDeleteUser, useUsers } from './users'

vi.mock('@/generated/client', () => ({
  createUser: vi.fn(),
  deleteUser: vi.fn(),
  getUser: vi.fn(),
  listUsers: vi.fn(),
  resetUserPassword: vi.fn(),
  setUserRoles: vi.fn(),
  updateUser: vi.fn(),
}))

// id 是 UUIDv7,按创建时间递增:数字越大账号越新。
function account(number: number, username: string): AdminUserView {
  return {
    avatar_url: `/${username}.png`,
    created_at: `2026-01-0${number}T00:00:00Z`,
    display_name: `${username} the user`,
    email: null,
    email_verified: false,
    id: `01a20000-0000-7000-8000-00000000000${number}`,
    roles: [],
    username,
  }
}

const ada = account(1, 'ada')
const bob = account(3, 'bob')
const eve = account(5, 'eve')

/** 账号页的默认条件:新的在前。 */
const FIRST_PAGE = { order: 'desc', page: 1, size: 20, sort_by: 'created_at' } as const

function setup(rows: AdminUserView[]) {
  const list = projectedList(rows)
  vi.mocked(listUsers).mockImplementation(async ({ query }) => list.read(query))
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

describe('deleting an account', () => {
  it('counts one less, so the only match of a search leaves an empty list', async () => {
    const { list, open, use } = setup([eve, bob, ada])
    const page = await open(() => useUsers({ ...FIRST_PAGE, q: 'ada' }))
    expect(page.shown()).toStrictEqual({ names: ['ada'], total: 1 })
    vi.mocked(deleteUser).mockImplementation(async () => {
      list.write(rows => rows.filter(row => row.id !== ada.id))
    })

    const remove = use(useDeleteUser)
    await write(() => remove.mutateAsync(ada.id))
    // 总数还是 1 的话,表格以为后面的行正在补上来,一直转圈。
    expect(page.shown()).toStrictEqual({ names: [], total: 0 })

    await wait(4 * 60_000)
    expect(page.shown()).toStrictEqual({ names: [], total: 0 })
  })

  it('brings up the next row', async () => {
    const { list, open, use } = setup([eve, bob, ada])
    const page = await open(() => useUsers({ ...FIRST_PAGE, size: 2 }))
    vi.mocked(deleteUser).mockImplementation(async () => {
      list.write(rows => rows.filter(row => row.id !== eve.id))
    })

    const remove = use(useDeleteUser)
    await write(() => remove.mutateAsync(eve.id))
    expect(page.shown()).toStrictEqual({ names: ['bob'], total: 2 })

    await wait(4 * 60_000)
    expect(page.shown()).toStrictEqual({ names: ['bob', 'ada'], total: 2 })
  })

  it('does not bring the account back on a list that is opened right after', async () => {
    const { list, open, use } = setup([eve, bob])
    const before = await open(() => useUsers(FIRST_PAGE))
    before.close()
    vi.mocked(deleteUser).mockImplementation(async () => {
      list.write(rows => rows.filter(row => row.id !== bob.id))
    })

    const remove = use(useDeleteUser)
    await write(() => remove.mutateAsync(bob.id))
    // 在详情页里删的:马上跳回列表。
    const page = await open(() => useUsers(FIRST_PAGE))
    expect(page.shown()).toStrictEqual({ names: ['eve'], total: 1 })

    await wait(4 * 60_000)
    expect(page.shown()).toStrictEqual({ names: ['eve'], total: 1 })
  })
})
