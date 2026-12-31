import { fieldErrors } from '@gedatou/cadenza-form'
import { Button, DialogClose, DialogFooter } from '@gedatou/cadenza-ui'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import * as z from 'zod/mini'

import { formProps, useAppForm } from '@/components/form'
import type { TenantRoleName } from '@/generated/api-types'
import { getErrorMessage } from '@/lib/api-client'

import { tenantRolesSchema } from './member-form-schema'
import { TenantRoleCheckboxes } from './tenant-role-checkboxes'
import { sortTenantRoles } from './tenant-roles'

/** 改角色弹窗里的表单,由 edit-member-roles-dialog.tsx 按需加载。 */
export default function EditMemberRolesForm({
  initialRoles,
  onSubmit,
  onSaved,
}: {
  initialRoles: TenantRoleName[]
  onSubmit: (roles: TenantRoleName[]) => Promise<unknown>
  onSaved: () => void
}) {
  const { t } = useTranslation('common')
  const schema = useMemo(() => z.object({ roles: tenantRolesSchema(t) }), [t])
  const form = useAppForm({
    defaultValues: { roles: sortTenantRoles(initialRoles) },
    validators: { onChange: schema },
    onSubmit: async ({ value }) => {
      try {
        await onSubmit(value.roles)
      } catch (error) {
        toast.error(getErrorMessage(error))
        return
      }
      toast.success(t('members.editRoles.success'))
      onSaved()
    },
  })

  return (
    <form {...formProps(form)}>
      <form.Field name='roles'>
        {field => (
          <TenantRoleCheckboxes
            errors={fieldErrors(field)}
            onBlur={field.handleBlur}
            onValueChange={roles => field.handleChange(roles)}
            value={field.state.value}
          />
        )}
      </form.Field>
      <DialogFooter>
        <DialogClose render={<Button variant='outline' />}>{t('action.cancel')}</DialogClose>
        <form.AppForm>
          <form.SubmitButton>{t('action.save')}</form.SubmitButton>
        </form.AppForm>
      </DialogFooter>
    </form>
  )
}
