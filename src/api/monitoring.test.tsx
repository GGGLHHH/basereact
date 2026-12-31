// @vitest-environment happy-dom

import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getMonitoring, getMonitoringHistory, listMonitoringLogs } from '@/generated/client'
import { openTab, wait } from '@/testing/admin-lists'

import { useMonitoring, useMonitoringHistory, useMonitoringLogs } from './monitoring'

vi.mock('@/generated/client', () => ({
  getMonitoring: vi.fn(async () => ({ instances: [] })),
  getMonitoringHistory: vi.fn(async () => ({ instances: [] })),
  listMonitoringLogs: vi.fn(async () => ({ items: [] })),
}))

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('the monitoring page', () => {
  const usePage = () => {
    useMonitoring()
    useMonitoringHistory('7d')
  }
  const asked = () => ({
    history: vi.mocked(getMonitoringHistory).mock.calls.length,
    report: vi.mocked(getMonitoring).mock.calls.length,
  })

  it('asks every five seconds for the report and once a minute for the history', async () => {
    openTab().mount(usePage)
    await wait(0)
    await wait(60_000)
    expect(asked()).toStrictEqual({ history: 2, report: 13 })
  })

  it('does not start from old figures when it is opened again', async () => {
    const { mount } = openTab()
    const first = mount(usePage)
    await wait(0)
    first.unmount()
    // 离开几分钟:数字已经旧了,打开就取,不等下一轮(历史那一轮要等一分钟)。
    await wait(4 * 60_000)
    mount(usePage)
    expect(asked()).toStrictEqual({ history: 2, report: 2 })
  })

  it('asks for the history of the range that is picked, and for none while the last hour is', async () => {
    const { mount } = openTab()
    const page = mount(() => useMonitoringHistory(null))
    await wait(60_000)
    expect(getMonitoringHistory).not.toHaveBeenCalled()
    page.unmount()

    mount(() => useMonitoringHistory('7d'))
    await wait(0)
    expect(getMonitoringHistory).toHaveBeenCalledTimes(1)
    expect(vi.mocked(getMonitoringHistory).mock.calls[0]?.[0]).toMatchObject({
      query: { range: '7d' },
    })
  })
})

describe('the logs', () => {
  // 翻到后面、或者看的是已经过完的一段时间:自己刷新的话,正在看的内容会在眼前移位,也不会有新的。
  it.each([
    ['the first page every 15 seconds', { page: 1 }, 5],
    ['a later page once', { page: 2 }, 1],
    ['a range with an end once', { page: 1, to: '2026-01-01T00:00:00Z' }, 1],
    ['a later page of such a range once', { page: 2, to: '2026-01-01T00:00:00Z' }, 1],
  ])('are asked for %s', async (_name, filters, times) => {
    openTab().mount(() => useMonitoringLogs({ size: 50, ...filters }))
    await wait(0)
    await wait(60_000)
    expect(listMonitoringLogs).toHaveBeenCalledTimes(times)
  })
})
