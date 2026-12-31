// @vitest-environment happy-dom

import type * as CadenzaUi from '@gedatou/cadenza-ui'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as MembersApi from '@/api/members'
import type * as TenantsApi from '@/api/tenants'
import type * as UsersApi from '@/api/users'
import { TenantDetailPage } from '@/business/tenant/tenant-detail-page'
import type { AdminUserView, MemberView, TenantView } from '@/generated/api-types'

import { MembersPage } from './-members-page'
import { TenantsPage } from './tenants/-tenants-page'
import { UsersPage } from './users/-users-page'

// cadenza-ui 从 0.13.2 的下一版起,靠列定义的引用跳过没变的格子(0.13.2 还是每次都整张表重画)。页面开个确认框
// (自己的 state 动一下)就换一套列的话,升级了也跳不过 —— 只要有一个进列定义的回调是当场新建的,就会这样。
const h = vi.hoisted(() => ({
  /** 每张表交给库的列定义,按表的名字分。 */
  columns: new Map<string, Set<unknown>>(),
  /** 一次请求的结果,多次渲染要是同一个(react-query 就是这样)。 */
  members: undefined as unknown,
  navigate: vi.fn(),
  permissions: ['platform:roles', 'platform:superadmins'],
  tenants: undefined as unknown,
  users: undefined as unknown,
}))

const page_info = { mode: 'offset', page: 1, size: 20, total: 1 }

const ada: AdminUserView = {
  avatar_url: null,
  created_at: '2026-01-01T00:00:00Z',
  display_name: 'Ada Lovelace',
  email: 'ada@example.com',
  email_verified: true,
  id: 'u1',
  roles: ['user'],
  username: 'ada',
}
const member: MemberView = {
  avatar_url: null,
  display_name: 'Ada Lovelace',
  email: null,
  holds_platform_role: false,
  id: 'u1',
  roles: ['user'],
  status: 'active',
  username: 'ada',
}
const tenant: TenantView = {
  created_at: '2026-01-01T00:00:00Z',
  id: 't1',
  name: 'Acme',
  slug: 'acme',
  status: 'active',
  updated_at: '2026-01-01T00:00:00Z',
}

vi.mock('@gedatou/cadenza-ui', async importOriginal => {
  const library = await importOriginal<typeof CadenzaUi>()
  return {
    ...library,
    DataTable: (props: CadenzaUi.DataTableProps<{ id: string }>) => {
      const name = props['aria-label'] ?? ''
      const seen = h.columns.get(name) ?? new Set()
      h.columns.set(name, seen.add(props.columns))
      return <library.DataTable {...props} />
    },
  }
})
vi.mock('@tanstack/react-router', () => ({
  getRouteApi: () => ({
    useNavigate: () => h.navigate,
    useSearch: () => ({ order: 'desc', page: 1, size: 20, sort_by: 'created_at' }),
  }),
}))
vi.mock('@/business/role/select/role-infinite-select', () => ({ RoleInfiniteSelect: () => null }))
vi.mock('@/api/users', async importOriginal => ({
  ...(await importOriginal<typeof UsersApi>()),
  useDeleteUser: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useUsers: () => h.users,
}))
vi.mock('@/api/members', async importOriginal => ({
  ...(await importOriginal<typeof MembersApi>()),
  useAddMember: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useMembers: () => h.members,
  useRemoveMember: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useSetMemberRoles: () => ({ isPending: false, mutateAsync: vi.fn() }),
}))
vi.mock('@/api/tenants', async importOriginal => ({
  ...(await importOriginal<typeof TenantsApi>()),
  useCreateTenant: () => ({ isPending: false, mutateAsync: vi.fn() }),
  usePutTenantMember: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useRemoveTenantMember: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useTenant: () => ({ data: tenant }),
  useTenantMembers: () => h.members,
  useTenants: () => h.tenants,
  useUpdateTenant: () => ({ isPending: false, mutateAsync: vi.fn() }),
}))
vi.mock('@/lib/use-current-session', () => ({
  useCurrentTenantId: () => 't0',
  useCurrentUserId: () => 'me',
}))
vi.mock('@/lib/use-access-policy', () => ({
  useMyPermissions: () => h.permissions,
  // 「添加成员」要选人,会带出另一整条查询链:这里不测它。
  usePolicyGranted: (key: string) => key !== 'listUsers',
}))

beforeEach(() => {
  h.columns.clear()
  h.members = { data: { items: [member], page_info }, isPending: false }
  h.tenants = { data: { items: [tenant], page_info }, isPending: false }
  h.users = { data: { items: [ada], page_info }, isPending: false }
  vi.stubGlobal(
    'ResizeObserver',
    class {
      disconnect() {}
      observe() {}
      unobserve() {}
    },
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('list pages keep their column definitions while a confirm dialog opens', () => {
  it.each([
    ['accounts', () => <UsersPage />, 'Delete'],
    ['members', () => <MembersPage />, 'Remove'],
    ['organizations', () => <TenantsPage />, 'Suspend'],
    ['members of an organization', () => <TenantDetailPage tenantId='t1' />, 'Remove'],
  ])('%s', async (_name, page, action) => {
    render(page())
    const renders = () => [...h.columns.values()].map(seen => seen.size)
    expect(renders()).toStrictEqual([1])

    fireEvent.click(screen.getByLabelText(action))
    expect(await screen.findByRole('alertdialog')).toBeTruthy()
    expect(renders()).toStrictEqual([1])
  })
})
