// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ComponentType } from 'react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { lazyPart } from '@/components/lazy-part'

import { FormDialog } from './form-dialog'
import { FormPending } from './form-pending'

function DemoForm() {
  return (
    <form>
      <input aria-label='Name' />
      <button type='submit'>Save</button>
    </form>
  )
}

function setup() {
  let arrive: () => void = () => {}
  const Form = lazyPart<object>(
    () =>
      new Promise<{ default: ComponentType }>(resolve => {
        arrive = () => resolve({ default: DemoForm })
      }),
    { className: 'min-h-40', pending: <FormPending /> },
  )
  function Page() {
    const [open, setOpen] = useState(false)
    return (
      <>
        <input aria-label='Search' />
        <button type='button' onClick={() => setOpen(true)}>
          Add
        </button>
        <FormDialog open={open} onOpenChange={setOpen}>
          <Form />
        </FormDialog>
      </>
    )
  }
  render(<Page />)
  const button = screen.getByRole('button', { name: 'Add' })
  button.focus()
  fireEvent.click(button)
  return {
    arrive: () =>
      act(async () => {
        arrive()
        await Promise.resolve()
      }),
    button,
  }
}

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      disconnect() {}
      observe() {}
      unobserve() {}
    },
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('a form that arrives after its dialog', () => {
  it('opens the dialog at once and hands the focus to the first field when it arrives', async () => {
    const { arrive } = setup()
    // 点了就有反应,焦点已经在弹窗里:接着打的字不会落到后面的搜索框。
    const dialog = screen.getByRole('dialog')
    expect(screen.getByRole('status', { name: 'Loading...' })).toBeTruthy()
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))

    await arrive()
    expect(document.activeElement).toBe(screen.getByLabelText('Name'))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('can be closed while waiting, and stays closed when the form arrives', async () => {
    const { arrive, button } = setup()
    const dialog = screen.getByRole('dialog')
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(button))

    await arrive()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(button)
  })
})
