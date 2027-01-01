// @vitest-environment happy-dom

import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { MemberView, Perm } from '@/generated/api-types'
import { AUTH_PROBE_HEADER } from '@/lib/api-client'
import {
  enterAdmin,
  loadPages,
  openAdmin,
  setUpAdmin,
  settled,
  tearDownAdmin,
} from '@/testing/admin-app'

// 看每个页面什么时候发请求、发几次。

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() }, Toaster: () => null }))
// 图表画什么和这里无关,真的加载它要十几秒(几千个文件)。
vi.mock('recharts', () => {
  const nothing = () => null
  return {
    Area: nothing,
    AreaChart: nothing,
    CartesianGrid: nothing,
    Legend: nothing,
    Pie: nothing,
    PieChart: nothing,
    ResponsiveContainer: nothing,
    Tooltip: nothing,
    XAxis: nothing,
    YAxis: nothing,
  }
})

const PERMISSIONS: Perm[] = [
  'admin:login',
  'audit:read',
  'members:admin',
  'members:read',
  'ops:read',
  'tenants:admin',
  'users:admin',
  'widgets:read',
]

const ada: MemberView = {
  avatar_url: null,
  display_name: 'Ada Lovelace',
  email: null,
  holds_platform_role: false,
  id: 'u1',
  roles: ['user'],
  status: 'active',
  username: 'ada',
}

interface Sent {
  /** 带没带探针头:带了,会话没了只报错、不跳转。 */
  isProbe: boolean
  path: string
}

const server = {
  /** 页面自己的请求(进壳那几个除外)要等它。 */
  gate: undefined as Promise<void> | undefined,
  isSignedIn: true,
  sent: [] as Sent[],
}

/** 从现在起页面自己的请求都挂着,直到调用返回的函数。 */
function hold(): () => void {
  let release: () => void = () => {}
  server.gate = new Promise(resolve => {
    release = resolve
  })
  return () => {
    server.gate = undefined
    release()
  }
}

function page(items: unknown[]) {
  const page_info = { mode: 'offset', page: 1, size: 20, total: items.length, total_pages: 1 }
  return { items, page_info }
}

/** 进壳就要的几个,每个页面都一样。 */
const SHELL: Record<string, unknown> = {
  'admin/auth/me': { id: 'me', roles: ['superadmin'], username: 'root' },
  'frontend/auth/tenants': [],
  'frontend/permissions/me': { permissions: PERMISSIONS, roles: [], tenant_roles: [] },
  'frontend/profiles/me': { user_id: 'me' },
  'public/auth/refresh': {},
}

const PAGES: Record<string, unknown> = {
  'admin/auth/members': page([ada]),
  'admin/auth/users/u1': { ...ada, created_at: '2026-01-01T00:00:00Z', roles: [] },
  'admin/monitoring': {
    assessment: { issues: [], parts: [], status: 'ok', tightest: [], too_few_requests: true },
    generated_at: '2026-01-01T00:00:00Z',
    instances: [],
  },
  'admin/platform/tenants/t1': { id: 't1', name: 'Acme', slug: 'acme', status: 'active' },
}

async function fakeBackend(request: Request): Promise<Response> {
  const { pathname, search } = new URL(request.url)
  const path = pathname.replace('/api/v1/', '')
  if (!(path in SHELL)) {
    const isProbe = request.headers.get(AUTH_PROBE_HEADER) === '1'
    server.sent.push({ isProbe, path: path + decodeURIComponent(search) })
    await server.gate
  }
  if (!server.isSignedIn) {
    return Response.json({ code: 'unauthorized', error: 'not signed in' }, { status: 401 })
  }
  if (path.endsWith('/profile')) {
    // 刚建的账号还没有资料。
    return Response.json({ code: 'not_found', error: 'no profile yet' }, { status: 404 })
  }
  return Response.json(SHELL[path] ?? PAGES[path] ?? page([]))
}

// 菜单等权限到了才有,不一定和页面一起出来。
function menuLink(path: string): Promise<HTMLElement> {
  return waitFor(() => {
    const link = document.querySelector<HTMLElement>(`a[href="${path}"]`)
    if (link === null) {
      throw new Error(`no menu entry for ${path}`)
    }
    return link
  })
}

beforeAll(
  () =>
    loadPages([
      '/admin/auth-log',
      '/admin/home',
      '/admin/login',
      '/admin/members',
      '/admin/monitoring',
      '/admin/profile',
      '/admin/tenants',
      '/admin/tenants/t1',
      '/admin/users',
      '/admin/users/u1/edit',
      '/admin/widgets',
    ]),
  60_000,
)

beforeEach(async () => {
  server.gate = undefined
  server.isSignedIn = true
  await setUpAdmin(fakeBackend)
  server.sent = []
})

afterEach(tearDownAdmin)

