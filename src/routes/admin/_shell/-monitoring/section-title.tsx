import type { ReactNode } from 'react'

export function SectionTitle({ title, extra }: { title: string; extra?: ReactNode }) {
  return (
    <div className='flex flex-wrap items-baseline justify-between gap-3'>
      <h2 className='text-xs font-medium tracking-[0.12em] text-muted-foreground uppercase'>
        {title}
      </h2>
      {extra != null ? <span className='text-xs text-muted-foreground'>{extra}</span> : null}
    </div>
  )
}
