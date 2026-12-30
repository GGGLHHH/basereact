// @vitest-environment happy-dom

import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AdminUserView } from '@/generated/api-types'
import {
  createUser,
  deleteUser,
  listUsers,
  setUserProfile,
  setUserRoles,
  updateUser,
} from '@/generated/client'
import { queryKeys } from '@/lib/query-keys'
import { openTab, projectedList, wait, write } from '@/testing/admin-lists'

import { useUpdateUserProfile } from './profile'
import { useCreateUser, useDeleteUser, useSetUserRoles, useUpdateUser, useUsers } from './users'

vi.mock('@/generated/client', () => ({
  createUser: vi.fn(),
  deleteUser: vi.fn(),
  getUser: vi.fn(),
  listUsers: vi.fn(),
  resetUserPassword: vi.fn(),
  setUserProfile: vi.fn(),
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

describe('creating an account', () => {
  const request = { email: null, password: 'secret', roles: [], username: 'eve' }

  it('has the account first in the list one comes back to, and keeps it there', async () => {
    const { list, open, use } = setup([bob, ada])
    const before = await open(() => useUsers(FIRST_PAGE))
    before.close()
    vi.mocked(createUser).mockImplementation(async () => {
      list.write(() => [eve, bob, ada])
      return eve
    })

    const create = use(useCreateUser)
    await write(() => create.mutateAsync(request))
    const page = await open(() => useUsers(FIRST_PAGE))
    expect(page.shown()).toStrictEqual({ names: ['eve', 'bob', 'ada'], total: 3 })

    await wait(4 * 60_000)
    expect(page.shown()).toStrictEqual({ names: ['eve', 'bob', 'ada'], total: 3 })
  })

  it('has the account even in a list that is opened for the first time right after', async () => {
    const { list, open, use } = setup([bob, ada])
    vi.mocked(createUser).mockImplementation(async () => {
      list.write(() => [eve, bob, ada])
      return eve
    })

    const create = use(useCreateUser)
    await write(() => create.mutateAsync(request))
    // 直接打开的新建页:列表还没有缓存,跳过去就取,这时投影还没跟上。
    const page = await open(() => useUsers(FIRST_PAGE))
    expect(page.shown()).toStrictEqual({ names: ['eve', 'bob', 'ada'], total: 3 })

    await wait(4 * 60_000)
    expect(page.shown()).toStrictEqual({ names: ['eve', 'bob', 'ada'], total: 3 })
  })
})

describe('changing an account', () => {
  const changes: [string, AdminUserView, () => () => Promise<unknown>][] = [
    [
      'a new name',
      { ...ada, username: 'ada2' },
      () => {
        const update = useUpdateUser()
        return () => update.mutateAsync({ id: ada.id, request: { email: null, username: 'ada2' } })
      },
    ],
    [
      'new roles',
      { ...ada, roles: ['platform_admin'] },
      () => {
        const setRoles = useSetUserRoles()
        return () => setRoles.mutateAsync({ id: ada.id, roles: ['r1'] })
      },
    ],
    [
      'a new display name',
      { ...ada, display_name: 'Ada L.' },
      () => {
        const save = useUpdateUserProfile()
        const request = { avatar_content_id: null, display_name: 'Ada L.', phone: null }
        return () => save.mutateAsync({ request, userId: ada.id })
      },
    ],
  ]
  it.each(changes)(
    'does not undo %s in the list one goes back to',
    async (_name, changed, useChange) => {
      const { list, open, use } = setup([ada])
      const before = await open(() => useUsers(FIRST_PAGE))
      before.close()
      for (const api of [updateUser, setUserRoles]) {
        vi.mocked(api).mockImplementation(async () => {
          list.write(() => [changed])
          return changed
        })
      }
      vi.mocked(setUserProfile).mockImplementation(async () => {
        list.write(() => [changed])
        const { avatar_url = null, created_at, display_name = null, id: user_id } = changed
        return { avatar_url, created_at, display_name, updated_at: created_at, user_id }
      })

      const change = use(useChange)
      await write(change)
      // 编辑完点「返回」。
      const page = await open(() => useUsers(FIRST_PAGE))
      expect(page.rows()).toStrictEqual([changed])

      await wait(4 * 60_000)
      expect(page.rows()).toStrictEqual([changed])
    },
  )

  it('keeps the display name and the picture the answer left out', async () => {
    const { client, open, use } = setup([ada])
    client.setQueryData(queryKeys.users.detail(ada.id), ada)
    const page = await open(() => useUsers(FIRST_PAGE))
    // 后端分进程部署时,写接口给不出这两样,只有列表有。改账号、改角色并不改它们。
    vi.mocked(updateUser).mockResolvedValue({
      ...ada,
      avatar_url: null,
      display_name: null,
      username: 'ada2',
    })

    const update = use(useUpdateUser)
    await write(() =>
      update.mutateAsync({ id: ada.id, request: { email: null, username: 'ada2' } }),
    )
    expect(page.rows()).toStrictEqual([{ ...ada, username: 'ada2' }])
    expect(client.getQueryData(queryKeys.users.detail(ada.id))).toStrictEqual({
      ...ada,
      username: 'ada2',
    })
  })

  it('updates its detail and leaves the details of other accounts alone', async () => {
    const { client, use } = setup([bob, ada])
    client.setQueryData(queryKeys.users.detail(ada.id), ada)
    client.setQueryData(queryKeys.users.detail(bob.id), bob)
    const renamed = { ...ada, username: 'ada2' }
    vi.mocked(updateUser).mockResolvedValue(renamed)

    const update = use(useUpdateUser)
    await write(() =>
      update.mutateAsync({ id: ada.id, request: { email: null, username: 'ada2' } }),
    )
    await wait(4 * 60_000)
    expect(client.getQueryData(queryKeys.users.detail(ada.id))).toStrictEqual(renamed)
    expect(client.getQueryState(queryKeys.users.detail(ada.id))?.isInvalidated).toBe(true)
    expect(client.getQueryState(queryKeys.users.detail(bob.id))?.isInvalidated).toBe(false)
  })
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

// 成员列表、组件列表上也有账号的名字,页面不开着,等下次进去再取。
describe('other lists that show accounts', () => {
  const lists = {
    members: queryKeys.members.list(FIRST_PAGE),
    'members of an organization': queryKeys.tenants.memberList('t1', FIRST_PAGE),
    widgets: queryKeys.widgets.list({ page: 1 }),
  }

  function cacheLists() {
    const tab = setup([ada])
    for (const key of Object.values(lists)) {
      tab.client.setQueryData(key, { items: [], page_info: { mode: 'offset', page: 1, size: 20 } })
    }
    const stale = () =>
      Object.entries(lists)
        .filter(([, key]) => tab.client.getQueryState(key)?.isInvalidated)
        .map(([name]) => name)
    return { ...tab, stale }
  }

  it('ask again after an account was renamed or deleted', async () => {
    const renamed = cacheLists()
    vi.mocked(updateUser).mockResolvedValue({ ...ada, username: 'ada2' })
    const update = renamed.use(useUpdateUser)
    await write(() =>
      update.mutateAsync({ id: ada.id, request: { email: null, username: 'ada2' } }),
    )
    await wait(5000)
    expect(renamed.stale()).toStrictEqual(Object.keys(lists))

    const deleted = cacheLists()
    const remove = deleted.use(useDeleteUser)
    await write(() => remove.mutateAsync(ada.id))
    await wait(5000)
    expect(deleted.stale()).toStrictEqual(Object.keys(lists))
  })

  it('do not when nothing they show has changed', async () => {
    const { stale, use } = cacheLists()
    vi.mocked(createUser).mockResolvedValue(eve)
    const create = use(useCreateUser)
    await write(() =>
      create.mutateAsync({ email: null, password: 'secret', roles: [], username: 'eve' }),
    )
    await wait(5000)
    // 新账号还不是任何组织的成员,也没建过组件。
    expect(stale()).toStrictEqual([])
  })
})
