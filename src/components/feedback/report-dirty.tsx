import { useReportDirty } from './dirty-forms'

/** {@link useReportDirty} 的组件写法:内容直接写在 FormDialog 里、没有自己的组件时用。 */
export function ReportDirty({ dirty }: { dirty: boolean }) {
  useReportDirty(dirty)
  return null
}
