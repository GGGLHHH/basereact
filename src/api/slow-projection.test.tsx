// @vitest-environment happy-dom

import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AdminUserView, MemberView } from '@/generated/api-types'
import {
  addMember,
  createUser,
  deleteUser,
  listMembers,
  listTenantMembers,
  listUsers,
  putTenantMember,
  removeMember,
  removeTenantMember,
  setMemberRoles,
  setUserRoles,
  updateUser,
} from '@/generated/client'
import { queryKeys } from '@/lib/query-keys'
import { openTab, projectedList, wait, write } from '@/testing/admin-lists'

import { useAddMember, useMembers, useRemoveMember, useSetMemberRoles } from './members'
import { usePutTenantMember, useRemoveTenantMember, useTenantMembers } from './tenants'
import { useCreateUser, useDeleteUser, useSetUserRoles, useUpdateUser, useUsers } from './users'

// 投影平时 1 秒跟上;发件箱积压、投递的进程重启,会晚上好几秒。这期间列表取回来的还是自己写之前的样子:
// 页面不能变回去,更不能把它当成新鲜的一直留着。晚得太久就分不清是没跟上还是别人又改回去了,照后端给的显示。

vi.mock('@/generated/client', () => ({
  addMember: vi.fn(),
  createUser: vi.fn(),
  deleteUser: vi.fn(),
  listMembers: vi.fn(),
  listTenantMembers: vi.fn(),
  listUsers: vi.fn(),
  putTenantMember: vi.fn(),
  removeMember: vi.fn(),
  removeTenantMember: vi.fn(),
  setMemberRoles: vi.fn(),
  setUserRoles: vi.fn(),
  updateUser: vi.fn(),
}))

// id 是 UUIDv7,按账号创建时间递增:数字越大账号越新。
function member(age: number, username: string): MemberView {
  return {
    avatar_url: null,
    display_name: username,
    email: null,
    holds_platform_role: false,
    id: `01a20000-0000-7000-8000-00000000000${age}`,
    roles: ['user'],
    status: 'active',
    username,
  }
}

const ada = member(1, 'ada')
const bob = member(3, 'bob')
const eve = member(5, 'eve')
const promoted: MemberView = { ...ada, roles: ['admin'] }

const FIRST_PAGE = { order: 'desc', page: 1, size: 20, sort_by: 'created_at' } as const
const NEVER = 60 * 60_000

