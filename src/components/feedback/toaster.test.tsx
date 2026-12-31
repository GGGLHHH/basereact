// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { toast } from 'sonner'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Toaster } from './toaster'

type LoadIcons = ComponentProps<typeof Toaster>['loadIcons']

const ICONS = { TOAST_ICONS: { error: <svg data-testid='error-icon' /> } }

afterEach(() => {
  act(() => {
    toast.dismiss()
  })
  cleanup()
})

describe('toaster', () => {
  it('fetches the status icons on the first interaction, once', async () => {
    const loadIcons = vi.fn<LoadIcons>().mockResolvedValue(ICONS)
    render(<Toaster loadIcons={loadIcons} />)
    expect(loadIcons).not.toHaveBeenCalled()

    fireEvent.pointerDown(document.body)
    fireEvent.keyDown(document.body, { key: 'a' })
    expect(loadIcons).toHaveBeenCalledTimes(1)

    // 图标已经在手:弹出来就带着。
    await act(async () => {
      await Promise.resolve()
      toast.error('Nope')
    })
    expect(await screen.findByText('Nope')).toBeTruthy()
    expect(screen.getByTestId('error-icon')).toBeTruthy()
  })

  it('shows a toast that comes before the icons, and adds the icon when it arrives', async () => {
    const loadIcons = vi.fn<LoadIcons>().mockResolvedValue(ICONS)
    render(<Toaster loadIcons={loadIcons} />)
    act(() => {
      toast.error('Nope')
    })

    expect(await screen.findByText('Nope')).toBeTruthy()
    expect(await screen.findByTestId('error-icon')).toBeTruthy()
    expect(loadIcons).toHaveBeenCalledTimes(1)
  })

  it('gives up after one failure until there is a toast to show', async () => {
    const loadIcons = vi.fn<LoadIcons>().mockRejectedValue(new Error('404'))
    render(<Toaster loadIcons={loadIcons} />)
    // 发过新版,旧块没了:在登录页打一串字,不能每个键都去要一次(要不到时服务端每次都得渲染整张 404 页)。
    for (const key of 'someone@example.com') {
      // oxlint-disable-next-line no-await-in-loop -- 上一次失败要先落定,下一个键才看得出会不会又去取
      await act(async () => {
        fireEvent.keyDown(document.body, { key })
        fireEvent.pointerDown(document.body)
        fireEvent.focusIn(document.body)
        await Promise.resolve()
      })
    }
    expect(loadIcons).toHaveBeenCalledTimes(1)
  })

  it('still says what happened when the icons cannot be loaded, and tries again with the next toast', async () => {
    const loadIcons = vi
      .fn<LoadIcons>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(ICONS)
    render(<Toaster loadIcons={loadIcons} />)
    fireEvent.pointerDown(document.body)
    await act(() => Promise.resolve())

    act(() => {
      toast.error('First')
    })
    expect(await screen.findByText('First')).toBeTruthy()
    expect(screen.queryByTestId('error-icon')).toBeNull()
    expect(loadIcons).toHaveBeenCalledTimes(2)

    act(() => {
      toast.error('Second')
    })
    expect(await screen.findByText('Second')).toBeTruthy()
    expect(await screen.findAllByTestId('error-icon')).toHaveLength(2)
    expect(loadIcons).toHaveBeenCalledTimes(3)
  })
})
