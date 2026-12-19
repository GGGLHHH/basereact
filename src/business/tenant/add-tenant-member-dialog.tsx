import { fieldErrors } from '@gedatou/cadenza-form'
import { ChevronDownIcon } from '@gedatou/cadenza-icons'
import {
  Badge,
  Button,
  Dialog,
  DialogClose,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
  FieldDescription,
} from '@gedatou/cadenza-ui'
import { useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'

import { findTenantMember, usePutTenantMember } from '@/api/tenants'
import { tenantRolesSchema } from '@/business/member/member-form-schema'
import { TenantRoleCheckboxes } from '@/business/member/tenant-role-checkboxes'
import { sortTenantRoles } from '@/business/member/tenant-roles'
import { UserInfiniteSelect } from '@/business/user/select/user-infinite-select'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/field'
import { formProps, useAppForm } from '@/components/form'
import { HostHoverIcon } from '@/components/icon-motion'
import type { AdminUserView, TenantRoleName } from '@/generated/api-types'
import { getErrorMessage } from '@/lib/api-client'
import { cn } from '@/lib/utils'

/** 平台管理员在这里多半是给新租户指定第一个管理员,角色默认勾「管理员」。 */
const DEFAULT_ROLES: TenantRoleName[] = ['admin']

/** 选中的账号是不是已经在这个租户里;unknown = 没查成。 */
type Membership = 'checking' | 'member' | 'none' | 'unknown'

interface AddTenantMemberDialogProps {
  tenantId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * 平台管理员给某个租户加成员(常用来指定新租户的第一个管理员)。账号从平台账号目录里选
 * (平台管理员本来就能看全部账号);PUT 语义:已是成员就用这里的角色替换,所以选中之后先带出他现有的角色。
 */
export function AddTenantMemberDialog({
  tenantId,
  open,
  onOpenChange,
}: AddTenantMemberDialogProps) {
  const { t } = useTranslation('common')
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{t('tenants.detail.addMember')}</DialogTitle>
        </DialogHeader>
        <AddTenantMemberForm onSaved={() => onOpenChange(false)} tenantId={tenantId} />
      </DialogPopup>
    </Dialog>
  )
}

function AddTenantMemberForm({ tenantId, onSaved }: { tenantId: string; onSaved: () => void }) {
  const { t } = useTranslation('common')
  const put = usePutTenantMember()
  const accountTriggerId = useId()
  // 表单只存 id(writing-cadenza-forms:InfiniteCombobox 存 id 不存对象),展示用的对象放局部 state。
  const [picked, setPicked] = useState<AdminUserView | null>(null)
  const [membership, setMembership] = useState<Membership>('none')
  const pickedIdRef = useRef<string | null>(null)

  const schema = useMemo(
    () =>
      z.object({
        roles: tenantRolesSchema(t),
        userId: z
          .string()
          .nullable()
          .refine(value => value !== null, t('tenants.detail.accountRequired')),
      }),
    [t],
  )

  const form = useAppForm({
    // 断言而非带注解的 const:后者会被控制流收窄成 null,字段类型就丢了 string。
    defaultValues: { roles: DEFAULT_ROLES, userId: null as string | null },
    validators: { onChange: schema },
    onSubmit: async ({ value }) => {
      if (value.userId === null || membership === 'checking') {
        return
      }
      try {
        await put.mutateAsync({ roles: value.roles, tenantId, userId: value.userId })
      } catch (error) {
        toast.error(getErrorMessage(error))
        return
      }
      toast.success(t('tenants.detail.memberSaved'))
      onSaved()
    },
  })

  async function pick(user: AdminUserView | null) {
    setPicked(user)
    pickedIdRef.current = user?.id ?? null
    if (user === null) {
      setMembership('none')
      return
    }
    setMembership('checking')
    let found: Membership
    let roles = DEFAULT_ROLES
    try {
      const member = await findTenantMember(tenantId, user)
      found = member === null ? 'none' : 'member'
      roles = member === null ? DEFAULT_ROLES : sortTenantRoles(member.roles)
    } catch {
      found = 'unknown'
    }
    // 等的时候又换了一个人:这份结果作废。
    if (pickedIdRef.current === user.id) {
      setMembership(found)
      form.setFieldValue('roles', roles)
    }
  }

  return (
    <form {...formProps(form)}>
      <FieldGroup>
        <form.Field name='userId'>
          {field => {
            const errors = fieldErrors(field)
            const invalid = errors.length > 0
            const errorId = `${accountTriggerId}-error`
            return (
              <Field data-invalid={invalid || undefined}>
                <div className='flex items-center justify-between gap-2'>
                  <FieldLabel htmlFor={accountTriggerId} required>
                    {t('tenants.detail.account')}
                  </FieldLabel>
                  {membership === 'member' ? (
                    <Badge variant='secondary'>{t('tenants.detail.alreadyMember')}</Badge>
                  ) : null}
                </div>
                <UserInfiniteSelect
                  onOpenChange={nextOpen => {
                    if (!nextOpen) {
                      field.handleBlur()
                    }
                  }}
                  onValueChange={user => {
                    field.handleChange(user?.id ?? null)
                    void pick(user)
                  }}
                  value={field.state.value}
                >
                  <Button
                    aria-describedby={errorId}
                    aria-invalid={invalid}
                    className='w-full justify-between'
                    id={accountTriggerId}
                    type='button'
                    variant='outline'
                  >
                    <span className={cn('truncate', picked === null && 'text-muted-foreground')}>
                      {picked === null
                        ? t('tenants.detail.accountPlaceholder')
                        : (picked.display_name ?? '') === ''
                          ? picked.username
                          : `${picked.display_name ?? ''} (@${picked.username})`}
                    </span>
                    <HostHoverIcon className='size-4 shrink-0 opacity-50' icon={ChevronDownIcon} />
                  </Button>
                </UserInfiniteSelect>
                {membership === 'unknown' ? (
                  <FieldDescription>{t('tenants.detail.replacesRoles')}</FieldDescription>
                ) : null}
                <FieldError errors={errors} id={errorId} />
              </Field>
            )
          }}
        </form.Field>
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
      </FieldGroup>
      <DialogFooter>
        <DialogClose render={<Button variant='outline' />}>{t('action.cancel')}</DialogClose>
        <form.AppForm>
          <form.SubmitButton disabled={membership === 'checking'} pendingLabel={t('action.saving')}>
            {t('action.save')}
          </form.SubmitButton>
        </form.AppForm>
      </DialogFooter>
    </form>
  )
}
