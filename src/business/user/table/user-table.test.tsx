// @vitest-environment happy-dom

import type { SortDescriptor } from '@gedatou/cadenza-ui'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AdminUserView } from '@/generated/api-types'

import { UserTable } from './user-table'

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function fakeUser(overrides: Partial<AdminUserView> = {}): AdminUserView {
  return {
    avatar_url: null,
    created_at: '2026-01-01T00:00:00Z',
    display_name: 'Ada Lovelace',
    email: 'ada@example.com',
    email_verified: true,
    id: 'u1',
    roles: ['admin'],
    username: 'ada',
    ...overrides,
  }
}

function noop() {}

interface Handlers {
  onRowClick?: (user: AdminUserView) => void
  onSortChange?: (descriptor: SortDescriptor) => void
  sortDescriptor?: SortDescriptor
  onView?: (user: AdminUserView) => void
  onEdit?: (user: AdminUserView) => void
  onDelete?: (user: AdminUserView) => void
  canManage?: (user: AdminUserView) => boolean
}

function renderTable(handlers: Handlers, data: AdminUserView[] = [fakeUser()]) {
  return render(
    <UserTable
      data={data}
      isError={false}
      isLoading={false}
      onRetry={noop}
      limit={20}
      page={1}
      total={1}
      onLimitChange={noop}
      onPageChange={noop}
      {...handlers}
    />,
  )
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', MockResizeObserver)
})

afterEach(() => {
  vi.unstubAllGlobals()
  cleanup()
})

describe('userTable actions column', () => {
  it('renders view/edit/delete buttons for each row', () => {
    renderTable({ onView: noop, onEdit: noop, onDelete: noop })

    expect(screen.getByLabelText('View')).toBeTruthy()
    expect(screen.getByLabelText('Edit')).toBeTruthy()
    expect(screen.getByLabelText('Delete')).toBeTruthy()
  })

  it('fires the action handler without triggering row navigation (stopPropagation)', () => {
    const onEdit = vi.fn<(user: AdminUserView) => void>()
    const onRowClick = vi.fn<(user: AdminUserView) => void>()
    renderTable({ onEdit, onDelete: noop, onView: noop, onRowClick })

    fireEvent.click(screen.getByLabelText('Edit'))

    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 'u1' }))
    expect(onRowClick).not.toHaveBeenCalled()
  })

  it('navigates to the row target on a plain row click', () => {
    const onRowClick = vi.fn<(user: AdminUserView) => void>()
    renderTable({ onRowClick, onView: noop, onEdit: noop, onDelete: noop })

    fireEvent.click(screen.getByText('ada'))

    expect(onRowClick).toHaveBeenCalledWith(expect.objectContaining({ id: 'u1' }))
  })
})

describe('userTable 按行裁剪操作(持平台角色的账号)', () => {
  it('hides edit / delete (keeps view) on rows the operator cannot manage', () => {
    renderTable(
      { canManage: user => user.id !== 'root', onDelete: noop, onEdit: noop, onView: noop },
      [fakeUser({ id: 'root', roles: ['superadmin'], username: 'root' })],
    )

    expect(screen.getByLabelText('View')).toBeTruthy()
    expect(screen.queryByLabelText('Edit')).toBeNull()
    expect(screen.queryByLabelText('Delete')).toBeNull()
  })

  it('keeps edit / delete on manageable rows', () => {
    renderTable({ canManage: () => true, onDelete: noop, onEdit: noop, onView: noop })

    expect(screen.getByLabelText('Edit')).toBeTruthy()
    expect(screen.getByLabelText('Delete')).toBeTruthy()
  })

  it('shows role display names, not machine codes', () => {
    renderTable({ onView: noop }, [fakeUser({ roles: ['platform_admin'] })])

    expect(screen.getByText('Platform admin')).toBeTruthy()
  })
})

describe('userTable 键盘可达性', () => {
  it('activates the row action, not row navigation, when Enter is pressed on an action button', () => {
    const onDelete = vi.fn()
    const onRowClick = vi.fn()
    renderTable({ onDelete, onRowClick, onView: noop, onEdit: noop })

    const deleteButton = screen.getByLabelText('Delete')
    deleteButton.focus()
    fireEvent.keyDown(deleteButton, { key: 'Enter', bubbles: true })
    fireEvent.click(deleteButton)

    expect(onDelete).toHaveBeenCalledTimes(1)
    expect(onRowClick).not.toHaveBeenCalled()
  })
})

describe('userTable 创建时间 / 更新时间', () => {
  it('shows the account update time, and a dash before it is backfilled', () => {
    renderTable({}, [
      fakeUser({ updated_at: '2026-02-03T04:05:06Z' }),
      fakeUser({ id: 'u2', updated_at: null, username: 'bob' }),
    ])

    expect(screen.getByRole('columnheader', { name: /Updated at/ })).toBeTruthy()
    expect(screen.getAllByText('—').length).toBeGreaterThan(0)
  })

  it('marks the current sort on its header and asks for a new one on header press', () => {
    const onSortChange = vi.fn<(descriptor: SortDescriptor) => void>()
    renderTable({ onSortChange, sortDescriptor: { column: 'created_at', direction: 'descending' } })

    expect(screen.getByRole('columnheader', { name: /Created at/ }).getAttribute('aria-sort')).toBe(
      'descending',
    )
    expect(screen.getByRole('columnheader', { name: /Updated at/ }).getAttribute('aria-sort')).toBe(
      'none',
    )

    fireEvent.click(screen.getByRole('button', { name: /Updated at/ }))

    expect(onSortChange).toHaveBeenCalledWith(
      { column: 'updated_at', direction: 'ascending' },
      expect.anything(),
    )
  })
})
