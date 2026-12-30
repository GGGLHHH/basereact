// @vitest-environment happy-dom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useAdminMenu } from '@/lib/use-admin-menu'

import { AdminShell } from './-shell-layout'

// 壳里只有两块会跟着重渲染:侧栏、面包屑。各渲染了几次,从它们身上数。
const sidebar = vi.fn<() => null>(() => null)
vi.mock('@/components/app-sidebar', () => ({ AppSidebar: () => sidebar() }))
vi.mock('@/lib/use-admin-menu', () => ({ useAdminMenu: vi.fn(() => []) }))
vi.mock('@/generated/client', () => ({
  getMyPermissions: vi.fn(async () => ({ permissions: [], roles: [], tenant_roles: [] })),
}))

const me = { email: null, email_verified: true, id: 'me', roles: [], username: 'root' }

async function openMembers() {
  const rootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()()
  const adminRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: 'admin',
    staticData: { titleKey: 'titles.admin' },
  })
  const shellRoute = createRoute({
    // 守卫每次导航都重跑,给出同一个账号。
    beforeLoad: async () => ({ me }),
    component: AdminShell,
    getParentRoute: () => adminRoute,
    id: '_shell',
  })
  const pages = (['members', 'users'] as const).map(path =>
    createRoute({
      component: () => <p>{path} page</p>,
      getParentRoute: () => shellRoute,
      path,
      staticData: { titleKey: path === 'users' ? 'titles.adminUsers' : 'titles.adminMembers' },
      validateSearch: ({ page }: { page?: number }) => ({ page: page ?? 1 }),
      loaderDeps: ({ search }) => search,
      loader: () => {},
    }),
  )
  const router = createRouter({
    context: { queryClient: new QueryClient() },
    history: createMemoryHistory({ initialEntries: ['/admin/members'] }),
    routeTree: rootRoute.addChildren([adminRoute.addChildren([shellRoute.addChildren(pages)])]),
  })
  render(
    <QueryClientProvider client={router.options.context.queryClient}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  )
  expect(await screen.findByText('members page')).toBeTruthy()
  sidebar.mockClear()
  vi.mocked(useAdminMenu).mockClear()
  return router
}

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('the admin shell', () => {
  it('does not render again when a list turns its page', async () => {
    const router = await openMembers()
    await act(() => router.navigate({ search: { page: 2 }, to: '/admin/members' }))
    expect(router.state.location.href).toBe('/admin/members?page=2')
    expect(sidebar).not.toHaveBeenCalled()
    expect(useAdminMenu).not.toHaveBeenCalled()
  })

  it('names the page one goes to in the breadcrumb', async () => {
    const router = await openMembers()
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(crumbs.textContent).toBe('AdminMembers')
    await act(() => router.navigate({ to: '/admin/users' }))
    expect(await screen.findByText('users page')).toBeTruthy()
    expect(crumbs.textContent).toBe('AdminAccounts')
    expect(sidebar).not.toHaveBeenCalled()
  })
})
