import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
  Button,
} from '@gedatou/cadenza-ui'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { getErrorMessage } from '@/lib/api-client'

interface ConfirmDialogProps<T> {
  /** 说明下面的补充内容(如醒目的后果提示)。 */
  children?: ReactNode
  /** 默认「取消」。 */
  cancelLabel?: ReactNode
  confirmLabel: ReactNode
  /** 后果,一句话;标题已经说清楚的不给。 */
  description?: ReactNode
  open: boolean
  /** 成功提示;要用操作结果(比如批量实际删了几个)时传函数,函数回 null 表示这次不用提示。 */
  successMessage: string | ((result: T) => string | null)
  title: ReactNode
  /** 确认键的样式:默认按有破坏性的操作处理。 */
  variant?: 'default' | 'destructive'
  /** 真正的操作。抛错 → toast 错误并留在原地,可以重试。 */
  onConfirm: () => Promise<T>
  /**
   * 失败时先问调用方:回 true = 已经就地处理了(比如落到了表单字段上、或者给了更具体的提示),
   * 这时不再弹通用的错误 toast,确认框直接关掉;回 false / 不传 = 照常 toast 并留在原地可以重试。
   */
  onError?: ((error: unknown) => boolean) | undefined
  /** 成功并关闭之后(如详情页删除后跳回列表)。 */
  onConfirmed?: (() => void) | undefined
  onOpenChange: (open: boolean) => void
}

/**
 * 二次确认弹窗:成功 toast 并关闭,失败 toast 并留着。
 *
 * 目标数据在关闭时会被调用方清空的,文案要用 `useOpenSnapshot` 取快照,否则关闭动画期间会跳变。
 */
export function ConfirmDialog<T>({
  cancelLabel,
  children,
  confirmLabel,
  description,
  onConfirm,
  onConfirmed,
  onError,
  onOpenChange,
  open,
  successMessage,
  title,
  variant = 'destructive',
}: ConfirmDialogProps<T>) {
  const { t } = useTranslation('common')
  const [pending, setPending] = useState(false)

  async function handleConfirm() {
    setPending(true)
    let result: T
    try {
      result = await onConfirm()
    } catch (error) {
      if (onError?.(error) === true) {
        onOpenChange(false)
        return
      }
      toast.error(getErrorMessage(error))
      return
    } finally {
      setPending(false)
    }
    const message = typeof successMessage === 'function' ? successMessage(result) : successMessage
    if (message !== null) {
      toast.success(message)
    }
    onOpenChange(false)
    onConfirmed?.()
  }

  return (
    <AlertDialog
      // 必须显式声明:cadenza 的 AlertDialog 建在 Base UI 的 Dialog 上(只手工补回
      // role="alertdialog"),因此**默认点外面就关**——与 Base UI 自带 AlertDialog
      // 把它硬编码成 true 的行为相反。确认框不能被误触关掉。
      disablePointerDismissal
      open={open}
      onOpenChange={onOpenChange}
    >
      <AlertDialogPopup size='sm'>
        <AlertDialogHeader>
          <AlertDialogTitle className='wrap-anywhere'>{title}</AlertDialogTitle>
          {description === undefined ? null : (
            <AlertDialogDescription>{description}</AlertDialogDescription>
          )}
          {children}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose disabled={pending} render={<Button variant='outline' />}>
            {cancelLabel ?? t('action.cancel')}
          </AlertDialogClose>
          {/* 确认键刻意不是 AlertDialogClose:失败时要留在原地给重试机会,关闭由 handleConfirm 的成功分支负责。
              pending(而非 disabled)让按钮在请求中保持可聚焦并播报 aria-busy。 */}
          <Button
            onClick={() => {
              // handleConfirm 自己 catch 并 toast,这里只把 promise 从事件回调里摘掉。
              void handleConfirm()
            }}
            pending={pending}
            variant={variant}
          >
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  )
}
