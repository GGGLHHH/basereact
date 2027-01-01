import { Dialog, DialogHeader, DialogTitle, ScrollArea } from '@gedatou/cadenza-ui'
import { useState } from 'react'

import { CopyButton } from '@/components/copy-button'
import { DialogPopup } from '@/components/feedback/dialog-popup'

export interface Statement {
  title: string
  text: string
}

/** 一条或几条 SQL 的全文。空 = 关着。 */
export function StatementDialog({
  title,
  statements,
  onClose,
}: {
  title: string
  statements: Statement[] | null
  onClose: () => void
}) {
  // 关闭动画放完之前内容还要在:不然弹窗先塌下去再淡出。
  const [last, setLast] = useState(statements)
  if (statements !== null && statements !== last) setLast(statements)
  return (
    <Dialog
      open={statements !== null}
      onOpenChange={open => {
        if (!open) onClose()
      }}
    >
      <DialogPopup className='sm:max-inline-3xl'>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className='flex min-w-0 flex-col gap-4'>
          {last?.map(({ title: name, text }) => (
            <section key={name} className='flex min-w-0 flex-col gap-2'>
              <div className='flex items-center justify-between gap-3'>
                <h3 className='text-sm text-muted-foreground'>{name}</h3>
                <CopyButton text={text} />
              </div>
              <ScrollArea
                className='rounded-md border border-border'
                viewportClassName='max-h-[50svh]'
              >
                <pre className='p-3 font-mono text-xs wrap-anywhere whitespace-pre-wrap'>
                  {text}
                </pre>
              </ScrollArea>
            </section>
          ))}
        </div>
      </DialogPopup>
    </Dialog>
  )
}
