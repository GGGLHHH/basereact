import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { vi } from 'vitest'

import type { PageInfo } from '@/generated/api-types'

// 分页列表的缓存测试共用的几样,都要配合假时钟(vi.useFakeTimers)。

interface Page<T> {
  items: T[]
  page_info: PageInfo
}

interface PageRequest {
  page?: number
  q?: string
  size?: number
}

/** 后端的发件箱 1 秒轮一次,写完大约这么久,读搜索投影的列表才看得到。 */
const PROJECTED_AFTER_MS = 1000

/**
 * 假后端里读搜索投影的列表(生产上的账号、成员列表):写完过 `lag` 毫秒才变。
 * 没接搜索的开发环境写完立刻看得到,在那上面试不出「写完马上重取,取到的还是旧的」。
 */
export function projectedList<T extends { id: string; username: string }>(
  initial: readonly T[],
  lag = PROJECTED_AFTER_MS,
) {
  let rows = [...initial]
  return {
    read: ({ page = 1, q, size = 20 }: PageRequest = {}): Page<T> => {
      const matches = q === undefined ? rows : rows.filter(row => row.username.includes(q))
      return {
        items: matches.slice((page - 1) * size, page * size),
        page_info: {
          mode: 'offset',
          page,
          size,
          total: matches.length,
          total_pages: Math.ceil(matches.length / size),
        },
      }
    },
    write: (change: (rows: readonly T[]) => T[]): void => {
      setTimeout(() => {
        rows = change(rows)
      }, lag)
    },
  }
}

export async function wait(ms: number): Promise<void> {
  await act(() => vi.advanceTimersByTimeAsync(ms))
}

/** 写一次,等页面跟着缓存更新(查询库攒到下一轮才通知组件)。 */
export async function write(mutation: () => Promise<unknown>): Promise<void> {
  await act(mutation)
  await wait(0)
}

/** 一个标签页:有自己的查询缓存,取来的数据和线上一样 5 分钟内算新鲜。 */
export function openTab() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { refetchOnWindowFocus: false, retry: false, staleTime: 5 * 60_000 },
    },
  })
  function wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
  const mount = <T,>(useHook: () => T) => renderHook(useHook, { wrapper })
  return {
    client,
    mount,
    show: (ui: ReactNode) => render(ui, { wrapper }),
    /** 打开一个列表页,看它显示的是什么。 */
    open: async <T extends { username: string }>(useList: () => { data: Page<T> | undefined }) => {
      const { result, unmount } = mount(useList)
      await wait(0)
      const rows = () => result.current.data?.items ?? []
      return {
        close: unmount,
        rows,
        shown: () => {
          const info = result.current.data?.page_info
          return {
            names: rows().map(row => row.username),
            total: info?.mode === 'offset' ? info.total : undefined,
          }
        },
      }
    },
    use: <T,>(useHook: () => T) => mount(useHook).result.current,
  }
}
