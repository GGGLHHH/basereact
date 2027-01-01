import type { PageTiming } from '@/generated/api-types'

/**
 * 页面打开时间:每打开一次网页(不是站内跳转),把「主要内容出来用了多久」(LCP)报一次
 * (`POST /api/v1/public/page-timings`),在后台「系统监控 → 应用」按页面看。
 *
 * - 只在生产构建里开;浏览器不支持就不报;
 * - 只报路由模板(如 `/admin/users/$userId`)和毫秒数,不带实际地址、账号;
 * - 用户一操作(点击、按键)浏览器就不再更新 LCP,页面隐藏、关掉时也定下来了:在最早的那一刻报;都没发生就 {@link SETTLED_MS} 后报;
 * - 在后台标签页里打开的不算:浏览器不画它,切过来才画,量出来的是用户什么时候切过来。
 */

const ENDPOINT = '/api/v1/public/page-timings'
/** 打开之后过这么久,主要内容早该出来了。 */
export const SETTLED_MS = 10_000

export interface PageTimingEnvironment {
  /** 开始收 LCP,每来一个更大的内容调一次;返回停止函数。浏览器不支持时返回 null。 */
  observe: (onPaint: (startTime: number) => void) => (() => void) | null
  isHidden: () => boolean
  send: (timing: PageTiming) => void
}

/** 盯着这一次打开;返回停止函数(还没报的就不报了)。 */
export function trackPageLoad(page: string, environment: PageTimingEnvironment): () => void {
  if (environment.isHidden()) {
    return () => {
      // 没开始,没有要停的。
    }
  }
  let largest: number | undefined
  const disconnect = environment.observe(startTime => {
    largest = startTime
  })
  const listening = new AbortController()

  function stop() {
    listening.abort()
    disconnect?.()
  }
  function report() {
    stop()
    if (largest !== undefined) {
      environment.send({ load_ms: Math.round(largest), page })
    }
  }

  if (disconnect === null) return stop
  const { signal } = listening
  const timer = setTimeout(report, SETTLED_MS)
  signal.addEventListener('abort', () => clearTimeout(timer))
  // 捕获阶段:页面自己的处理函数拦下事件也收得到。
  for (const type of ['pointerdown', 'keydown'] as const) {
    window.addEventListener(type, report, { capture: true, signal })
  }
  window.addEventListener('pagehide', report, { signal })
  document.addEventListener(
    'visibilitychange',
    () => {
      if (environment.isHidden()) report()
    },
    { signal },
  )
  return stop
}

const browserEnvironment: PageTimingEnvironment = {
  observe: onPaint => {
    if (
      typeof PerformanceObserver === 'undefined' ||
      !PerformanceObserver.supportedEntryTypes.includes('largest-contentful-paint')
    ) {
      return null
    }
    const observer = new PerformanceObserver(list => {
      const latest = list.getEntries().at(-1)
      if (latest !== undefined) onPaint(latest.startTime)
    })
    // buffered:在挂上监听之前画的也要。
    observer.observe({ buffered: true, type: 'largest-contentful-paint' })
    return () => observer.disconnect()
  },
  isHidden: () => document.visibilityState === 'hidden',
  send: timing => {
    // 走 fetch keepalive,不用 sendBeacon:页面关掉时一样送得出去,而且不和错误上报抢 beacon 的额度。
    void fetch(ENDPOINT, {
      body: JSON.stringify(timing),
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      keepalive: true,
      method: 'POST',
    }).catch(() => {
      // 报不上去就算了,少一个样本。
    })
  },
}

/** 这次网页打开报过没有:开发时组件会挂两次,热更新、换语言也可能重挂。 */
let isTracked = false

/** 客户端调一次;`page` = 打开的是哪个路由(模板)。返回停止函数。 */
export function installPageTiming(page: string | undefined): () => void {
  if (typeof window === 'undefined' || !import.meta.env.PROD || isTracked || page === undefined) {
    return () => {
      // 没开始,没有要停的。
    }
  }
  isTracked = true
  return trackPageLoad(page, browserEnvironment)
}
