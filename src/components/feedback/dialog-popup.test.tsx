// @vitest-environment happy-dom

import { Dialog, DialogTitle } from '@gedatou/cadenza-ui'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'

import { DialogPopup } from './dialog-popup'

function NameForm({ initial }: { initial: string }) {
  const [name, setName] = useState(initial)
  return <input aria-label='Name' value={name} onChange={event => setName(event.target.value)} />
}

/** 列表页的写法:点哪一行,弹窗就装哪一行的表单。 */
function Page() {
  const [row, setRow] = useState<string | null>(null)
  return (
    <>
      <button type='button' onClick={() => setRow('first')}>
        Edit first
      </button>
      <button type='button' onClick={() => setRow('second')}>
        Edit second
      </button>
      <Dialog open={row !== null} onOpenChange={open => (open ? undefined : setRow(null))}>
        <DialogPopup>
          <DialogTitle>Edit</DialogTitle>
          {row === null ? null : <NameForm initial={row} />}
        </DialogPopup>
      </Dialog>
    </>
  )
}

afterEach(cleanup)

describe('DialogPopup', () => {
  it('starts a fresh form when reopened before the closing animation ends', () => {
    render(<Page />)
    fireEvent.click(screen.getByText('Edit first'))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'typed' } })
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    // 关闭动画还没放完,旧内容还挂着。
    expect(screen.getByLabelText('Name')).toHaveProperty('value', 'typed')

    fireEvent.click(screen.getByText('Edit second'))
    expect(screen.getByLabelText('Name')).toHaveProperty('value', 'second')
  })
})
