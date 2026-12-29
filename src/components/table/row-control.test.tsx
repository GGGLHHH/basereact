// @vitest-environment happy-dom

import type { DataTableColumn } from '@gedatou/cadenza-ui'
import { TooltipProvider } from '@gedatou/cadenza-ui'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AutoFitDataTable } from './auto-fit-data-table'
import { RowActionButton } from './row-action-button'

const open = vi.fn()

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

function renderRow(control: ReactNode) {
  const columns: DataTableColumn<{ id: string }>[] = [
    { cell: ({ id }) => id, header: 'Name', id: 'name', rowHeader: true },
    { cell: () => control, header: 'Control', id: 'control' },
  ]
  render(
    <AutoFitDataTable
      aria-label='rows'
      columns={columns}
      getRowId={({ id }) => id}
      items={[{ id: 'one' }]}
      onRowAction={open}
    />,
  )
}

/** 浏览器里 pointer-events: none 的按钮点不着,点到的是它外面那一层。 */
function clickThrough(button: HTMLElement) {
  fireEvent.click(button.parentElement!)
}

describe('controls inside a clickable row', () => {
  it('opens the row when the row itself is clicked', () => {
    renderRow(null)
    fireEvent.click(screen.getByText('one'))
    expect(open).toHaveBeenCalledOnce()
  })

  it('runs an action without opening the row, by mouse and by keyboard', () => {
    const press = vi.fn()
    renderRow(<RowActionButton icon='x' label='edit' onPress={press} />)
    const button = screen.getByRole('button', { name: 'edit' })
    fireEvent.keyDown(button, { key: 'Enter' })
    fireEvent.click(button)
    expect(press).toHaveBeenCalledOnce()
    expect(open).not.toHaveBeenCalled()
  })

  it('explains itself with our own tooltip, not the native one', async () => {
    renderRow(
      <TooltipProvider delay={0}>
        <RowActionButton icon='x' label='edit' onPress={vi.fn()} />
        <RowActionButton disabledReason='in use' icon='y' label='delete' onPress={vi.fn()} />
      </TooltipProvider>,
    )
    const edit = screen.getByRole('button', { name: 'edit' })
    const remove = screen.getByRole('button', { name: 'delete' })
    expect(document.querySelector('[title]')).toBeNull()
    fireEvent.mouseEnter(edit)
    fireEvent.mouseMove(edit)
    expect(await screen.findByText('edit')).toBeTruthy()
    // 置灰的按钮自己收不到鼠标事件:提示挂在外面一层上。
    fireEvent.mouseEnter(remove.parentElement!)
    fireEvent.mouseMove(remove.parentElement!)
    expect(await screen.findByText('in use')).toBeTruthy()
  })

  it('does nothing when a disabled or busy action is clicked', () => {
    renderRow(
      <>
        <RowActionButton disabledReason='in use' icon='x' label='delete' onPress={vi.fn()} />
        <RowActionButton pending icon='y' label='copy' onPress={vi.fn()} />
      </>,
    )
    clickThrough(screen.getByRole('button', { name: 'delete' }))
    clickThrough(screen.getByRole('button', { name: 'copy' }))
    expect(open).not.toHaveBeenCalled()
  })
})
