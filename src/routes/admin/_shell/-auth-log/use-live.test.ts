// @vitest-environment happy-dom

import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AuthEvent } from '@/business/auth-log/types'
import type { MyPermissionsResponse } from '@/generated/api-types'
import { getMyPermissions } from '@/generated/client'

import type { MappedStats } from './data'
import { RECONNECT_MAX_MS, RECONNECT_MIN_MS, useAuthEventStream, useLiveStats } from './use-live'

vi.mock('@/generated/client', () => ({
  getMyPermissions: vi.fn(),
  listAuthEvents: vi.fn(),
  statsAuthEvents: vi.fn(),
}))

class FakeEventSource extends EventTarget {
  static opened: FakeEventSource[] = []
  onerror: (() => void) | null = null
  onopen: (() => void) | null = null
  closed = false
  constructor() {
    super()
    FakeEventSource.opened.push(this)
  }

  close() {
    this.closed = true
  }
}

const sources = FakeEventSource.opened
const latest = () => sources.at(-1)!

beforeEach(() => {
  vi.useFakeTimers()
  sources.length = 0
  vi.stubGlobal('EventSource', FakeEventSource)
  vi.mocked(getMyPermissions)
    .mockReset()
    .mockResolvedValue({} as MyPermissionsResponse)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function setup() {
  const onResumed = vi.fn<() => void>()
  const hook = renderHook(() => useAuthEventStream({ onResumed }))
  return { hook, onResumed }
}

describe('useAuthEventStream', () => {
  it('is live only while the stream is open', () => {
    const { hook, onResumed } = setup()
    expect(hook.result.current.connected).toBe(false)

    act(() => latest().onopen?.())
    expect(hook.result.current.connected).toBe(true)
    // 第一次连上,没有漏过东西。
    expect(onResumed).not.toHaveBeenCalled()

    act(() => latest().onerror?.())
    expect(hook.result.current.connected).toBe(false)
  })

  it('probes the session before reconnecting and reports the gap once it is back', async () => {
    const { hook, onResumed } = setup()
    act(() => latest().onopen?.())
    act(() => latest().onerror?.())
    expect(sources[0]!.closed).toBe(true)
    expect(getMyPermissions).not.toHaveBeenCalled()

    await act(() => vi.advanceTimersByTimeAsync(RECONNECT_MIN_MS))
    expect(getMyPermissions).toHaveBeenCalledOnce()
    expect(sources).toHaveLength(2)

    act(() => latest().onopen?.())
    expect(hook.result.current.connected).toBe(true)
    expect(onResumed).toHaveBeenCalledOnce()
  })

  it('backs off instead of hammering the api while the stream keeps failing', async () => {
    setup()
    for (let failure = 0; failure < 12; failure++) {
      act(() => latest().onerror?.())
      // oxlint-disable-next-line no-await-in-loop -- 一次次推进假时钟,必须按顺序
      await act(() => vi.advanceTimersByTimeAsync(RECONNECT_MAX_MS))
    }
    // 每次失败恰好一次探测、一条新连接。
    expect(getMyPermissions).toHaveBeenCalledTimes(12)
    expect(sources).toHaveLength(13)

    // 已经退避到上限:上限之前不会再试。
    act(() => latest().onerror?.())
    await act(() => vi.advanceTimersByTimeAsync(RECONNECT_MAX_MS - 1))
    expect(getMyPermissions).toHaveBeenCalledTimes(12)
  })

  it('does not reopen the stream while the probe fails, or after unmount', async () => {
    vi.mocked(getMyPermissions).mockRejectedValue(new Error('offline'))
    const { hook } = setup()
    act(() => latest().onerror?.())
    await act(() => vi.advanceTimersByTimeAsync(RECONNECT_MIN_MS * 3))
    expect(getMyPermissions).toHaveBeenCalledTimes(2)
    expect(sources).toHaveLength(1)

    hook.unmount()
    await vi.advanceTimersByTimeAsync(RECONNECT_MAX_MS * 4)
    expect(getMyPermissions).toHaveBeenCalledTimes(2)
  })

  it('closes while paused and refetches the gap when resumed', () => {
    const { hook, onResumed } = setup()
    act(() => latest().onopen?.())
    act(() => hook.result.current.togglePaused())
    expect(latest().closed).toBe(true)
    expect(hook.result.current.connected).toBe(false)

    act(() => hook.result.current.togglePaused())
    act(() => latest().onopen?.())
    expect(onResumed).toHaveBeenCalledOnce()
  })
})

describe('useLiveStats', () => {
  const base: MappedStats = {
    kpi: {
      totalEvents: 3,
      successRate: 2 / 3,
      failedCount: 1,
      uniqueIps: 1,
      totalDelta: 0,
      failedDelta: 0,
    },
    activity: [{ t: '2026-12-09T08:00:00Z', success: 2, failure: 1 }],
    reasons: [{ key: 'bad_password', count: 1 }],
    types: [],
    topIps: [{ ip: '10.0.0.1', failures: 1, total: 3 }],
  }
  const baseAt = new Date('2026-12-09T08:30:00Z').getTime()

  function event(overrides: Partial<AuthEvent>): AuthEvent {
    return {
      id: 'e',
      eventType: 'login_failed',
      occurredAt: '2026-12-09T08:40:00Z',
      channel: 'admin',
      outcome: 'failure',
      actor: 'ada',
      userId: null,
      failureReason: 'bad_password',
      ip: '10.0.0.2',
      userAgent: '',
      country: null,
      city: null,
      ...overrides,
    } as AuthEvent
  }

  it('folds in only the events after the snapshot', () => {
    const { result } = renderHook(() =>
      useLiveStats(base, baseAt, [
        event({ id: 'new' }),
        // 快照里已经算过。
        event({ id: 'old', occurredAt: '2026-12-09T08:20:00Z' }),
      ]),
    )
    expect(result.current.kpi).toMatchObject({ totalEvents: 4, failedCount: 2, successRate: 0.5 })
    expect(result.current.activity).toStrictEqual([
      { t: '2026-12-09T08:00:00Z', success: 2, failure: 2 },
    ])
    expect(result.current.reasons).toStrictEqual([{ key: 'bad_password', count: 2 }])
    expect(result.current.topIps).toStrictEqual([
      { ip: '10.0.0.1', failures: 1, total: 3 },
      { ip: '10.0.0.2', failures: 1, total: 1 },
    ])
  })

  it('opens a new hour bucket when the event falls outside the snapshot', () => {
    const { result } = renderHook(() =>
      useLiveStats(base, baseAt, [event({ occurredAt: '2026-12-09T09:05:00Z' })]),
    )
    expect(result.current.activity).toHaveLength(2)
  })
})
