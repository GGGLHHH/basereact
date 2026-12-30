// @vitest-environment happy-dom

import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

import type { MemberView, Perm } from '@/generated/api-types'
import { SESSION_CHANNEL } from '@/lib/session-sync'
import { AUTH_SURFACE_HEADER } from '@/lib/surface'
import {
  enterAdmin,
  loadPages,
  openAdmin,
  setUpAdmin,
  settled,
  showAdmin,
  tearDownAdmin,
} from '@/testing/admin-app'

// 换了会话(切组织、别的标签页换了会话)之后人落在哪。守卫、后台壳、页面的列表各等各的请求,谁先回来不一定:
// 哪种先后都落在同一个地方,还登录着,中间也不闪出没权限看的页面。

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() }, Toaster: () => null }))
vi.mock('recharts', () => ({}))

type Org = 'org-a' | 'org-b'
type Answer = [status: number, body: unknown]
/** 换会话之后各等各的那几个请求。 */
type Step = 'account' | 'list' | 'permissions'

const PATHS: Record<string, Step> = {
  'admin/auth/me': 'account',
  'admin/auth/members': 'list',
  'frontend/permissions/me': 'permissions',
}

const ACCOUNT: Answer = [200, { id: 'me', roles: [], username: 'uma' }]
const FORBIDDEN: Answer = [403, { code: 'forbidden', error: 'no access' }]
const NO_ORGANIZATION: Answer = [403, { code: 'tenant_required', error: 'no organization' }]
const EVERYTHING: Perm[] = ['admin:login', 'members:admin', 'members:read']

function permissions(org: Org, granted: Perm[]): Answer {
  const tenant = { id: org, name: org, slug: org }
  return [200, { permissions: granted, roles: [], tenant, tenant_roles: [] }]
}

function list(name: string): Answer {
  const username = name.toLowerCase()
  const row: MemberView = {
    avatar_url: null,
    display_name: name,
    email: null,
    holds_platform_role: false,
    id: username,
    roles: ['user'],
    status: 'active',
    username,
  }
  const page_info = { mode: 'offset', page: 1, size: 20, total: 1, total_pages: 1 }
  return [200, { items: [row], page_info }]
}

/** 到了 org-b 之后各请求的回答,和该落在的地方。 */
const LANDINGS: [name: string, path: string, answers: Record<Step, Answer>][] = [
  [
    'no access to the back office',
    '/403',
    { account: FORBIDDEN, list: FORBIDDEN, permissions: permissions('org-b', []) },
  ],
  [
    'no access to this page',
    '/admin/403',
    { account: ACCOUNT, list: FORBIDDEN, permissions: permissions('org-b', ['admin:login']) },
  ],
  [
    'no organization at all',
    '/admin/no-tenant',
    { account: NO_ORGANIZATION, list: NO_ORGANIZATION, permissions: NO_ORGANIZATION },
  ],
  [
    'access to this page, too',
    '/admin/members',
    { account: ACCOUNT, list: list('Bob'), permissions: permissions('org-b', EVERYTHING) },
  ],
]

const ORDERS: Step[][] = [
  ['account', 'permissions', 'list'],
  ['account', 'list', 'permissions'],
  ['permissions', 'account', 'list'],
  ['permissions', 'list', 'account'],
  ['list', 'account', 'permissions'],
  ['list', 'permissions', 'account'],
]

function gate() {
  let open: () => void = () => {}
  const opened = new Promise<void>(resolve => {
    open = resolve
  })
  return { open, opened }
}

const server = {
  answers: {} as Record<Step, Answer>,
  asked: [] as Step[],
  /** 换会话之后的请求等它开了才回。 */
  gates: {} as Partial<Record<Step, ReturnType<typeof gate>>>,
  org: 'org-a' as Org,
  /** 没用后台会话发的请求。公开站那边没有登录,一律 401。 */
  strays: [] as string[],
}

async function backend(request: Request): Promise<Response> {
  const path = new URL(request.url).pathname.replace('/api/v1/', '')
  if (path === 'admin/auth/login') {
    return Response.json({})
  }
  if (request.headers.get(AUTH_SURFACE_HEADER) !== 'admin') {
    server.strays.push(path)
    return Response.json({ code: 'unauthorized', error: 'not signed in' }, { status: 401 })
  }
  if (path === 'frontend/auth/switch-tenant') {
    server.org = ((await request.json()) as { tenant_id: Org }).tenant_id
  }
  if (path === 'frontend/auth/tenants') {
    const orgs = ['org-a', 'org-b']
    return Response.json(
      orgs.map(id => ({ current: id === server.org, id, name: id, roles: [], slug: id })),
    )
  }
  const step = PATHS[path]
  if (step === undefined) {
    return Response.json({})
  }
  server.asked.push(step)
  await server.gates[step]?.opened
  const [status, body] = server.answers[step]
  return Response.json(body, { status })
}

async function breathe() {
  await act(async () => {
    await new Promise(resolve => {
      setTimeout(resolve, 10)
    })
  })
}

const table = () => document.querySelector('[data-slot="data-table"]')

/** 从现在起表格出现过没有。 */
function watchForTable() {
  let isSeen = false
  const observer = new MutationObserver(() => {
    isSeen ||= table() !== null
  })
  observer.observe(document.body, { childList: true, subtree: true })
  return () => {
    observer.disconnect()
    return isSeen
  }
}

async function switchHere(org: Org) {
  fireEvent.click(document.querySelector<HTMLElement>('[data-tenant-switcher]')!)
  fireEvent.click(await screen.findByRole('menuitemradio', { name: org }))
}

