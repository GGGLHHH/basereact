import { createContext, use, useCallback, useEffect, useId, useState } from 'react'

type ReportDirty = (form: string, dirty: boolean) => void

interface DirtyFormsKeeper {
  /** 存好了、要自己跳走:别再拦。 */
  allowLeave?: () => void
  report: ReportDirty
}

/** 外面管「有没保存的改动」的那一层(FormDialog、UnsavedFormsGuard);没有人管是 null。 */
export const DirtyFormsContext = createContext<DirtyFormsKeeper | null>(null)

/** 管着的那一层用:里面只要有一张表单改过没保存,`dirty` 就是 true。 */
export function useDirtyForms(): { dirty: boolean; report: ReportDirty } {
  const [forms, setForms] = useState<ReadonlySet<string>>(() => new Set())
  const report = useCallback<ReportDirty>(
    (form, dirty) =>
      setForms(previous => {
        if (previous.has(form) === dirty) {
          return previous
        }
        const next = new Set(previous)
        if (dirty) {
          next.add(form)
        } else {
          next.delete(form)
        }
        return next
      }),
    [],
  )
  return { dirty: forms.size > 0, report }
}

/** 告诉外面管着的那一层这张表单改没改过;卸载了就不算。用 `form.SubmitButton` 的不用自己报。 */
export function useReportDirty(dirty: boolean): void {
  const report = use(DirtyFormsContext)?.report
  const formId = useId()
  useEffect(() => {
    report?.(formId, dirty)
    return () => report?.(formId, false)
  }, [dirty, formId, report])
}
