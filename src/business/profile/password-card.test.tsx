// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DirtyFormsContext } from '@/components/feedback/dirty-forms'
import { ApiErrorClass, INVALID_CREDENTIALS_CODE } from '@/lib/api-client'

import { PasswordCard } from './password-card'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
const h = vi.hoisted(() => ({ change: vi.fn(), order: [] as string[] }))
vi.mock('@/api/auth', () => ({
  // 和真的一样:成功 = 先告诉页面改好了,再跳走。
  useChangePassword: ({ onChanged }: { onChanged: () => void }) => ({
    mutateAsync: async (request: unknown) => {
      await h.change(request)
      onChanged()
      h.order.push('leave')
    },
  }),
}))

beforeEach(() => {
  h.change.mockReset().mockResolvedValue(undefined)
  h.order.length = 0
  vi.mocked(toast.error).mockClear()
})
afterEach(cleanup)

function fill(values: { current: string; next: string; repeated: string }) {
  render(
    <DirtyFormsContext value={{ allowLeave: () => h.order.push('allow'), report: vi.fn() }}>
      <PasswordCard />
    </DirtyFormsContext>,
  )
  const type = (label: RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } })
  type(/^Current password/u, values.current)
  type(/^New password/u, values.next)
  type(/^Repeat the new/u, values.repeated)
  fireEvent.click(screen.getByRole('button', { name: 'Change password' }))
}

describe('passwordCard', () => {
  it('sends both passwords and lets the page go before leaving', async () => {
    fill({ current: 'old', next: 'new-password', repeated: 'new-password' })
    await waitFor(() => expect(h.order).toStrictEqual(['allow', 'leave']))
    expect(h.change).toHaveBeenCalledWith({
      current_password: 'old',
      new_password: 'new-password',
    })
  })

  it('says the current password is wrong next to its field and stays', async () => {
    h.change.mockRejectedValue(
      new ApiErrorClass('Authentication failed', { code: INVALID_CREDENTIALS_CODE, status: 401 }),
    )
    fill({ current: 'wrong', next: 'new-password', repeated: 'new-password' })
    expect(await screen.findByText('The current password is wrong')).toBeTruthy()
    expect(toast.error).not.toHaveBeenCalled()
    expect(h.order).toStrictEqual([])
    fireEvent.change(screen.getByLabelText(/^Current password/u), { target: { value: 'again' } })
    await waitFor(() => expect(screen.queryByText('The current password is wrong')).toBeNull())
  })

  it.each([
    [{ current: 'old', next: 'short', repeated: 'short' }, 'At least 8 characters'],
    [{ current: 'old', next: 'new-password', repeated: 'typo' }, 'The two passwords do not match'],
  ])('does not send what the server would refuse or a typo: %o', async (values, message) => {
    fill(values)
    expect(await screen.findByText(message)).toBeTruthy()
    expect(h.change).not.toHaveBeenCalled()
  })
})
