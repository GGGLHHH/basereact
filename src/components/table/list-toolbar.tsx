import type { ReactNode } from 'react'

/** 列表上面一排:左边搜索、筛选,右边新建类的按钮(`actions`,主按钮放最后)。两边都没有就不占地方。 */
export function ListToolbar({
  actions = null,
  children = null,
}: {
  actions?: ReactNode
  children?: ReactNode
}) {
  return actions === null && children === null ? null : (
    <div className='flex flex-wrap items-center gap-2'>
      {children}
      {actions === null ? null : (
        <div className='ml-auto flex flex-wrap justify-end gap-2'>{actions}</div>
      )}
    </div>
  )
}
