// @vitest-environment happy-dom

import { QueryClient } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'

import { Route as AuthLogRoute } from './auth-log'
import { Route as MonitoringRoute } from './monitoring'

// 悬停菜单、点进页面时,路由器同时做两件事:下页面的代码、跑 loader。图表的代码在 loader 里一起要。等页面的代码到了、
// 执行了才发现要它们就晚了一趟:图表库约 100 KB,网慢的时候差半秒。
// (只导入路由文件的话页面的代码还没下,这里看到的就只有 loader 要的。)
const requested = vi.hoisted(() => new Set<string>())

vi.mock('./-auth-log/activity-plot', () => {
  requested.add('activity-plot')
  return { default: () => null }
})
vi.mock('./-auth-log/reason-pie', () => {
  requested.add('reason-pie')
  return { default: () => null }
})
vi.mock('./-monitoring/trend-plot', () => {
  requested.add('trend-plot')
  return { default: () => null }
})

/** loader 用得到的那几样入参;完整的要跑起整个路由器才有。 */
type Loader = (args: { cause: string; context: object; deps: object; preload: boolean }) => unknown

beforeEach(() => {
  requested.clear()
  vi.stubGlobal('fetch', () => new Promise(() => {}))
})

it.each([
  {
    charts: ['activity-plot', 'reason-pie'],
    deps: { page: 1, size: 20 },
    loader: AuthLogRoute.options.loader,
    name: 'auth log',
  },
  {
    charts: ['trend-plot'],
    deps: { range: '1h' },
    loader: MonitoringRoute.options.loader,
    name: 'monitoring',
  },
])(
  '$name asks for its charts along with the code of the page',
  async ({ charts, deps, loader }) => {
    const load = loader as unknown as Loader
    load({ cause: 'preload', context: { queryClient: new QueryClient() }, deps, preload: true })

    await vi.waitFor(() => expect([...requested].sort()).toStrictEqual(charts))
  },
)
