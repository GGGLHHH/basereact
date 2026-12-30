// @vitest-environment happy-dom

import { ShieldCheckIcon } from '@gedatou/cadenza-icons'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { IconBadge } from './icon-badge'
import { HostHoverIcon } from './icon-motion'
import { RowActionButton } from './table/row-action-button'

// 动画控制器一挂上就会盯着图标在不在视口里(IntersectionObserver):被盯着的图标 = 接上了动画的图标。
const watched = new Set<Element>()

beforeEach(() => {
  watched.clear()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      disconnect() {}
      observe(element: Element) {
        watched.add(element)
      }
      unobserve() {}
    },
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('icons that play on hover', () => {
  it('leaves the icon of a row action still until the first hover, then keeps the same button', () => {
    const onPress = vi.fn<() => void>()
    render(
      <RowActionButton
        icon={<ShieldCheckIcon className='size-4' />}
        label='edit'
        onPress={onPress}
      />,
    )
    const button = screen.getByRole('button', { name: 'edit' })
    const drawing = button.querySelector('svg')?.outerHTML
    expect(watched.size).toBe(0)

    fireEvent.pointerEnter(button, { pointerType: 'mouse' })
    expect(watched.size).toBe(1)
    // 换掉的只有图标(静止时画得一样):焦点、按下去还没松开的这一次点击都在按钮上。
    expect(screen.getByRole('button', { name: 'edit' })).toBe(button)
    fireEvent.pointerLeave(button)
    expect(button.querySelector('svg')?.outerHTML).toBe(drawing)

    fireEvent.click(button)
    expect(onPress).toHaveBeenCalledOnce()
  })

  it('does not play for touch, which has no hover', () => {
    render(<RowActionButton icon={<ShieldCheckIcon />} label='edit' onPress={vi.fn()} />)
    const button = screen.getByRole('button', { name: 'edit' })
    fireEvent.pointerEnter(button, { pointerType: 'touch' })
    fireEvent.pointerLeave(button, { pointerType: 'touch' })
    expect(watched.size).toBe(0)
  })

  it('does the same for badges, with the icon as a direct child of the badge', () => {
    render(
      <IconBadge className='text-primary' icon={ShieldCheckIcon} iconClassName='opacity-60'>
        Admin
      </IconBadge>,
    )
    const badge = screen.getByText('Admin')
    expect(watched.size).toBe(0)

    for (const act of [fireEvent.pointerEnter, fireEvent.pointerLeave]) {
      act(badge, { pointerType: 'mouse' })
      // 徽章的样式按直接子元素给图标定大小([&>svg])。
      expect(badge.firstElementChild?.tagName).toBe('svg')
      expect(badge.firstElementChild?.getAttribute('class')).toContain('size-3 opacity-60')
    }
    expect(watched.size).toBe(1)
    expect(screen.getByText('Admin')).toBe(badge)
  })

  it('follows the closest button when the icon cannot be wrapped', () => {
    render(
      <button type='button'>
        Pick
        <span>
          <HostHoverIcon icon={ShieldCheckIcon} />
        </span>
      </button>,
    )
    const button = screen.getByRole('button', { name: 'Pick' })
    expect(watched.size).toBe(0)

    fireEvent.pointerLeave(button)
    expect(watched.size).toBe(0)
    fireEvent.pointerEnter(button, { pointerType: 'mouse' })
    expect(watched.size).toBe(1)
  })
})
