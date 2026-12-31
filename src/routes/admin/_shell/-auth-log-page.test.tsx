// @vitest-environment happy-dom

import type * as CadenzaUi from '@gedatou/cadenza-ui'
import type * as ReactRouter from '@tanstack/react-router'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AuthEventRow } from '@/generated/api-types'

import { AuthLogPage } from './-auth-log-page'

const h = vi.hoisted(() => ({
  list: undefined as unknown,
  page: undefined as unknown,
  stats: undefined as unknown,
  tableRenders: 0,
}))

vi.mock('@gedatou/cadenza-ui', async importOriginal => {
  const library = await importOriginal<typeof CadenzaUi>()
  return {
    ...library,
    DataTable: (props: CadenzaUi.DataTableProps<{ id: string }>) => {
      h.tableRenders += 1
      return <library.DataTable {...props} />
    },
  }
})
vi.mock('@tanstack/react-router', async importOriginal => ({
  ...(await importOriginal<typeof ReactRouter>()),
  getRouteApi: () => ({
    useNavigate: () => vi.fn(),
    useSearch: () => ({ page: 1, size: 20 }),
  }),
}))
vi.mock('@/api/auth-events', () => ({
  useAuthEventsList: () => h.list,
  useAuthEventsPage: () => h.page,
  useAuthEventsStats: () => h.stats,
}))
vi.mock('@/api/auth', () => ({ probeAdminSession: vi.fn() }))
vi.mock('./-auth-log/activity-plot', () => ({ default: () => <i data-testid='activity' /> }))
vi.mock('./-auth-log/reason-pie', () => ({ default: () => <i data-testid='reasons' /> }))

class FakeEventSource extends EventTarget {
  static opened: FakeEventSource[] = []
  onopen: (() => void) | null = null
  constructor() {
    super()
    FakeEventSource.opened.push(this)
  }

  close() {}
}

const NOW = Date.parse('2026-01-01T12:00:00Z')

function event(id: string, secondsAgo: number): AuthEventRow {
  return {
    actor: `user-${id}`,
    channel: 'admin',
    event_type: 'auth.login_failed',
    failure_reason: 'bad_password',
    id,
    ip: '10.0.0.1',
    occurred_at: new Date(NOW - secondsAgo * 1000).toISOString(),
    outcome: 'failure',
  }
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  FakeEventSource.opened.length = 0
  vi.stubGlobal('EventSource', FakeEventSource)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      disconnect() {}
      observe() {}
      unobserve() {}
    },
  )
  // 事件表是虚拟滚动的:没有高度就一行都不画。
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
  h.list = { data: { items: [event('seed', 10)] }, refetch: vi.fn() }
  h.page = {
    data: {
      items: [event('seed', 10)],
      page_info: { mode: 'offset', page: 1, size: 20, total: 1 },
    },
    isPending: false,
  }
  h.stats = { data: undefined, dataUpdatedAt: 0, refetch: vi.fn() }
  h.tableRenders = 0
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

/** 过一会儿(收到的事件可能攒到下一帧才上屏)。 */
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

async function receive(row: AuthEventRow) {
  act(() => {
    FakeEventSource.opened
      .at(-1)!
      .dispatchEvent(new MessageEvent('auth_event', { data: JSON.stringify(row) }))
  })
  await wait(50)
}

describe('authLogPage', () => {
  it('draws the charts together with the page once their code is here', async () => {
    // 悬停菜单时,页面的代码和图表的一起下好了。
    await Promise.all([import('./-auth-log/activity-plot'), import('./-auth-log/reason-pie')])
    render(<AuthLogPage />)
    expect(screen.getByTestId('activity')).toBeTruthy()
    expect(screen.getByTestId('reasons')).toBeTruthy()
  })

  it('adds a live event to the stream without redrawing the event table', async () => {
    render(<AuthLogPage />)
    act(() => FakeEventSource.opened.at(-1)!.onopen?.())
    await wait(1000)
    expect(within(screen.getByRole('table')).getByText('user-seed')).toBeTruthy()
    expect(screen.queryByText('user-live')).toBeNull()

    const before = h.tableRenders
    await receive(event('live', 0))
    expect(screen.getByText('user-live')).toBeTruthy()
    // 表是服务端查出来的那一页,这条不在里面。
    expect(within(screen.getByRole('table')).queryByText('user-live')).toBeNull()
    expect(h.tableRenders).toBe(before)
  })

  it('still moves "how long ago" in the table along with the stream', async () => {
    render(<AuthLogPage />)
    act(() => FakeEventSource.opened.at(-1)!.onopen?.())
    await wait(1000)
    const table = within(screen.getByRole('table'))
    await receive(event('first', 0))
    expect(table.getByText('11s')).toBeTruthy()

    await wait(30_000)
    await receive(event('second', 0))
    expect(table.getByText('41s')).toBeTruthy()
  })
})
