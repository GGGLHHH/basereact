import type { QueryClient, QueryKey } from '@tanstack/react-query'
import { hashKey, partialMatchKey } from '@tanstack/react-query'

import type { PageInfo } from '@/generated/api-types'
import { queryKeys } from '@/lib/query-keys'

// 分页列表写完之后,缓存里的每一页怎么跟上。什么写操作用哪几个见 .claude/skills/optimistic-cache-updates。
//
// 账号、成员列表读的是搜索投影,写完要过一会儿才跟上。所以写一次有三件事:
// 1. 用返回的结果当场改好缓存着的每一页(patchRow / addToPages / removeFromPages),页面马上就对;
// 2. 等投影跟上再重取(refetchAfterWrite);
// 3. 这期间不管谁去取,取回来的要是还停在写之前,就补成写好的样子(catchUp,列表的 queryFn 都过一遍)。

/** 投影平时约 1 秒跟上(后端的发件箱 1 秒轮一次,再投递、落库),多留一点。 */
export const PROJECTION_LAG_MS = 2500

/** 到点了还没跟上(发件箱积压、投递的进程重启)就再等,一次比一次久:2.5、5、10、20 秒,之后不再自己去问。 */
const MAX_ROUNDS = 4

/**
 * 写完这么久以内,取回来的还是写之前的样子,就当投影没跟上,补成写好的。再久就不补了:分不清是投影还没跟上,还是跟上之后别人又
 * 改了回去 —— 照后端给的显示,同时接着问。比第二次问晚、比第三次问早:补过的页后面总还有一次问,最后一定是后端说了算。
 */
const TRUSTED_MS = 10_000

/** 自己写过的一行记多久:比上面等到头长一点。记着的那段时间里,看着没跟上的都不算新鲜。 */
const REMEMBERED_MS = 60_000

interface Row {
  id: string
}

interface ListPage<T extends Row> {
  items: T[]
  page_info: PageInfo
}

type ListRequest = Record<string, unknown>

/** 缓存 key 的最后一段:这一页是用什么参数取的。 */
function requestOf(queryKey: QueryKey): ListRequest {
  const request = queryKey.at(-1)
  return typeof request === 'object' && request !== null ? { ...request } : {}
}

/** 不影响「有哪些行」的参数;除了这些还给了别的,就是有筛选条件。 */
const PAGING_PARAMS: ReadonlySet<string> = new Set(['order', 'page', 'size', 'sort_by'])

/** 没有筛选的列表一定算着每一行;有筛选的,只有后端知道算没算。 */
function isFiltered(request: ListRequest): boolean {
  return Object.entries(request).some(
    ([name, value]) => value !== undefined && !PAGING_PARAMS.has(name),
  )
}

function countBy(info: PageInfo, change: number): PageInfo {
  if (info.mode !== 'offset' || info.total == null) {
    return info
  }
  const total = Math.max(0, info.total + change)
  return { ...info, total, total_pages: Math.ceil(total / info.size) }
}

function withoutRow<T extends Row>(page: ListPage<T>, id: string): ListPage<T> {
  const items = page.items.filter(row => row.id !== id)
  return { ...page, items, page_info: countBy(page.page_info, -1) }
}

function withRow<T extends Row>(page: ListPage<T>, row: T, place: number): ListPage<T> {
  const page_info = countBy(page.page_info, 1)
  const items = [...page.items.slice(0, place), row, ...page.items.slice(place)]
  return {
    ...page,
    items: page_info.mode === 'offset' ? items.slice(0, page_info.size) : items,
    page_info,
  }
}

/**
 * 新的一行在这一页的第几个;undefined = 不在这一页,或者说不准。
 *
 * 列表默认按创建时间排,id 是 UUIDv7(按创建时间递增),比 id 就知道排在哪:把早就有的账号加进组织,
 * 他不在最前面,也可能根本不在第一页。`newestBy` = 刚加的一定在最前的那个排序字段(成员的加入时间)。
 */
function placeOf(
  row: Row,
  { items, page_info: info }: ListPage<Row>,
  request: ListRequest,
  newestBy: string | undefined,
): number | undefined {
  const { order = 'desc', page = 1, sort_by: sortBy = 'created_at' } = request
  if (isFiltered(request) || page !== 1 || order !== 'desc') {
    return undefined
  }
  if (sortBy === newestBy) {
    return 0
  }
  if (sortBy !== 'created_at') {
    return undefined
  }
  const place = items.findIndex(item => item.id < row.id)
  if (place !== -1) {
    return place
  }
  return info.mode === 'offset' && items.length < info.size ? items.length : undefined
}

