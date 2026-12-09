import { QueryClient } from '@tanstack/react-query'
import { createRouter as createTanStackRouter } from '@tanstack/react-router'
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query'
import { I18nextProvider } from 'react-i18next'

import { setupI18n } from './i18n'
import { resolveLocale } from './i18n/request-locale'
import { globalRouter } from './lib/global-router'
import { ADMIN_SCROLL_SELECTOR } from './lib/scroll-ids'
import { RouterError } from './router-error'
import { routeTree } from './routeTree.gen'

export async function getRouter() {
  // 文案先装好再渲染:服务端直接出用户的语言,浏览器水合时文案已经在手,不会先闪一遍别的语言或 key。
  const i18n = await setupI18n(resolveLocale())

  // Per-request client: a module-level singleton would leak cache across SSR requests.
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        gcTime: 10 * 60 * 1000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          // ponytail: 4xx never retries, everything else once; steal
          // xchangeai-web's per-status list if a 5xx ever needs excluding
          if (error.status !== undefined && error.status !== 0 && error.status < 500) {
            return false
          }
          return failureCount < 1
        },
        staleTime: 5 * 60 * 1000,
      },
    },
  })

  const router = createTanStackRouter({
    routeTree,
    // 守卫探针等非 401/403 错误(网络抖动/5xx)从 beforeLoad 抛出时的兜底,
    // 不再落到 TanStack 无样式的内置错误页。
    defaultErrorComponent: RouterError,
    context: { i18n, queryClient },
    Wrap: ({ children }) => <I18nextProvider i18n={i18n}>{children}</I18nextProvider>,
    scrollRestoration: true,
    // 后台页面在壳里的 ScrollArea 内滚动(不是 window),新导航时它也要回顶。
    scrollToTopSelectors: ['window', ADMIN_SCROLL_SELECTOR],
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
  })

  setupRouterSsrQueryIntegration({ router, queryClient })

  if (typeof window !== 'undefined') {
    globalRouter.instance = router
  }

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: Awaited<ReturnType<typeof getRouter>>
  }
}
