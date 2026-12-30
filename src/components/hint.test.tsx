// @vitest-environment happy-dom

import { Tooltip } from '@base-ui/react/tooltip'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { Hint } from './hint'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

/** 指针移上去,停住不动。 */
function hover(button: HTMLElement) {
  fireEvent.pointerEnter(button, { pointerType: 'mouse' })
  fireEvent.mouseEnter(button)
  fireEvent.mouseMove(button)
}

// 根文档直接用 Base UI 的 Provider(引 cadenza 的那个会把弹层代码带进每个页面的首屏)。
// 库里的提示要认得它:升级后库换了实现的话,全站提示会悄悄退回各自的默认延迟,这里先红。
it('takes its delay from the provider in the root document', async () => {
  render(
    <Tooltip.Provider delay={300}>
      <Hint text='Refresh the list'>
        <button type='button'>Refresh</button>
      </Hint>
      <Hint text='Export as CSV'>
        <button type='button'>Export</button>
      </Hint>
    </Tooltip.Provider>,
  )
  const [refresh, exportButton] = screen.getAllByRole('button')

  hover(refresh!)
  await wait(250)
  expect(screen.queryByText('Refresh the list')).toBeNull()
  await wait(100)
  expect(screen.getByText('Refresh the list')).toBeTruthy()

  // 挨着的下一个立刻换,不再等一遍。
  fireEvent.pointerLeave(refresh!)
  fireEvent.mouseLeave(refresh!, { relatedTarget: exportButton })
  hover(exportButton!)
  await wait(50)
  expect(screen.getByText('Export as CSV')).toBeTruthy()
})
