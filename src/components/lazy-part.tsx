import type { ComponentType, ReactNode } from 'react'
import { useEffect, useSyncExternalStore } from 'react'

import { LoadFailed } from '@/components/load-failed'
import { reportClientError } from '@/lib/error-reporting'
import { whenIdle } from '@/lib/when-idle'

interface LazyPartOptions {
  /** 没到、没取到时占多大地方:给和那一块一样的宽高,到了页面不跳。 */
  className: string
  /** 一开始看不到的(弹窗里的表单):不和页面抢带宽,由弹窗用 {@link usePrefetch} 等页面空闲了再取。 */
  isHidden?: boolean
  /** 没到时显示什么;不给就空着。 */
  pending?: ReactNode
}

type LazyPart<P> = ComponentType<P> & { prefetch: () => void }

/**
 * 页面里可以晚一步到的一块(图表、弹窗里的表单):代码单独成文件,不挡着页面先出来。
 *
 *     const ActivityPlot = lazyPart(() => import('./activity-plot'), { className: 'h-66 w-full' })
 *
 * - 引用它的代码一执行就开始下(`isHidden` 的除外)。悬停菜单时页面的代码就下了,它跟着一起,点进去多半已经在手,和页面一起画出来。
 *   不用 `React.lazy`:代码在手也要先挂起一次,而 Suspense 的占位一露面,React 至少留它 300 毫秒。
 * - 一进页面就看得到的(图表),在路由的 `loader` 里也 `import()` 它一次,和页面的代码同时下:刚悬停就点的时候,
 *   等页面的代码到了才发现要它会晚一趟。
 * - 没取到(瞬断)只有这一块写「加载失败」,点「重试」再取;离开这一页再回来,会自己再取。
 */
export function lazyPart<P extends object>(
  load: () => Promise<{ default: ComponentType<P> }>,
  { className, isHidden = false, pending }: LazyPartOptions,
): LazyPart<P> {
  /** null = 还没到。 */
  let part: ComponentType<P> | 'failed' | null = null
  let fetching: Promise<unknown> | undefined
  const viewers = new Set<() => void>()

  function show(next: typeof part) {
    part = next
    for (const redraw of viewers) {
      redraw()
    }
  }

  /** 在手或者正在取的不重复取。没取到时交回那个错误。 */
  function fetchOnce(): Promise<unknown> {
    fetching ??= load().then(
      module => show(module.default),
      (error: unknown) => {
        fetching = undefined
        // 还没有人看着就不记:用到时会再取。
        if (viewers.size > 0) {
          show('failed')
          reportClientError('render', error)
        }
        return error
      },
    )
    return fetching
  }

  async function retry() {
    show(null)
    const error = await fetchOnce()
    if (error !== undefined) {
      reloadForNewRelease(error)
    }
  }

  function subscribe(redraw: () => void) {
    viewers.add(redraw)
    return () => {
      viewers.delete(redraw)
      if (viewers.size === 0 && part === 'failed') {
        part = null
      }
    }
  }

  const prefetch = () => {
    void fetchOnce()
  }
  if (!isHidden && !import.meta.env.SSR) {
    prefetch()
  }

  return Object.assign(
    (props: P) => {
      // 水合时按「没到」画,和服务端一致,紧接着换成在手的那份。
      const Part = useSyncExternalStore(
        subscribe,
        () => part,
        () => null,
      )
      useEffect(prefetch, [])

      if (Part === null) {
        return <div className={className}>{pending}</div>
      }
      if (Part === 'failed') {
        return <LoadFailed className={className} onRetry={() => void retry()} />
      }
      return <Part {...props} />
    },
    { prefetch },
  )
}

/** 放在一直挂着的组件里(弹窗本身):页面画出来、浏览器空闲了就先取好,点开时多半已经在手。 */
export function usePrefetch({ prefetch }: { prefetch: () => void }): void {
  useEffect(() => whenIdle(prefetch), [prefetch])
}

/**
 * 重试也取不到:多半是页面开着的时候发了新版,旧的那块已经没了,取多少次都一样。整页刷新一次换到新版
 * (路由器取不到页面的代码时也是这么做);同一块刷新过还是不行就不再刷,免得来回刷。
 */
function reloadForNewRelease(error: unknown) {
  const key = `lazy-part-reload:${error instanceof Error ? error.message : ''}`
  if (navigator.onLine && sessionStorage.getItem(key) === null) {
    sessionStorage.setItem(key, '1')
    window.location.reload()
  }
}