/** 自己写过、投影可能还没跟上的一行。 */
interface OwnWrite<T extends Row> {
  /** 空 = 这些列表也跟着变了,但不知道该变成什么样(见 refetchAfterWrite)。 */
  id: string
  /** 在哪些列表里(key 前缀)。 */
  lists: QueryKey
  /** 现在的样子;undefined = 删掉了。 */
  row: T | undefined
  /** 刚加的:列表里还没有它,就是没跟上。 */
  isNew?: boolean | undefined
  newestBy?: string | undefined
  /** 自己改过的字段先后是什么值,最后一个是现在的。 */
  values?: Record<string, unknown[]> | undefined
  /** 删掉的:原来在哪几页上(key 的 hash)。那几页取回来没有它了,就是跟上了。 */
  wasOn?: string[]
  /** 什么时候写的。 */
  at: number
}

// 和别的查询放在一个缓存里:换会话、登出清缓存时跟着清掉,不会补到别的组织的列表上。
function ownWrites<T extends Row>(queryClient: QueryClient): OwnWrite<T>[] {
  const writes = queryClient.getQueryData<OwnWrite<T>[]>(queryKeys.ownWrites()) ?? []
  return writes.filter(({ at }) => Date.now() - at < REMEMBERED_MS)
}

type RowRef = Pick<OwnWrite<Row>, 'id' | 'lists'>

function isSameRow(a: RowRef, b: RowRef): boolean {
  return a.id === b.id && hashKey(a.lists) === hashKey(b.lists)
}

function remember<T extends Row>(queryClient: QueryClient, write: Omit<OwnWrite<T>, 'at'>): void {
  queryClient.setQueryData<OwnWrite<T>[]>(queryKeys.ownWrites(), [
    ...ownWrites<T>(queryClient).filter(other => !isSameRow(other, write)),
    { ...write, at: Date.now() },
  ])
}

function forget(queryClient: QueryClient, rows: RowRef[]): void {
  queryClient.setQueryData(
    queryKeys.ownWrites(),
    ownWrites(queryClient).filter(write => !rows.some(row => isSameRow(row, write))),
  )
}

function isSame(a: unknown, b: unknown): boolean {
  return hashKey([a]) === hashKey([b])
}

/** 记下这一行改了哪些字段,各从什么改成什么。`copies` = 缓存着的每一份改之前的样子,新旧可能不一样。 */
function rememberChange<T extends Row>(
  queryClient: QueryClient,
  ref: RowRef,
  copies: T[],
  patch: (row: T) => T,
): void {
  const earlier = ownWrites<T>(queryClient).find(write => isSameRow(write, ref))
  const values = { ...earlier?.values }
  let row = earlier?.row
  for (const before of copies) {
    row = patch(before)
    for (const field in row) {
      if (!isSame(before[field], row[field])) {
        values[field] = [...(values[field] ?? []), before[field], row[field]]
      }
    }
  }
  if (row === undefined) {
    // 不知道它什么样。要是刚删过,现在又写成了,就是又有了:别再当它删了。
    forget(queryClient, [ref])
  } else {
    remember(queryClient, { ...earlier, ...ref, row, values })
  }
}

/**
 * 就地改 `lists` 下缓存着的每一页。正在重取的先停掉:它带回来的是写之前的样子,该补的由 refetchAfterWrite 补。
 * 还没有数据的不停,停了就没有人再取,页面一直空着。
 */
function patchPages<T extends Row>(
  queryClient: QueryClient,
  lists: QueryKey,
  patch: (page: ListPage<T>, request: ListRequest) => ListPage<T>,
): void {
  for (const query of queryClient.getQueryCache().findAll({ queryKey: lists })) {
    if (query.state.data === undefined) {
      continue
    }
    void query.cancel({ revert: true })
    queryClient.setQueryData<ListPage<T>>(query.queryKey, page =>
      page === undefined ? page : patch(page, requestOf(query.queryKey)),
    )
  }
}

/**
 * 就地改一行(改名、改角色)。回缓存里有没有这一行。
 *
 * `known` = 别处缓存着的同一行(账号详情):列表还没打开过时,靠它认出取回来的是不是改之前的样子。
 */
export function patchRow<T extends Row>(
  queryClient: QueryClient,
  lists: QueryKey,
  id: string,
  patch: (row: T) => T,
  known?: T,
): boolean {
  // 同一行在不同的页、不同的搜索里各有一份,新旧可能不一样。
  const copies = queryClient
    .getQueriesData<ListPage<T>>({ queryKey: lists })
    .flatMap(([, page]) => page?.items.filter(row => row.id === id) ?? [])
  rememberChange(
    queryClient,
    { id, lists },
    known === undefined ? copies : [...copies, known],
    patch,
  )
  patchPages<T>(queryClient, lists, page => ({
    ...page,
    items: page.items.map(row => (row.id === id ? patch(row) : row)),
  }))
  return copies.length > 0
}

