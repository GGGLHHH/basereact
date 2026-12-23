import type { ReactNode } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from './confirm-dialog'

/**
 * 弹窗里填了东西还没保存就要关(Esc、点外面、✕、取消)时先问一句。`onOpenChange` 接到 `Dialog` 上,
 * `dialog` 放在那个 `Dialog` 里面。保存成功后的关闭由调用方直接关,不经过这里。
 */
export function useDiscardGuard(
  dirty: boolean,
  onClose: () => void,
): { dialog: ReactNode; onOpenChange: (open: boolean) => void } {
  const { t } = useTranslation('common')
  const [asking, setAsking] = useState(false)
  return {
    dialog: (
      <ConfirmDialog
        cancelLabel={t('unsavedChanges.stay')}
        confirmLabel={t('unsavedChanges.leave')}
        description={t('unsavedChanges.description')}
        open={asking}
        successMessage={() => null}
        title={t('unsavedChanges.title')}
        onConfirm={() => Promise.resolve()}
        onConfirmed={onClose}
        onOpenChange={setAsking}
      />
    ),
    onOpenChange: open => {
      if (open) {
        return
      }
      if (dirty) {
        setAsking(true)
      } else {
        onClose()
      }
    },
  }
}