describe('opening a page', () => {
  it.each([
    ['/admin/users?q=a&page=2', ['admin/auth/users']],
    ['/admin/members?q=a&page=2', ['admin/auth/members']],
    ['/admin/tenants?page=2', ['admin/platform/tenants']],
    ['/admin/widgets?page=2', ['frontend/widgets']],
    ['/admin/auth-log?page=2', ['admin/auth/auth-events']],
    [
      '/admin/monitoring?range=7d',
      [
        'admin/monitoring',
        'admin/monitoring/dependencies',
        'admin/monitoring/gauges',
        'admin/monitoring/history',
        'admin/monitoring/pages',
        'admin/monitoring/server',
      ],
    ],
    ['/admin/users/u1/edit', ['admin/auth/roles', 'admin/auth/users/u1', 'admin/users/u1/profile']],
    ['/admin/tenants/t1', ['admin/platform/tenants/t1', 'admin/platform/tenants/t1/members']],
  ])('%s: asks for its data before anything is drawn, and only once', async (path, expected) => {
    await enterAdmin(path)
    const early = server.sent.map(({ path: sent }) => sent)
    const asked = early.map(sent => sent.replace(/\?.*/, ''))
    asked.sort()
    expect(asked).toStrictEqual(expected)
    cleanup()
    server.sent = []

    await openAdmin(path)
    const all = server.sent.map(({ path: sent }) => sent)
    // 页面挂上之后接着用同一次请求:参数一样,没有第二次。
    expect(all).toStrictEqual([...new Set(all)])
    expect(all).toStrictEqual(expect.arrayContaining(early))
    expect(server.sent.some(({ isProbe }) => isProbe)).toBe(false)
  })
})

describe('turning a page', () => {
  it('sends one request and keeps the page mounted', async () => {
    const { queryClient, router } = await openAdmin('/admin/members')
    const table = document.querySelector('[data-slot="data-table"]')
    server.sent = []

    await act(() => router.navigate({ search: { page: 2 }, to: '/admin/members' }))
    await settled(queryClient)
    expect(server.sent.map(({ path }) => path)).toStrictEqual([
      'admin/auth/members?page=2&size=20&order=desc&sort_by=created_at',
    ])
    // 重新挂载的话,开着的弹窗、滚动位置都会丢。
    expect(document.querySelector('[data-slot="data-table"]')).toBe(table)
  })
})

describe('hovering a menu entry', () => {
  it('fetches the list as a probe, and a click then uses it', async () => {
    await openAdmin('/admin/home')
    fireEvent.mouseEnter(await menuLink('/admin/members'))
    await waitFor(() => expect(server.sent).toHaveLength(1))
    expect(server.sent).toMatchObject([{ isProbe: true }])

    fireEvent.click(await menuLink('/admin/members'))
    expect(await screen.findByText('Ada Lovelace')).toBeTruthy()
    expect(server.sent).toHaveLength(1)
  })

  it('leaves the page alone when the session has ended; the click goes to the login page', async () => {
    const { queryClient, router } = await openAdmin('/admin/home')
    server.isSignedIn = false
    fireEvent.mouseEnter(await menuLink('/admin/members'))
    await waitFor(() => expect(server.sent).toHaveLength(1))
    await settled(queryClient)
    expect(server.sent).toMatchObject([{ isProbe: true }])
    expect(router.state.location.pathname).toBe('/admin/home')
    expect(toast.error).not.toHaveBeenCalled()

    fireEvent.click(await menuLink('/admin/members'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/login'))
  })

  it('goes to the login page when it was clicked before the hover got its answer', async () => {
    const { router } = await openAdmin('/admin/home')
    const release = hold()
    fireEvent.mouseEnter(await menuLink('/admin/members'))
    await waitFor(() => expect(server.sent).toHaveLength(1))
    fireEvent.click(await menuLink('/admin/members'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/members'))

    server.isSignedIn = false
    release()
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/login'))
  })
})

describe('running the loaders of an open page again', () => {
  // 切语言会这样(页面标题在路由的 head 里算)。页面自己的数据全过期了也一样:重取是页面的事。
  async function rerunLoaders({ queryClient, router }: Awaited<ReturnType<typeof openAdmin>>) {
    void queryClient.invalidateQueries({ refetchType: 'none' })
    server.sent = []
    const release = hold()
    await act(() => router.invalidate())
    // 要是又去取了,这时页面在「加载中」。
    await act(async () => {
      await new Promise(resolve => {
        setTimeout(resolve, 10)
      })
    })
    release()
    await settled(queryClient)
  }

  it.each([
    ['/admin/users/u1/edit', 'Username'],
    // 这个账号还没有资料(404):它再取一次就回到「加载中」,表单会卸掉。
    ['/admin/users/u1/edit', 'Display name'],
    ['/admin/tenants/t1', 'Name'],
    ['/admin/profile', 'Display name'],
  ])('%s: keeps what was typed into "%s"', async (path, label) => {
    const admin = await openAdmin(path)
    const input = await screen.findByLabelText(new RegExp(`^${label}`))
    fireEvent.change(input, { target: { value: 'typed, not saved' } })

    await rerunLoaders(admin)
    expect(screen.getByLabelText(new RegExp(`^${label}`))).toBe(input)
    expect(input).toHaveProperty('value', 'typed, not saved')
    expect(server.sent).toStrictEqual([])
  })

  it.each(['/admin/users', '/admin/members', '/admin/tenants', '/admin/widgets'])(
    '%s: does not load the list again',
    async path => {
      const admin = await openAdmin(path)
      await rerunLoaders(admin)
      expect(server.sent).toStrictEqual([])
    },
  )
})