/**
 * 删掉的一行从每一页里拿掉,总数跟着减。总数不减的话,删空的一页会被当成「后面的行正在补上来」,一直转圈。
 */
export function removeFromPages(queryClient: QueryClient, lists: QueryKey, id: string): void {
  const wasOn = queryClient
    .getQueriesData<ListPage<Row>>({ queryKey: lists })
    .filter(([, page]) => page?.items.some(row => row.id === id))
    .map(([queryKey]) => hashKey(queryKey))
  remember(queryClient, { id, lists, row: undefined, wasOn })
  patchPages(queryClient, lists, (page, request) => {
    const isCounted = page.items.some(row => row.id === id) || !isFiltered(request)
    return isCounted ? withoutRow(page, id) : page
  })
}

/**
 * 新的一行放进它该在的位置,不等重取;没有筛选的每一页总数 +1。只放得进「第一页、新的在前」的那几份,别的等重取。
 * `newestBy` 见 placeOf。
 */
export function addToPages(
  queryClient: QueryClient,
  lists: QueryKey,
  row: Row,
  { newestBy }: { newestBy?: string } = {},
): void {
  remember(queryClient, { id: row.id, isNew: true, lists, newestBy, row })
  patchPages(queryClient, lists, (page, request) => {
    // 结果回来之前列表正好重取过,已经有了。
    if (isFiltered(request) || page.items.some(({ id }) => id === row.id)) {
      return page
    }
    const place = placeOf(row, page, request, newestBy)
    return place === undefined
      ? { ...page, page_info: countBy(page.page_info, 1) }
      : withRow(page, row, place)
  })
}

/** 等着投影跟上再重取的(每个 QueryClient 一份)。没有 timer = 已经问过了,没有在等的。 */
interface Waiting {
  lists: readonly QueryKey[]
  /** 问过几次了。 */
  round: number
  timer?: ReturnType<typeof setTimeout> | undefined
}

const waiting = new WeakMap<QueryClient, Waiting>()

/** 会话结束时缓存整个清掉,记着的写也没了(leaveEndedSession 一开始就先删它)。这时再去问就是 401。 */
function isSessionOver(queryClient: QueryClient): boolean {
  return queryClient.getQueryState(queryKeys.ownWrites()) === undefined
}

function askLater(queryClient: QueryClient, lists: readonly QueryKey[], round: number): void {
  const timer = setTimeout(
    () => {
      // 等的时候可能又添了别的列表(askAgain)。
      const { lists: asked = lists } = waiting.get(queryClient) ?? {}
      waiting.set(queryClient, { lists: asked, round: round + 1 })
      if (!isSessionOver(queryClient)) {
        void queryClient.invalidateQueries({
          predicate: ({ queryKey }) => asked.some(list => partialMatchKey(queryKey, list)),
        })
      }
    },
    PROJECTION_LAG_MS * 2 ** round,
  )
  waiting.set(queryClient, { lists, round, timer })
}

/**
 * 写完之后,读投影的列表(`lists` 下的)等投影跟上再统一失效:正在看的重取一次,没在看的标旧。
 * 在那之前靠已经补好的缓存显示,不标旧 —— 标旧的列表一挂上就去取,白问一次。
 *
 * 又写了一次就重新计时,攒着一起取:各等各的话,前一次到点时后一次写的还没跟上。
 */
export function refetchAfterWrite(queryClient: QueryClient, lists: readonly QueryKey[]): void {
  const before = waiting.get(queryClient)
  clearTimeout(before?.timer)
  const unasked = before?.timer === undefined ? [] : before.lists
  // 也跟着变、但没照着改的(改了账号的名字,成员列表上也有):取回来看不出是新是旧,先都不算新鲜。
  // 一行都没改到,也因此有了这份记录:到点时靠它认会话还在不在。
  const patched = new Set(ownWrites(queryClient).map(write => hashKey(write.lists)))
  for (const list of lists) {
    if (!patched.has(hashKey(list))) {
      remember(queryClient, { id: '', lists: list, row: undefined })
    }
  }
  askLater(queryClient, [...unasked, ...lists], 0)
}

