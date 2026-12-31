// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { LightButton, LightLinkButton } from './light-button'
import { SpringButtonsContext } from './light-button-upgrade'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, ...props }: { children?: ReactNode; to: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}))

type Load = NonNullable<Parameters<typeof SpringButtonsContext>[0]['value']>

/** 由测试决定什么时候到(或取不到)的 cadenza 按钮。 */
function springs() {
  let arrive: () => Promise<void> = () => Promise.resolve()
  let fail: () => Promise<void> = () => Promise.resolve()
  const load: Load = () =>
    new Promise((resolve, reject) => {
      arrive = async () => {
        resolve(await import('./spring-buttons'))
      }
      fail = () => {
        reject(new Error('offline'))
        return Promise.resolve()
      }
    })
  return { arrive: () => act(() => arrive()), fail: () => act(() => fail()), load }
}

function renderIn(load: Load | undefined, children: ReactNode) {
  return render(<SpringButtonsContext value={load}>{children}</SpringButtonsContext>)
}

afterEach(cleanup)

describe('lightButton', () => {
  it('works right away as a native button and then becomes the cadenza one', async () => {
    const { arrive, load } = springs()
    const onClick = vi.fn<() => void>()
    renderIn(
      load,
      <LightButton size='lg' variant='outline' onClick={onClick}>
        Go
      </LightButton>,
    )
    const native = screen.getByRole('button', { name: 'Go' })
    fireEvent.click(native)
    expect(onClick).toHaveBeenCalledTimes(1)

    await arrive()
    const spring = screen.getByRole('button', { name: 'Go' })
    expect(spring).not.toBe(native)
    // 长得一样:除了过渡(弹簧那个自己管位移),样式类一个不多一个不少。
    const look = (element: Element) =>
      [...element.classList].filter(name => !name.startsWith('transition')).sort()
    expect(look(native)).toStrictEqual(look(spring))
    fireEvent.click(spring)
    expect(onClick).toHaveBeenCalledTimes(2)
  })

  it('leaves the button alone while it has the focus: swapping would lose it', async () => {
    const { arrive, load } = springs()
    renderIn(load, <LightButton>Go</LightButton>)
    const native = screen.getByRole('button', { name: 'Go' })
    act(() => native.focus())

    await arrive()
    expect(screen.getByRole('button', { name: 'Go' })).toBe(native)
    expect(document.activeElement).toBe(native)
  })

  it('keeps working when the cadenza button cannot be loaded or is not offered', async () => {
    const { fail, load } = springs()
    const onClick = vi.fn<() => void>()
    renderIn(load, <LightButton onClick={onClick}>Go</LightButton>)
    await fail()
    fireEvent.click(screen.getByRole('button', { name: 'Go' }))
    expect(onClick).toHaveBeenCalledTimes(1)
    cleanup()

    renderIn(undefined, <LightButton disabled>Go</LightButton>)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Go' }).disabled).toBe(true)
  })

  it('stays a link to the same place before and after the swap', async () => {
    const { arrive, load } = springs()
    renderIn(load, <LightLinkButton to='/admin/login'>Sign in</LightLinkButton>)
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/admin/login')

    await arrive()
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/admin/login')
  })
})
