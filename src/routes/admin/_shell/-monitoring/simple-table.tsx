import type { DataTableColumn } from '@gedatou/cadenza-ui'
import { DataTable, DataTableEmpty } from '@gedatou/cadenza-ui'
import type { ReactNode } from 'react'

import { SectionTitle } from './section-title'

export const NUMBER_COLUMN = 'text-right font-mono tabular-nums'

/** 带小标题、不分页的表。 */
export function SimpleTable<Row extends object>({
  title,
  extra,
  columns,
  items,
  getRowId,
  empty,
  maxHeight,
}: {
  title: string
  extra?: ReactNode
  columns: DataTableColumn<Row>[]
  items: Row[]
  getRowId: (row: Row) => string
  empty: string
  maxHeight?: number
}) {
  return (
    <section className='flex min-w-0 flex-col gap-3'>
      <SectionTitle extra={extra} title={title} />
      <DataTable
        aria-label={title}
        columns={columns}
        getRowId={getRowId}
        items={items}
        {...(maxHeight === undefined ? {} : { maxHeight })}
      >
        <DataTableEmpty>{empty}</DataTableEmpty>
      </DataTable>
    </section>
  )
}
