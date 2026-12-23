// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { UrlSearchField } from './url-search-field'

afterEach(cleanup)

describe('UrlSearchField', () => {
  it('follows the url when it changes from outside', () => {
    const onCommit = vi.fn()
    const { rerender } = render(
      <UrlSearchField aria-label='Search' value='old' onCommit={onCommit} />,
    )
    const input = screen.getByRole('searchbox', { name: 'Search' })
    expect(input).toHaveProperty('value', 'old')

    rerender(<UrlSearchField aria-label='Search' value='new' onCommit={onCommit} />)
    expect(input).toHaveProperty('value', 'new')

    rerender(<UrlSearchField aria-label='Search' value={undefined} onCommit={onCommit} />)
    expect(input).toHaveProperty('value', '')
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('commits typed text after the debounce and keeps a trailing space', () => {
    vi.useFakeTimers()
    try {
      const onCommit = vi.fn()
      const { rerender } = render(
        <UrlSearchField aria-label='Search' value={undefined} onCommit={onCommit} />,
      )
      const input = screen.getByRole('searchbox', { name: 'Search' })
      fireEvent.change(input, { target: { value: 'abc ' } })
      vi.advanceTimersByTime(400)
      expect(onCommit).toHaveBeenLastCalledWith('abc')

      // URL 回填了提交的值:框里的字 trim 后一样,不动(不吃掉尾随空格)。
      rerender(<UrlSearchField aria-label='Search' value='abc' onCommit={onCommit} />)
      expect(input).toHaveProperty('value', 'abc ')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('UrlSearchField while typing', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  function setup(initial?: string) {
    const onCommit = vi.fn<(value: string | undefined) => void>()
    const field = (value: string | undefined) => (
      <UrlSearchField aria-label='Search' value={value} onCommit={onCommit} />
    )
    const { rerender } = render(field(initial))
    const input = screen.getByRole('searchbox', { name: 'Search' })
    return {
      input,
      onCommit,
      pause: () => {
        act(() => {
          vi.advanceTimersByTime(400)
        })
      },
      type: (value: string) => fireEvent.change(input, { target: { value } }),
      url: (value: string | undefined) => rerender(field(value)),
    }
  }

  it('keeps what is being typed when the url catches up with an older commit', () => {
    const { input, onCommit, pause, type, url } = setup()
    type('ab')
    pause()
    type('abc')
    url('ab')
    expect(input).toHaveProperty('value', 'abc')

    pause()
    expect(onCommit).toHaveBeenLastCalledWith('abc')
    type('abcd')
    pause()
    // 两次提交都在路上,先到的是旧的。
    url('abc')
    expect(input).toHaveProperty('value', 'abcd')
    url('abcd')
    expect(input).toHaveProperty('value', 'abcd')
  })

  it('still follows back and forward through values it committed itself', () => {
    const { input, pause, type, url } = setup()
    type('ab')
    pause()
    url('ab')
    url(undefined) // 后退
    expect(input).toHaveProperty('value', '')
    url('ab') // 前进
    expect(input).toHaveProperty('value', 'ab')
  })

  it('drops a pending commit when the url was changed from elsewhere', () => {
    const { input, onCommit, pause, type, url } = setup('old')
    type('typing')
    url(undefined) // 点了侧边栏
    expect(input).toHaveProperty('value', '')
    pause()
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('clears at once', () => {
    const { input, onCommit } = setup('old')
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(input).toHaveProperty('value', '')
    expect(onCommit).toHaveBeenCalledWith(undefined)
  })
})
