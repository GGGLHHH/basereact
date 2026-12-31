// @vitest-environment happy-dom

import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { queryKeys } from '@/lib/query-keys'
import type { AuthSurface } from '@/lib/surface'
import { PUBLIC_SITE } from '@/site'

import {
  broadcastSessionChanged,
  refreshSession,
  SESSION_CHANNEL,
  useIsSessionChanging,
  useSessionSync,
} from './session-sync'

interface FakeRouter {
  invalidate: () => Promise<void>
  navigate: (options: { to: string }) => Promise<void>
  options: { context: { queryClient: QueryClient } }
  state: { location: { pathname: string } }
}

const h = vi.hoisted(() => ({
  router: null as null | FakeRouter,
}))

vi.mock('@tanstack/react-router', async importOriginal => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useRouter: () => h.router,
}))

// 照常用,只是记下 useIsSessionChanging 交给它的订阅函数。
vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>()
  return { ...react, useSyncExternalStore: vi.fn(react.useSyncExternalStore) }
})

const opened: BroadcastChannel[] = []
function otherTab(): BroadcastChannel {
  const channel = new BroadcastChannel(SESSION_CHANNEL)
  opened.push(channel)
  return channel
}

afterEach(() => {
  for (const channel of opened.splice(0)) {
    channel.close()
  }
  h.router = null
})

function setup(pathname = '/admin/widgets') {
  const queryClient = new QueryClient()
  queryClient.setQueryData(queryKeys.widgets.list(), { items: ['tenant-a-row'] })
  queryClient.setQueryData(queryKeys.admin.auth.me(), { id: 'u1' })
  const invalidate = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
  const navigate = vi.fn<(options: { to: string }) => Promise<void>>().mockResolvedValue(undefined)
  h.router = {
    invalidate,
    navigate,
    options: { context: { queryClient } },
    state: { location: { pathname } },
  }
  const hook = renderHook(() => useSessionSync())
  return { hook, invalidate, navigate, queryClient }
}

function fromOtherTab(reason: string, surface: AuthSurface = 'admin') {
  otherTab().postMessage({ reason, senderId: 'other-tab', surface, type: 'session-changed' })
}

