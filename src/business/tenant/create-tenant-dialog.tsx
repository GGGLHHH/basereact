import { DialogHeader, DialogTitle } from '@gedatou/cadenza-ui'
import { useTranslation } from 'react-i18next'

import { FormDialog } from '@/components/feedback/form-dialog'
import { FormPending } from '@/components/feedback/form-pending'
import { lazyPart, usePrefetch } from '@/components/lazy-part'
import type { TenantView } from '@/generated/api-types'

const CreateTenantForm = lazyPart(() => import('./create-tenant-form'), {
  className: 'grid min-h-56 place-items-center',
  isHidden: true,
  pending: <FormPending />,
})

interface CreateTenantDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 建好之后(弹窗已关)。列表页用它跳到详情去指定第一个管理员。 */
  onCreated?: (tenant: TenantView) => void
}

export function CreateTenantDialog({ open, onOpenChange, onCreated }: CreateTenantDialogProps) {
  const { t } = useTranslation('common')
  usePrefetch(CreateTenantForm)
  return (
    <FormDialog open={open} onOpenChange={onOpenChange}>
      <DialogHeader>
        <DialogTitle>{t('tenants.create.title')}</DialogTitle>
      </DialogHeader>
      <CreateTenantForm
        onCreated={tenant => {
          onOpenChange(false)
          onCreated?.(tenant)
        }}
      />
    </FormDialog>
  )
}
