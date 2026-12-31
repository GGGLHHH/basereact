import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router'
import { act, cleanup, render, screen } from '@testing-library/react'
import i18next from 'i18next'
import { expect, vi } from 'vitest'

import { ADMIN_SESSION_ATTRIBUTE } from '@/lib/admin-session'
import { requestJson } from '@/lib/api-client'
import { globalRouter } from '@/lib/global-router'
import { SessionSync } from '@/lib/session-sync'
import { Route as rootRoute } from '@/routes/__root'
import { routeTree } from '@/routeTree.gen'

// 整个后台一起测:真实的路由树 + 守卫 + 后台壳 + 页面 + api-client,只把 fetch 换成测试自己写的假后端。

type Backend = (request: Request) => Promise<Response>

// 根路由的壳是整个 <html>,放不进测试的容器里。
const shellComponent: unknown = Reflect.get(rootRoute.options, 'shellComponent')

// Node 的 Request 不接受相对 URL(浏览器按页面 origin 解析),同 api-client.test。
const OriginalRequest = globalThis.Request
class BaseUrlRequest extends OriginalRequest {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(
      typeof input === 'string' && input.startsWith('/') ? `http://localhost${input}` : input,
      init,
    )
  }
}

/** 每个用例开始前:接上假后端,补齐 happy-dom 没有的。 */
export async function setUpAdmin(backend: Backend): Promise<void> {
  Reflect.deleteProperty(rootRoute.options, 'shellComponent')
  vi.stubGlobal('Request', BaseUrlRequest)
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL) =>
      backend(input instanceof Request ? input : new Request(String(input))),
    ),
  )
  vi.stubGlobal(
    'EventSource',
    class extends EventTarget {
      close() {}
    },
  )
  for (const name of ['ResizeObserver', 'IntersectionObserver']) {
    vi.stubGlobal(
      name,
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
  }
  // api-client 记着「会话没了,已经跳过一次」,登录成功才清掉:每个用例都从登录之后开始。
  await requestJson('admin/auth/login', { method: 'POST' })
  document.documentElement.setAttribute(ADMIN_SESSION_ATTRIBUTE, '')
}

export function tearDownAdmin(): void {
  cleanup()
  Reflect.set(rootRoute.options, 'shellComponent', shellComponent)
  globalRouter.instance = null
  vi.unstubAllGlobals()
  vi.clearAllMocks()
}

function createAdmin(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 5 * 60_000 } },
  })
  const router = createRouter({
    context: { i18n: i18next, queryClient },
    defaultPreload: 'intent',
    defaultPreloadDelay: 0,
    defaultPreloadStaleTime: 0,
    history: createMemoryHistory({ initialEntries: [path] }),
    // 平时在根路由的壳里(见 -root-document.tsx)。
    InnerWrap: ({ children }) => (
      <>
        <SessionSync />
        {children}
      </>
    ),
    routeTree,
  })
  return { queryClient, router }
}

/**
 * 全部用例开始前,先把会去到的页面的代码加载好:第一次要现转译,机器忙的时候要好几秒,
 * 算在第一个用例头上它就超时了。
 */
export async function loadPages(paths: string[]): Promise<void> {
  const { router } = createAdmin('/')
  const routes = new Set(paths.flatMap(path => router.getMatchedRoutes(path)[0]))
  await Promise.all(
    [...routes].map(async route => {
      await router.loadRouteChunk(route)
    }),
  )
}

/** 地址栏里打开一个页面,只走路由(守卫 + loader):页面还没画出来的那一刻。 */
export async function enterAdmin(path: string) {
  const admin = createAdmin(path)
  globalRouter.instance = admin.router
  await admin.router.load()
  return admin
}

export function showAdmin({ queryClient, router }: Awaited<ReturnType<typeof enterAdmin>>): void {
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

/** 打开一个页面,等它画完、该发的请求都回来。 */
export async function openAdmin(path: string) {
  const admin = await enterAdmin(path)
  showAdmin(admin)
  await screen.findByRole('navigation', { name: 'Breadcrumb' })
  await settled(admin.queryClient)
  return admin
}

export async function settled(queryClient: QueryClient): Promise<void> {
  await act(async () => {
    await vi.waitFor(() => {
      expect(queryClient.isFetching()).toBe(0)
    })
  })
}