describe('session sync across tabs', () => {
  it('other_tab_reloads_on_tenant_switched: resets every query and re-enters the route', async () => {
    const { hook, invalidate, navigate, queryClient } = setup()

    fromOtherTab('tenant-switched')

    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1))
    // 就地重置(不是删除):已挂载的 useQuery 留在同一个查询上,能看到重置并重取。
    expect(queryClient.getQueryCache().getAll()).toHaveLength(2)
    expect(queryClient.getQueryData(queryKeys.widgets.list())).toBeUndefined()
    expect(queryClient.getQueryData(queryKeys.admin.auth.me())).toBeUndefined()
    expect(navigate).not.toHaveBeenCalled()
    hook.unmount()
  })

  it('re-enters the route without waiting for the lists on screen', async () => {
    const { hook, invalidate, queryClient } = setup()
    const queryKey = queryKeys.members.list()
    queryClient.setQueryData(queryKey, { items: ['tenant-a-row'] })
    const queryFn = vi.fn<() => Promise<never>>(() => new Promise(() => {}))
    const stop = new QueryObserver(queryClient, {
      queryFn,
      queryKey,
      staleTime: Infinity,
    }).subscribe(() => {})
    // 守卫重跑的那一刻,旧会话的数据必须已经清掉:它按缓存判断是谁、能不能进。
    const cachedForGuard: unknown[] = []
    invalidate.mockImplementation(async () => {
      cachedForGuard.push(queryClient.getQueryData(queryKeys.admin.auth.me()))
    })

    fromOtherTab('tenant-switched')

    // 列表很慢(这里一直不回):没有权限的页面照样马上转走。
    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1))
    expect(queryFn).toHaveBeenCalledTimes(1)
    expect(cachedForGuard).toStrictEqual([undefined])
    expect(queryClient.getQueryData(queryKey)).toBeUndefined()
    stop()
    hook.unmount()
  })

  it('a login in another tab (maybe another account) refreshes like a switch', async () => {
    const { hook, invalidate, navigate, queryClient } = setup()

    fromOtherTab('login')

    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(1))
    expect(queryClient.getQueryData(queryKeys.widgets.list())).toBeUndefined()
    expect(navigate).not.toHaveBeenCalled()
    hook.unmount()
  })

  it('a logout in another tab sends an admin page to the admin login and leaves only anonymous markers', async () => {
    const { hook, invalidate, navigate, queryClient } = setup('/admin/widgets')

    fromOtherTab('logout')

    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: '/admin/login' }))
    await waitFor(() => expect(queryClient.getQueryData(queryKeys.widgets.list())).toBeUndefined())
    expect(queryClient.getQueryData(queryKeys.admin.auth.me())).toBeNull()
    expect(queryClient.getQueryData(queryKeys.auth.me())).toBeNull()
    expect(invalidate).not.toHaveBeenCalled()
    hook.unmount()
  })

  it('a logout in another tab sends a frontend page to the frontend login', async () => {
    const { hook, navigate } = setup('/frontend/about')

    fromOtherTab('logout', 'frontend')

    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: PUBLIC_SITE.login }))
    hook.unmount()
  })

  it('a logout in another tab sends any page outside /admin to the public login', async () => {
    const { hook, navigate } = setup('/')

    fromOtherTab('logout', 'frontend')

    await waitFor(() => expect(navigate).toHaveBeenCalledWith({ to: PUBLIC_SITE.login }))
    hook.unmount()
  })

  it('does not navigate when already on the login page', async () => {
    const { hook, navigate, queryClient } = setup('/admin/login')

    fromOtherTab('logout')

    await waitFor(() => expect(queryClient.getQueryData(queryKeys.admin.auth.me())).toBeNull())
    await waitFor(() => expect(queryClient.getQueryData(queryKeys.widgets.list())).toBeUndefined())
    expect(navigate).not.toHaveBeenCalled()
    hook.unmount()
  })

  it('ignores unrelated messages on the channel', async () => {
    const { hook, invalidate, navigate, queryClient } = setup()

    otherTab().postMessage({ type: 'something-else' })
    otherTab().postMessage('garbage')
    // 老格式 / 未知 reason 都不认。
    otherTab().postMessage({
      reason: 'exploded',
      senderId: 'other-tab',
      surface: 'admin',
      type: 'session-changed',
    })
    // 不说是哪一边会话的(老格式)也不认:分不清是不是本页的会话。
    otherTab().postMessage({ reason: 'logout', senderId: 'other-tab', type: 'session-changed' })
    otherTab().postMessage({
      reason: 'logout',
      senderId: 'other-tab',
      surface: 'root',
      type: 'session-changed',
    })
    otherTab().postMessage({ senderId: 'other-tab', tenantId: 't2', type: 'tenant-changed' })
    await new Promise(resolve => {
      setTimeout(resolve, 20)
    })
    expect(invalidate).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
    expect(queryClient.getQueryData(queryKeys.widgets.list())).toStrictEqual({
      items: ['tenant-a-row'],
    })
    hook.unmount()
  })

  it('ignores its own broadcast so the tab that changed the session does not refresh twice', async () => {
    const { hook, invalidate, navigate, queryClient } = setup()
    // 栅栏:另一个监听者收到这些消息时,本页的监听者也一定已经处理过了。
    const fence: unknown[] = []
    otherTab().onmessage = (event: MessageEvent) => fence.push(event.data)

    // 本页自己的广播:刷新 / 跳转已由发起的 mutation 和调用方做过,监听者必须忽略。
    broadcastSessionChanged('tenant-switched', 'admin')
    broadcastSessionChanged('login', 'admin')
    broadcastSessionChanged('logout', 'admin')

    await waitFor(() => expect(fence).toHaveLength(3))
    await new Promise(resolve => {
      setTimeout(resolve, 20)
    })
    expect(invalidate).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
    expect(queryClient.getQueryData(queryKeys.widgets.list())).toStrictEqual({
      items: ['tenant-a-row'],
    })
    hook.unmount()
  })

  it('stops listening after unmount', async () => {
    const { hook, invalidate } = setup()
    hook.unmount()

    fromOtherTab('tenant-switched')
    await new Promise(resolve => {
      setTimeout(resolve, 20)
    })
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('an admin tab ignores changes to the frontend session (they are separate sessions)', async () => {
    const { hook, invalidate, navigate, queryClient } = setup('/admin/widgets')

    fromOtherTab('logout', 'frontend')
    fromOtherTab('login', 'frontend')
    fromOtherTab('tenant-switched', 'frontend')
    await new Promise(resolve => {
      setTimeout(resolve, 20)
    })

    expect(invalidate).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
    expect(queryClient.getQueryData(queryKeys.admin.auth.me())).toStrictEqual({ id: 'u1' })
    hook.unmount()
  })

  it('a frontend tab ignores changes to the admin session', async () => {
    const { hook, invalidate, navigate } = setup('/')

    fromOtherTab('logout', 'admin')
    fromOtherTab('login', 'admin')
    await new Promise(resolve => {
      setTimeout(resolve, 20)
    })

    expect(invalidate).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
    hook.unmount()
  })

  it('broadcastSessionChanged reaches the other tabs with the reason, the surface and a sender id', async () => {
    const received: unknown[] = []
    otherTab().onmessage = (event: MessageEvent) => received.push(event.data)

    broadcastSessionChanged('logout', 'frontend')

    await waitFor(() => expect(received).toHaveLength(1))
    expect(received[0]).toMatchObject({
      reason: 'logout',
      surface: 'frontend',
      type: 'session-changed',
    })
    expect(typeof (received[0] as { senderId?: unknown }).senderId).toBe('string')
  })
})

