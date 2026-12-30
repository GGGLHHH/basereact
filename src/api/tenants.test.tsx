// @vitest-environment happy-dom

import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useMyTenants } from '@/api/auth'
import type { MemberView, MyTenantView, TenantView } from '@/generated/api-types'
import {
  listMyTenants,
  listTenantMembers,
  putTenantMember,
  removeTenantMember,
  updateTenant,
} from '@/generated/client'
import { queryKeys } from '@/lib/query-keys'
import { openTab, projectedList, wait, write } from '@/testing/admin-lists'

import {
  findTenantMember,
  usePutTenantMember,
  useRemoveTenantMember,
  useTenantMembers,
  useUpdateTenant,
} from './tenants'

vi.mock('@/generated/client', () => ({
  createTenant: vi.fn(),
  getTenant: vi.fn(),
  listMyTenants: vi.fn(),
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

describe('looking up whether an account is a member', () => {
  /** 名字里带 li 的一百来个人,新的在前;要找的 li 是最早的那个。 */
  const li = member(1, 'li')
  const others = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      ...eve,
      id: `other-${index}`,
      username: 'lily',
    }))

  it('tells a member, by id, from others with a similar name', async () => {
    setup([...others(99), li])
    await expect(findTenantMember('t1', li)).resolves.toStrictEqual(li)
  })

  it('says no when the search shows everyone it found and the account is not there', async () => {
    setup(others(99))
    await expect(findTenantMember('t1', li)).resolves.toBeNull()
  })

  it('does not say no when the search was cut off', async () => {
    // 说成「不是成员」的话,弹窗会勾上默认的管理员,一保存就把他原来的角色换掉。
    setup([...others(100), li])
    await expect(findTenantMember('t1', li)).rejects.toThrow('too many matches')
  })
})

describe('saving the roles of an account in an organization', () => {
  it('keeps the new roles of a member', async () => {
    const { list, open, use } = setup([ada])
    const page = await open(() => useTenantMembers('t1', FIRST_PAGE))
    vi.mocked(putTenantMember).mockImplementation(async () => {
      list.write(() => [{ ...ada, roles: ['admin'] }])
      return { ...ada, roles: ['admin'] }
    })

    const put = use(usePutTenantMember)
    await write(() => put.mutateAsync({ roles: ['admin'], tenantId: 't1', userId: ada.id }))
    expect(page.rows()).toMatchObject([{ roles: ['admin'], username: 'ada' }])

    // 提示已经成功了,不能又变回原来的角色。
    await wait(4 * 60_000)
    expect(page.rows()).toMatchObject([{ roles: ['admin'], username: 'ada' }])
  })

  it('keeps the display name and the picture the answer left out', async () => {
    const { open, use } = setup([ada])
    const page = await open(() => useTenantMembers('t1', FIRST_PAGE))
    // 后端分进程部署时,写接口给不出这两样,只有列表有。改角色并不改它们。
    vi.mocked(putTenantMember).mockResolvedValue({
      ...ada,
      avatar_url: null,
      display_name: null,
      roles: ['admin'],
    })

    const put = use(usePutTenantMember)
    await write(() => put.mutateAsync({ roles: ['admin'], tenantId: 't1', userId: ada.id }))
    expect(page.rows()).toStrictEqual([{ ...ada, roles: ['admin'] }])
  })

  it('shows a new member at once, and still does after the list was asked again', async () => {
    const { list, open, use } = setup([ada])
    const page = await open(() => useTenantMembers('t1', FIRST_PAGE))
    vi.mocked(putTenantMember).mockImplementation(async () => {
      list.write(() => [eve, ada])
      return eve
    })

    const put = use(usePutTenantMember)
    await write(() =>
      put.mutateAsync({ isNew: true, roles: ['user'], tenantId: 't1', userId: eve.id }),
    )
    expect(page.shown()).toStrictEqual({ names: ['eve', 'ada'], total: 2 })

    await wait(4 * 60_000)
    expect(page.shown()).toStrictEqual({ names: ['eve', 'ada'], total: 2 })
  })

  it('counts nobody twice who was a member already, on a page not open', async () => {
    const { list, open, use } = setup([eve, ada])
    const page = await open(() => useTenantMembers('t1', { ...FIRST_PAGE, size: 1 }))
    expect(page.shown()).toStrictEqual({ names: ['eve'], total: 2 })
    vi.mocked(putTenantMember).mockImplementation(async () => {
      list.write(() => [eve, { ...ada, roles: ['admin'] }])
      return { ...ada, roles: ['admin'] }
    })

    const put = use(usePutTenantMember)
    // 「添加成员」弹窗里选了一个早就在的人(他在后面的页里),改了角色。
    await write(() => put.mutateAsync({ roles: ['admin'], tenantId: 't1', userId: ada.id }))
    expect(page.shown()).toStrictEqual({ names: ['eve'], total: 2 })
  })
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

// 侧栏的组织切换器一直挂着,只标旧的话等不到「下次访问」,要一直旧到刷新页面。
describe('the organization switcher', () => {
  const acme: MyTenantView = { current: true, id: 't1', name: 'Acme', roles: [], slug: 'acme' }
  const labs: MyTenantView = { current: false, id: 't2', name: 'Labs', roles: [], slug: 'labs' }

  /** 登录的是 ada,开着侧栏。 */
  async function openSidebar(mine: MyTenantView[]) {
    const tab = setup([])
    tab.client.setQueryData(queryKeys.admin.auth.me(), { id: ada.id, roles: [], username: 'ada' })
    const answer = (tenants: MyTenantView[]) => vi.mocked(listMyTenants).mockResolvedValue(tenants)
    answer(mine)
    const { result } = tab.mount(() => useMyTenants())
    await wait(0)
    return { ...tab, answer, names: () => result.current.data?.map(tenant => tenant.name) }
  }

  it.each<[string, Partial<TenantView>, MyTenantView[], string[]]>([
    [
      'has the new name of a renamed one',
      { name: 'Acme 2' },
      [{ ...acme, name: 'Acme 2' }, labs],
      ['Acme 2', 'Labs'],
    ],
    ['drops a suspended one', { status: 'suspended' }, [labs], ['Labs']],
  ])('%s', async (_name, change, after, names) => {
    const { answer, names: shown, use } = await openSidebar([acme, labs])
    vi.mocked(updateTenant).mockImplementation(async () => {
      answer(after)
      const { id, name, slug } = acme
      return { created_at: '', id, name, slug, status: 'active', updated_at: '', ...change }
    })

    const update = use(useUpdateTenant)
    await write(() =>
      update.mutateAsync({ id: 't1', request: { name: 'Acme', status: 'active', ...change } }),
    )
    expect(shown()).toStrictEqual(names)
  })

  it('has an organization one has just added oneself to', async () => {
    const { answer, names, use } = await openSidebar([acme])
    vi.mocked(putTenantMember).mockImplementation(async () => {
      answer([acme, labs])
      return ada
    })

    const put = use(usePutTenantMember)
    await write(() => put.mutateAsync({ roles: ['admin'], tenantId: 't2', userId: ada.id }))
    expect(names()).toStrictEqual(['Acme', 'Labs'])
  })

  it('is not asked again for somebody else', async () => {
    const { use } = await openSidebar([acme])
    vi.mocked(putTenantMember).mockResolvedValue(eve)

    const put = use(usePutTenantMember)
    await write(() => put.mutateAsync({ roles: ['admin'], tenantId: 't2', userId: eve.id }))
    await wait(5000)
    expect(listMyTenants).toHaveBeenCalledTimes(1)
  })
})
