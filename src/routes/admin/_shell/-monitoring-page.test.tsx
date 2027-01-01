// @vitest-environment happy-dom

import type * as CadenzaUi from '@gedatou/cadenza-ui'
import type * as ReactRouter from '@tanstack/react-router'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import { useLayoutEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  DependenciesReport,
  HistoryPoint,
  HistoryReport,
  InstanceReport,
  Issue,
  MonitoringReport,
  ServerReport,
} from '@/generated/api-types'

import { MonitoringPage } from './-monitoring-page'

const h = vi.hoisted(() => ({
  dependencies: undefined as unknown,
  history: undefined as unknown,
  navigate: vi.fn(),
  pages: {
    pages: [{ errors: 2, p75_ms: 1640, page: '/admin/users', visits: 94 }],
    points: [],
    previous: [],
  },
  plots: 0,
  report: undefined as unknown,
  server: undefined as unknown,
  search: { page: 1, range: '1h', side: 'all', size: 20, tab: 'overview' },
  /** 每张表画了几次,按表的名字分。 */
  tables: new Map<string, number>(),
}))

vi.mock('@gedatou/cadenza-ui', async importOriginal => {
  const library = await importOriginal<typeof CadenzaUi>()
  return {
    ...library,
    DataTable: (props: CadenzaUi.DataTableProps<{ id: string }>) => {
      const name = props['aria-label'] ?? ''
      h.tables.set(name, (h.tables.get(name) ?? 0) + 1)
      return <library.DataTable {...props} />
    },
  }
})
vi.mock('@tanstack/react-router', async importOriginal => ({
  ...(await importOriginal<typeof ReactRouter>()),
  getRouteApi: () => ({ useNavigate: () => h.navigate, useSearch: () => h.search }),
}))
vi.mock('@/api/monitoring', () => ({
  useMonitoring: () => ({ data: h.report, isError: false }),
  useMonitoringDependencies: () => ({ data: h.dependencies }),
  useMonitoringGauges: () => ({ data: undefined, isPending: false }),
  useMonitoringHistory: () => ({ data: h.history, isPending: false }),
  useMonitoringPages: () => ({ data: h.pages }),
  useMonitoringServer: () => ({ data: h.server }),
  useMonitoringLogs: () => ({ data: undefined, isPending: true }),
}))
vi.mock('@/lib/use-current-session', () => ({ useCurrentUserId: () => 'u1' }))
vi.mock('./-monitoring/trend-plot', () => ({
  default: () => {
    h.plots += 1
    return <i data-testid='plot' />
  },
}))

const NOW = Date.parse('2026-01-01T12:00:00Z')

const point: HistoryPoint = {
  at: '2026-01-01T11:59:00Z',
  db_calls: 1,
  errors_4xx: 0,
  errors_5xx: 0,
  in_flight: 0,
  outbox_published: 0,
  p95_ms: 5,
  pool_in_use: 1,
  pool_max: 10,
  projector_pending: 0,
  projector_processed: 0,
  requests: 3,
  sse_connections: 0,
}

const instance: InstanceReport = {
  checks: [],
  db_operations: [{ calls: 4, name: 'users.find', p50_ms: 1, p95_ms: 2 }],
  history: [point],
  in_flight: 0,
  outbox: [
    {
      failures: 0,
      last_batch: 0,
      last_poll_at: new Date(NOW - 50_000).toISOString(),
      published: 7,
      source: 'idm',
    },
  ],
  pools: [],
  process: {},
  projectors: [],
  reachable: true,
  role: 'combined',
  routes: [
    {
      errors_4xx: 0,
      errors_5xx: 0,
      method: 'GET',
      p50_ms: 1,
      p95_ms: 2,
      requests: 3,
      route: '/api/v1/admin/auth/users',
    },
  ],
  sample_interval_secs: 15,
  sse: [],
  traffic: { errors_4xx: 0, errors_5xx: 0, requests: 3 },
  uptime_secs: 60,
  version: '1.0.0',
  window_secs: 3600,
}

/** 又轮询到一份:时间、运行时长变了,别的没变的部分 react-query 保持原引用。 */
function poll(secondsLater: number, issues: Issue[] = []): MonitoringReport {
  return {
    assessment: {
      issues,
      parts: [
        { part: 'app', status: 'ok' },
        { part: 'server', status: issues.length > 0 ? 'warning' : 'ok' },
      ],
      status: issues[0]?.status ?? 'ok',
      tightest: [{ kind: 'disk', limit: 0.8, ratio: 0.86 }],
    },
    generated_at: new Date(NOW + secondsLater * 1000).toISOString(),
    instances: [{ ...instance, uptime_secs: 60 + secondsLater }],
  }
}

