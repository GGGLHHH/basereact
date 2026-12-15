// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AdminUserView } from '@/generated/api-types'

import { UserDetailPage } from './user-detail-page'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

const h = vi.hoisted(() => ({
  deleteMutate: vi.fn(),
  navigate: vi.fn(),
  permissions: [] as string[],
  user: null as AdminUserView | null,
}))
vi.mock('@/lib/use-access-policy', () => ({
  useMyPermissions: () => h.permissions,
}))
vi.mock('@/api/users', () => ({
  useDeleteUser: () => ({ isPending: false, mutateAsync: h.deleteMutate }),
  useUser: () => ({ data: h.user }),
}))
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => h.navigate,
  useRouter: () => ({ history: { back: () => {} } }),
}))

function fakeUser(overrides: Partial<AdminUserView> = {}): AdminUserView {
  return {
    avatar_url: null,
    created_at: '2026-01-01T00:00:00Z',
    display_name: 'Ada Lovelace',
    email: 'ada@example.com',
    email_verified: true,
    id: 'u1',
    roles: ['platform_admin'],
    username: 'ada',
    ...overrides,
  }
}

beforeEach(() => {
  h.user = fakeUser()
  h.permissions = ['users:admin', 'platform:roles']
  h.deleteMutate.mockReset().mockResolvedValue(undefined)
  h.navigate.mockReset().mockResolvedValue(undefined)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  if (
    typeof (Element.prototype as { hasPointerCapture?: unknown }).hasPointerCapture !== 'function'
  ) {
    Element.prototype.hasPointerCapture = vi.fn<() => boolean>(() => false)
    Element.prototype.releasePointerCapture = vi.fn<() => void>()
    Element.prototype.setPointerCapture = vi.fn<() => void>()
  }
  Element.prototype.scrollIntoView = vi.fn<() => void>()
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('userDetailPage', () => {
  it('renders the loaded user fields', () => {
    render(<UserDetailPage userId='u1' />)
    expect(screen.getAllByText('ada').length).toBeGreaterThan(0)
    expect(screen.getByText('ada@example.com')).toBeTruthy()
    // 角色现为独立 chips(RoleBadges),显示名走 i18n,不显示机器码。
    expect(screen.getByText('Platform admin')).toBeTruthy()
    expect(screen.queryByText('platform_admin')).toBeNull()
  })

  it('hides edit / delete on a platform-role account when the operator lacks platform:roles', () => {
    h.permissions = ['users:admin', 'tenants:admin']
    render(<UserDetailPage userId='u1' />)
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
    // 返回按钮照常
    expect(screen.getByRole('button', { name: 'Go back' })).toBeTruthy()
  })

  it('keeps edit / delete on a plain account for a platform admin', () => {
    h.permissions = ['users:admin', 'tenants:admin']
    h.user = fakeUser({ roles: [] })
    render(<UserDetailPage userId='u1' />)
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy()
  })

  it('navigates to the edit page from the Edit action', () => {
    render(<UserDetailPage userId='u1' />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(h.navigate).toHaveBeenCalledWith({
      params: { userId: 'u1' },
      to: '/admin/users/$userId/edit',
    })
  })

  it('deletes then returns to the list after confirming', async () => {
    render(<UserDetailPage userId='u1' />)

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))

    const dialog = screen.getByRole('alertdialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(h.deleteMutate).toHaveBeenCalledWith('u1'))
    await waitFor(() => expect(h.navigate).toHaveBeenCalledWith({ to: '/admin/users' }))
  })
})
