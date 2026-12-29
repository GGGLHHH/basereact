import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useMyProfile, useUpdateProfile, useUploadAvatar } from '@/api/profile'
import { AvatarUpload } from '@/business/profile/avatar-upload'
import { PasswordCard } from '@/business/profile/password-card'
import { Field, FieldGroup } from '@/components/field'
import { formProps, useAppForm } from '@/components/form'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { getErrorMessage } from '@/lib/api-client'

// 页面组件独立成非路由文件(`-` 前缀不进路由生成),路由文件保持薄:既能
// 被测试直接 import,又不触发 tanstack-router 的"路由文件多导出破坏代码分割"告警。
export function ProfilePage() {
  const { t } = useTranslation()
  // loader 已 ensure,首帧即有数据。
  const { data: profile } = useMyProfile()
  const update = useUpdateProfile()
  const uploadAvatar = useUploadAvatar()

  // 上传即绑定;这个 id 之后跟着全量 PUT 原样带上,不冲掉新头像。
  const [avatarContentId, setAvatarContentId] = useState<string | null>(
    profile?.avatar_content_id ?? null,
  )

  const form = useAppForm({
    defaultValues: {
      display_name: profile?.display_name ?? '',
      phone: profile?.phone ?? '',
    },
    onSubmit: async ({ value }) => {
      if (!profile) {
        return
      }
      // PUT 全量替换:空串按清空(→ null)提交,avatar_content_id 带当前选择。
      try {
        const saved = await update.mutateAsync({
          display_name: value.display_name.trim() || null,
          phone: value.phone.trim() || null,
          avatar_content_id: avatarContentId,
        })
        // 存好后以服务端规整过的值为准,不然还算「有没保存的改动」。
        form.reset({ display_name: saved.display_name ?? '', phone: saved.phone ?? '' })
        toast.success(t('profile.saved'))
      } catch (error) {
        toast.error(getErrorMessage(error))
      }
    },
  })

  if (!profile) {
    return null
  }

  return (
    <div className='flex flex-1 flex-col gap-4'>
      <Card>
        <CardHeader>
          <CardTitle>{t('profile.title')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className='mb-6'>
            <AvatarUpload
              name={profile.display_name}
              pending={uploadAvatar.isPending}
              url={profile.avatar_url}
              onUpload={async file => {
                const updated = await uploadAvatar.mutateAsync(file)
                setAvatarContentId(updated.avatar_content_id ?? null)
              }}
            />
          </div>

          <form {...formProps(form)}>
            <FieldGroup>
              <form.AppField name='display_name'>
                {field => (
                  <field.TextField
                    label={t('profile.displayName')}
                    placeholder={t('profile.displayNamePlaceholder')}
                  />
                )}
              </form.AppField>
              <form.AppField name='phone'>
                {field => (
                  <field.TextField
                    label={t('profile.phone')}
                    placeholder={t('profile.phonePlaceholder')}
                  />
                )}
              </form.AppField>
              <Field>
                <form.AppForm>
                  <form.SubmitButton disabled={uploadAvatar.isPending}>
                    {t('action.saveChanges')}
                  </form.SubmitButton>
                </form.AppForm>
              </Field>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
      <PasswordCard />
    </div>
  )
}
