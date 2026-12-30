// @vitest-environment happy-dom

import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { MemberView } from '@/generated/api-types'
import { addMember, listMembers, removeMember, setMemberRoles } from '@/generated/client'
import { queryKeys } from '@/lib/query-keys'
import { openTab, projectedList, wait, write } from '@/testing/admin-lists'

import { useAddMember, useMembers, useRemoveMember, useSetMemberRoles } from './members'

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

/** 后台里总知道自己在哪个组织(进壳就取了权限集)。 */
function setup(rows: MemberView[], lag?: number) {
  const list = projectedList(rows, lag)
  vi.mocked(listMembers).mockImplementation(async ({ query }) => list.read(query))
  const tab = openTab()
  const enter = (id: string) =>
    tab.client.setQueryData(queryKeys.admin.auth.permissions(), {
      permissions: [],
      roles: [],
      tenant: { id, name: id, slug: id },
      tenant_roles: [],
    })
  enter('org-a')
  return { enter, list, ...tab }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('adding a member', () => {
  it('shows them at once, and still does after the list was asked again', async () => {
    const { list, open, use } = setup([eve, ada])
    const page = await open(() => useMembers(FIRST_PAGE))
    vi.mocked(addMember).mockImplementation(async () => {
      list.write(() => [eve, bob, ada])
      return bob
    })

    const add = use(useAddMember)
    await write(() => add.mutateAsync({ roles: ['user'], username: 'bob' }))
    // 账号不是最新的:放在按创建时间该在的位置,重取之后不挪动。
    expect(page.shown()).toStrictEqual({ names: ['eve', 'bob', 'ada'], total: 3 })

    await wait(4 * 60_000)
    expect(page.shown()).toStrictEqual({ names: ['eve', 'bob', 'ada'], total: 3 })
  })

  it('puts them first when the list is sorted by the time of joining', async () => {
    const { list, open, use } = setup([eve, ada])
    const page = await open(() => useMembers({ ...FIRST_PAGE, sort_by: 'added_at' }))
    vi.mocked(addMember).mockImplementation(async () => {
      list.write(() => [bob, eve, ada])
      return bob
    })

    const add = use(useAddMember)
    await write(() => add.mutateAsync({ roles: ['user'], username: 'bob' }))
    expect(page.shown()).toStrictEqual({ names: ['bob', 'eve', 'ada'], total: 3 })

    await wait(4 * 60_000)
    expect(page.shown()).toStrictEqual({ names: ['bob', 'eve', 'ada'], total: 3 })
  })
})

describe('changing roles', () => {
  it('does not go back to the old roles when the list is opened again right away', async () => {
    const { list, open, use } = setup([ada])
    const before = await open(() => useMembers(FIRST_PAGE))
    vi.mocked(setMemberRoles).mockImplementation(async () => {
      list.write(() => [{ ...ada, roles: ['admin'] }])
      return { ...ada, roles: ['admin'] }
    })
    const setRoles = use(useSetMemberRoles)
    await write(() => setRoles.mutateAsync({ roles: ['admin'], userId: ada.id }))
    expect(before.rows()).toMatchObject([{ roles: ['admin'] }])
    before.close()

    const again = await open(() => useMembers(FIRST_PAGE))
    expect(again.rows()).toMatchObject([{ roles: ['admin'] }])
    await wait(4 * 60_000)
    expect(again.rows()).toMatchObject([{ roles: ['admin'] }])
  })
})

describe('an answer without the display name and the picture', () => {
  // 后端分进程部署时,写接口给不出这两样,只有列表有。改角色并不改它们。
  it('keeps the ones the list had', async () => {
    const { list, open, use } = setup([ada])
    const page = await open(() => useMembers(FIRST_PAGE))
    vi.mocked(setMemberRoles).mockImplementation(async () => {
      list.write(() => [{ ...ada, roles: ['admin'] }])
      return { ...ada, avatar_url: null, display_name: null, roles: ['admin'] }
    })

    const setRoles = use(useSetMemberRoles)
    await write(() => setRoles.mutateAsync({ roles: ['admin'], userId: ada.id }))
    expect(page.rows()).toStrictEqual([{ ...ada, roles: ['admin'] }])
  })
})

// 成员列表的 key 不分组织(在哪个组织由会话定)。写的结果回来之前,别的标签页可能已经把组织换了。
describe('a write that comes back after the organization was switched', () => {
  const writes: [name: string, useWrite: () => () => Promise<unknown>][] = [
    [
      'adding a member',
      () => {
        const add = useAddMember()
        return () => add.mutateAsync({ roles: ['user'], username: 'bob' })
      },
    ],
    [
      'changing roles',
      () => {
        const setRoles = useSetMemberRoles()
        return () => setRoles.mutateAsync({ roles: ['admin'], userId: ada.id })
      },
    ],
    [
      'removing a member',
      () => {
        const remove = useRemoveMember()
        return () => remove.mutateAsync(ada.id)
      },
    ],
  ]

  it.each(writes)(
    '%s does not touch the list of the other organization',
    async (_name, useWrite) => {
      const { client, enter, list, open, use } = setup([eve, ada])
      let answer: () => void = () => {}
      const answered = new Promise<void>(resolve => {
        answer = resolve
      })
      for (const [api, member_] of [
        [addMember, bob],
        [setMemberRoles, { ...ada, roles: ['admin'] }],
        [removeMember, undefined],
      ] as const) {
        vi.mocked(api as () => Promise<unknown>).mockImplementation(async () => {
          await answered
          return member_
        })
      }
      const page = await open(() => useMembers(FIRST_PAGE))
      const done = use(useWrite)()

      // 另一个组织里也有 ada,只是角色不同。
      const elsewhere = { ...ada, roles: ['user', 'admin'] } satisfies MemberView
      list.write(() => [elsewhere])
      await wait(1000)
      void client.resetQueries()
      await wait(0)
      enter('org-b')
      expect(page.rows()).toStrictEqual([elsewhere])

      answer()
      await write(() => done)
      expect(page.rows()).toStrictEqual([elsewhere])
      await wait(4 * 60_000)
      expect(page.rows()).toStrictEqual([elsewhere])
    },
  )
})

// 请求里没有组织和身份,都由会话(cookie)定:写要在点的那一刻发出去,不能等前一个回来 —— 等的时候会话可能换了。
describe('two writes about the same member', () => {
  const slow = async () => {
    await new Promise(resolve => {
      setTimeout(resolve, 6000)
    })
    return { ...ada, roles: ['admin'] } satisfies MemberView
  }

  it('are both sent at once, in the organization they were made in', async () => {
    const { enter, use } = setup([ada])
    let session = 'org-a'
    const sent: string[] = []
    vi.mocked(setMemberRoles).mockImplementation(() => {
      sent.push(`roles in ${session}`)
      return slow()
    })
    vi.mocked(removeMember).mockImplementation(async () => {
      sent.push(`removal in ${session}`)
    })
    const setRoles = use(useSetMemberRoles)
    const remove = use(useRemoveMember)
    setRoles.mutate({ roles: ['admin'], userId: ada.id })
    remove.mutate(ada.id)
    await wait(1000)
    session = 'org-b'
    enter('org-b')
    await wait(20_000)
    expect(sent).toStrictEqual(['roles in org-a', 'removal in org-a'])
  })

  it('end with the roles saved last although the older answer comes last', async () => {
    const { list, open, use } = setup([ada])
    const page = await open(() => useMembers(FIRST_PAGE))
    const admin: MemberView = { ...ada, roles: ['admin'] }
    vi.mocked(setMemberRoles)
      .mockImplementationOnce(slow)
      .mockImplementationOnce(async () => {
        list.write(() => [ada])
        return ada
      })
    const setRoles = use(useSetMemberRoles)
    setRoles.mutate({ roles: ['admin'], userId: ada.id })
    setRoles.mutate({ roles: ['user'], userId: ada.id })
    await wait(6100)
    expect(page.rows()).not.toStrictEqual([admin])
    await wait(60_000)
    expect(page.rows()).toStrictEqual([ada])
  })

  it('do not have the member back when the older answer comes last', async () => {
    // 投影一直没跟上:全靠记着「移出了」才不显示他。
    const { list, open, use } = setup([eve, ada], 8500)
    const page = await open(() => useMembers(FIRST_PAGE))
    vi.mocked(setMemberRoles).mockImplementation(slow)
    vi.mocked(removeMember).mockImplementation(async () => {
      list.write(() => [eve])
    })
    const setRoles = use(useSetMemberRoles)
    const remove = use(useRemoveMember)
    setRoles.mutate({ roles: ['admin'], userId: ada.id })
    remove.mutate(ada.id)
    await wait(8000)
    expect(page.shown()).toStrictEqual({ names: ['eve'], total: 1 })
    await wait(60_000)
    expect(page.shown()).toStrictEqual({ names: ['eve'], total: 1 })
  })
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
