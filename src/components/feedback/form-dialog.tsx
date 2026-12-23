import type { DialogPopupProps } from '@gedatou/cadenza-ui'
import { Dialog } from '@gedatou/cadenza-ui'
import { useMemo } from 'react'

import { DialogPopup } from './dialog-popup'
import { DirtyFormsContext, useDirtyForms } from './dirty-forms'
import { useDiscardGuard } from './use-discard-guard'

/**
 * 带表单的弹窗(`Dialog` + `DialogPopup`):填了没保存就要关(Esc、点外面、✕、取消)时先问一句。
 * 里面用 `form.SubmitButton` 的什么都不用做;自己管状态的用 `useReportDirty` 说改没改过。
 * 保存成功后直接 `onOpenChange(false)`,不会再问。
 */
export function FormDialog({
  children,
  onOpenChange,
  open,
  ...popup
}: DialogPopupProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { dirty, report } = useDirtyForms()
  const keeper = useMemo(() => ({ report }), [report])
  const discard = useDiscardGuard(dirty, () => onOpenChange(false))
  return (
    <Dialog open={open} onOpenChange={discard.onOpenChange}>
      <DirtyFormsContext value={keeper}>
        <DialogPopup {...popup}>{children}</DialogPopup>
      </DirtyFormsContext>
      {discard.dialog}
    </Dialog>
  )
}