/** 开着成员页,记下它先后显示过什么。 */
async function openMembers(rows: MemberView[], lag: number) {
  const list = projectedList(rows, lag)
  vi.mocked(listMembers).mockImplementation(async ({ query }) => list.read(query))
  const tab = openTab()
  const seen: string[] = []
  const useList = () => {
    const members = useMembers(FIRST_PAGE)
    const shown = members.data?.items.map(({ roles, username }) => `${username}: ${roles.join()}`)
    if (shown !== undefined && shown.join(' | ') !== seen.at(-1)) {
      seen.push(shown.join(' | '))
    }
    return members
  }
  const page = await tab.open(useList)
  return { ...tab, list, page, reopen: () => tab.open(useList), seen }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('a list on screen while the projection is behind', () => {
  type Tab = Awaited<ReturnType<typeof openMembers>>
  const writes: [
    name: string,
    change: (tab: Tab) => Promise<void>,
    after: string,
    total: number,
  ][] = [
    [
      'keeps a member that was added',
      async ({ list, use }) => {
        vi.mocked(addMember).mockImplementation(async () => {
          list.write(() => [eve, bob, ada])
          return bob
        })
        const add = use(useAddMember)
        await write(() => add.mutateAsync({ roles: ['user'], username: 'bob' }))
      },
      'eve: user | bob: user | ada: user',
      3,
    ],
    [
      'keeps the new roles',
      async ({ list, use }) => {
        vi.mocked(setMemberRoles).mockImplementation(async () => {
          list.write(() => [eve, promoted])
          return promoted
        })
        const setRoles = use(useSetMemberRoles)
        await write(() => setRoles.mutateAsync({ roles: ['admin'], userId: ada.id }))
      },
      'eve: user | ada: admin',
      2,
    ],
    [
      'does not bring a removed member back',
      async ({ list, use }) => {
        vi.mocked(removeMember).mockImplementation(async () => {
          list.write(() => [ada])
        })
        const remove = use(useRemoveMember)
        await write(() => remove.mutateAsync(eve.id))
      },
      'ada: user',
      1,
    ],
  ]

  it.each(writes)(
    '%s, and asks again until it has caught up',
    async (_name, change, after, total) => {
      const tab = await openMembers([eve, ada], 4000)
      await change(tab)
      await wait(4 * 60_000)
      expect(tab.seen).toStrictEqual(['eve: user | ada: user', after])
      expect(tab.page.shown().total).toBe(total)
      // 打开时一次;2.5 秒时还没跟上,再过 5 秒又问一次,跟上了就不再问。
      expect(listMembers).toHaveBeenCalledTimes(3)
    },
  )

  it.each(writes)(
    '%s for ten seconds when it never catches up, and does not ask forever',
    async (_name, change, after) => {
      const before = 'eve: user | ada: user'
      const tab = await openMembers([eve, ada], NEVER)
      await change(tab)
      await wait(17_000)
      expect(tab.seen).toStrictEqual([before, after])
      await wait(4 * 60_000)
      expect(tab.seen).toStrictEqual([before, after, before])
      // 打开时一次,之后 2.5、7.5、17.5、37.5 秒各一次。
      expect(listMembers).toHaveBeenCalledTimes(5)

      // 放弃了也不把那份旧的当新鲜:下次打开现取。
      tab.page.close()
      await tab.reopen()
      expect(listMembers).toHaveBeenCalledTimes(6)
    },
  )

  it('shows what somebody else has changed since', async () => {
    const { list, seen, use } = await openMembers([ada], 1000)
    vi.mocked(setMemberRoles).mockImplementation(async () => {
      list.write(() => [promoted])
      return promoted
    })
    const setRoles = use(useSetMemberRoles)
    await write(() => setRoles.mutateAsync({ roles: ['admin'], userId: ada.id }))
    // 我改完不久,别人又改了一次:列表给的既不是我改之前的,也不是我改成的。
    list.write(() => [{ ...ada, roles: ['admin', 'user'] }])
    await wait(4 * 60_000)
    expect(seen).toStrictEqual(['ada: user', 'ada: admin', 'ada: admin,user'])
    expect(listMembers).toHaveBeenCalledTimes(2)
  })

  it('shows it when somebody else has put it back', async () => {
    const { client, list, page, use } = await openMembers([ada], 1000)
    vi.mocked(setMemberRoles).mockImplementation(async () => {
      list.write(() => [promoted])
      return promoted
    })
    const setRoles = use(useSetMemberRoles)
    await write(() => setRoles.mutateAsync({ roles: ['admin'], userId: ada.id }))
    await wait(3000)
    // 列表已经给过我改成的样子:之后再给原来的,就是别人改回去了。
    list.write(() => [ada])
    await wait(1000)
    void client.invalidateQueries()
    await wait(0)
    expect(page.rows()).toStrictEqual([ada])
  })
})

function account({ id, username }: MemberView, roles: AdminUserView['roles'] = []): AdminUserView {
  return {
    avatar_url: null,
    created_at: '2026-01-01T00:00:00Z',
    display_name: username,
    email: null,
    email_verified: false,
    id,
    roles,
    username,
  }
}

function setupAccounts(rows: AdminUserView[], lag?: number) {
  const list = projectedList(rows, lag)
  vi.mocked(listUsers).mockImplementation(async ({ query }) => list.read(query))
  return { list, ...openTab() }
}

// 写完的时候列表没开着,之后又被别人改了回去:取回来的和自己写之前一模一样。
describe('a list opened after somebody else has undone the write', () => {
  const admin = account(ada, ['platform_admin'])

  it.each([
    ['right after', 2000],
    ['ten seconds later', 8000],
  ])('ends with the roles that were taken back when opened %s', async (_name, pause) => {
    const { list, open, use } = setupAccounts([account(ada)])
    const before = await open(() => useUsers(FIRST_PAGE))
    before.close()
    vi.mocked(setUserRoles).mockImplementation(async () => {
      list.write(() => [admin])
      return admin
    })
    const setRoles = use(useSetUserRoles)
    await write(() => setRoles.mutateAsync({ id: ada.id, roles: ['platform_admin'] }))
    await wait(2000)
    list.write(() => [account(ada)])
    await wait(pause)
    const page = await open(() => useUsers(FIRST_PAGE))
    await wait(30 * 60_000)
    expect(page.rows()).toStrictEqual([account(ada)])
  })

  it('does not have an account that was deleted again', async () => {
    const { list, open, use } = setupAccounts([account(ada)])
    vi.mocked(createUser).mockImplementation(async () => {
      list.write(() => [account(bob), account(ada)])
      return account(bob)
    })
    const create = use(useCreateUser)
    const request = { email: null, password: 'long-enough', roles: [], username: 'bob' }
    await write(() => create.mutateAsync(request))
    await wait(2000)
    list.write(() => [account(ada)])
    await wait(2000)
    const page = await open(() => useUsers(FIRST_PAGE))
    await wait(30 * 60_000)
    expect(page.shown()).toStrictEqual({ names: ['ada'], total: 1 })
  })

  it('has a member removed on one page and added back on the other', async () => {
    const list = projectedList([eve, ada])
    vi.mocked(listMembers).mockImplementation(async ({ query }) => list.read(query))
    vi.mocked(listTenantMembers).mockImplementation(async ({ query }) => list.read(query))
    vi.mocked(removeTenantMember).mockImplementation(async () => {
      list.write(() => [ada])
    })
    vi.mocked(addMember).mockImplementation(async () => {
      list.write(() => [eve, ada])
      return eve
    })
    const { client, open, use } = openTab()
    client.setQueryData(queryKeys.admin.auth.permissions(), {
      permissions: [],
      roles: [],
      tenant: { id: 't1', name: 't1', slug: 't1' },
      tenant_roles: [],
    })
    // 组织详情里移出,到「成员」页又加回来,再回组织详情:是同一个组织。
    const organization = await open(() => useTenantMembers('t1', FIRST_PAGE))
    const remove = use(useRemoveTenantMember)
    await write(() => remove.mutateAsync({ tenantId: 't1', userId: eve.id }))
    organization.close()
    const members = await open(() => useMembers(FIRST_PAGE))
    expect(members.shown()).toStrictEqual({ names: ['ada'], total: 1 })
    const add = use(useAddMember)
    await write(() => add.mutateAsync({ roles: ['user'], username: 'eve' }))
    members.close()
    const again = await open(() => useTenantMembers('t1', FIRST_PAGE))
    expect(again.shown()).toStrictEqual({ names: ['eve', 'ada'], total: 2 })
    await wait(30 * 60_000)
    expect(again.shown()).toStrictEqual({ names: ['eve', 'ada'], total: 2 })
  })
})

// 比「补多久」(10 秒)还晚:中间会照后端给的显示一阵,但得一直问到它跟上,不能把少一个人的列表当成新鲜的。
describe('a projection fifteen seconds behind', () => {
  it('has the new account in the end', async () => {
    const { list, open, use } = setupAccounts([account(ada)], 15_000)
    vi.mocked(createUser).mockImplementation(async () => {
      list.write(() => [account(bob), account(ada)])
      return account(bob)
    })
    const create = use(useCreateUser)
    const request = { email: null, password: 'long-enough', roles: [], username: 'bob' }
    await write(() => create.mutateAsync(request))
    const page = await open(() => useUsers(FIRST_PAGE))
    expect(page.shown()).toStrictEqual({ names: ['bob', 'ada'], total: 2 })
    await wait(60_000)
    expect(page.shown()).toStrictEqual({ names: ['bob', 'ada'], total: 2 })
  })

  it('ends with the roles somebody else has put back meanwhile', async () => {
    const { list, open, use } = setupAccounts([account(ada)], 15_000)
    const admin = account(ada, ['platform_admin'])
    vi.mocked(setUserRoles).mockImplementation(async () => {
      list.write(() => [admin])
      return admin
    })
    const before = await open(() => useUsers(FIRST_PAGE))
    before.close()
    const setRoles = use(useSetUserRoles)
    await write(() => setRoles.mutateAsync({ id: ada.id, roles: ['platform_admin'] }))
    await wait(5000)
    list.write(() => [account(ada)])
    await wait(3000)
    const page = await open(() => useUsers(FIRST_PAGE))
    expect(page.rows()).toStrictEqual([admin])
    await wait(60_000)
    expect(page.rows()).toStrictEqual([account(ada)])
  })
})

describe('the other lists that read the projection', () => {
  it('do not keep an old name for minutes when they were asked too early', async () => {
    const list = projectedList([ada], 4000)
    vi.mocked(listMembers).mockImplementation(async ({ query }) => list.read(query))
    const renamed = { ...ada, username: 'ada2' }
    vi.mocked(updateUser).mockImplementation(async () => {
      list.write(() => [renamed])
      return account(renamed)
    })
    const { open, use } = openTab()
    const update = use(useUpdateUser)
    const request = { email: null, username: 'ada2' }
    await write(() => update.mutateAsync({ id: ada.id, request }))
    // 改完账号去看成员:2.5 秒重取的那次,投影还没跟上。
    const page = await open(() => useMembers(FIRST_PAGE))
    await wait(5000)
    page.close()

    const again = await open(() => useMembers(FIRST_PAGE))
    expect(again.shown().names).toStrictEqual(['ada2'])
  })

  it('do not bring a deleted account back', async () => {
    const { list, open, use } = setupAccounts([account(eve), account(ada)], 4000)
    vi.mocked(deleteUser).mockImplementation(async () => {
      list.write(() => [account(ada)])
    })
    const page = await open(() => useUsers(FIRST_PAGE))
    const remove = use(useDeleteUser)
    await write(() => remove.mutateAsync(eve.id))
    await wait(3000)
    expect(page.shown()).toStrictEqual({ names: ['ada'], total: 1 })
  })

  it('keep the new roles of a member of an organization', async () => {
    const list = projectedList([ada], 4000)
    vi.mocked(listTenantMembers).mockImplementation(async ({ query }) => list.read(query))
    vi.mocked(putTenantMember).mockImplementation(async () => {
      list.write(() => [promoted])
      return promoted
    })
    const { open, use } = openTab()
    const page = await open(() => useTenantMembers('t1', FIRST_PAGE))
    const put = use(usePutTenantMember)
    await write(() => put.mutateAsync({ roles: ['admin'], tenantId: 't1', userId: ada.id }))
    await wait(3000)
    expect(page.rows()).toStrictEqual([promoted])
  })
})
