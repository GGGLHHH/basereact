// @vitest-environment happy-dom

import { Button, DialogClose, DialogTitle } from '@gedatou/cadenza-ui'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { formProps, useAppForm } from '@/components/form'

import { FormDialog } from './form-dialog'

afterEach(cleanup)

const submit = vi.fn<(name: string) => void>()

function NameForm({ onDone }: { onDone: () => void }) {
  const form = useAppForm({
    defaultValues: { name: 'Old' },
    onSubmit: ({ value }) => {
      submit(value.name)
      onDone()
    },
  })
  return (
    <form {...formProps(form)}>
      <form.AppField name='name'>{field => <field.TextField label='Name' />}</form.AppField>
      <DialogClose render={<Button />}>Cancel</DialogClose>
      <form.AppForm>
        <form.SubmitButton>Save</form.SubmitButton>
      </form.AppForm>
    </form>
  )
}

function Page() {
  const [open, setOpen] = useState(true)
  return (
    <FormDialog open={open} onOpenChange={setOpen}>
      <DialogTitle>Edit</DialogTitle>
      <NameForm onDone={() => setOpen(false)} />
    </FormDialog>
  )
}

const gone = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
function typeName(value: string) {
  return fireEvent.change(screen.getByLabelText('Name'), { target: { value } })
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

describe('FormDialog', () => {
  it('closes at once while nothing was changed, and has nothing to save', async () => {
    render(<Page />)
    expect(screen.getByRole('button', { name: 'Save' })).toHaveProperty('disabled', true)
    press('Cancel')
    await gone()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('asks before throwing away a change, and keeps it when the answer is no', async () => {
    render(<Page />)
    typeName('New')
    press('Cancel')
    const ask = within(await screen.findByRole('alertdialog'))
    fireEvent.click(ask.getByRole('button', { name: 'Keep editing' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(screen.getByLabelText('Name')).toHaveProperty('value', 'New')

    press('Cancel')
    const again = within(await screen.findByRole('alertdialog'))
    fireEvent.click(again.getByRole('button', { name: 'Leave' }))
    await gone()
    expect(submit).not.toHaveBeenCalled()
  })

  it('does not ask after saving, nor once the change was taken back', async () => {
    const { unmount } = render(<Page />)
    typeName('New')
    press('Save')
    await gone()
    expect(submit).toHaveBeenCalledWith('New')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    unmount()

    render(<Page />)
    typeName('New')
    typeName('Old')
    press('Cancel')
    await gone()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })
})
