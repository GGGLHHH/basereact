import type {
  DefaultError,
  QueryClient,
  QueryExecuteOptions,
  QueryKey,
  QueryMeta,
} from '@tanstack/react-query'
import { noop } from '@tanstack/react-query'

import type { ApiRequestOptions } from '@/lib/api-client'
import { ApiErrorClass, AUTH_PROBE_HEADER, TENANT_REQUIRED_CODE } from '@/lib/api-client'

// 路由 loader 里取数用的。loader 有两种触发:真的进页;鼠标停在链接上(`defaultPreload: 'intent'`)。
//
// 悬停的那次必须带探针头(AUTH_PROBE_HEADER):不带的话,会话过期或没有组织时,光悬停就会把人拽去登录页。
// 是不是悬停记在查询的 meta 上,queryFn 从它的入参里拿:`queryFn: ({ meta }) => listXxx({ … }, probeHeaders(meta))`。
// 页面一挂上,查询的选项就换成页面的(没有这个标记),所以标记还在 = 从悬停到现在没有页面用过它。

/** 悬停取来的,多久以内点进来直接用。再久就先显示它、同时重取一次:以前点进来总是现取的,不能显示几分钟前的样子。 */
const HOVERED_FRESH_MS = 10_000

type RouteQueryOptions<TData, TKey extends QueryKey> = QueryExecuteOptions<
  TData,
  DefaultError,
  TData,
  TData,
  TKey
>

interface Trigger {
  /** 照抄 loader 的入参:true = 悬停触发的预取。 */
  preload: boolean
}

export function probeHeaders(meta: QueryMeta | undefined): Pick<ApiRequestOptions, 'headers'> {
  return meta?.isProbe === true ? { headers: { [AUTH_PROBE_HEADER]: '1' } } : {}
}

/** 这两种失败,探针只报错;页面自己的请求会带人去登录页 / 「还没加入任何组织」。 */
function leadsElsewhere(error: unknown): boolean {
  return (
    error instanceof ApiErrorClass && (error.status === 401 || error.code === TENANT_REQUIRED_CODE)
  )
}

/** 取数并等它(详情页:内容要等它才画得出来)。 */
export function queryForRoute<TData, TKey extends QueryKey>(
  queryClient: QueryClient,
  options: RouteQueryOptions<TData, TKey>,
  { preload }: Trigger,
): Promise<TData> {
  if (preload) {
    return queryClient.query({ ...options, meta: { isProbe: true } })
  }
  const query = queryClient.getQueryCache().find({ exact: true, queryKey: options.queryKey })
  if (query?.meta?.isProbe !== true) {
    return queryClient.query(options)
  }
  const isUnderway = query.state.fetchStatus !== 'idle'
  return queryClient.query({ ...options, staleTime: HOVERED_FRESH_MS }).catch((error: unknown) => {
    // 接上的是悬停发出去的那次:探针不跳转,要由页面自己的请求来。
    if (isUnderway && leadsElsewhere(error)) {
      return queryClient.query(options)
    }
    throw error
  })
}

/**
 * 只发出去,不等(列表页):页面照旧自己显示加载,挂上时是同一个 key,接着用这次请求;失败也由页面自己重取、自己显示。
 * 在 loader 里等列表的话,翻页会停在旧的一页上不动。
 *
 * 页面正显示着的不碰:切语言会让当前页的 loader 重跑一遍。替它重取的话,没有结果的(账号还没有资料,404)会回到
 * 「加载中」,照着它画的表单卸掉,没保存的输入就没了。
 */
export function startForRoute<TData, TKey extends QueryKey>(
  queryClient: QueryClient,
  options: RouteQueryOptions<TData, TKey>,
  trigger: Trigger,
): void {
  const query = queryClient.getQueryCache().find({ exact: true, queryKey: options.queryKey })
  if (query?.isActive() !== true) {
    queryForRoute(queryClient, options, trigger).catch(noop)
  }
}
