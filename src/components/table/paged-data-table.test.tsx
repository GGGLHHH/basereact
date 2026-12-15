// @vitest-environment happy-dom

import { DataTableEmpty } from '@gedatou/cadenza-ui'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PagedDataTable } from './paged-data-table'
import type { PagedTableProps } from './pagination'

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

interface Row {
  id: string
}

function renderTable(props: Partial<PagedTableProps<Row>>) {
  const onRetry = vi.fn<() => void>()
  render(
    <PagedDataTable<Row>
      aria-label='Rows'
      columns={[{ id: 'id', header: 'Id', cell: row => row.id }]}
      data={[]}
      isError={false}
      isLoading={false}
      limit={20}
      page={1}
      total={0}
      onLimitChange={() => {}}
      onPageChange={() => {}}
      onRetry={onRetry}
      {...props}
    >
      <DataTableEmpty>Nothing here</DataTableEmpty>
    </PagedDataTable>,
  )
  return { onRetry }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', MockResizeObserver)
})

afterEach(() => {
  vi.unstubAllGlobals()
  cleanup()
})

describe('pagedDataTable', () => {
  it("shows the caller's empty message when the request succeeded with no rows", () => {
    renderTable({})
    expect(screen.getByText('Nothing here')).toBeTruthy()
    expect(screen.queryByText('Load failed')).toBeNull()
  })

  it('shows a failure with a retry button instead of the empty message when the request failed', () => {
    const { onRetry } = renderTable({ isError: true })
    expect(screen.getByText('Load failed')).toBeTruthy()
    expect(screen.queryByText('Nothing here')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetry).toHaveBeenCalledOnce()
  })
})