const history: HistoryReport = {
  details_from: point.at,
  from: point.at,
  instances: [
    {
      db_operations: [],
      points: [point],
      previous: [{ ...point, requests: 9 }],
      role: 'combined',
      routes: [],
      sides: [{ audience: 'admin', points: [], previous: [{ ...point, requests: 2 }], routes: [] }],
      traffic: { errors_4xx: 0, errors_5xx: 0, requests: 3 },
    },
  ],
  markers: [],
  persistent: true,
  range: '1h',
  step_secs: 60,
  to: '2026-01-01T12:00:00Z',
}

const server: ServerReport = {
  backups: [
    {
      at: '2026-01-01T03:30:00Z',
      duration_secs: 72,
      error: 'no space left',
      scope: 'full',
      succeeded: false,
    },
  ],
  configured: true,
  disk_days_left: 9.2,
  disk_growth: [{ bytes: 1024 ** 3, kind: 'backups' }],
  report: {
    at: point.at,
    booted_at: '2025-12-30T12:00:00Z',
    containers: [
      {
        memory_bytes: 1024 ** 2,
        name: 'pg',
        out_of_memory: false,
        restarts: 0,
        started_at: '2025-12-30T12:00:00Z',
        state: 'stopped',
      },
    ],
    cpu_count: 4,
    disk: {
      available_bytes: 14 * 1024 ** 3,
      total_bytes: 100 * 1024 ** 3,
      used_bytes: 86 * 1024 ** 3,
    },
    disk_usage: [{ bytes: 38 * 1024 ** 3, kind: 'backups' }],
    memory_total_bytes: 8 * 1024 ** 3,
    memory_used_bytes: 4 * 1024 ** 3,
  },
}

const dependencies: DependenciesReport = {
  database: {
    at: point.at,
    connections: 71,
    largest_tables: [{ bytes: 1024 ** 3, name: 'idm.sessions', rows: null }],
    lock_waiters: 2,
    max_connections: 100,
    sees_all_sessions: true,
    size_bytes: 12 * 1024 ** 3,
    statements: null,
    waiting: [{ blocked_by: 'update b', query: 'update a', waited_secs: 48 }],
  },
}

