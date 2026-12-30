// @vitest-environment happy-dom

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { Spinner as CadenzaSpinner } from '@gedatou/cadenza-ui'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { defined } from '@/lib/defined'

import { Spinner } from './spinner'

afterEach(cleanup)

const LOOK = ['viewBox', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin']

/** 决定画出来什么样的那些属性,和每一段的路径。 */
function drawing(svg: Element) {
  return {
    look: LOOK.map(name => svg.getAttribute(name)),
    segments: [...svg.querySelectorAll('path')].map(path => path.getAttribute('d')),
  }
}

describe('spinner', () => {
  it('draws the same thing as the cadenza spinner', () => {
    const { container: ours } = render(<Spinner />)
    const { container: library } = render(<CadenzaSpinner />)

    expect(drawing(ours.querySelector('svg')!)).toStrictEqual(
      drawing(library.querySelector('svg')!),
    )
  })

  it('is as big as the cadenza spinner, whatever size the caller asks for', () => {
    // 库里的尺寸写成 block-4 / inline-4,在样式表里排在 size-* 后面:调用方写 size-6 从来没有变大过。
    for (const className of [undefined, 'size-6', 'size-6 text-primary']) {
      const { container: ours } = render(<Spinner className={className} />)
      const { container: library } = render(<CadenzaSpinner {...defined({ className })} />)
      const classes = (root: Element) => root.querySelector('svg')!.getAttribute('class')
      expect(classes(ours)).toBe(classes(library))
    }
  })

  it('announces itself unless hidden next to visible text', () => {
    render(<Spinner />)
    expect(screen.getByRole('status', { name: 'Loading...' })).toBeTruthy()
    cleanup()

    render(<Spinner aria-hidden />)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('fades every segment in turn over one 1.2 s cycle, and stands still for reduced motion', () => {
    const { container } = render(<Spinner />)
    const paths = [...container.querySelectorAll('path')]

    expect(paths.map(path => path.style.animationDelay)).toStrictEqual([
      '-1.05s',
      '-0.8999999999999999s',
      '-0.75s',
      '-0.6s',
      '-0.44999999999999996s',
      '-0.3s',
      '-0.15s',
      '0s',
    ])
    for (const path of paths) {
      expect([...path.classList]).toStrictEqual([
        'animate-spinner-segment',
        'motion-reduce:animate-none',
      ])
    }
    const theme = readFileSync(join(import.meta.dirname, '../styles/theme.css'), 'utf8')
    expect(theme).toMatch(/--animate-spinner-segment: spinner-segment 1\.2s linear infinite;/)
  })
})
