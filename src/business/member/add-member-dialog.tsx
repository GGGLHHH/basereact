import { DialogHeader, DialogTitle } from '@gedatou/cadenza-ui'
import { useTranslation } from 'react-i18next'

import { FormDialog } from '@/components/feedback/form-dialog'
import { FormPending } from '@/components/feedback/form-pending'
import { lazyPart, usePrefetch } from '@/components/lazy-part'

const AddMemberForm = lazyPart(() => import('./add-member-form'), {
  className: 'grid min-h-61 place-items-center',
  isHidden: true,
  pending: <FormPending />,
})

interface AddMemberDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * 租户管理员按**完整用户名**把已有账号加进本租户(spec §4.5:不提供全局账号的模糊搜索)。
 * 账号不存在(404 account_not_found)提示在用户名字段下,弹窗不关,改了再试;其它错误 toast。
 */
export function AddMemberDialog({ open, onOpenChange }: AddMemberDialogProps) {
  const { t } = useTranslation('common')
  usePrefetch(AddMemberForm)
  return (
    <FormDialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader>
        <DialogTitle>{t('members.addDialog.title')}</DialogTitle>
      </DialogHeader>
      {/* 弹层关闭即卸载内容:每次打开都是一张新表单,不残留上次的输入和错误。 */}
      <AddMemberForm onAdded={() => onOpenChange(false)} />
    </FormDialog>
  )
}
