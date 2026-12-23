import type { DataTableColumn } from '@gedatou/cadenza-ui'
import { describe, expect, it } from 'vitest'

import { DEFAULT_COLUMN_MAX_WIDTH, withColumnDefaults } from './column-defaults'

const cell = () => null

describe('withColumnDefaults', () => {
  it('caps columns that set no width, and lets every cell break long words and clip', () => {
    const columns: DataTableColumn<unknown>[] = [
      { id: 'name', header: 'name', cell },
      { id: 'status', header: 'status', cell, width: 100 },
      { id: 'note', header: 'note', cell, maxWidth: 200, className: 'text-right' },
    ]
    const [name, status, note] = withColumnDefaults(columns)
    expect(name).toMatchObject({
      maxWidth: DEFAULT_COLUMN_MAX_WIDTH,
      className: 'overflow-hidden wrap-anywhere',
    })
    expect(status?.maxWidth).toBeUndefined()
    expect(status?.width).toBe(100)
    expect(note).toMatchObject({
      maxWidth: 200,
      className: 'overflow-hidden wrap-anywhere text-right',
    })
  })
})