async function switchInAnotherTab(org: Org) {
  server.org = org
  const channel = new BroadcastChannel(SESSION_CHANNEL)
  const reason = 'tenant-switched'
  channel.postMessage({ reason, senderId: 'other', surface: 'admin', type: 'session-changed' })
  channel.close()
}

const CHANGES: [where: string, change: (org: Org) => Promise<void>, orders: Step[][]][] = [
  ['this tab', switchHere, ORDERS],
  // 从收到消息起走的是同一条路:账号先回来、权限先回来各一种。
  ['another tab', switchInAnotherTab, ORDERS.filter(order => order.at(-1) === 'list')],
]

beforeAll(
  () => loadPages(['/admin/home', '/admin/members', ...LANDINGS.map(([, path]) => path)]),
  60_000,
)

beforeEach(async () => {
  Object.assign(server, { asked: [], gates: {}, org: 'org-a', strays: [] })
  server.answers = {
    account: ACCOUNT,
    list: list('Ada'),
    permissions: permissions('org-a', EVERYTHING),
  }
  await setUpAdmin(backend)
})

afterEach(tearDownAdmin)

describe('switching to an organization with access to the page', () => {
  it('shows the page as soon as that is known, before its list is in', async () => {
    const { queryClient } = await openAdmin('/admin/members')
    const next = { account: gate(), list: gate(), permissions: gate() }
    Object.assign(server.answers, {
      list: list('Bob'),
      permissions: permissions('org-b', EVERYTHING),
    })
    Object.assign(server, { asked: [], gates: next })
    await switchHere('org-b')
    await waitFor(() => expect(server.asked).toHaveLength(3))
    await waitFor(() => expect(table()).toBeNull())

    next.account.open()
    next.permissions.open()
    await waitFor(() => expect(table()).not.toBeNull())
    expect(screen.queryByText('Ada')).toBeNull()

    next.list.open()
    expect(await screen.findByText('Bob')).toBeTruthy()
    await settled(queryClient)
  })
})

describe.each(CHANGES)('switching the organization in %s', (_where, change, orders) => {
  describe.each(LANDINGS)('to one with %s', (_landing, path, answers) => {
    it.each(orders)('lands on the right page: %s, %s, %s', async (...order) => {
      const { queryClient, router } = await openAdmin('/admin/members')
      expect(screen.getByText('Ada')).toBeTruthy()

      // 要去的那一页的代码最后才下完:地址已经变了、后台壳还在屏幕上的这段时间最长。
      const code = gate()
      for (const id of ['/403', '/admin/no-tenant', '/admin/_shell/403'] as const) {
        const component = router.routesById[id].options.component!
        // 路由每次都等它。加载好了就没有了(见 loadPages),用完照样去掉。
        component.preload = () => code.opened
        onTestFinished(() => {
          Reflect.deleteProperty(component, 'preload')
        })
      }

      server.answers = answers
      server.gates = { account: gate(), list: gate(), permissions: gate() }
      server.asked = []
      await change('org-b')
      await waitFor(() => expect(server.asked).toHaveLength(3))
      await breathe()
      expect(table()).toBeNull()

      const wasTableSeen = watchForTable()
      for (const step of order) {
        server.gates[step]?.open()
        // oxlint-disable-next-line no-await-in-loop -- 一个回来、页面跟上了,再回下一个
        await breathe()
      }
      code.open()
      await settled(queryClient)
      await waitFor(() => expect(router.state.status).toBe('idle'))
      await breathe()

      const isAllowed = path === '/admin/members'
      expect({
        path: router.state.location.pathname,
        strays: server.strays,
        toasts: vi.mocked(toast.error).mock.calls,
        wasTableSeen: wasTableSeen(),
      }).toStrictEqual({ path, strays: [], toasts: [], wasTableSeen: isAllowed })
      // 还是那三个请求:没因为页面重新挂载再问一遍。
      expect(server.asked).toHaveLength(3)
      expect(screen.queryByText('Ada')).toBeNull()
      expect(screen.queryByText('Bob') !== null).toBe(isAllowed)
    })
  })
})

describe('the full-page 403', () => {
  it.each([
    ['', () => switchHere('org-a')],
    [
      ', also after another tab went back there',
      async () => {
        await switchInAnotherTab('org-a')
        await waitFor(() =>
          expect(document.querySelector('[data-tenant-switcher]')?.textContent).toContain('org-a'),
        )
        await switchHere('org-a')
      },
    ],
  ])('has a switcher that leads back into the back office%s', async (_name, leave) => {
    const { router } = await openAdmin('/admin/members')
    Object.assign(server.answers, {
      account: FORBIDDEN,
      list: FORBIDDEN,
      permissions: permissions('org-b', []),
    })
    await switchHere('org-b')
    expect(await screen.findByText('Access denied')).toBeTruthy()
    expect(router.state.location.pathname).toBe('/403')

    Object.assign(server.answers, {
      account: ACCOUNT,
      permissions: permissions('org-a', EVERYTHING),
    })
    await leave()
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/home'))
    expect(await screen.findByRole('navigation', { name: 'Breadcrumb' })).toBeTruthy()
    expect(server.strays).toStrictEqual([])
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('offers the switcher when the back office is opened in an organization without access', async () => {
    Object.assign(server.answers, {
      account: FORBIDDEN,
      permissions: permissions('org-b', []),
    })
    server.org = 'org-b'
    const admin = await enterAdmin('/admin/home')
    showAdmin(admin)
    expect(await screen.findByText('Access denied')).toBeTruthy()
    expect(admin.router.state.location.pathname).toBe('/403')
    await waitFor(() =>
      expect(document.querySelector('[data-tenant-switcher]')?.textContent).toContain('org-b'),
    )
  })
})