const diskIssue: Issue = {
  code: 'disk_nearly_full',
  days_left: 9.2,
  limit: 0.8,
  part: 'server',
  status: 'warning',
  value: 0.86,
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  vi.stubGlobal(
    'ResizeObserver',
    class {
      disconnect() {}
      observe() {}
      unobserve() {}
    },
  )
  h.plots = 0
  h.dependencies = dependencies
  h.history = history
  h.report = poll(0)
  h.search = { page: 1, range: '1h', side: 'all', size: 20, tab: 'overview' }
  h.server = server
  h.navigate.mockClear()
  h.tables.clear()
  window.localStorage.clear()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('monitoringPage', () => {
  it('answers the click first, then draws the charts without waiting once their code is here', async () => {
    // 悬停菜单时,页面的代码和图表的一起下好了。
    await import('./-monitoring/trend-plot')
    const plotsInFirstFrame = vi.fn<(count: number) => void>()
    function Opened() {
      useLayoutEffect(() => plotsInFirstFrame(h.plots), [])
      return <MonitoringPage />
    }

    render(<Opened />)
    expect(plotsInFirstFrame).toHaveBeenCalledExactlyOnceWith(0)
    expect(screen.getAllByTestId('plot')).toHaveLength(4)
  })

  it('redraws only what a new report changed', async () => {
    h.search.tab = 'app'
    const view = render(<MonitoringPage />)
    const drawn = await screen.findAllByTestId('plot')
    expect(drawn.length).toBeGreaterThan(0)
    const plots = h.plots
    const tables = new Map(h.tables)
    expect([...tables.keys()]).toStrictEqual(
      expect.arrayContaining(['Endpoints', 'Database operations']),
    )

    act(() => {
      vi.setSystemTime(NOW + 5000)
      h.report = poll(5)
    })
    view.rerender(<MonitoringPage />)

    expect(h.plots).toBe(plots)
    expect(h.tables.get('Endpoints')).toBe(tables.get('Endpoints'))
    expect(h.tables.get('Database operations')).toBe(tables.get('Database operations'))
  })

  it('flags a stalled relay although its data no longer moves', () => {
    h.search.tab = 'tasks'
    const view = render(<MonitoringPage />)
    const relays = () => within(screen.getByRole('table', { name: 'Outbox relays' }))
    expect(relays().getByText('50s ago').textContent).toBe('●50s ago')

    act(() => {
      vi.setSystemTime(NOW + 20_000)
      h.report = poll(20)
    })
    view.rerender(<MonitoringPage />)
    expect(relays().getByText('1m 10s ago').textContent).toBe('✕1m 10s ago')
  })

  it('leads with what needs attention and where to look', () => {
    h.report = poll(0, [diskIssue])
    render(<MonitoringPage />)
    const verdict = within(screen.getByRole('region', { name: 'Verdict' }))
    expect(verdict.getByText('1 thing to look at')).toBeDefined()
    expect(verdict.getByText('The disk is 86% full')).toBeDefined()
    expect(verdict.getByText('Full in about 9 days')).toBeDefined()
    // 有事的那一页,页签上带着数。
    expect(screen.getByRole('tab', { name: /Server/ }).textContent).toBe('Server1')

    act(() => verdict.getByRole('button', { name: 'Open Server' }).click())
    const [[options]] = h.navigate.mock.calls as [[{ search: (prev: object) => object }]]
    expect(options.search({ from: 'x', range: '7d' })).toMatchObject({
      from: undefined,
      range: '7d',
      tab: 'server',
    })
  })

  it('folds away what was read, without calling it fixed', () => {
    h.report = poll(0, [diskIssue])
    const view = render(<MonitoringPage />)
    const verdict = within(screen.getByRole('region', { name: 'Verdict' }))
    act(() => verdict.getByRole('button', { name: 'Mark as read' }).click())

    expect(verdict.queryByText('The disk is 86% full')).toBeNull()
    expect(verdict.getByText('Nothing unread')).toBeDefined()
    expect(verdict.getByText('Attention')).toBeDefined()
    expect(screen.getByRole('tab', { name: /Server/ }).textContent).toBe('Server')

    act(() => verdict.getByRole('button', { name: 'Show 1 read' }).click())
    expect(verdict.getByText('The disk is 86% full')).toBeDefined()
    act(() => verdict.getByRole('button', { name: 'Mark as unread' }).click())
    expect(screen.getByRole('tab', { name: /Server/ }).textContent).toBe('Server1')

    // 好了以后再犯,是新的一次。
    act(() => verdict.getByRole('button', { name: 'Mark as read' }).click())
    for (const report of [poll(5), poll(10, [diskIssue])]) {
      h.report = report
      view.rerender(<MonitoringPage />)
    }
    expect(verdict.getByText('The disk is 86% full')).toBeDefined()
  })

  it('tells how many people are online on each side', () => {
    const view = render(<MonitoringPage />)
    const tile = () => screen.getByText('Online').parentElement?.textContent
    expect(tile()).toContain('—')

    h.report = { ...poll(5), online: { admin: 3, frontend: 1200 } }
    view.rerender(<MonitoringPage />)
    expect(tile()).toContain('1,200 Site')
    expect(tile()).toContain('3 Admin')
  })

  it('opens the details from a figure or a part', () => {
    render(<MonitoringPage />)
    const opened = () => {
      const [options] = h.navigate.mock.lastCall as [{ search: (prev: object) => object }]
      return options.search({})
    }
    act(() => screen.getByRole('button', { name: 'Error rate' }).click())
    expect(opened()).toMatchObject({ tab: 'app' })
    act(() => screen.getByRole('button', { name: 'Tightest resource' }).click())
    expect(opened()).toMatchObject({ tab: 'server' })
    act(() =>
      within(screen.getByRole('table', { name: 'Parts' }))
        .getByText('Server')
        .click(),
    )
    expect(opened()).toMatchObject({ tab: 'server' })
  })

  it('keeps the figures of one side apart', () => {
    const broken: Issue = {
      audience: 'admin',
      code: 'error_rate_high',
      limit: 0.01,
      part: 'app',
      status: 'critical',
      subject: 'combined',
      value: 0.5,
    }
    const report = poll(0, [broken])
    const recent = {
      traffic: { errors_4xx: 0, errors_5xx: 5, requests: 10 },
      window_secs: 300,
    }
    h.report = {
      ...report,
      instances: [{ ...instance, sides: [{ audience: 'admin', recent, routes: [] }] }],
    }
    h.search.side = 'admin'
    const view = render(<MonitoringPage />)
    const errors = () =>
      screen.getByRole('button', { name: 'Error rate' }).closest('[data-slot=card]')?.textContent
    expect(errors()).toContain('50.0%')
    expect(errors()).toContain('Critical')
    expect(screen.getByText('Admin: 50.0% of requests fail')).toBeDefined()
    expect(screen.getByText('Same time yesterday 2', { exact: false })).toBeDefined()

    // 从提醒进去,直接看出事的那一边。
    act(() => screen.getByRole('button', { name: 'Open App' }).click())
    const [options] = h.navigate.mock.lastCall as [{ search: (prev: object) => object }]
    expect(options.search({ side: 'all' })).toMatchObject({ side: 'admin', tab: 'app' })

    h.search.side = 'frontend'
    view.rerender(<MonitoringPage />)
    expect(errors()).not.toContain('Critical')
  })

  it('sends failed tasks to the logs', () => {
    h.report = poll(0, [
      { code: 'task_stopped', part: 'tasks', status: 'critical', subject: 'outbox_relay' },
    ])
    render(<MonitoringPage />)
    expect(screen.getByRole('button', { name: 'Open Logs' })).toBeDefined()
  })

  it('says so when nothing is wrong', () => {
    render(<MonitoringPage />)
    expect(screen.getByText('Everything is fine')).toBeDefined()
    expect(screen.getByText('Same time yesterday 9', { exact: false })).toBeDefined()
  })

  it('shows the server, or why there is nothing to show', () => {
    h.search.tab = 'server'
    const view = render(<MonitoringPage />)
    expect(screen.getByText('14 GB left, full in about 9 days')).toBeDefined()
    expect(
      within(screen.getByRole('table', { name: 'Disk usage' })).getByText('+1.0 GB'),
    ).toBeDefined()
    expect(
      within(screen.getByRole('table', { name: 'Containers' })).getByText('Stopped'),
    ).toBeDefined()

    h.server = { ...server, configured: false, report: null }
    view.rerender(<MonitoringPage />)
    expect(screen.getByText('No server data')).toBeDefined()
  })

  it('shows who waits for whom in the database', () => {
    h.search.tab = 'database'
    render(<MonitoringPage />)
    const locks = within(screen.getByRole('table', { name: 'Lock waits' }))
    expect(locks.getByText('update a')).toBeDefined()
    expect(locks.getByText('update b')).toBeDefined()
    expect(screen.getByText('Statement statistics are off')).toBeDefined()
  })

  it('shows a whole statement to copy, and what monitoring itself costs', async () => {
    const copied = vi.fn<(text: string) => Promise<void>>(async () => {})
    vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(copied)
    const query = `select ${'x, '.repeat(200)}y`
    h.dependencies = {
      ...dependencies,
      database: {
        ...dependencies.database,
        statements: {
          monitoring: { calls: 40, mean_ms: 1, share: 0.3 },
          statements: [{ calls: 2, mean_ms: 9, query, share: 0.7 }],
          window_secs: 600,
        },
      },
    }
    h.search.tab = 'database'
    render(<MonitoringPage />)
    const rows = within(screen.getByRole('table', { name: 'Most expensive SQL' })).getAllByRole(
      'row',
    )
    expect(rows.at(-1)?.textContent).toContain('Monitoring itself')

    act(() => screen.getByText(query).click())
    const dialog = within(await screen.findByRole('dialog'))
    await act(async () => dialog.getByRole('button', { name: 'Copy' }).click())
    expect(copied).toHaveBeenCalledExactlyOnceWith(query)
    expect(dialog.getByRole('button', { name: 'Copied' })).toBeDefined()
  })

  it('shows failed backups with the reason', () => {
    h.search.tab = 'tasks'
    render(<MonitoringPage />)
    const backups = within(screen.getByRole('table', { name: 'Backups' }))
    expect(backups.getByText('no space left')).toBeDefined()
    expect(backups.getByText('Failed')).toBeDefined()
  })

  it('shows how long pages take to open for users', () => {
    h.search.tab = 'app'
    render(<MonitoringPage />)
    const pages = within(screen.getByRole('table', { name: 'Page load' }))
    expect(pages.getByText('1,640 ms')).toBeDefined()
    expect(pages.getByText('94')).toBeDefined()
  })
})
