import type { QueryClient } from '@tanstack/react-query'
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import i18next from 'i18next'

import { accountChanged } from '@/api/users'
import {
  setUserAvatar as buildSetUserAvatarPath,
  uploadMyAvatar as buildUploadMyAvatarPath,
} from '@/generated/api'
import type { ProfileResponse, PutProfileRequest } from '@/generated/api-types'
import {
  getMyProfile as getMyProfileApi,
  getUserProfile as getUserProfileApi,
  putMyProfile as putMyProfileApi,
  setUserProfile as setUserProfileApi,
} from '@/generated/client'
import { requestJson } from '@/lib/api-client'
import { queryKeys } from '@/lib/query-keys'
import { probeHeaders } from '@/lib/route-query'
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_MB } from '@/lib/upload-limit'

// 账号列表、账号详情上也显示名字和头像,跟着资料一起变。
function profileChanged(
  queryClient: QueryClient,
  userId: string,
  { avatar_url = null, display_name = null }: ProfileResponse,
): void {
  accountChanged(queryClient, userId, user => ({ ...user, avatar_url, display_name }))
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
    onSuccess: profile => {
      queryClient.setQueryData(queryKeys.profile.me(), profile)
      profileChanged(queryClient, profile.user_id, profile)
    },
  })
}

// 后台管理员按 user_id 查他人资料 —— 走 admin 面(GET /admin/users/{id}/profile,users:admin),
// 不需要 profiles:read:后台的资料 / 头像管理整条收在 users:admin 之下。
// 页面 hook 和路由 loader 共用(见 lib/route-query.ts)。
export function userProfileQueryOptions(userId: string) {
  return queryOptions({
    queryFn: ({ meta }) => getUserProfileApi({ path: { id: userId } }, probeHeaders(meta)),
    queryKey: queryKeys.profile.detail(userId),
  })
}

export function useUserProfile(userId: string, options?: { enabled?: boolean }) {
  return useQuery({
    ...userProfileQueryOptions(userId),
    enabled: options?.enabled ?? Boolean(userId),
    // 进编辑页时路由 loader 刚取过:账号还没有资料(404)就用这个结果,挂上时不再问一遍。
    retryOnMount: false,
  })
}

// 后台改他人资料(PUT /admin/users/{id}/profile,users:admin)。种 detail(userId) 缓存,
// 不碰 me()(避免管理员改别人时污染自己的侧栏头像/姓名)。
export function useUpdateUserProfile() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ userId, request }: { userId: string; request: PutProfileRequest }) =>
      setUserProfileApi({ body: request, path: { id: userId } }),
    onSuccess: (profile, { userId }) => {
      queryClient.setQueryData(queryKeys.profile.detail(userId), profile)
      profileChanged(queryClient, userId, profile)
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

// 后台传他人头像(POST /admin/users/{id}/avatar,users:admin,multipart)。上传即绑定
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
    onSuccess: profile => {
      queryClient.setQueryData(queryKeys.profile.detail(userId), profile)
      profileChanged(queryClient, userId, profile)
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
    onSuccess: profile => {
      queryClient.setQueryData(queryKeys.profile.me(), profile)
      profileChanged(queryClient, profile.user_id, profile)
    },
  })
}
