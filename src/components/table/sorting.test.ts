import { describe, expect, it, vi } from 'vitest'

import { sortChangeHandler, toSortDescriptor } from './sorting'

describe('toSortDescriptor', () => {
  it('maps sort_by / order to the column and direction', () => {
    expect(
      toSortDescriptor({ order: 'desc', sort_by: 'updated_at' }, ['updated_at']),
    ).toStrictEqual({
      column: 'updated_at',
      direction: 'descending',
    })
    expect(toSortDescriptor({ order: 'asc', sort_by: 'updated_at' }, ['updated_at'])).toStrictEqual(
      {
        column: 'updated_at',
        direction: 'ascending',
      },
    )
  })

  it('marks no column when the sort field is not a sortable column of the table', () => {
    expect(toSortDescriptor({ order: 'desc', sort_by: 'created_at' }, ['added_at'])).toBeUndefined()
  })
})

describe('sortChangeHandler', () => {
  it('turns a header press into sort_by / order and goes back to page 1', () => {
    const update = vi.fn()
    sortChangeHandler(
      ['created_at', 'updated_at'],
      update,
    )({
      column: 'updated_at',
      direction: 'ascending',
    })
    expect(update).toHaveBeenCalledWith({ order: 'asc', page: 1, sort_by: 'updated_at' })

    sortChangeHandler(
      ['created_at', 'updated_at'],
      update,
    )({
      column: 'created_at',
      direction: 'descending',
    })
    expect(update).toHaveBeenLastCalledWith({ order: 'desc', page: 1, sort_by: 'created_at' })
  })

  it('ignores columns that are not sortable', () => {
    const update = vi.fn()
    sortChangeHandler(['added_at'], update)({ column: 'username', direction: 'ascending' })
    expect(update).not.toHaveBeenCalled()
  })
})
