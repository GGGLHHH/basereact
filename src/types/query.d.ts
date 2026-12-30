import type { ApiErrorClass } from '@/lib/api-client'

declare module '@tanstack/react-query' {
  interface Register {
    defaultError: ApiErrorClass
    queryMeta: {
      /** 悬停触发的预取(lib/route-query.ts)。 */
      isProbe?: boolean
    }
  }
}
