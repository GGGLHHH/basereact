// @vitest-environment happy-dom

import type * as CadenzaUi from '@gedatou/cadenza-ui'
import type * as ReactRouter from '@tanstack/react-router'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import { useLayoutEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { HistoryPoint, InstanceReport, MonitoringReport } from '@/generated/api-types'

import { MonitoringPage } from './-monitoring-page'

const h = vi.hoisted(() => ({
  navigate: vi.fn(),
  plots: 0,
  report: undefined as unknown,
  search: { page: 1, range: '1h', size: 20, tab: 'overview' },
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
  useMonitoringHistory: () => ({ data: undefined, isPending: false }),
  useMonitoringLogs: () => ({ data: undefined, isPending: true }),
}))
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
function poll(secondsLater: number): MonitoringReport {
  return {
    generated_at: new Date(NOW + secondsLater * 1000).toISOString(),
    instances: [{ ...instance, uptime_secs: 60 + secondsLater }],
  }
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
  h.report = poll(0)
  h.tables.clear()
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
    expect(screen.getAllByTestId('plot')).toHaveLength(8)
  })

  it('redraws only what a new report changed', async () => {
    const view = render(<MonitoringPage />)
    expect(await screen.findAllByTestId('plot')).toHaveLength(8)
    const plots = h.plots
    const tables = new Map(h.tables)
    expect([...tables.keys()]).toStrictEqual(
      expect.arrayContaining(['Endpoints', 'Database operations', 'Outbox relays']),
    )

    act(() => {
      vi.setSystemTime(NOW + 5000)
      h.report = poll(5)
    })
    view.rerender(<MonitoringPage />)

    expect(h.plots).toBe(plots)
    expect(h.tables.get('Endpoints')).toBe(tables.get('Endpoints'))
    expect(h.tables.get('Database operations')).toBe(tables.get('Database operations'))
    // 「多久没轮询」跟着时间走,这张表每份报告都要重算。
    expect(h.tables.get('Outbox relays')).toBeGreaterThan(tables.get('Outbox relays')!)
  })

  it('flags a stalled relay although its data no longer moves', () => {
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
})
