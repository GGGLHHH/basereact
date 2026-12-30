import { useEffect, useRef } from 'react'

import { Spinner } from '@/components/spinner'

/**
 * 弹窗里的表单还没到时的占位(`lazyPart` 的 `pending`)。弹窗点了就开,焦点、Esc、点外面关都是弹窗自己的;
 * 表单到了,焦点接着送进第一个输入框,和一起出现时一样。
 */
export function FormPending() {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const dialog = ref.current?.closest<HTMLElement>('[role="dialog"]')
    return () => {
      const { activeElement, body } = document
      // 弹窗关了就不动。焦点停在弹窗自己身上的也不动:那是触屏,送进输入框会弹出键盘。
      const isWaiting =
        dialog?.isConnected === true &&
        activeElement !== dialog &&
        (activeElement === body || dialog.contains(activeElement))
      if (isWaiting) {
        firstField(dialog)?.focus()
      }
    }
  }, [])
  return (
    <span ref={ref}>
      <Spinner />
    </span>
  )
}

/** 弹窗里按 Tab 第一个到的。 */
function firstField(dialog: HTMLElement): HTMLElement | undefined {
  return [
    ...dialog.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, [tabindex]'),
  ].find(element => element.tabIndex >= 0 && !element.matches(':disabled'))
}
