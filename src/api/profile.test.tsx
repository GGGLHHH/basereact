// @vitest-environment happy-dom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { AdminUserView, ProfileResponse } from '@/generated/api-types'
import { getMyProfile, listUsers, putMyProfile, setUserProfile } from '@/generated/client'
import { requestJson } from '@/lib/api-client'
import { queryKeys } from '@/lib/query-keys'
import { MAX_UPLOAD_BYTES } from '@/lib/upload-limit'
import { openTab, projectedList, wait } from '@/testing/admin-lists'

import {
  profileQueryOptions,
  useMyProfile,
  useUpdateProfile,
  useUpdateUserProfile,
  useUploadAvatar,
  useUploadUserAvatar,
} from './profile'
import { useUsers } from './users'

vi.mock('@/generated/client', () => ({
  getMyProfile: vi.fn(),
  getUserProfile: vi.fn(),
  listUsers: vi.fn(),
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
  vi.useRealTimers()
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

// 自己的资料有两份缓存:侧栏和个人页的,账号编辑页的。
describe('one profile under two keys', () => {
  const old = fakeProfile({ display_name: 'Old Name', phone: '1' })
  const saved = fakeProfile({ display_name: 'New Name', phone: '2' })
  const request = { avatar_content_id: null, display_name: 'New Name', phone: '2' }

  it('saving my profile updates what the account editor starts from', async () => {
    vi.mocked(putMyProfile).mockResolvedValue(saved)
    const client = makeClient()
    client.setQueryData(queryKeys.profile.detail('u1'), old)
    const { result } = renderHook(() => useUpdateProfile(), { wrapper: wrapper(client) })
    await result.current.mutateAsync(request)
    // 编辑页拿旧的当初值的话,再存一次(全量替换)就把刚改的电话盖回去了。
    expect(client.getQueryData(queryKeys.profile.detail('u1'))).toStrictEqual(saved)
  })

  it('saving my own account in the editor updates the sidebar', async () => {
    vi.mocked(setUserProfile).mockResolvedValue(saved)
    const client = makeClient()
    client.setQueryData(queryKeys.profile.me(), old)
    const { result } = renderHook(() => useUpdateUserProfile(), { wrapper: wrapper(client) })
    await result.current.mutateAsync({ request, userId: 'u1' })
    expect(client.getQueryData(queryKeys.profile.me())).toStrictEqual(saved)
  })

  it('saving somebody else leaves the sidebar alone', async () => {
    vi.mocked(setUserProfile).mockResolvedValue({ ...saved, user_id: 'u2' })
    const client = makeClient()
    client.setQueryData(queryKeys.profile.me(), old)
    const { result } = renderHook(() => useUpdateUserProfile(), { wrapper: wrapper(client) })
    await result.current.mutateAsync({ request, userId: 'u2' })
    expect(client.getQueryData(queryKeys.profile.me())).toStrictEqual(old)
    expect(client.getQueryData(queryKeys.profile.detail('u2'))).toMatchObject({ user_id: 'u2' })
  })
})

// 结果回来之前,别的标签页可能换了个账号登录。
describe('my profile saved while another account signed in', () => {
  it.each([
    [
      'the name',
      () => {
        const update = useUpdateProfile()
        const request = { avatar_content_id: null, display_name: 'Ada', phone: null }
        return () => update.mutateAsync(request)
      },
    ],
    [
      'the picture',
      () => {
        const upload = useUploadAvatar()
        return () => upload.mutateAsync(new File(['x'], 'a.png', { type: 'image/png' }))
      },
    ],
  ])('leaves the profile of that account in the sidebar: %s', async (_name, useSave) => {
    const saved = fakeProfile({ display_name: 'Ada', user_id: 'u1' })
    vi.mocked(putMyProfile).mockResolvedValue(saved)
    vi.mocked(requestJson).mockResolvedValue(saved)
    const client = makeClient()
    const theirs = fakeProfile({ display_name: 'Bob', user_id: 'u2' })
    client.setQueryData(queryKeys.profile.me(), theirs)

    const { result } = renderHook(useSave, { wrapper: wrapper(client) })
    await result.current()
    expect(client.getQueryData(queryKeys.profile.me())).toStrictEqual(theirs)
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

// 传头像慢,这期间又存了名字:头像先发起、后回来,当成旧的不拿来补。列表上的头像得靠重取,而存名字那次的重取早就用掉了。
describe('a picture that is still uploading when the name is saved', () => {
  const FIRST_PAGE = { order: 'desc', page: 1, size: 20, sort_by: 'created_at' } as const
  const account: AdminUserView = {
    avatar_url: '/old.png',
    created_at: '2026-01-01T00:00:00Z',
    display_name: 'Ada',
    email: null,
    email_verified: false,
    id: 'u1',
    roles: [],
    username: 'ada',
  }

  it('shows on the account list in the end, with the new name', async () => {
    vi.useFakeTimers()
    const list = projectedList([account])
    vi.mocked(listUsers).mockImplementation(async ({ query }) => list.read(query))
    const named = { ...account, display_name: 'Ada L' }
    vi.mocked(setUserProfile).mockImplementation(async () => {
      list.write(() => [named])
      return fakeProfile({ avatar_url: '/old.png', display_name: 'Ada L' })
    })
    vi.mocked(requestJson).mockImplementation(async () => {
      await new Promise(resolve => {
        setTimeout(resolve, 6000)
      })
      list.write(() => [{ ...named, avatar_url: '/new.png' }])
      return fakeProfile({ avatar_url: '/new.png', display_name: 'Ada L' })
    })
    const { open, use } = openTab()
    const page = await open(() => useUsers(FIRST_PAGE))
    const upload = use(() => useUploadUserAvatar('u1'))
    const saveProfile = use(useUpdateUserProfile)
    upload.mutate(new File(['x'], 'a.png', { type: 'image/png' }))
    await wait(1000)
    saveProfile.mutate({ request: { display_name: 'Ada L' }, userId: 'u1' })
    await wait(60_000)
    expect(page.rows()).toStrictEqual([{ ...named, avatar_url: '/new.png' }])
  })
})