// 换了会话,后台壳先把页面卸掉,守卫按新会话判完再挂回来(见 routes/admin/-shell-layout.tsx)。
describe('while the session is being refreshed', () => {
  const KEY = queryKeys.members.list()

  /** 守卫要等 `finish` 才判完;给了错误就是没判成。 */
  function slowGuard() {
    let finish: (error?: Error) => void = () => {}
    const judged = new Promise<void>((resolve, reject) => {
      finish = error => {
        if (error === undefined) {
          resolve()
        } else {
          reject(error)
        }
      }
    })
    return { finish, invalidate: () => judged }
  }

  /** 屏幕上开着一份列表,换会话之后重取的请求挂着,要手动给回答。 */
  function openList(queryClient: QueryClient) {
    const requests: { answer: (page: object) => void; signal: AbortSignal }[] = []
    queryClient.setQueryData(KEY, { items: ['tenant-a-row'] })
    const close = new QueryObserver(queryClient, {
      queryFn: ({ signal }) =>
        new Promise<object>(resolve => {
          requests.push({ answer: resolve, signal })
        }),
      queryKey: KEY,
      staleTime: Infinity,
    }).subscribe(() => {})
    return { close, requests }
  }

  const inUse = (queryClient: QueryClient, queryKey: readonly unknown[]) =>
    queryClient.getQueryCache().find({ queryKey })?.getObserversCount()

  const outcomes: [name: string, failure: Error | undefined][] = [
    ['has judged', undefined],
    ['has failed', new Error('no answer')],
  ]

  it.each(outcomes)(
    'the request of the page is kept until the guard %s, and let go of then',
    async (_name, failure) => {
      const queryClient = new QueryClient()
      const list = openList(queryClient)
      const guard = slowGuard()
      const refreshed = refreshSession(queryClient, guard).catch((error: unknown) => error)
      expect(list.requests).toHaveLength(1)

      // 页面卸掉了,没有人在等这个请求;停掉的话,挂回来又得从头取。
      list.close()
      expect(list.requests[0]?.signal.aborted).toBe(false)
      list.requests[0]?.answer({ items: ['tenant-b-row'] })
      guard.finish(failure)

      await expect(refreshed).resolves.toBe(failure)
      expect(queryClient.getQueryData(KEY)).toStrictEqual({ items: ['tenant-b-row'] })
      // 不放手的话,每切换一次就多占一份:以后没人要的请求停不掉,缓存也清不走。
      expect(inUse(queryClient, KEY)).toBe(0)
    },
  )

  it('nothing is kept that nobody was looking at', async () => {
    const queryClient = new QueryClient()
    queryClient.setQueryData(KEY, { items: ['tenant-a-row'] })
    const guard = slowGuard()
    const refreshed = refreshSession(queryClient, guard)
    expect(inUse(queryClient, KEY)).toBe(0)
    guard.finish()
    await refreshed
  })

  it.each(outcomes)('the page stays down only until the guard %s', async (_name, failure) => {
    const { result } = renderHook(() => useIsSessionChanging())
    expect(result.current).toBe(false)
    const guard = slowGuard()
    const refreshed = refreshSession(new QueryClient(), guard).catch((error: unknown) => error)
    await waitFor(() => expect(result.current).toBe(true))

    guard.finish(failure)
    await refreshed
    // 一直是 true 的话,后台壳再也不挂页面,只剩一个空壳。
    await waitFor(() => expect(result.current).toBe(false))
  })

  it('the page stays down until the last of two changes is judged', async () => {
    const { result } = renderHook(() => useIsSessionChanging())
    const [first, second] = [slowGuard(), slowGuard()]
    const refreshed = [first, second].map(guard => refreshSession(new QueryClient(), guard))
    await waitFor(() => expect(result.current).toBe(true))

    first.finish()
    await refreshed[0]
    await new Promise(resolve => {
      setTimeout(resolve, 5)
    })
    expect(result.current).toBe(true)

    second.finish()
    await refreshed[1]
    await waitFor(() => expect(result.current).toBe(false))
  })

  it('a shell that has gone is not told any more', async () => {
    renderHook(() => useIsSessionChanging())
    const subscribe = vi.mocked(useSyncExternalStore).mock.lastCall?.[0]
    const told = vi.fn<() => void>()
    const unsubscribe = subscribe?.(told)
    const change = async () => {
      const guard = slowGuard()
      guard.finish()
      await refreshSession(new QueryClient(), guard)
      await new Promise(resolve => {
        setTimeout(resolve, 5)
      })
    }
    await change()
    expect(told).toHaveBeenCalledTimes(2)

    unsubscribe?.()
    await change()
    expect(told).toHaveBeenCalledTimes(2)
  })
})
