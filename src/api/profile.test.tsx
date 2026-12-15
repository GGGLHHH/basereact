// @vitest-environment happy-dom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ProfileResponse } from '@/generated/api-types'
import { getMyProfile, putMyProfile } from '@/generated/client'
import { requestJson } from '@/lib/api-client'
import { queryKeys } from '@/lib/query-keys'
import { MAX_UPLOAD_BYTES } from '@/lib/upload-limit'

import { profileQueryOptions, useMyProfile, useUpdateProfile, useUploadAvatar } from './profile'

vi.mock('@/generated/client', () => ({
  getMyProfile: vi.fn(),
  getUserProfile: vi.fn(),
  putMyProfile: vi.fn(),
  setUserProfile: vi.fn(),
}))

// 头像自传走 multipart(生成的客户端把它当 JSON),绕过它直接 requestJson 送 FormData。
vi.mock('@/lib/api-client', () => ({
  requestJson: vi.fn(),
}))

// 全必填字段 fixture(created_at/updated_at/user_id),codegen 类型变更时编译期抓过期 mock。
function fakeProfile(overrides: Partial<ProfileResponse> = {}): ProfileResponse {
  return {
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    user_id: 'u1',
    ...overrides,
  }
}

function makeClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
  })
}

function wrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

afterEach(() => {
  vi.clearAllMocks()
})

describe('profileQueryOptions', () => {
  it('reads GET /profiles/me under the profile.me key', async () => {
    vi.mocked(getMyProfile).mockResolvedValue(fakeProfile({ display_name: 'Jane Doe' }))
    expect(profileQueryOptions.queryKey).toStrictEqual(queryKeys.profile.me())

    const client = makeClient()
    const { result } = renderHook(() => useMyProfile(), { wrapper: wrapper(client) })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(getMyProfile).toHaveBeenCalledWith({})
    expect(result.current.data?.display_name).toBe('Jane Doe')
    expect(client.getQueryData(queryKeys.profile.me())).toMatchObject({ display_name: 'Jane Doe' })
  })
})

describe('useUpdateProfile', () => {
  it('pUTs a full-replace body to /profiles/me and seeds the profile.me cache', async () => {
    const updated = fakeProfile({ avatar_content_id: 'c9', display_name: 'New Name', phone: '123' })
    vi.mocked(putMyProfile).mockResolvedValue(updated)

    const client = makeClient()
    const { result } = renderHook(() => useUpdateProfile(), { wrapper: wrapper(client) })

    await result.current.mutateAsync({
      avatar_content_id: 'c9',
      display_name: 'New Name',
      phone: '123',
    })

    // 自己改资料走 PUT /profiles/me(PUT /profiles/{user_id} 对普通成员已是 403)。
    expect(putMyProfile).toHaveBeenCalledWith({
      body: { avatar_content_id: 'c9', display_name: 'New Name', phone: '123' },
    })
    // onSuccess 种缓存:侧边栏 NavUser 与页面共读 profile.me,存后即刷。
    expect(client.getQueryData(queryKeys.profile.me())).toStrictEqual(updated)
  })

  it('forwards a cleared (null) field as-is (PUT clears, not skips)', async () => {
    vi.mocked(putMyProfile).mockResolvedValue(fakeProfile())

    const client = makeClient()
    const { result } = renderHook(() => useUpdateProfile(), { wrapper: wrapper(client) })

    await result.current.mutateAsync({ avatar_content_id: null, display_name: null, phone: null })

    expect(putMyProfile).toHaveBeenCalledWith({
      body: { avatar_content_id: null, display_name: null, phone: null },
    })
  })
})

describe('useUploadAvatar', () => {
  it('pOSTs the picked file as multipart to /profiles/me/avatar and seeds profile.me', async () => {
    const bound = fakeProfile({
      avatar_content_id: 'c1',
      avatar_url: '/api/v1/frontend/contents/c1/preview',
    })
    vi.mocked(requestJson).mockResolvedValue(bound)

    const client = makeClient()
    const { result } = renderHook(() => useUploadAvatar(), { wrapper: wrapper(client) })

    const file = new File(['x'], 'a.png', { type: 'image/png' })
    const out = await result.current.mutateAsync(file)

    const [path, options] = vi.mocked(requestJson).mock.calls[0] ?? []
    expect(path).toBe('frontend/profiles/me/avatar')
    expect(options?.method).toBe('POST')
    const body = options?.body
    if (!(body instanceof FormData)) {
      throw new TypeError('the avatar should be sent as multipart form data')
    }
    expect(body.get('file')).toBe(file)
    // 上传即绑定:返回的就是更新后的资料,侧栏头像即刻换新。
    expect(out).toBe(bound)
    expect(client.getQueryData(queryKeys.profile.me())).toStrictEqual(bound)
  })

  it('rejects a file over the limit without uploading it', async () => {
    const { result } = renderHook(() => useUploadAvatar(), { wrapper: wrapper(makeClient()) })
    const file = new File(['x'], 'big.png', { type: 'image/png' })
    Object.defineProperty(file, 'size', { value: MAX_UPLOAD_BYTES + 1 })

    await expect(result.current.mutateAsync(file)).rejects.toThrow('The limit is 10 MB')
    expect(requestJson).not.toHaveBeenCalled()
  })
})
