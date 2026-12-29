// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ProfileResponse } from '@/generated/api-types'

import { ProfilePage } from './-profile-page'

// i18n 走全局测试实例(vitest-setup 内联 en 资源),文案按英文断言,不再 mock。

// 提交/上传后走 toast;mock 掉,断言不依赖真实 sonner store。
vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}))

// 三个 api hook 全 mock:数据/挂起态由测试控制,不触真网络。
const h = vi.hoisted(() => ({
  mutateUpdate: vi.fn(),
  mutateUpload: vi.fn(),
  state: { profile: null as ProfileResponse | null, uploadPending: false },
}))

// 改密码那一块有自己的测试。
vi.mock('@/api/auth', () => ({ useChangePassword: () => ({ mutateAsync: vi.fn() }) }))
vi.mock('@/api/profile', () => ({
  profileQueryOptions: {},
  useMyProfile: () => ({ data: h.state.profile }),
  useUpdateProfile: () => ({
    error: null,
    isError: false,
    isSuccess: false,
    mutateAsync: h.mutateUpdate,
  }),
  useUploadAvatar: () => ({ isPending: h.state.uploadPending, mutateAsync: h.mutateUpload }),
}))

function fakeProfile(overrides: Partial<ProfileResponse> = {}): ProfileResponse {
  return {
    avatar_content_id: 'c0',
    created_at: '2026-01-01T00:00:00Z',
    display_name: 'Old Name',
    phone: 'p0',
    updated_at: '2026-01-01T00:00:00Z',
    user_id: 'u1',
    ...overrides,
  }
}

beforeEach(() => {
  h.state.profile = fakeProfile()
  h.state.uploadPending = false
  h.mutateUpdate.mockReset().mockResolvedValue(fakeProfile())
  h.mutateUpload.mockReset()
})

afterEach(() => {
  cleanup()
})

describe('profilePage', () => {
  it('seeds the form fields from the loaded profile', () => {
    render(<ProfilePage />)
    expect(screen.getByLabelText<HTMLInputElement>('Display name').value).toBe('Old Name')
    expect(screen.getByLabelText<HTMLInputElement>('Phone').value).toBe('p0')
  })

  it('disables Save while an avatar upload is in flight (no stale-id save)', () => {
    h.state.uploadPending = true
    render(<ProfilePage />)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save changes' }).disabled).toBe(
      true,
    )
  })

  it('submits a full-replace body, carrying avatar_content_id and clearing emptied fields', async () => {
    render(<ProfilePage />)

    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'New Name' } })
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(h.mutateUpdate).toHaveBeenCalledTimes(1))
    // 全量:文本改动 + 空 phone → null(清空),头像 id 原样带过(未改也不丢)。
    expect(h.mutateUpdate).toHaveBeenCalledWith({
      avatar_content_id: 'c0',
      display_name: 'New Name',
      phone: null,
    })
  })

  it('carries the avatar bound by the upload into the next save', async () => {
    // 后端上传即绑定,返回更新后的资料;之后的全量 PUT 必须带新头像 id,不能把它冲掉。
    h.mutateUpload.mockResolvedValue(fakeProfile({ avatar_content_id: 'c9', avatar_url: '/a.png' }))
    const { container } = render(<ProfilePage />)

    const input = container.querySelector<HTMLInputElement>('input[type="file"]')
    const file = new File(['x'], 'a.png', { type: 'image/png' })
    fireEvent.change(input!, { target: { files: [file] } })
    await waitFor(() => expect(h.mutateUpload).toHaveBeenCalledWith(file))

    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(h.mutateUpdate).toHaveBeenCalledTimes(1))
    expect(h.mutateUpdate.mock.calls[0]?.[0]).toMatchObject({ avatar_content_id: 'c9' })
  })
})
