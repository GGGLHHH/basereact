// @vitest-environment happy-dom

import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AdminUserView } from '@/generated/api-types'
import {
  createUser,
  deleteUser,
  getUser,
  listUsers,
  listWidgets,
  setUserProfile,
  setUserRoles,
  updateUser,
} from '@/generated/client'
import { PROJECTION_LAG_MS } from '@/lib/paged-cache'
import { queryKeys } from '@/lib/query-keys'
import { openTab, projectedList, wait, write } from '@/testing/admin-lists'

import { useUpdateUserProfile } from './profile'
import {
  useCreateUser,
  useDeleteUser,
  useSetUserRoles,
  useUpdateUser,
  useUser,
  useUsers,
} from './users'
import { useWidgets } from './widgets'

vi.mock('@/generated/client', () => ({
  createUser: vi.fn(),
  deleteUser: vi.fn(),
  getUser: vi.fn(),
  listUsers: vi.fn(),
  listWidgets: vi.fn(),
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

function setup(rows: AdminUserView[], lag?: number) {
  const list = projectedList(rows, lag)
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

  it('has the pickers ask again once they can have the account', async () => {
    const { client, use } = setup([ada])
    const options = queryKeys.users.optionsInfiniteList({})
    client.setQueryData(options, { pageParams: [], pages: [] })
    vi.mocked(createUser).mockResolvedValue(eve)

    const create = use(useCreateUser)
    await write(() => create.mutateAsync(request))
    await wait(PROJECTION_LAG_MS - 1)
    expect(client.getQueryState(options)?.isInvalidated).toBe(false)
    await wait(1)
    expect(client.getQueryState(options)?.isInvalidated).toBe(true)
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
    const { client, mount, use } = setup([bob, ada])
    client.setQueryData(queryKeys.users.detail(ada.id), ada)
    client.setQueryData(queryKeys.users.detail(bob.id), bob)
    const detail = mount(() => useUser(ada.id).data)
    const renamed = { ...ada, username: 'ada2' }
    vi.mocked(updateUser).mockResolvedValue(renamed)

    const update = use(useUpdateUser)
    await write(() =>
      update.mutateAsync({ id: ada.id, request: { email: null, username: 'ada2' } }),
    )
    await wait(4 * 60_000)
    expect(detail.result.current).toStrictEqual(renamed)
    // 正开着的编辑页已经是返回来的样子,不再取一次;下次打开才取。
    expect(getUser).not.toHaveBeenCalled()
    expect(client.getQueryState(queryKeys.users.detail(ada.id))?.isInvalidated).toBe(true)
    expect(client.getQueryState(queryKeys.users.detail(bob.id))?.isInvalidated).toBe(false)
  })
})

// 编辑页上账号、角色、资料各存各的,返回的却都带着整个账号(资料带着名字和头像)。先发起的慢、后回来,不能盖掉后发起的。
describe('answers that come back the other way round', () => {
  const later = async <T,>(ms: number, answer: T): Promise<T> => {
    await new Promise(resolve => {
      setTimeout(resolve, ms)
    })
    return answer
  }
  const renamed: AdminUserView = { ...ada, username: 'ada2' }
  const promoted: AdminUserView = { ...renamed, roles: ['platform_admin'] }

  /** 开着列表和详情。 */
  async function openBoth() {
    const tab = setup([ada])
    vi.mocked(getUser).mockResolvedValue(ada)
    const page = await tab.open(() => useUsers(FIRST_PAGE))
    const detail = tab.mount(() => useUser(ada.id))
    await wait(0)
    return { ...tab, detail, page }
  }

  it('ends with both of two sections saved one right after the other', async () => {
    const { detail, list, page, use } = await openBoth()
    vi.mocked(updateUser).mockImplementation(() => {
      list.write(() => [renamed])
      return later(300, renamed)
    })
    vi.mocked(setUserRoles).mockImplementation(() => {
      list.write(() => [promoted])
      return later(50, promoted)
    })
    const update = use(useUpdateUser)
    const setRoles = use(useSetUserRoles)
    update.mutate({ id: ada.id, request: { email: null, username: 'ada2' } })
    setRoles.mutate({ id: ada.id, roles: ['platform_admin'] })
    // 点了就发,不等前一个:等的时候会话可能换了。
    await wait(0)
    expect(setUserRoles).toHaveBeenCalledTimes(1)
    vi.mocked(getUser).mockResolvedValue(promoted)
    await wait(500)
    expect(page.rows()).toStrictEqual([promoted])
    expect(detail.result.current.data).toStrictEqual(promoted)
    await wait(60_000)
    expect(page.rows()).toStrictEqual([promoted])
  })

  it('asks for the detail when the older save was carried out last', async () => {
    const { detail, page, use } = await openBoth()
    // 后端先处理了后发起的:它返回的还是旧用户名;先发起的那份后回来,反而是全的。分不出来,就以后端为准。
    vi.mocked(updateUser).mockImplementation(() => later(300, promoted))
    vi.mocked(setUserRoles).mockImplementation(() => later(50, { ...ada, roles: promoted.roles }))
    const update = use(useUpdateUser)
    const setRoles = use(useSetUserRoles)
    update.mutate({ id: ada.id, request: { email: null, username: 'ada2' } })
    setRoles.mutate({ id: ada.id, roles: ['platform_admin'] })
    await wait(100)
    expect(page.rows()).toStrictEqual([{ ...ada, roles: ['platform_admin'] }])
    vi.mocked(getUser).mockResolvedValue(promoted)
    await wait(500)
    expect(detail.result.current.data).toStrictEqual(promoted)
  })

  it('ends with the last of two saves of the same roles', async () => {
    const { detail, list, page, use } = await openBoth()
    const demoted: AdminUserView = { ...ada, roles: ['user'] }
    const first: AdminUserView = { ...ada, roles: ['platform_admin'] }
    vi.mocked(setUserRoles)
      .mockImplementationOnce(() => {
        list.write(() => [first])
        return later(300, first)
      })
      .mockImplementationOnce(() => {
        list.write(() => [demoted])
        return later(50, demoted)
      })
    const setRoles = use(useSetUserRoles)
    setRoles.mutate({ id: ada.id, roles: ['platform_admin'] })
    setRoles.mutate({ id: ada.id, roles: ['user'] })
    vi.mocked(getUser).mockResolvedValue(demoted)
    await wait(500)
    expect(page.rows()).toStrictEqual([demoted])
    expect(detail.result.current.data).toStrictEqual(demoted)
    await wait(60_000)
    expect(page.rows()).toStrictEqual([demoted])
  })

  it('keeps the new display name when an older save of the account comes back', async () => {
    const { list, page, use } = await openBoth()
    vi.mocked(updateUser).mockImplementation(() => {
      list.write(() => [renamed])
      return later(300, renamed)
    })
    const profile = { avatar_url: '/new.png', display_name: 'New Name', user_id: ada.id }
    vi.mocked(setUserProfile).mockImplementation(() => {
      list.write(([row = ada]) => [{ ...row, avatar_url: '/new.png', display_name: 'New Name' }])
      return later(50, profile)
    })
    const update = use(useUpdateUser)
    const updateProfile = use(useUpdateUserProfile)
    update.mutate({ id: ada.id, request: { email: null, username: 'ada2' } })
    updateProfile.mutate({ request: { display_name: 'New Name' }, userId: ada.id })
    await wait(500)
    expect(page.rows()[0]?.display_name).toBe('New Name')
    await wait(60_000)
    expect(page.rows()[0]).toMatchObject({ display_name: 'New Name', username: 'ada2' })
  })

  it('does not bring back an account that was deleted meanwhile', async () => {
    // 投影还没跟上时,全靠记着「他删掉了」才不显示他:旧的保存回来,别把这条记录抹掉。
    const { list, open, use } = setup([bob, ada], 4000)
    const page = await open(() => useUsers(FIRST_PAGE))
    vi.mocked(updateUser).mockImplementation(() => later(300, renamed))
    vi.mocked(deleteUser).mockImplementation(async () => {
      list.write(() => [bob])
    })
    const update = use(useUpdateUser)
    const remove = use(useDeleteUser)
    update.mutate({ id: ada.id, request: { email: null, username: 'ada2' } })
    await write(() => remove.mutateAsync(ada.id))
    await wait(3000)
    expect(page.shown()).toStrictEqual({ names: ['bob'], total: 1 })
    await wait(60_000)
    expect(page.shown()).toStrictEqual({ names: ['bob'], total: 1 })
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

  it('leaves the detail page as it is until one has gone, then forgets it', async () => {
    const { client, mount, use } = setup([ada])
    vi.mocked(getUser).mockResolvedValue(ada)
    const detail = mount(() => useUser(ada.id).data)
    await wait(0)
    vi.mocked(getUser).mockRejectedValue(new Error('gone'))

    const remove = use(useDeleteUser)
    await write(() => remove.mutateAsync(ada.id))
    // 跳回列表之前页面不空一下,也不再去取一次注定 404 的详情。
    detail.rerender()
    await wait(0)
    expect(detail.result.current).toStrictEqual(ada)
    expect(getUser).toHaveBeenCalledTimes(1)

    // 走了之后不留:浏览器后退回来,不能把删掉的账号从缓存里又放出来。
    detail.unmount()
    expect(client.getQueryState(queryKeys.users.detail(ada.id))).toBeUndefined()
  })

  it('waits for the last part of the page that shows the detail, then stops watching', async () => {
    const { client, mount, use } = setup([ada])
    const key = queryKeys.users.detail(ada.id)
    client.setQueryData(key, ada)
    // 标题和正文各用一份。
    const [title, body] = [mount(() => useUser(ada.id).data), mount(() => useUser(ada.id).data)]
    const remove = use(useDeleteUser)
    await write(() => remove.mutateAsync(ada.id))

    title.unmount()
    expect(client.getQueryData(key)).toStrictEqual(ada)
    body.unmount()
    expect(client.getQueryState(key)).toBeUndefined()
    // 不撤的话,每删一个账号就多一个,以后缓存一有变化都要跑一遍。
    expect(client.getQueryCache().hasListeners()).toBe(false)
  })

  it('forgets a detail nobody is looking at right away', async () => {
    const { client, use } = setup([ada])
    client.setQueryData(queryKeys.users.detail(ada.id), ada)
    const remove = use(useDeleteUser)
    await write(() => remove.mutateAsync(ada.id))
    expect(client.getQueryState(queryKeys.users.detail(ada.id))).toBeUndefined()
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

  it('wait for the next visit when nobody is looking at them', async () => {
    const { mount, use } = setup([ada])
    const page_info = { mode: 'offset', page: 1, size: 20, total: 0, total_pages: 0 } as const
    vi.mocked(listWidgets).mockResolvedValue({ items: [], page_info })
    const list = mount(() => useWidgets({ page: 1 }))
    await wait(0)
    list.unmount()

    vi.mocked(updateUser).mockResolvedValue({ ...ada, username: 'ada2' })
    const update = use(useUpdateUser)
    await write(() =>
      update.mutateAsync({ id: ada.id, request: { email: null, username: 'ada2' } }),
    )
    expect(listWidgets).toHaveBeenCalledTimes(1)
    mount(() => useWidgets({ page: 1 }))
    await wait(0)
    expect(listWidgets).toHaveBeenCalledTimes(2)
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
