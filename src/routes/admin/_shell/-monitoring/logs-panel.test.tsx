// @vitest-environment happy-dom

import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { listMonitoringLogs } from '@/generated/client'
import { openTab, wait } from '@/testing/admin-lists'

import { LogsPanel } from './logs-panel'

vi.mock('@/generated/client', () => ({ listMonitoringLogs: vi.fn() }))
vi.mock('@tanstack/react-router', () => ({
  getRouteApi: () => ({
    useNavigate: () => vi.fn(),
    useSearch: () => ({
      level: 'all',
      page: 1,
      q: '',
      rid: '',
      service: 'all',
      size: 20,
      span: '1h',
    }),
  }),
}))

function showTab(isShown: boolean) {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: isShown ? 'visible' : 'hidden',
  })
  window.dispatchEvent(new Event('visibilitychange'))
}

/** 一分一分地过(一次跳过去的话,中间的更新会被合成一次)。 */
async function pass(minutes: number) {
  for (let minute = 0; minute < minutes; minute += 1) {
    // oxlint-disable-next-line no-await-in-loop -- 一次次推进假时钟,必须按顺序
    await wait(60_000)
  }
}

/** 每次请求的起点时间(「最近 1 小时」从什么时候算起)。 */
function starts(): (string | undefined)[] {
  return vi.mocked(listMonitoringLogs).mock.calls.map(([{ query }]) => query?.from)
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-09T08:00:30Z') })
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  vi.mocked(listMonitoringLogs).mockResolvedValue({
    items: [],
    page_info: { mode: 'offset', page: 1, size: 20, total: 0, total_pages: 0 },
  })
})

afterEach(() => {
  cleanup()
  showTab(true)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('logs of the last hour', () => {
  it('are asked for every 15 seconds while the tab is shown, with the hour moving on', async () => {
    openTab().show(<LogsPanel />)
    await wait(0)
    await pass(3)
    expect(starts()).toHaveLength(16)
    expect(starts().at(0)).toBe('2026-12-09T07:00:00.000Z')
    expect(starts().at(-1)).toBe('2026-12-09T07:03:00.000Z')
  })

  it('are left alone while the tab is in the background, and caught up on return', async () => {
    openTab().show(<LogsPanel />)
    await wait(0)
    showTab(false)
    await pass(60)
    expect(starts()).toHaveLength(1)

    showTab(true)
    await wait(0)
    expect(starts()).toStrictEqual(['2026-12-09T07:00:00.000Z', '2026-12-09T08:00:00.000Z'])
  })
})
