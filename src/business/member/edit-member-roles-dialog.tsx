import { DialogHeader, DialogTitle } from '@gedatou/cadenza-ui'
import { useTranslation } from 'react-i18next'

import { FormDialog } from '@/components/feedback/form-dialog'
import { FormPending } from '@/components/feedback/form-pending'
import { lazyPart, usePrefetch } from '@/components/lazy-part'
import type { MemberView, TenantRoleName } from '@/generated/api-types'
import { useOpenSnapshot } from '@/hooks/use-open-snapshot'

const EditMemberRolesForm = lazyPart(() => import('./edit-member-roles-form'), {
  className: 'grid min-h-41 place-items-center',
  isHidden: true,
  pending: <FormPending />,
})

interface EditMemberRolesDialogProps {
  /** null = 无目标(弹窗仍受 open 控制)。 */
  member: Pick<MemberView, 'display_name' | 'id' | 'roles' | 'username'> | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /**
   * 真正的保存:本租户成员页接 setMemberRoles,平台租户详情页接 putTenantMember。
   * 失败抛错 → 弹窗 toast 并留着;成功 → 关闭。
   */
  onSubmit: (roles: TenantRoleName[]) => Promise<unknown>
}

/** 改某成员的租户角色(全量替换)。两处共用,保存动作由调用方注入。 */
export function EditMemberRolesDialog({
  member: memberProp,
  open,
  onOpenChange,
  onSubmit,
}: EditMemberRolesDialogProps) {
  const { t } = useTranslation('common')
  usePrefetch(EditMemberRolesForm)
  // 打开时快照:关闭时调用方把目标清成 null,关闭动画期间表单不该被卸掉、标题不该变空。
  const member = useOpenSnapshot(open, memberProp)
  const name = member ? (member.display_name ?? '') || member.username : ''
  return (
    <FormDialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader>
        <DialogTitle className='wrap-anywhere'>
          {t('members.editRoles.title', { name })}
        </DialogTitle>
      </DialogHeader>
      {member ? (
        <EditMemberRolesForm
          // 换人即重挂载:表单只在挂载时取 defaultValues。
          key={member.id}
          initialRoles={member.roles}
          onSaved={() => onOpenChange(false)}
          onSubmit={onSubmit}
        />
      ) : null}
    </FormDialog>
  )
}
