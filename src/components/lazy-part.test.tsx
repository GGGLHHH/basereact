// @vitest-environment happy-dom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentType, ReactNode } from 'react'
import { useLayoutEffect, useRef } from 'react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { reportClientError } from '@/lib/error-reporting'

import { lazyPart, usePrefetch } from './lazy-part'

vi.mock('@/lib/error-reporting', () => ({ reportClientError: vi.fn() }))

interface Module {
  default: ComponentType<{ label: string }>
}

function Plot({ label }: { label: string }) {
  return <p>{label}</p>
}

const offline = new TypeError('Failed to fetch dynamically imported module: /assets/plot.js')

/** 记下第一次露面时是什么样子;之后补上的不算。 */
function FirstLook({
  children,
  onScreen,
}: {
  children: ReactNode
  onScreen: (html: string) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => onScreen(ref.current!.innerHTML), [onScreen])
  return <div ref={ref}>{children}</div>
}

/** 由测试决定每一次取什么时候到、到不到。 */
function chunk() {
  const requests: { fail: (error: Error) => void; arrive: () => void }[] = []
  const load = vi.fn<() => Promise<Module>>(
    () =>
      new Promise((resolve, reject) => {
        requests.push({ arrive: () => resolve({ default: Plot }), fail: reject })
      }),
  )
  const settle = (request: 'arrive' | 'fail') =>
    act(async () => {
      const latest = requests.at(-1)!
      if (request === 'arrive') latest.arrive()
      else latest.fail(offline)
      await Promise.resolve()
    })
  return { arrive: () => settle('arrive'), fail: () => settle('fail'), load }
}

const reload = vi.fn<() => void>()

beforeEach(() => {
  sessionStorage.clear()
  vi.spyOn(window.location, 'reload').mockImplementation(reload)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.mocked(reportClientError).mockReset()
  reload.mockReset()
})

describe('lazyPart', () => {
  it('fetches as soon as the page code runs, and is there from the first frame once it is here', async () => {
    const { arrive, load } = chunk()
    const Part = lazyPart(load, { className: 'h-36 w-full' })
    // 还没有人画它:悬停菜单时页面的代码就下了,它得跟着一起。
    expect(load).toHaveBeenCalledTimes(1)

    await arrive()
    const onScreen = vi.fn<(html: string) => void>()
    render(
      <FirstLook onScreen={onScreen}>
        <Part label='plot' />
      </FirstLook>,
    )
    expect(onScreen).toHaveBeenCalledExactlyOnceWith('<p>plot</p>')
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('holds its place, at its size, until the code arrives', async () => {
    const { arrive, load } = chunk()
    const Part = lazyPart(load, { className: 'h-36 w-full', pending: <i>…</i> })
    const { container } = render(<Part label='plot' />)
    expect(container.firstElementChild?.className).toBe('h-36 w-full')
    expect(container.textContent).toBe('…')

    await arrive()
    expect(container.innerHTML).toBe('<p>plot</p>')
  })

  it('keeps a failure to itself and brings the part back on retry, everywhere it is shown', async () => {
    const { arrive, fail, load } = chunk()
    const Part = lazyPart(load, { className: 'h-36 w-full' })
    render(
      <>
        <p>12 requests</p>
        <Part label='requests' />
        <Part label='errors' />
      </>,
    )
    await fail()
    expect(screen.getByText('12 requests')).toBeTruthy()
    expect(screen.getAllByText('Load failed')).toHaveLength(2)
    expect(reportClientError).toHaveBeenCalledExactlyOnceWith('render', offline)

    fireEvent.click(screen.getAllByRole('button', { name: 'Retry' })[0]!)
    expect(screen.queryByText('Load failed')).toBeNull()
    await arrive()
    expect(screen.getByText('requests')).toBeTruthy()
    expect(screen.getByText('errors')).toBeTruthy()
    expect(load).toHaveBeenCalledTimes(2)
    expect(reload).not.toHaveBeenCalled()
  })

  it('tries again by itself when the page is left and opened again', async () => {
    const { arrive, fail, load } = chunk()
    const Part = lazyPart(load, { className: 'h-36' })
    render(<Part label='plot' />)
    await fail()
    cleanup()

    render(<Part label='plot' />)
    expect(screen.queryByText('Load failed')).toBeNull()
    expect(load).toHaveBeenCalledTimes(2)
    await arrive()
    expect(screen.getByText('plot')).toBeTruthy()
  })

  it('does not report a failure from before anyone looked: it is fetched again', async () => {
    const { arrive, fail, load } = chunk()
    const Part = lazyPart(load, { className: 'h-36' })
    await fail()

    render(<Part label='plot' />)
    expect(screen.queryByText('Load failed')).toBeNull()
    expect(load).toHaveBeenCalledTimes(2)
    await arrive()
    expect(screen.getByText('plot')).toBeTruthy()
  })

  it('reloads the page, once, when a retry fails too: a new release removed the old file', async () => {
    const { fail, load } = chunk()
    const Part = lazyPart(load, { className: 'h-36' })
    render(<Part label='plot' />)
    await fail()
    expect(reload).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await fail()
    expect(reload).toHaveBeenCalledTimes(1)

    // 刷新过还是取不到(网关挡着),就停在「加载失败」,不来回刷。
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await fail()
    expect(reload).toHaveBeenCalledTimes(1)
    expect(screen.getByText('Load failed')).toBeTruthy()
  })

  it('leaves a hidden part alone until the page is drawn and idle', async () => {
    const idle: (() => void)[] = []
    vi.stubGlobal('requestIdleCallback', (task: () => void) => idle.push(task))
    vi.stubGlobal('cancelIdleCallback', () => {})
    const { arrive, load } = chunk()
    const Form = lazyPart(load, { className: 'min-h-40', isHidden: true })
    function Dialog({ open }: { open: boolean }) {
      usePrefetch(Form)
      return open ? <Form label='form' /> : null
    }
    const view = render(<Dialog open={false} />)
    expect(load).not.toHaveBeenCalled()

    for (const task of idle) task()
    expect(load).toHaveBeenCalledTimes(1)
    await arrive()
    view.rerender(<Dialog open />)
    expect(view.container.innerHTML).toBe('<p>form</p>')
  })

  it('hydrates over the server markup even when the code got here first', async () => {
    const { arrive, load } = chunk()
    const Part = lazyPart(load, { className: 'h-36' })
    const container = document.createElement('div')
    container.innerHTML = renderToString(<Part label='plot' />)
    expect(container.innerHTML).toBe('<div class="h-36"></div>')
    document.body.append(container)
    await arrive()

    const complain = vi.spyOn(console, 'error')
    render(<Part label='plot' />, { container, hydrate: true })
    expect(container.innerHTML).toBe('<p>plot</p>')
    expect(complain).not.toHaveBeenCalled()
    container.remove()
  })
})
