import { useTranslation } from 'react-i18next'

import { useDeleteUser } from '@/api/users'
import { ConfirmDialog } from '@/components/feedback/confirm-dialog'
import type { AdminUserView } from '@/generated/api-types'
import { useOpenSnapshot } from '@/hooks/use-open-snapshot'

interface DeleteUserDialogProps {
  /** null = 无待删目标(弹窗仍受 open 控制)。 */
  user: Pick<AdminUserView, 'id' | 'username'> | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 删除成功后回调:列表页留在原地(靠失效刷新),详情页跳回列表。 */
  onDeleted?: () => void
}

/** 删除用户的二次确认。 */
export function DeleteUserDialog({
  user: userProp,
  open,
  onOpenChange,
  onDeleted,
}: DeleteUserDialogProps) {
  const { t } = useTranslation('common')
  const del = useDeleteUser()
  // 打开时快照:关闭时调用方把目标清成 null,关闭动画期间名字不该变空。
  const user = useOpenSnapshot(open, userProp)

  return (
    <ConfirmDialog
      confirmLabel={t('users.delete.confirm')}
      description={t('users.delete.description', { name: user?.username ?? '' })}
      open={open}
      successMessage={t('users.delete.success')}
      title={t('users.delete.title')}
      onConfirm={async () => {
        if (user) {
          await del.mutateAsync(user.id)
        }
      }}
      onConfirmed={onDeleted}
      onOpenChange={onOpenChange}
    />
  )
}
