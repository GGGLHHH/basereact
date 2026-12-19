import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/feedback/confirm-dialog'
import type { MemberView } from '@/generated/api-types'
import { useOpenSnapshot } from '@/hooks/use-open-snapshot'

interface RemoveMemberDialogProps {
  member: Pick<MemberView, 'display_name' | 'id' | 'username'> | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 真正的移除(本租户 removeMember / 平台 removeTenantMember)。失败抛错 → toast 并留着。 */
  onConfirm: () => Promise<unknown>
}

/** 移出租户的二次确认(账号本身保留)。 */
export function RemoveMemberDialog({
  member: memberProp,
  open,
  onOpenChange,
  onConfirm,
}: RemoveMemberDialogProps) {
  const { t } = useTranslation('common')
  // 打开时快照:关闭时调用方把目标清成 null,关闭动画期间名字不该变空。
  const member = useOpenSnapshot(open, memberProp)
  const name = member ? (member.display_name ?? '') || member.username : ''

  return (
    <ConfirmDialog
      confirmLabel={t('members.remove.confirm')}
      description={t('members.remove.description')}
      open={open}
      successMessage={t('members.remove.success')}
      title={t('members.remove.title', { name })}
      onConfirm={onConfirm}
      onOpenChange={onOpenChange}
    />
  )
}
