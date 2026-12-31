// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AdminUserView } from '@/generated/api-types'

import { AddTenantMemberDialog } from './add-tenant-member-dialog'

const h = vi.hoisted(() => ({ find: vi.fn(), put: vi.fn() }))

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@/api/tenants', () => ({
  findTenantMember: h.find,
  usePutTenantMember: () => ({ isPending: false, mutateAsync: h.put }),
}))
vi.mock('@/business/user/select/user-infinite-select', () => ({
  UserInfiniteSelect: ({
    children,
    onValueChange,
  }: {
    children: ReactNode
    onValueChange: (user: Pick<AdminUserView, 'id' | 'username'>) => void
  }) => (
    <>
      {children}
      {['ada', 'bob'].map(username => (
        <button
          key={username}
          type='button'
          onClick={() => onValueChange({ id: username, username })}
        >
          pick {username}
        </button>
      ))}
    </>
  ),
}))

beforeEach(() => {
  h.find.mockReset().mockResolvedValue(null)
  h.put.mockReset().mockResolvedValue({})
})

afterEach(() => {
  cleanup()
})

function open() {
  render(<AddTenantMemberDialog open tenantId='t1' onOpenChange={vi.fn()} />)
}

function pick(name: string) {
  fireEvent.click(screen.getByRole('button', { name: `pick ${name}` }))
}

function checked(name: string) {
  return screen.getByRole('checkbox', { name }).getAttribute('aria-checked') === 'true'
}

function save() {
  return screen.getByRole('button', { name: 'Save' })
}

describe('AddTenantMemberDialog', () => {
  it('starts from the roles the account already has', async () => {
    h.find.mockResolvedValue({ id: 'ada', roles: ['user'], username: 'ada' })
    open()
    expect(checked('Administrator')).toBe(true)
    pick('ada')
    expect(await screen.findByText('Already a member')).toBeTruthy()
    expect([checked('Administrator'), checked('Member')]).toStrictEqual([false, true])
    fireEvent.click(save())
    await waitFor(() =>
      expect(h.put).toHaveBeenCalledWith({
        isNew: false,
        roles: ['user'],
        tenantId: 't1',
        userId: 'ada',
      }),
    )
  })

  it('makes a new account an administrator by default', async () => {
    open()
    pick('ada')
    await waitFor(() => expect(save()).toHaveProperty('disabled', false))
    expect(screen.queryByText('Already a member')).toBeNull()
    fireEvent.click(save())
    await waitFor(() =>
      expect(h.put).toHaveBeenCalledWith({
        isNew: true,
        roles: ['admin'],
        tenantId: 't1',
        userId: 'ada',
      }),
    )
  })

  it('ignores the answer for an account that is no longer picked', async () => {
    let answer: (member: unknown) => void = () => {}
    h.find.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          answer = resolve
        }),
    )
    open()
    pick('ada')
    expect(save()).toHaveProperty('disabled', true)
    pick('bob')
    await waitFor(() => expect(save()).toHaveProperty('disabled', false))
    answer({ id: 'ada', roles: ['user'], username: 'ada' })
    await Promise.resolve()
    expect(screen.queryByText('Already a member')).toBeNull()
    expect(checked('Administrator')).toBe(true)
  })

  it('asks for an account before saving', async () => {
    open()
    fireEvent.click(save())
    expect(await screen.findByText('Pick an account')).toBeTruthy()
    expect(h.put).not.toHaveBeenCalled()
  })

  it('warns that saving replaces the roles only when they could not be checked', async () => {
    h.find.mockRejectedValue(new Error('search is off'))
    open()
    expect(screen.queryByText(/Saving replaces them/)).toBeNull()
    pick('ada')
    expect(await screen.findByText(/Saving replaces them/)).toBeTruthy()
    expect(save()).toHaveProperty('disabled', false)
    fireEvent.click(save())
    // 不知道他原来在不在:不能当新加的,总数会多算一个。
    await waitFor(() =>
      expect(h.put).toHaveBeenCalledWith(expect.objectContaining({ isNew: false, userId: 'ada' })),
    )
  })
})
