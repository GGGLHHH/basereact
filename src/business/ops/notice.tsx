import { cn } from '@gedatou/cadenza-ui'
import type { ReactNode } from 'react'

interface NoticeProps {
  children?: ReactNode
  title: ReactNode
  tone?: 'default' | 'destructive'
}

/** 页面里的一条提示(没配好、连不上、密钥解不开……)。 */
export function Notice({ children, title, tone = 'default' }: NoticeProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-1 rounded-lg border p-3 text-sm',
        tone === 'destructive' && 'border-destructive/50 text-destructive',
      )}
      role={tone === 'destructive' ? 'alert' : 'status'}
    >
      <p className='font-medium'>{title}</p>
      {children === undefined ? null : <div className='text-muted-foreground'>{children}</div>}
    </div>
  )
}
