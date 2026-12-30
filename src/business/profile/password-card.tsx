import { use, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import * as z from 'zod/mini'

import { useChangePassword } from '@/api/auth'
import { DirtyFormsContext } from '@/components/feedback/dirty-forms'
import { Field, FieldGroup } from '@/components/field'
import { formProps, useAppForm } from '@/components/form'
import { clearServerError } from '@/components/form/server-error'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ApiErrorClass, getErrorMessage, INVALID_CREDENTIALS_CODE } from '@/lib/api-client'

/** 和后端 `ChangePasswordRequest` 一致。 */
const SHORTEST = 8

/** 改自己的密码。改好后后端结束这个账号的全部会话,所以会回到登录页。 */
export function PasswordCard() {
  const { t } = useTranslation('common')
  const keeper = use(DirtyFormsContext)
  const change = useChangePassword({
    onChanged: () => {
      keeper?.allowLeave?.()
      toast.success(t('profile.password.changed'))
    },
  })

  const schema = useMemo(
    () =>
      z
        .object({
          current: z.string().check(z.minLength(1, t('profile.password.currentRequired'))),
          next: z
            .string()
            .check(z.minLength(SHORTEST, t('profile.password.tooShort', { min: SHORTEST }))),
          repeated: z.string(),
        })
        .check(
          z.refine(({ next, repeated }) => next === repeated, {
            error: t('profile.password.mismatch'),
            path: ['repeated'],
          }),
        ),
    [t],
  )

  const form = useAppForm({
    defaultValues: { current: '', next: '', repeated: '' },
    validators: { onChange: schema },
    onSubmit: async ({ value }) => {
      try {
        await change.mutateAsync({ current_password: value.current, new_password: value.next })
      } catch (error) {
        if (error instanceof ApiErrorClass && error.code === INVALID_CREDENTIALS_CODE) {
          form.setFieldMeta('current', prev => ({
            ...prev,
            errorMap: { ...prev.errorMap, onServer: t('profile.password.wrong') },
          }))
          return
        }
        toast.error(getErrorMessage(error))
      }
    },
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('profile.password.title')}</CardTitle>
        <CardDescription>{t('profile.password.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form {...formProps(form)}>
          <FieldGroup>
            <form.AppField listeners={{ onChange: clearServerError }} name='current'>
              {field => (
                <field.PasswordField
                  autoComplete='current-password'
                  label={t('profile.password.current')}
                  required
                />
              )}
            </form.AppField>
            <form.AppField name='next'>
              {field => (
                <field.PasswordField
                  autoComplete='new-password'
                  label={t('profile.password.next')}
                  placeholder={t('profile.password.nextPlaceholder', { min: SHORTEST })}
                  required
                />
              )}
            </form.AppField>
            <form.AppField name='repeated'>
              {field => (
                <field.PasswordField
                  autoComplete='new-password'
                  label={t('profile.password.repeated')}
                  required
                />
              )}
            </form.AppField>
            <Field>
              <form.AppForm>
                <form.SubmitButton>{t('profile.password.submit')}</form.SubmitButton>
              </form.AppForm>
            </Field>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}