/** 取回来的这一页还停在自己写之前 → 补好的一页;已经跟上了,或者从这一页看不出来 → undefined。 */
function redo<T extends Row>(
  page: ListPage<T>,
  { id, isNew, newestBy, row: now, values = {} }: OwnWrite<T>,
  request: ListRequest,
): ListPage<T> | undefined {
  const found = page.items.find(row => row.id === id)
  if (now === undefined) {
    return found && withoutRow(page, id)
  }
  if (found === undefined) {
    const place = isNew === true ? placeOf(now, page, request, newestBy) : undefined
    return place === undefined ? undefined : withRow(page, now, place)
  }
  // 只补自己改之前的值:既不是改之前的、也不是改成的,就是别人后来又改过,照列表给的显示。
  const outdated = Object.entries(values).filter(([field, known]) => {
    const value: unknown = Reflect.get(found, field)
    return !isSame(value, known.at(-1)) && known.some(earlier => isSame(value, earlier))
  })
  if (outdated.length === 0) {
    return undefined
  }
  const fields = Object.fromEntries(outdated.map(([field, known]) => [field, known.at(-1)]))
  return {
    ...page,
    items: page.items.map(row => (row.id === id ? { ...row, ...fields } : row)),
  }
}

/**
 * 不用补的一页上看不看得出投影已经有了自己写的:改过、加上的在这一页上,删掉的已经不在原来那一页了。
 * 改过去又改回来的看不出:投影一步都没动时也是这样。
 */
function hasArrived(
  page: ListPage<Row>,
  { id, row, values = {}, wasOn = [] }: OwnWrite<Row>,
  queryKey: QueryKey,
): boolean {
  if (row === undefined) {
    return wasOn.includes(hashKey(queryKey))
  }
  const isBackAgain = Object.values(values).some(known =>
    known.slice(0, -1).some(earlier => isSame(earlier, known.at(-1))),
  )
  return !isBackAgain && page.items.some(listed => listed.id === id)
}

/**
 * 读投影的列表,取回来的每一页都过一遍这里:还停在自己写之前的,补成写好的样子(写完太久的不补,见 TRUSTED_MS),过一会儿再问一次。
 * 不补的话,刚加的人不见了、删掉的又回来了,而且算新鲜,几分钟内不会再取。
 */
export function catchUp<T extends Row>(
  queryClient: QueryClient,
  queryKey: QueryKey,
  fetched: ListPage<T>,
): ListPage<T> {
  const request = requestOf(queryKey)
  const writes = ownWrites<T>(queryClient).filter(({ lists }) => partialMatchKey(queryKey, lists))
  const arrived: OwnWrite<T>[] = []
  let isBehind = false
  let page = fetched
  for (const write of writes) {
    const redone = redo(page, write, request)
    if (redone !== undefined) {
      isBehind = true
      page = Date.now() - write.at < TRUSTED_MS ? redone : page
    } else if (hasArrived(page, write, queryKey)) {
      arrived.push(write)
    }
  }
  if (arrived.length > 0) {
    // 看到自己写的了,以后不再认:之后又变回去,就是别人改的。
    forget(queryClient, arrived)
  }
  if (arrived.length < writes.length) {
    // 看着没跟上的、看不出跟没跟上的,都不算新鲜。等它落进缓存再标旧。
    setTimeout(() => {
      void queryClient.invalidateQueries({ exact: true, queryKey, refetchType: 'none' })
    }, 0)
  }
  if (isBehind) {
    askAgain(queryClient, queryKey)
  }
  return page
}

/** 还没跟上:没有别的在等,就再等一轮;有在等的,到点时把这一页也问上。 */
function askAgain(queryClient: QueryClient, queryKey: QueryKey): void {
  const { lists = [], round = 0, timer } = waiting.get(queryClient) ?? {}
  const isAsked = lists.some(list => partialMatchKey(queryKey, list))
  const asked = isAsked ? lists : [...lists, queryKey]
  if (timer !== undefined) {
    waiting.set(queryClient, { lists: asked, round, timer })
  } else if (round < MAX_ROUNDS) {
    askLater(queryClient, asked, round)
  }
}

// 同一行连着写几次,结果可能倒着回来:先发起的那份带的是旧样子,不能盖掉后发起的。所以发起时取个号(mutation 的 onMutate),结果回来
// 时比一比。不要改成排队(等前一个回来再发):等的时候会话可能换了 —— 请求里没有组织和身份,都由会话定,一条在这个组织里点的移出会发到
// 刚切过去的那个组织。

/** 发起过几次写。 */
let writesStarted = 0

/** 每一行:有了结果的写里,最后发起的是第几个(每个 QueryClient 一份)。 */
const answered = new WeakMap<QueryClient, Map<string, number>>()

/** 要写了,取一个号。 */
export function startWrite(): number {
  writesStarted += 1
  return writesStarted
}

/** 第 `write` 个发起的写有了结果。false = 同一行后发起的写已经先回来了,这份是旧的:别拿它补缓存,重取就好。 */
export function isLatestAnswer(queryClient: QueryClient, row: QueryKey, write: number): boolean {
  const rows = answered.get(queryClient) ?? new Map<string, number>()
  answered.set(queryClient, rows)
  const key = hashKey(row)
  if ((rows.get(key) ?? 0) > write) {
    return false
  }
  rows.set(key, write)
  return true
}
