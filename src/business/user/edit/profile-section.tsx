import { Button } from '@gedatou/cadenza-ui'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useUpdateUserProfile, useUploadUserAvatar, useUserProfile } from '@/api/profile'
import { AvatarUpload } from '@/business/profile/avatar-upload'
import { Field, FieldGroup } from '@/components/field'
import { formProps, useAppForm } from '@/components/form'
import { Spinner } from '@/components/spinner'
import type { ProfileResponse } from '@/generated/api-types'
import { getErrorMessage } from '@/lib/api-client'

import { EditSectionCard } from './section-card'

// 头像 + display_name + phone,整条走 admin 面(users:admin)。头像 auto-bind(上传即绑定)。
export function ProfileSection({ userId }: { userId: string }) {
  const { t } = useTranslation('common')
  const { data: profile, isLoading, isError, error, refetch } = useUserProfile(userId)

  // 只有 404 才是"该用户尚无资料行"——空表单照样 PUT(后端 upsert)。其它错误
  // (500/403/断网)绝不能渲染空表单:PUT 全量替换会把真实资料清空(数据丢失),
  // 改渲染重试态。
  const notFound = isError && error?.status === 404

  return (
    <EditSectionCard title={t('users.edit.profileTitle')}>
      {isLoading ? (
        <div className='flex justify-center py-6'>
          <Spinner className='size-6' />
        </div>
      ) : isError && !notFound ? (
        <div className='flex flex-col items-center gap-3 py-6 text-sm text-muted-foreground'>
          <span>{t('loading.failed')}</span>
          <Button
            onClick={() => {
              void refetch()
            }}
            size='sm'
            variant='outline'
          >
            {t('action.retry')}
          </Button>
        </div>
      ) : (
        // profile 解析(成功或 404)后才挂 form:defaultValues 只在挂载取一次,
        // 晚到的数据不会回灌,故用加载门 + key 保证按最终 profile 播种。
        <ProfileForm
          key={profile?.updated_at ?? 'empty'}
          profile={profile ?? null}
          userId={userId}
        />
      )}
    </EditSectionCard>
  )
}

function ProfileForm({ userId, profile }: { userId: string; profile: ProfileResponse | null }) {
  const { t } = useTranslation('common')
  const update = useUpdateUserProfile()
  const uploadAvatar = useUploadUserAvatar(userId)

  // 上传即绑定;这个 id 之后跟着全量 PUT 原样带上,不冲掉新头像。
  const [avatarContentId, setAvatarContentId] = useState<string | null>(
    profile?.avatar_content_id ?? null,
  )

  const form = useAppForm({
    defaultValues: { display_name: profile?.display_name ?? '', phone: profile?.phone ?? '' },
    onSubmit: async ({ value }) => {
      // PUT 全量替换:空串按清空(→ null),头像 id 带当前选择。
      try {
        const saved = await update.mutateAsync({
          request: {
            avatar_content_id: avatarContentId,
            display_name: value.display_name.trim() || null,
            phone: value.phone.trim() || null,
          },
          userId,
        })
        // 存好后以服务端规整过的值为准,不然还算「有没保存的改动」。
        form.reset({ display_name: saved.display_name ?? '', phone: saved.phone ?? '' })
      } catch (error) {
        toast.error(getErrorMessage(error))
        return
      }
      toast.success(t('users.edit.profileSaved'))
    },
  })

  return (
    <div className='flex flex-col gap-6'>
      <AvatarUpload
        name={profile?.display_name}
        pending={uploadAvatar.isPending}
        url={profile?.avatar_url}
        onUpload={async file => {
          const updated = await uploadAvatar.mutateAsync(file)
          setAvatarContentId(updated.avatar_content_id ?? null)
        }}
      />

      <form {...formProps(form)}>
        <FieldGroup>
          <form.AppField name='display_name'>
            {field => (
              <field.TextField
                label={t('users.columns.displayName')}
                placeholder={t('users.form.displayNamePlaceholder')}
              />
            )}
          </form.AppField>
          <form.AppField name='phone'>
            {field => (
              <field.TextField
                label={t('users.form.phone')}
                placeholder={t('users.form.phonePlaceholder')}
              />
            )}
          </form.AppField>
          <Field className='justify-end' orientation='horizontal'>
            <form.AppForm>
              <form.SubmitButton disabled={uploadAvatar.isPending}>
                {t('action.save')}
              </form.SubmitButton>
            </form.AppForm>
          </Field>
        </FieldGroup>
      </form>
    </div>
  )
}
