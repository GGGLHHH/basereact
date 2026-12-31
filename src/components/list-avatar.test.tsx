// @vitest-environment happy-dom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { ListAvatar } from './list-avatar'

afterEach(cleanup)

describe('listAvatar', () => {
  it('leaves the picture to the browser to fetch once the row scrolls near', () => {
    render(<ListAvatar alt='Ada' initials='AL' src='/api/v1/files/a1' />)
    // 一开始就在页面上:浏览器要看得到它在哪,才能决定现在取还是等滚到跟前。
    const image = document.querySelector('img')!

    expect(image.getAttribute('loading')).toBe('lazy')
    expect(image.getAttribute('decoding')).toBe('async')
    expect(image.getAttribute('src')).toBe('/api/v1/files/a1')
    expect(image.getAttribute('alt')).toBe('Ada')
    // 图到之前先看到首字母。
    expect(screen.getByText('AL')).toBeTruthy()
  })

  it('shows the initials alone when there is no picture', () => {
    for (const src of [null, undefined, '']) {
      render(<ListAvatar alt='Ada' initials='AL' src={src} />)
      expect(document.querySelector('img')).toBeNull()
      expect(screen.getByText('AL')).toBeTruthy()
      cleanup()
    }
  })
})
