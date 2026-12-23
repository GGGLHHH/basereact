import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
  Button,
} from '@gedatou/cadenza-ui'
import { useBlocker } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { useCallback, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * 有没保存的改动时拦住离开:站内跳转(侧边栏、返回按钮、浏览器后退)弹确认框,关页 / 刷新走浏览器自己的提示。
 * 返回要渲染在页面上的确认框,和 `allowLeave()`:保存成功后自己要跳走时先调它,免得拦自己。
 */
export function useUnsavedChangesGuard(dirty: boolean): {
  dialog: ReactNode
  allowLeave: () => void
} {
  const { t } = useTranslation('common')
  // 拦不拦在跳转发生时才问:用 ref 拿最新值,不用等重渲染重新登记拦截。
  const dirtyRef = useRef(dirty)
  useEffect(() => {
    dirtyRef.current = dirty
  }, [dirty])
  const leavingRef = useRef(false)

  const blocker = useBlocker({
    enableBeforeUnload: () => dirtyRef.current && !leavingRef.current,
    shouldBlockFn: ({ current, next }) =>
      dirtyRef.current && !leavingRef.current && current.pathname !== next.pathname,
    withResolver: true,
  })

  const dialog = (
    <AlertDialog
      disablePointerDismissal
      open={blocker.status === 'blocked'}
      onOpenChange={open => {
        if (!open) {
          blocker.reset?.()
        }
      }}
    >
      <AlertDialogPopup size='sm'>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('unsavedChanges.title')}</AlertDialogTitle>
          <AlertDialogDescription>{t('unsavedChanges.description')}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant='outline' onClick={() => blocker.reset?.()}>
            {t('unsavedChanges.stay')}
          </Button>
          <Button variant='destructive' onClick={() => blocker.proceed?.()}>
            {t('unsavedChanges.leave')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  )

  const allowLeave = useCallback(() => {
    leavingRef.current = true
  }, [])

  return { allowLeave, dialog }
}
