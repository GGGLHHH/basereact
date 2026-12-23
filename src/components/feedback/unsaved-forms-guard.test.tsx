// @vitest-environment happy-dom

import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { use, useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'

import { DirtyFormsContext, useReportDirty } from './dirty-forms'
import { withUnsavedFormsGuard } from './with-unsaved-forms-guard'

afterEach(cleanup)

function EditPage() {
  const [text, setText] = useState('')
  const keeper = use(DirtyFormsContext)
  useReportDirty(text !== '')
  return (
    <>
      <input aria-label='Name' value={text} onChange={event => setText(event.target.value)} />
      <button type='button' onClick={() => keeper?.allowLeave?.()}>
        Saved
      </button>
    </>
  )
}

async function renderEdit() {
  const root = createRootRoute()
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: ['/edit'] }),
    routeTree: root.addChildren([
      createRoute({
        component: withUnsavedFormsGuard(EditPage),
        getParentRoute: () => root,
        path: '/edit',
      }),
      createRoute({ component: () => 'List page', getParentRoute: () => root, path: '/list' }),
    ]),
  })
  render(<RouterProvider router={router as never} />)
  const input = await screen.findByLabelText('Name')
  return {
    leave: () => void router.navigate({ to: '/list' as never }),
    type: (value: string) => fireEvent.change(input, { target: { value } }),
  }
}

async function answer(name: string) {
  return fireEvent.click(
    within(await screen.findByRole('alertdialog')).getByRole('button', { name }),
  )
}

describe('UnsavedFormsGuard', () => {
  it('lets go at once while nothing was changed', async () => {
    const page = await renderEdit()
    page.leave()
    expect(await screen.findByText('List page')).toBeTruthy()
  })

  it('asks before leaving with a change: stay keeps it, leave goes on', async () => {
    const page = await renderEdit()
    page.type('new')
    page.leave()
    await answer('Keep editing')
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(screen.getByLabelText('Name')).toHaveProperty('value', 'new')

    page.leave()
    await answer('Leave')
    expect(await screen.findByText('List page')).toBeTruthy()
  })

  it('does not stop the page from moving on after it saved', async () => {
    const page = await renderEdit()
    page.type('new')
    fireEvent.click(screen.getByRole('button', { name: 'Saved' }))
    page.leave()
    expect(await screen.findByText('List page')).toBeTruthy()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })
})
