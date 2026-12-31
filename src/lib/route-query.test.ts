import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiErrorClass, AUTH_PROBE_HEADER } from './api-client'
import { probeHeaders, queryForRoute, startForRoute } from './route-query'

const LIST = ['rows', 'list', { page: 1 }]
const STALE_AFTER = 5 * 60_000

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: STALE_AFTER } },
  })
  const sent: { isProbe: boolean; answer: (rows: unknown) => void; fail: (e: Error) => void }[] = []
  const options = {
    queryFn: ({ meta }: { meta?: { isProbe?: boolean } | undefined }) =>
      new Promise<unknown>((resolve, reject) => {
        const { headers } = probeHeaders(meta)
        sent.push({
          answer: resolve,
          fail: reject,
          isProbe: headers !== undefined && AUTH_PROBE_HEADER in headers,
        })
      }),
    queryKey: LIST,
  }
  return {
    /** 悬停在链接上。 */
    hover: () => startForRoute(queryClient, options, { preload: true }),
    /** 点进来(或者直接打开)。 */
    enter: () => startForRoute(queryClient, options, { preload: false }),
    options,
    probes: () => sent.map(({ isProbe }) => isProbe),
    queryClient,
    sent,
    shown: () => queryClient.getQueryData(LIST),
  }
}

async function wait(ms = 0) {
  await vi.advanceTimersByTimeAsync(ms)
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('entering a page', () => {
  it('sends the request without the probe header, once while the data is fresh', async () => {
    const { enter, probes, sent } = setup()
    enter()
    sent[0]?.answer('rows')
    await wait()
    enter()
    await wait(STALE_AFTER - 1)
    enter()
    expect(probes()).toStrictEqual([false])

    await wait(1)
    enter()
    expect(probes()).toStrictEqual([false, false])
  })

  it('leaves a failure to the page, which asks again and shows it', async () => {
    const { enter, probes, sent } = setup()
    enter()
    sent[0]?.fail(new ApiErrorClass('down', { status: 500 }))
    // 没有冒成未处理的 rejection,也不自己重发。
    await wait(60_000)
    expect(probes()).toStrictEqual([false])
  })
})

describe('running the loader while its page is open', () => {
  it('leaves the data to the page that shows it', async () => {
    const { enter, hover, options, probes, queryClient, sent } = setup()
    const onScreen = new QueryObserver(queryClient, options)
    const close = onScreen.subscribe(() => {})
    sent[0]?.fail(new ApiErrorClass('no profile yet', { status: 404 }))
    await wait()

    // 「没有」也是结果,页面照着它画了表单。再取一次就回到「加载中」,表单会卸掉。
    enter()
    hover()
    expect(onScreen.getCurrentResult()).toMatchObject({ fetchStatus: 'idle', status: 'error' })
    expect(probes()).toStrictEqual([false])

    close()
    enter()
    expect(probes()).toStrictEqual([false, false])
  })
})

describe('hovering a link', () => {
  it('marks the request as a probe, and the page that opens then uses its answer', async () => {
    const { enter, hover, probes, sent, shown } = setup()
    hover()
    enter()
    expect(probes()).toStrictEqual([true])
    sent[0]?.answer('rows')
    await wait()
    enter()
    expect(shown()).toBe('rows')
    expect(probes()).toStrictEqual([true])
  })

  it('does not pass off what it got a while ago as current', async () => {
    const { enter, hover, probes, sent, shown } = setup()
    hover()
    sent[0]?.answer('old rows')
    await wait(10_000)
    // 以前点进来总是现取的:先显示悬停时取的,同时再取一次。
    enter()
    expect(shown()).toBe('old rows')
    expect(probes()).toStrictEqual([true, false])
    sent[1]?.answer('new rows')
    await wait()
    expect(shown()).toBe('new rows')
  })

  it('does not make data that a page has shown go stale any sooner', async () => {
    const { enter, hover, probes, sent } = setup()
    enter()
    sent[0]?.answer('rows')
    await wait(60_000)
    hover()
    enter()
    expect(probes()).toStrictEqual([false])
  })

  // 探针 401 / 没有组织都不跳转。点进来接上的要是这一次,就没有人带他去登录页了。
  it.each([
    ['the session has ended', new ApiErrorClass('unauthorized', { status: 401 })],
    ['there is no organization', new ApiErrorClass('no', { code: 'tenant_required', status: 403 })],
  ])('asks again as the page when it was entered meanwhile and %s', async (_name, error) => {
    const { enter, hover, probes, sent } = setup()
    hover()
    enter()
    sent[0]?.fail(error)
    await wait()
    expect(probes()).toStrictEqual([true, false])
  })

  it('stays quiet when nobody follows the link', async () => {
    const { hover, probes, sent } = setup()
    hover()
    sent[0]?.fail(new ApiErrorClass('unauthorized', { status: 401 }))
    await wait(60_000)
    expect(probes()).toStrictEqual([true])
  })

  it('does not send a request that failed for another reason twice', async () => {
    const { enter, hover, probes, sent } = setup()
    hover()
    enter()
    sent[0]?.fail(new ApiErrorClass('down', { status: 500 }))
    await wait()
    expect(probes()).toStrictEqual([true])
  })
})

describe('waiting for the data', () => {
  it('gives the page what the hover fetched, or the error', async () => {
    const { hover, options, queryClient, sent } = setup()
    hover()
    const waiting = queryForRoute(queryClient, options, { preload: false })
    sent[0]?.fail(new ApiErrorClass('unauthorized', { status: 401 }))
    await wait()
    sent[1]?.answer('rows')
    await expect(waiting).resolves.toBe('rows')
    await expect(
      queryForRoute(queryClient, { ...options, staleTime: 'static' }, { preload: false }),
    ).resolves.toBe('rows')
    expect(sent).toHaveLength(2)
  })
})
