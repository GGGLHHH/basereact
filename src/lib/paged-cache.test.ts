import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  addToPages,
  catchUp,
  isLatestAnswer,
  patchRow,
  PROJECTION_LAG_MS,
  refetchAfterWrite,
  removeFromPages,
  startWrite,
} from './paged-cache'
import { queryKeys } from './query-keys'
import { leaveEndedSession } from './session-sync'

const LISTS = ['rows', 'list']

function page(ids: string[], total: number | null, size = 2) {
  return {
    items: ids.map(id => ({ id })),
    page_info: {
      mode: 'offset',
      page: 1,
      size,
      total,
      total_pages: total === null ? null : Math.ceil(total / size),
    },
  }
}

/** 缓存里放好几份列表,key 的最后一段是请求参数。 */
function cached(...pages: [request: object, page: object][]) {
  const client = new QueryClient()
  for (const [request, data] of pages) {
    client.setQueryData([...LISTS, request], data)
  }
  return {
    client,
    isStale: (request: object) => client.getQueryState([...LISTS, request])?.isInvalidated,
    shown: (request: object) => client.getQueryData([...LISTS, request]),
  }
}

/** 页面上开着的列表:每次请求都要手动给回答。 */
function openList(client: QueryClient, request: object) {
  const answers: ((page: object) => void)[] = []
  const stop = new QueryObserver(client, {
    queryFn: () =>
      new Promise<object>(resolve => {
        answers.push(resolve)
      }),
    queryKey: [...LISTS, request],
    staleTime: Infinity,
  }).subscribe(() => {})
  return { answers, stop }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('removeFromPages', () => {
  it('takes the row out and counts one less', () => {
    const { client, shown } = cached([{ page: 1 }, page(['a', 'b'], 5)])
    removeFromPages(client, LISTS, 'a')
    expect(shown({ page: 1 })).toStrictEqual(page(['b'], 4))
  })

  it('counts one less on the pages without conditions that do not show the row, too', () => {
    const second = { order: 'desc', page: 2, q: undefined, size: 2, sort_by: 'created_at' }
    const { client, shown } = cached([second, page(['c', 'd'], 5)])
    removeFromPages(client, LISTS, 'a')
    expect(shown(second)).toStrictEqual(page(['c', 'd'], 4))
  })

  it('leaves the count of a search alone when nobody knows whether the row matched', () => {
    const { client, shown } = cached([{ page: 1, q: 'c' }, page(['c'], 1)])
    removeFromPages(client, LISTS, 'a')
    expect(shown({ page: 1, q: 'c' })).toStrictEqual(page(['c'], 1))
  })

  it('counts one less in a search that shows the row among others', () => {
    const { client, shown } = cached([{ page: 1, q: 'x' }, page(['c', 'a'], 2)])
    removeFromPages(client, LISTS, 'a')
    expect(shown({ page: 1, q: 'x' })).toStrictEqual(page(['c'], 1))
  })

  it('does not make up a count the server did not give', () => {
    const { client, shown } = cached([{ page: 1 }, page(['a'], null)])
    removeFromPages(client, LISTS, 'a')
    expect(shown({ page: 1 })).toStrictEqual(page([], null))
  })

  it('stops a refetch that would bring the row back', async () => {
    const { client, shown } = cached([{ page: 1 }, page(['a', 'b'], 2)])
    const { answers, stop } = openList(client, { page: 1 })
    void client.invalidateQueries({ queryKey: LISTS })
    removeFromPages(client, LISTS, 'a')
    answers[0]?.(page(['a', 'b'], 2))
    await vi.advanceTimersByTimeAsync(0)
    expect(shown({ page: 1 })).toStrictEqual(page(['b'], 1))
    // 停掉不是出错:页面上还是那份列表,不显示「加载失败」,也不一直转圈。
    expect(client.getQueryState([...LISTS, { page: 1 }])).toMatchObject({
      error: null,
      fetchStatus: 'idle',
      status: 'success',
    })
    stop()
  })

  it('does not stop a page that has nothing to show yet', async () => {
    const { client, shown } = cached()
    const { answers, stop } = openList(client, { page: 3 })
    removeFromPages(client, LISTS, 'a')
    // 停掉就没有人再取了,页面一直空着。
    answers[0]?.(page(['c'], 5))
    await vi.advanceTimersByTimeAsync(0)
    expect(shown({ page: 3 })).toStrictEqual(page(['c'], 5))
    stop()
  })
})

describe('patchRow', () => {
  it('changes the row on every page that has it and says whether any had', () => {
    const { client, shown } = cached(
      [{ page: 1 }, page(['a', 'b'], 2)],
      [{ page: 1, q: 'a' }, page(['a'], 1)],
    )
    const rename = (row: { id: string }) => ({ ...row, name: 'new' })
    expect(patchRow(client, LISTS, 'a', rename)).toBe(true)
    expect(shown({ page: 1 })).toMatchObject({ items: [{ id: 'a', name: 'new' }, { id: 'b' }] })
    expect(shown({ page: 1, q: 'a' })).toMatchObject({ items: [{ id: 'a', name: 'new' }] })
    expect(patchRow(client, LISTS, 'z', rename)).toBe(false)
  })

  it('leaves a page that has nothing to show yet to its request', async () => {
    const { client, shown } = cached()
    const { answers, stop } = openList(client, { page: 1 })
    expect(patchRow(client, LISTS, 'a', row => row)).toBe(false)
    answers[0]?.(page(['a'], 1))
    await vi.advanceTimersByTimeAsync(0)
    expect(shown({ page: 1 })).toStrictEqual(page(['a'], 1))
    stop()
  })
})

describe('addToPages', () => {
  // 创建时间倒序 = id 倒序(UUIDv7)。
  const newest = { order: 'desc', page: 1, size: 2, sort_by: 'created_at' }

  it.each([
    ['first when it is the newest', 'e', ['e', 'd']],
    ['between the rows around it', 'c', ['d', 'c']],
  ])('puts the row %s, and pushes the last one off a full page', (_name, id, ids) => {
    const { client, shown } = cached([newest, page(['d', 'b'], 5)])
    addToPages(client, LISTS, { id })
    expect(shown(newest)).toStrictEqual(page(ids, 6))
  })

  it('only counts a row that belongs on a later page', () => {
    const { client, shown } = cached([newest, page(['d', 'b'], 5)])
    addToPages(client, LISTS, { id: 'a' })
    expect(shown(newest)).toStrictEqual(page(['d', 'b'], 6))
  })

  it('puts it last when the page has room', () => {
    const { client, shown } = cached([newest, page(['d'], 1)], [{}, page([], 0)])
    addToPages(client, LISTS, { id: 'a' })
    expect(shown(newest)).toStrictEqual(page(['d', 'a'], 2))
    expect(shown({})).toStrictEqual(page(['a'], 1))
  })

  it('goes first in a list sorted by the time of joining', () => {
    const joined = { ...newest, sort_by: 'added_at' }
    const { client, shown } = cached([joined, page(['d', 'b'], 5)])
    addToPages(client, LISTS, { id: 'a' }, { newestBy: 'added_at' })
    expect(shown(joined)).toStrictEqual(page(['a', 'd'], 6))
  })

  it.each([
    ['another page', { ...newest, page: 2 }],
    ['the oldest first', { ...newest, order: 'asc' }],
    ['another order', { ...newest, sort_by: 'updated_at' }],
  ])('only counts it on %s: where it belongs is not known', (_name, request) => {
    const { client, shown } = cached([request, page(['d'], 5)])
    addToPages(client, LISTS, { id: 'e' })
    expect(shown(request)).toStrictEqual(page(['d'], 6))
  })

  it('leaves a search alone: nobody knows whether the row matches', () => {
    const { client, shown } = cached([{ ...newest, q: 'd' }, page(['d'], 1)])
    addToPages(client, LISTS, { id: 'e' })
    expect(shown({ ...newest, q: 'd' })).toStrictEqual(page(['d'], 1))
  })

  it('does not add a row that a refetch has brought already', () => {
    const { client, shown } = cached([newest, page(['e', 'd'], 6)])
    addToPages(client, LISTS, { id: 'e' })
    expect(shown(newest)).toStrictEqual(page(['e', 'd'], 6))
  })
})

// 投影还没跟上时取回来的一页:停在自己写之前的,补成写好的样子。
describe('catchUp', () => {
  const FIRST = [...LISTS, { order: 'desc', page: 1, size: 3, sort_by: 'created_at' }]

  interface Account {
    id: string
    email?: string
    name?: string
    roles?: string[]
  }

  function listed(rows: Account[], total = rows.length) {
    return { ...page([], total, 3), items: rows } as Parameters<typeof catchUp<Account>>[2]
  }

  /** 这份列表这时候去取,后端给的是 `rows`:页面上显示什么。 */
  function shownFor(client: QueryClient, rows: Account[], queryKey: unknown[] = FIRST) {
    const { items, page_info } = catchUp(client, queryKey, listed(rows))
    return { rows: items, total: page_info.mode === 'offset' ? page_info.total : undefined }
  }

  const change = (
    client: QueryClient,
    before: Account,
    after: Partial<Account>,
    lists: string[] = LISTS,
  ) => patchRow<Account>(client, lists, before.id, row => ({ ...row, ...after }), before)

  it('gives an answer that is not about anything just written as it is', () => {
    const { client } = cached()
    const answer = listed([{ id: 'a', name: 'Ada' }])
    expect(catchUp(client, FIRST, answer)).toBe(answer)
    change(client, { id: 'z', name: 'Zoe' }, { name: 'Zoe 2' })
    expect(catchUp(client, FIRST, answer)).toBe(answer)
    change(client, { id: 'a', name: 'Ada' }, { name: 'Ada 2' })
    expect(catchUp(client, ['other', 'list', {}], answer)).toBe(answer)
  })

  it('puts back what was written, field by field', () => {
    const { client } = cached()
    const ada = { email: 'old@x', id: 'a', name: 'Ada', roles: ['user'] }
    change(client, ada, { name: 'Ada 2', roles: ['admin'] })
    // 别人刚改过邮箱,列表已经有了,留着;我改的那两样还没到。
    expect(shownFor(client, [{ ...ada, email: 'new@x' }]).rows).toStrictEqual([
      { email: 'new@x', id: 'a', name: 'Ada 2', roles: ['admin'] },
    ])
  })

  it('shows what somebody else has made of it since', () => {
    const { client } = cached()
    const ada = { id: 'a', roles: ['user'] }
    change(client, ada, { roles: ['admin'] })
    expect(shownFor(client, [{ id: 'a', roles: ['auditor'] }]).rows).toStrictEqual([
      { id: 'a', roles: ['auditor'] },
    ])
  })

  it.each([
    ['none of them', ['user']],
    ['the first', ['admin']],
    ['all of them', ['auditor']],
  ])('ends with the last of several changes when the list has seen %s', (_name, roles) => {
    const { client } = cached()
    change(client, { id: 'a', roles: ['user'] }, { roles: ['admin'] })
    change(client, { id: 'a', roles: ['admin'] }, { roles: ['auditor'] })
    expect(shownFor(client, [{ id: 'a', roles }]).rows).toStrictEqual([
      { id: 'a', roles: ['auditor'] },
    ])
  })

  it('knows a change that was taken back', () => {
    const { client } = cached()
    change(client, { id: 'a', roles: ['user'] }, { roles: ['admin'] })
    change(client, { id: 'a', roles: ['admin'] }, { roles: ['user'] })
    expect(shownFor(client, [{ id: 'a', roles: ['admin'] }]).rows).toStrictEqual([
      { id: 'a', roles: ['user'] },
    ])
  })

  it('does not take what a change was taken back to for outdated', () => {
    const { client } = cached()
    change(client, { id: 'a', roles: ['user'] }, { roles: ['admin'] })
    change(client, { id: 'a', roles: ['admin'] }, { roles: ['user'] })
    const answer = listed([{ id: 'a', roles: ['user'] }])
    expect(catchUp(client, FIRST, answer)).toBe(answer)
  })

  describe('after several rows were written', () => {
    const [ada, bob] = [
      { id: 'a', name: 'Ada' },
      { id: 'b', name: 'Bob' },
    ]
    const [ada2, bob2] = [
      { id: 'a', name: 'Ada 2' },
      { id: 'b', name: 'Bob 2' },
    ]

    function renameBoth() {
      const { client } = cached()
      change(client, ada, { name: 'Ada 2' })
      change(client, bob, { name: 'Bob 2' })
      return client
    }

    it('keeps the new values of each', () => {
      expect(shownFor(renameBoth(), [bob, ada]).rows).toStrictEqual([bob2, ada2])
    })

    it('still knows the one that has not arrived when the other has', () => {
      const client = renameBoth()
      expect(shownFor(client, [bob, ada2]).rows).toStrictEqual([bob2, ada2])
      // ada 的到过了,现在又是原来的名字:别人改回去的。bob 的还没到,照样补。
      expect(shownFor(client, [bob, ada]).rows).toStrictEqual([bob2, ada])
    })

    it('takes both for arrived when one answer shows both', () => {
      const client = renameBoth()
      shownFor(client, [bob2, ada2])
      const changedBack = listed([bob, ada])
      expect(catchUp(client, FIRST, changedBack)).toBe(changedBack)
    })

    it('keeps what was written about the same account in two lists apart', () => {
      // 同一个人在两个组织里,角色各是各的。
      const { client } = cached()
      const elsewhere = ['rows', 'of another organization']
      const before = { id: 'a', roles: ['user'] }
      change(client, before, { roles: ['admin'] })
      change(client, before, { roles: ['auditor'] }, elsewhere)
      expect(shownFor(client, [before]).rows).toStrictEqual([{ id: 'a', roles: ['admin'] }])
      expect(shownFor(client, [before], [...elsewhere, {}]).rows).toStrictEqual([
        { id: 'a', roles: ['auditor'] },
      ])
    })
  })

  it('leaves a deleted row out and counts one less', () => {
    const { client } = cached()
    removeFromPages(client, LISTS, 'b')
    const rows = [{ id: 'c' }, { id: 'b' }, { id: 'a' }]
    expect(shownFor(client, rows)).toStrictEqual({ rows: [{ id: 'c' }, { id: 'a' }], total: 2 })
    expect(shownFor(client, [{ id: 'c' }])).toStrictEqual({ rows: [{ id: 'c' }], total: 1 })
  })

  it('does not leave out a row that was written again after it had been deleted', () => {
    const { client } = cached()
    removeFromPages(client, LISTS, 'b')
    // 刚移出的人马上又加回来。查的时候投影里他还在,「添加成员」就当他一直是成员,没当新加的。
    expect(patchRow(client, LISTS, 'b', row => row)).toBe(false)
    const answer = listed([{ id: 'c' }, { id: 'b' }])
    expect(catchUp(client, FIRST, answer)).toBe(answer)
  })

  it('has a new row where it belongs, with what was changed about it since', () => {
    const { client } = cached()
    addToPages(client, LISTS, { id: 'b', name: 'Bob' } as Account)
    change(client, { id: 'b', name: 'Bob' }, { name: 'Bob 2' })
    const bob = { id: 'b', name: 'Bob 2' }
    expect(shownFor(client, [{ id: 'c' }, { id: 'a' }])).toStrictEqual({
      rows: [{ id: 'c' }, bob, { id: 'a' }],
      total: 3,
    })
    expect(shownFor(client, [{ id: 'c' }, { id: 'b', name: 'Bob' }]).rows).toStrictEqual([
      { id: 'c' },
      bob,
    ])
  })

  it.each([
    ['a search', { q: 'c' }, ['c']],
    ['a later page', { page: 2 }, ['c']],
    ['another order', { sort_by: 'updated_at' }, ['c']],
    // 它在后面的页上:总数里算没算它,也看不出来。
    ['a full page of newer ones', { page: 1 }, ['e', 'd', 'c']],
  ])('does not guess whether a new row belongs in %s', (_name, request, ids) => {
    const { client } = cached()
    addToPages(client, LISTS, { id: 'b' })
    const answer = listed(ids.map(id => ({ id })))
    expect(catchUp(client, [...LISTS, request], answer)).toBe(answer)
  })

  it.each<[string, (client: QueryClient) => void]>([
    ['the session has changed', client => void client.resetQueries()],
    ['the session has ended', client => client.clear()],
    ['ten seconds have passed', () => vi.advanceTimersByTime(10_000)],
  ])('stops once %s', (_name, happen) => {
    const { client } = cached()
    removeFromPages(client, LISTS, 'b')
    happen(client)
    expect(shownFor(client, [{ id: 'b' }]).rows).toStrictEqual([{ id: 'b' }])
  })

  it('takes a page for fresh only when it has seen the change', async () => {
    const { client, isStale } = cached()
    const request = { page: 1 }
    const queryKey = [...LISTS, request]
    const answerWith = async (rows: Account[]) => {
      client.setQueryData(queryKey, catchUp(client, queryKey, listed(rows)))
      await vi.advanceTimersByTimeAsync(0)
      return isStale(request)
    }
    const others = [{ id: 'd' }, { id: 'c' }]
    change(client, { id: 'a', name: 'Ada' }, { name: 'Ada 2' })
    await expect(answerWith([...others, { id: 'a', name: 'Ada' }])).resolves.toBe(true)
    // 不在这一页上:看不出来。
    await expect(answerWith(others)).resolves.toBe(true)
    await expect(answerWith([...others, { id: 'a', name: 'Ada 2' }])).resolves.toBe(false)
    await expect(answerWith(others)).resolves.toBe(false)

    // 删掉的:原来在这一页上,现在没有了,就是跟上了。
    removeFromPages(client, LISTS, 'c')
    await expect(answerWith([...others, { id: 'a' }])).resolves.toBe(true)
    await expect(answerWith([{ id: 'd' }, { id: 'a' }])).resolves.toBe(false)
    // 原来不在这一页:看不出来。
    removeFromPages(client, LISTS, 'z')
    await expect(answerWith([{ id: 'a' }])).resolves.toBe(true)
  })

  it('does not take a page for fresh that shows what a change was taken back to', async () => {
    // 改过去又改回来:投影一步都没动时也是这个样子,中间那一步可能还在路上。
    const { client, isStale } = cached()
    change(client, { id: 'a', name: 'Ada' }, { name: 'Ada 2' })
    change(client, { id: 'a', name: 'Ada 2' }, { name: 'Ada' })
    const queryKey = [...LISTS, { page: 1 }]
    client.setQueryData(queryKey, catchUp(client, queryKey, listed([{ id: 'a', name: 'Ada' }])))
    await vi.advanceTimersByTimeAsync(0)
    expect(isStale({ page: 1 })).toBe(true)
  })

  it('takes only the page that is behind for outdated, not the searches that share its key', async () => {
    const search = { page: 1, q: 'a' }
    const { client, isStale } = cached([{ page: 1 }, page(['b'], 2)], [search, page(['a'], 1)])
    change(client, { id: 'a', name: 'Ada' }, { name: 'Ada 2' })
    const queryKey = [...LISTS, { page: 1 }]
    client.setQueryData(queryKey, catchUp(client, queryKey, listed([{ id: 'a', name: 'Ada' }])))
    await vi.advanceTimersByTimeAsync(0)
    expect(isStale({ page: 1 })).toBe(true)
    expect(isStale(search)).toBe(false)
  })

  it('leaves no record behind when nothing was written', () => {
    const { client } = cached()
    catchUp(client, FIRST, listed([{ id: 'a' }]))
    // 等着重取的靠这份记录认会话还在不在:登出时已经删掉了,这时回来的一页不能又造一份出来。
    expect(client.getQueryState(queryKeys.ownWrites())).toBeUndefined()
  })
})

describe('refetchAfterWrite', () => {
  it('leaves the lists fresh until the projection has caught up', () => {
    const { client, isStale } = cached([{ page: 1 }, page(['a'], 1)])
    client.setQueryData(['others'], [])
    refetchAfterWrite(client, [LISTS])
    // 这期间标旧的话,列表一挂上就去取,拿到的是写之前的样子。
    vi.advanceTimersByTime(PROJECTION_LAG_MS - 1)
    expect(isStale({ page: 1 })).toBe(false)

    vi.advanceTimersByTime(1)
    expect(isStale({ page: 1 })).toBe(true)
    expect(client.getQueryState(['others'])?.isInvalidated).toBe(false)
  })

  it('waits for the last of several writes, then asks for everything they touched once', async () => {
    const { client } = cached([{ page: 1 }, page(['a', 'b'], 2)])
    const { answers, stop } = openList(client, { page: 1 })
    refetchAfterWrite(client, [LISTS])
    await vi.advanceTimersByTimeAsync(PROJECTION_LAG_MS - 500)
    // 各等各的话,前一次到点时这一次写的还没跟上,取回来会把它冲掉。
    refetchAfterWrite(client, [[...LISTS, { page: 1 }], ['others']])
    await vi.advanceTimersByTimeAsync(PROJECTION_LAG_MS - 1)
    expect(answers).toHaveLength(0)

    await vi.advanceTimersByTimeAsync(1)
    expect(answers).toHaveLength(1)
    stop()
  })

  it('starts over after it has asked', () => {
    const { client, isStale } = cached([{ page: 1 }, page(['a'], 1)])
    refetchAfterWrite(client, [LISTS])
    vi.advanceTimersByTime(PROJECTION_LAG_MS)
    client.setQueryData([...LISTS, { page: 1 }], page(['a'], 1))

    refetchAfterWrite(client, [['others']])
    vi.advanceTimersByTime(PROJECTION_LAG_MS)
    expect(isStale({ page: 1 })).toBe(false)
  })

  it('asks once more after the session has changed: the lists were asked too early then', async () => {
    const { client } = cached()
    const { answers, stop } = openList(client, { page: 1 })
    answers[0]?.(page(['a'], 1))
    await vi.advanceTimersByTimeAsync(0)
    refetchAfterWrite(client, [LISTS])
    void client.resetQueries()
    answers[1]?.(page(['a'], 1))
    await vi.advanceTimersByTimeAsync(PROJECTION_LAG_MS)
    expect(answers).toHaveLength(3)
    stop()
  })

  it('asks for nothing more once the session has ended', async () => {
    const { client } = cached()
    const { answers, stop } = openList(client, { page: 1 })
    answers[0]?.(page(['a'], 1))
    await vi.advanceTimersByTimeAsync(0)
    refetchAfterWrite(client, [LISTS])
    await vi.advanceTimersByTimeAsync(PROJECTION_LAG_MS - 200)

    // 别的标签页登出了。登录页的代码还在下,旧页面还在屏幕上:这时到点去问,就是 401 和「会话已过期」。
    let arrive: () => void = () => {}
    const navigate = () =>
      new Promise<void>(resolve => {
        arrive = resolve
      })
    const left = leaveEndedSession(client, {
      navigate,
      state: { location: { pathname: '/admin/users' } },
    })
    await vi.advanceTimersByTimeAsync(60_000)
    arrive()
    await left
    await vi.advanceTimersByTimeAsync(60_000)
    expect(answers).toHaveLength(1)
    stop()
  })

  it('does not take a list for fresh that shows the change but was not patched', async () => {
    const { client, isStale } = cached()
    refetchAfterWrite(client, [LISTS, ['others']])
    const queryKey = [...LISTS, { page: 1 }]
    const ask = async () => {
      client.setQueryData(queryKey, catchUp(client, queryKey, page(['a'], 1) as never))
      await vi.advanceTimersByTimeAsync(0)
      return isStale({ page: 1 })
    }
    // 不知道该变成什么样,就看不出取回来的是新是旧。
    await expect(ask()).resolves.toBe(true)
    await vi.advanceTimersByTimeAsync(PROJECTION_LAG_MS)
    await expect(ask()).resolves.toBe(true)
    await vi.advanceTimersByTimeAsync(60_000)
    await expect(ask()).resolves.toBe(false)
  })

  it('asks for what the earlier of two writes touched, too', () => {
    const { client, isStale } = cached([{ page: 1 }, page(['a'], 1)])
    refetchAfterWrite(client, [LISTS])
    vi.advanceTimersByTime(PROJECTION_LAG_MS - 500)
    refetchAfterWrite(client, [['others']])
    vi.advanceTimersByTime(PROJECTION_LAG_MS)
    expect(isStale({ page: 1 })).toBe(true)
  })

  /** 页面上开着的列表,取回来的都过一遍 catchUp。`read` = 投影这时候给的是什么。记下它什么时候去取过。 */
  function openProjected(client: QueryClient, request: object, read: () => object) {
    const start = Date.now()
    const askedAt: number[] = []
    const queryKey = [...LISTS, request]
    const stop = new QueryObserver(client, {
      queryFn: async () => {
        askedAt.push(Date.now() - start)
        return catchUp(client, queryKey, read() as Parameters<typeof catchUp>[2])
      },
      queryKey,
      staleTime: Infinity,
    }).subscribe(() => {})
    return { askedAt, stop }
  }

  it('asks less and less often while the projection stays behind, then stops', async () => {
    const { client, isStale } = cached([{ page: 1 }, page(['b', 'a'], 2)])
    const { askedAt, stop } = openProjected(client, { page: 1 }, () => page(['b', 'a'], 2))
    removeFromPages(client, LISTS, 'b')
    refetchAfterWrite(client, [LISTS])
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(askedAt).toStrictEqual([2500, 7500, 17_500, 37_500])
    // 不问了,也不当它是新鲜的:下次打开还要取。
    expect(isStale({ page: 1 })).toBe(true)

    // 又写了一次:从头算。
    askedAt.length = 0
    removeFromPages(client, LISTS, 'a')
    refetchAfterWrite(client, [LISTS])
    await vi.advanceTimersByTimeAsync(10_000)
    expect(askedAt.map(at => at - 10 * 60_000)).toStrictEqual([2500, 7500])
    stop()
  })

  it('stops as soon as the list has caught up, and takes it for fresh then', async () => {
    const { client, isStale } = cached([{ page: 1 }, page(['b', 'a'], 2)])
    let projected = page(['b', 'a'], 2)
    const { askedAt, stop } = openProjected(client, { page: 1 }, () => projected)
    removeFromPages(client, LISTS, 'b')
    refetchAfterWrite(client, [LISTS])
    await vi.advanceTimersByTimeAsync(4000)
    projected = page(['a'], 1)
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(askedAt).toStrictEqual([2500, 7500])
    expect(isStale({ page: 1 })).toBe(false)
    stop()
  })

  it('asks once a round, however many lists are behind', async () => {
    const search = { page: 1, q: 'b' }
    const { client } = cached([{ page: 1 }, page(['b', 'a'], 2)], [search, page(['b'], 1)])
    const lists = [
      openProjected(client, { page: 1 }, () => page(['b', 'a'], 2)),
      openProjected(client, search, () => page(['b'], 1)),
    ]
    removeFromPages(client, LISTS, 'b')
    refetchAfterWrite(client, [LISTS])
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    for (const { askedAt, stop } of lists) {
      expect(askedAt).toStrictEqual([2500, 7500, 17_500, 37_500])
      stop()
    }
  })

  it('asks for a list that is behind although another one is being waited for', async () => {
    const { client } = cached()
    removeFromPages(client, LISTS, 'a')
    refetchAfterWrite(client, [LISTS])
    // 到点时没有人开着,那一轮就过去了;接着写了别的列表。
    await vi.advanceTimersByTimeAsync(3000)
    refetchAfterWrite(client, [['others', 'list']])
    const { askedAt, stop } = openProjected(client, { page: 1 }, () => page(['a'], 1))
    await vi.advanceTimersByTimeAsync(PROJECTION_LAG_MS)
    // 打开时一次;等着的那一轮到点时,这一页也问上。
    expect(askedAt).toStrictEqual([0, 2500])
    stop()
  })

  it('asks again for a list that is behind although nobody was waiting for it', async () => {
    const { client } = cached([{ page: 1 }, page(['a'], 1)])
    const { askedAt, stop } = openProjected(client, { page: 1 }, () => page(['a'], 1))
    removeFromPages(client, LISTS, 'a')
    void client.refetchQueries({ queryKey: LISTS })
    await vi.advanceTimersByTimeAsync(PROJECTION_LAG_MS)
    expect(askedAt).toStrictEqual([0, 2500])
    stop()
  })
})

describe('isLatestAnswer', () => {
  it('turns down the answer to an earlier write once a later one has its answer', () => {
    const client = new QueryClient()
    const [first, second, third] = [startWrite(), startWrite(), startWrite()]
    expect(isLatestAnswer(client, ['row', 'a'], second)).toBe(true)
    expect(isLatestAnswer(client, ['row', 'a'], first)).toBe(false)
    expect(isLatestAnswer(client, ['row', 'a'], third)).toBe(true)
  })

  it('compares only writes to the same row in the same tab', () => {
    const client = new QueryClient()
    const [first, second] = [startWrite(), startWrite()]
    expect(isLatestAnswer(client, ['row', 'a'], second)).toBe(true)
    expect(isLatestAnswer(client, ['row', 'b'], first)).toBe(true)
    expect(isLatestAnswer(new QueryClient(), ['row', 'a'], first)).toBe(true)
  })
})

/**
 * 随机地:自己写、别人写、开关列表,投影时快时慢。不管中间显示过什么,都安静下来之后:页面上的就是后端最后给的那一份,没有哪一处
 * 还是补出来的;那一份里自己写的都到了,没到的话就没当它新鲜。
 */
describe('whatever happens', () => {
  interface Account {
    id: string
    name: string
  }

  const NEWEST_FIRST = { order: 'desc', page: 1, size: 20, sort_by: 'created_at' }

  /** 同一个种子每次一样(MINSTD)。返回 0 到 below - 1。 */
  function randomFrom(seed: number) {
    let state = seed
    return (below: number) => {
      state = (state * 48_271) % 2_147_483_647
      return Math.floor((state / 2_147_483_647) * below)
    }
  }

  /** 后端:写了马上生效,过 `lag` 毫秒列表才看得到。 */
  function backend(lag: number) {
    let rows: Account[] = [
      { id: 'b', name: 'b' },
      { id: 'a', name: 'a' },
    ]
    let listed = rows
    let ownOnTheWay = 0
    const last = { answer: page([], 0, 20), hasEveryOwnWrite: true }
    return {
      last,
      read: () => {
        last.answer = { ...page([], listed.length, 20), items: listed }
        last.hasEveryOwnWrite = ownOnTheWay === 0
        return last.answer as Parameters<typeof catchUp<Account>>[2]
      },
      rows: () => rows,
      write: (isOwn: boolean, after: Account[]) => {
        rows = [...after].sort((one, other) => (one.id < other.id ? 1 : -1))
        const now = rows
        ownOnTheWay += isOwn ? 1 : 0
        setTimeout(() => {
          listed = now
          ownOnTheWay -= isOwn ? 1 : 0
        }, lag)
      },
    }
  }

  async function run(seed: number) {
    const random = randomFrom(seed)
    const pick = <T>(choices: readonly [T, ...T[]]): T =>
      choices[random(choices.length)] ?? choices[0]
    const client = new QueryClient()
    const lag = pick([200, 1000, 4000, 9000, 15_000])
    const server = backend(lag)
    const queryKey = [...LISTS, NEWEST_FIRST]
    const open = () =>
      new QueryObserver(client, {
        queryFn: () => catchUp(client, queryKey, server.read()),
        queryKey,
        staleTime: Infinity,
      }).subscribe(() => {})

    let close = random(2) === 0 ? open() : undefined
    for (let step = 0; step < 12; step++) {
      const rows = server.rows()
      const some = rows[random(Math.max(rows.length, 1))]
      const isOwn = random(3) > 0
      const action = pick(['add', 'rename', 'undo', 'delete', 'open or close'])
      if (action === 'open or close') {
        close?.()
        close = close === undefined ? open() : undefined
      } else if (action === 'add') {
        const added: Account = { id: `c${step + 10}`, name: 'new' }
        server.write(isOwn, [...rows, added])
        if (isOwn) {
          addToPages(client, LISTS, added)
        }
      } else if (some !== undefined && action === 'delete') {
        server.write(
          isOwn,
          rows.filter(row => row !== some),
        )
        if (isOwn) {
          removeFromPages(client, LISTS, some.id)
        }
      } else if (some !== undefined) {
        // undo:改回最早的名字,和自己写之前可能一模一样。
        const renamed = { ...some, name: action === 'undo' ? some.id : `name ${step}` }
        server.write(
          isOwn,
          rows.map(row => (row === some ? renamed : row)),
        )
        if (isOwn) {
          patchRow<Account>(client, LISTS, some.id, () => renamed, some)
        }
      }
      if (isOwn && action !== 'open or close') {
        refetchAfterWrite(client, [LISTS])
      }
      // oxlint-disable-next-line no-await-in-loop -- 一步步推进假时钟,必须按顺序
      await vi.advanceTimersByTimeAsync(pick([0, 300, 2000, 6000, 12_000]))
    }
    close ??= open()
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    const state = client.getQueryState(queryKey)
    close()
    client.clear()
    return { isStale: state?.isInvalidated, lag, last: server.last, shown: state?.data }
  }

  it('ends with what the server says', async () => {
    for (let seed = 1; seed <= 400; seed++) {
      // oxlint-disable-next-line no-await-in-loop -- 共用一个假时钟,只能一个接一个
      const { isStale, lag, last, shown } = await run(seed)
      expect(shown, `seed ${seed}, ${lag} ms behind`).toStrictEqual(last.answer)
      expect(last.hasEveryOwnWrite || isStale, `seed ${seed}: too old to be fresh`).toBe(true)
    }
  })
})
