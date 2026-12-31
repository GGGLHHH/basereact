// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { PageTimingEnvironment } from './page-timing'
import { SETTLED_MS, trackPageLoad } from './page-timing'

function open(patch: Partial<PageTimingEnvironment> = {}) {
  let paint: (startTime: number) => void = () => {}
  let isHidden = false
  const send = vi.fn<PageTimingEnvironment['send']>()
  const disconnect = vi.fn<() => void>()
  const stop = trackPageLoad('/admin/users/$userId', {
    isHidden: () => isHidden,
    observe: onPaint => {
      paint = onPaint
      return disconnect
    },
    send,
    ...patch,
  })
  return {
    disconnect,
    hide: () => {
      isHidden = true
      document.dispatchEvent(new Event('visibilitychange'))
    },
    paint: (startTime: number) => paint(startTime),
    send,
    stop,
  }
}

describe('trackPageLoad', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('reports the largest paint once the page has settled, and only once', () => {
    const page = open()
    page.paint(400)
    page.paint(1234.6)
    vi.advanceTimersByTime(SETTLED_MS - 1)
    expect(page.send).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    window.dispatchEvent(new Event('pagehide'))
    expect(page.send).toHaveBeenCalledExactlyOnceWith({
      load_ms: 1235,
      page: '/admin/users/$userId',
    })
    expect(page.disconnect).toHaveBeenCalledOnce()
  })

  it.each([
    ['a click', () => window.dispatchEvent(new Event('pointerdown'))],
    ['a key', () => window.dispatchEvent(new Event('keydown'))],
    ['closing the page', () => window.dispatchEvent(new Event('pagehide'))],
  ])('reports at %s without waiting', (_name, act) => {
    const page = open()
    page.paint(800)
    act()
    expect(page.send).toHaveBeenCalledOnce()
    page.stop()
  })

  it('reports when the page goes to the background', () => {
    const page = open()
    page.paint(800)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(page.send).not.toHaveBeenCalled()
    page.hide()
    expect(page.send).toHaveBeenCalledOnce()
  })

  it('stays silent when there is nothing to measure', () => {
    const early = open()
    window.dispatchEvent(new Event('pointerdown'))
    expect(early.send).not.toHaveBeenCalled()

    const background = open({ isHidden: () => true })
    background.paint(5000)
    const unsupported = open({ observe: () => null })
    vi.advanceTimersByTime(SETTLED_MS)
    expect(background.send).not.toHaveBeenCalled()
    expect(unsupported.send).not.toHaveBeenCalled()
  })

  it('stops when it is told to', () => {
    const page = open()
    page.paint(800)
    page.stop()
    vi.advanceTimersByTime(SETTLED_MS)
    window.dispatchEvent(new Event('pagehide'))
    expect(page.send).not.toHaveBeenCalled()
  })
})
