import type { ReactNode } from 'react'
import { useMemo } from 'react'

import { DirtyFormsContext, useDirtyForms } from './dirty-forms'
import { useUnsavedChangesGuard } from './use-unsaved-changes-guard'

/** 包住页面上的表单(设置、编辑页):有没保存的改动,离开这一页之前先问一句。 */
export function UnsavedFormsGuard({ children }: { children: ReactNode }) {
  const { dirty, report } = useDirtyForms()
  const { allowLeave, dialog } = useUnsavedChangesGuard(dirty)
  const keeper = useMemo(() => ({ allowLeave, report }), [allowLeave, report])
  return (
    <DirtyFormsContext value={keeper}>
      {children}
      {dialog}
    </DirtyFormsContext>
  )
}
