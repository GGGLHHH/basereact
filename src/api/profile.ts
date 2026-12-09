import type {
  AdminUserView,
  ProfileResponse,
  PutProfileRequest,
} from '@/generated/api-types'

import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import i18next from 'i18next'

import { patchUserInLists } from '@/api/users'
import {
  setUserAvatar as buildSetUserAvatarPath,
  uploadMyAvatar as buildUploadMyAvatarPath,
} from '@/generated/api'
import {
  getMyProfile as getMyProfileApi,
  getUserProfile as getUserProfileApi,
  putMyProfile as putMyProfileApi,
  setUserProfile as setUserProfileApi,
} from '@/generated/client'
import { requestJson } from '@/lib/api-client'
import { queryKeys } from '@/lib/query-keys'
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from '@/lib/upload-limit'

// 资料/头像改动会改到 AdminUserView 的富化列(display_name/avatar_url),故也要让用户
// 列表乐观反映 + 失活:补 detail(userId) 的同时补列表行、再 invalidate(users.all)。
function syncUserListFromProfile(
  queryClient: ReturnType<typeof useQueryClient>,
  userId: string,
  profile: ProfileResponse,
): void {
  const avatarUrl = profile.avatar_url ?? null
  const displayName = profile.display_name ?? null
  // 列表行 + detail(AdminUserView)都乐观补丁:资料/头像改了 display_name/avatar,
  // 列表与详情即刻反映(用服务器返回真值)。
  patchUserInLists(queryClient, userId, u => ({
    ...u,
    avatar_url: avatarUrl,
    display_name: displayName,
  }))
  queryClient.setQueryData<AdminUserView>(queryKeys.users.detail(userId), old =>
    old ? { ...old, avatar_url: avatarUrl, display_name: displayName } : old)
  // 失活但不立即重取(留住乐观值),下次 mount/focus 再取校正。
  void queryClient.invalidateQueries({ queryKey: queryKeys.users.all, refetchType: 'none' })
}

// 自己的资料(GET /frontend/profiles/me)。含富化的 avatar_url(相对 preview 路径)。
export const profileQueryOptions = queryOptions({
  queryFn: () => getMyProfileApi({}),
  queryKey: queryKeys.profile.me(),
})

export function useMyProfile(options?: { enabled?: boolean }) {
  return useQuery({
    ...profileQueryOptions,
    enabled: options?.enabled ?? true,
  })
}

// PUT /frontend/profiles/me —— 改自己的资料,全量替换(缺省字段=清空)。onSuccess 直接
// 种缓存,侧边栏 NavUser 与本页共用 profile.me,头像/姓名即时刷新;自己若在后台
// 用户列表里,那一行的富化列(display_name/avatar_url)也一起补。
// (PUT /profiles/{user_id} 对普通成员已是 403:资料全局一份,改别人走后台接口。)
export function useUpdateProfile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (request: PutProfileRequest) => putMyProfileApi({ body: request }),
    onSuccess: (profile) => {
      queryClient.setQueryData(queryKeys.profile.me(), profile)
      syncUserListFromProfile(queryClient, profile.user_id, profile)
    },
  })
}

// 后台管理员按 user_id 查他人资料 —— 走 admin 面(GET /admin/auth/users/{id}/profile,users:admin),
// 不需要 profiles:read:后台的资料 / 头像管理整条收在 users:admin 之下。
function userProfileQueryOptions(userId: string) {
  return queryOptions({
    queryFn: () => getUserProfileApi({ path: { id: userId } }),
    queryKey: queryKeys.profile.detail(userId),
  })
}

export function useUserProfile(userId: string, options?: { enabled?: boolean }) {
  return useQuery({
    ...userProfileQueryOptions(userId),
    enabled: options?.enabled ?? Boolean(userId),
  })
}

// 后台改他人资料(PUT /admin/auth/users/{id}/profile,users:admin)。种 detail(userId) 缓存,
// 不碰 me()(避免管理员改别人时污染自己的侧栏头像/姓名)。
export function useUpdateUserProfile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ userId, request }: { userId: string, request: PutProfileRequest }) =>
      setUserProfileApi({ body: request, path: { id: userId } }),
    onSuccess: (profile, { userId }) => {
      queryClient.setQueryData(queryKeys.profile.detail(userId), profile)
      syncUserListFromProfile(queryClient, userId, profile)
    },
  })
}

// 头像表单。超限在这里就拦下,不白传一遍再等 413;抛出的文案直接给用户看(调用方 toast error.message)。
function avatarForm(file: File): FormData {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(i18next.t('upload.tooLarge', { max: MAX_UPLOAD_MB }))
  }
  const form = new FormData()
  form.append('file', file)
  return form
}

// 后台传他人头像(POST /admin/auth/users/{id}/avatar,users:admin,multipart)。上传即绑定
// (auto-bind:后端上传 content(owner=目标用户)+ 立即绑资料),返回更新后的 ProfileResponse。
// 生成的 setUserAvatar 把 multipart 误当 JSON,故绕过它直接用 requestJson 送 FormData(ky 原生支持)。
export function useUploadUserAvatar(userId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (file: File) => {
      return requestJson<ProfileResponse>(buildSetUserAvatarPath({ id: userId }), {
        body: avatarForm(file),
        method: 'POST',
      })
    },
    onSuccess: (profile) => {
      queryClient.setQueryData(queryKeys.profile.detail(userId), profile)
      syncUserListFromProfile(queryClient, userId, profile)
    },
  })
}

// 自己传头像(POST /frontend/profiles/me/avatar,multipart,不需要任何租户权限)。后端把图存成
// 个人内容(不属于任何租户)并立即绑定到资料,返回更新后的 ProfileResponse;旧头像由后端回收。
// 不能再走内容上传流(contents/upload 是租户内容,拿去绑头像 → 422)。
// 生成的 uploadMyAvatar 把 multipart 误当 JSON,故绕过它直接用 requestJson 送 FormData。
export function useUploadAvatar() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (file: File) => {
      return requestJson<ProfileResponse>(buildUploadMyAvatarPath(), {
        body: avatarForm(file),
        method: 'POST',
      })
    },
    onSuccess: (profile) => {
      queryClient.setQueryData(queryKeys.profile.me(), profile)
      syncUserListFromProfile(queryClient, profile.user_id, profile)
    },
  })
}
