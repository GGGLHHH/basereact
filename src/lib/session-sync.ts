import type { QueryClient } from '@tanstack/react-query'
import { noop, notifyManager, QueryObserver } from '@tanstack/react-query'
import type { LinkProps } from '@tanstack/react-router'
import { useRouter } from '@tanstack/react-router'
import { useEffect, useSyncExternalStore } from 'react'

import { LOGIN_ROUTE } from '@/lib/api-client'
import { queryKeys } from '@/lib/query-keys'
import type { AuthSurface } from '@/lib/surface'
import { isAdminPath, surfaceOf } from '@/lib/surface'
import { PUBLIC_SITE } from '@/site'

/**
 * 多标签页会话同步(spec §6.1):会话(登录账号 + 当前租户)放在所有标签页共享的 cookie 里,
 * 前台、后台各一个(src/lib/surface.ts)。任何一个标签页改了某一边的会话 —— 切换组织、登录(可能换了
 * 账号 / 组织)、登出 —— 同一边其他标签页手里的缓存和页面就都属于上一个会话了。改了会话的标签页经
 * BroadcastChannel 广播 `session-changed`(带上是哪一边),同一边的其他标签页收到后按 reason 刷新
 * (见 useSessionSync);另一边的不动 —— 前台登出不把后台标签页踢回登录页。
 * 不做「每个标签页各自一个租户」。
 *
 * BroadcastChannel 只是不投回「发消息的那个 channel 实例」;本页的监听者是另一个实例,
 * 照样会收到本页自己的广播。所以每条消息带上本标签页的 senderId,监听者忽略自己发的 ——
 * 发送方自己的刷新由发起的 mutation 负责(见 api/auth.ts),不能再刷一次。
 */
export const SESSION_CHANNEL = 'basereact:session'

/** 会话怎么变的:登录 / 登出 / 切换当前组织。 */
export type SessionChangeReason = 'login' | 'logout' | 'tenant-switched'

interface SessionChangedMessage {
  type: 'session-changed'
  reason: SessionChangeReason
  /** 变的是哪一边的会话;另一边的标签页不理。 */
  surface: AuthSurface
  /** 发出广播的标签页(本模块实例)的 id,用来忽略自己的广播。 */
  senderId: string
}

const REASONS: ReadonlySet<unknown> = new Set<SessionChangeReason>([
  'login',
  'logout',
  'tenant-switched',
])

const SURFACES: ReadonlySet<unknown> = new Set<AuthSurface>(['admin', 'frontend'])

// 每个标签页(每次加载本模块)一个 id。
const TAB_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`

function isSessionChanged(data: unknown): data is SessionChangedMessage {
  return (
    typeof data === 'object' &&
    data !== null &&
    'type' in data &&
    data.type === 'session-changed' &&
    'reason' in data &&
    REASONS.has(data.reason) &&
    'surface' in data &&
    SURFACES.has(data.surface) &&
    'senderId' in data &&
    typeof data.senderId === 'string'
  )
}

// SSR / 老环境没有 BroadcastChannel:同步降级为不做(单标签页照常工作)。
function hasChannel(): boolean {
  return typeof BroadcastChannel !== 'undefined'
}

/** 通知其他标签页:`surface` 那一边的会话变了。用完即关,不留常驻句柄。 */
export function broadcastSessionChanged(reason: SessionChangeReason, surface: AuthSurface): void {
  if (!hasChannel()) {
    return
  }
  const channel = new BroadcastChannel(SESSION_CHANNEL)
  const message: SessionChangedMessage = {
    reason,
    senderId: TAB_ID,
    surface,
    type: 'session-changed',
  }
  channel.postMessage(message)
  channel.close()
}

/** 订阅其他标签页的会话变更(本标签页自己的广播被忽略);返回取消订阅。 */
function onSessionChanged(
  handler: (reason: SessionChangeReason, surface: AuthSurface) => void,
): () => void {
  if (!hasChannel()) {
    return () => {
      // 没订阅,没有要取消的。
    }
  }
  const channel = new BroadcastChannel(SESSION_CHANNEL)
  channel.onmessage = (event: MessageEvent) => {
    if (isSessionChanged(event.data) && event.data.senderId !== TAB_ID) {
      handler(event.data.reason, event.data.surface)
    }
  }
  return () => channel.close()
}

/**
 * 屏幕上正在用的查询,替页面先占住,返回放手的函数。
 *
 * 换了会话,后台壳要等新的权限回来才把页面重新挂上(见 -shell-layout.tsx 的 key),中间页面是卸掉的。它的列表这时
 * 已经按新会话发出去了,没人订阅就会被中止(列表都接了 signal),挂回来又得从头取一遍。
 */
function holdQueriesOnScreen(queryClient: QueryClient): () => void {
  const releases = queryClient
    .getQueryCache()
    .findAll({ type: 'active' })
    .map(({ options, queryKey }) =>
      new QueryObserver(queryClient, { ...options, enabled: false, queryKey }).subscribe(noop),
    )
  return () => {
    for (const release of releases) {
      release()
    }
  }
}

// 正在按新会话刷新的有几次:本页切着组织,可能又赶上别的标签页换会话。
let changesUnderway = 0
const changeListeners = new Set<() => void>()

function countChange(by: -1 | 1): void {
  changesUnderway += by
  // 和查询的变化排在一起通知。马上通知的话页面当场就卸,按新会话发的请求排在这一下重画后面,切换组织慢十几毫秒。
  notifyManager.schedule(() => {
    for (const listener of changeListeners) {
      listener()
    }
  })
}

function onChangeCounted(listener: () => void): () => void {
  changeListeners.add(listener)
  return () => {
    changeListeners.delete(listener)
  }
}

/**
 * 会话刚换,守卫还没按新会话判完。这期间后台壳不挂页面(见 -shell-layout.tsx):账号、权限各是一个请求,先回来的那个
 * 说明不了这一页还能不能看。先挂上的话,没权限的页面会闪出来,人已经在去别处的路上了,它还在发请求。
 */
export function useIsSessionChanging(): boolean {
  return useSyncExternalStore(
    onChangeCounted,
    () => changesUnderway > 0,
    () => false,
  )
}

/** 到它结束,守卫已经按新会话判完,该去的页面也换上了。 */
async function rerunGuard(router: { invalidate: () => Promise<unknown> }): Promise<void> {
  countChange(1)
  try {
    await router.invalidate()
  } finally {
    countChange(-1)
  }
}

/**
 * 会话仍在、但换了身份(切换组织 / 别处登录):让当前页面按新会话重新取数,同时让守卫按新会话重跑。
 *
 * 用 resetQueries 而不是 clear():clear() 把查询从缓存里删掉,已挂载的 useQuery 仍绑在被删的
 * 旧查询对象上,不重取、继续显示上一个会话的数据,直到组件碰巧重渲染;router.invalidate()
 * 只重跑守卫 / loader,不保证页面组件重渲染。resetQueries 把**所有**查询就地重置回无数据
 * (旧数据当场从页面消失,keepPreviousData 也拿不到旧行当占位),并立刻重取正在显示的那些;
 * 没挂载的下次用到时再取。router.invalidate() 让守卫按新会话重跑(新组织里没权限的页面会被转走),
 * 不用等上面那些取完:清空是当场做完的,守卫读不到上一个会话的数据。后台壳等守卫判完才把页面重新挂上
 * (见 useIsSessionChanging),指向旧行的弹窗等页面内状态一并丢掉。
 */
export async function refreshSession(
  queryClient: QueryClient,
  router: { invalidate: () => Promise<unknown> },
): Promise<void> {
  const release = holdQueriesOnScreen(queryClient)
  try {
    await Promise.all([queryClient.resetQueries(), rerunGuard(router)])
  } finally {
    release()
  }
}

/** 会话结束后能去的页面,都是匿名可达的(公开站的两个见 src/site.ts)。 */
export type SessionExit = Extract<
  LinkProps['to'],
  (typeof PUBLIC_SITE)['home' | 'login'] | typeof LOGIN_ROUTE
>

function markAnonymous(queryClient: QueryClient): void {
  queryClient.setQueryData(queryKeys.admin.auth.me(), null)
  queryClient.setQueryData(queryKeys.auth.me(), null)
}

/**
 * 会话已经结束(本页或别的标签页登出 / 全部登出 / 改密码 / 注销账号):离开当前页,丢掉全部缓存,
 * 留下显式匿名标记(守卫见 null 直转登录,不再发注定 401 的探针)。默认去所在 surface 的登录页,
 * 前台登出这类要留在公开页的用 `to` 指定。
 *
 * 顺序有讲究:先写匿名标记(登录页的 guest 闸见到缓存里的旧用户会把人弹回首页)→ 导航(卸掉
 * 当前页面,上一个会话的数据离开屏幕)→ 再 clear()。反过来先 clear() 的话,导航途中重渲染的
 * 组件会重新绑到空查询上、以已经失效的会话发一串请求,401 还会触发刷新梯和「会话过期」提示。
 */
export async function leaveEndedSession(
  queryClient: QueryClient,
  router: {
    navigate: (options: { to: SessionExit }) => Promise<unknown>
    state: { location: { pathname: string } }
  },
  to?: SessionExit,
): Promise<void> {
  // 刚写完在等投影跟上的(lib/paged-cache.ts)不等了:到点时人可能还在去登录页的路上,再问就是 401 和「会话已过期」。
  queryClient.removeQueries({ queryKey: queryKeys.ownWrites() })
  await queryClient.cancelQueries()
  markAnonymous(queryClient)
  const pathname = router.state.location.pathname
  const target = to ?? (isAdminPath(pathname) ? LOGIN_ROUTE : PUBLIC_SITE.login)
  if (pathname !== target) {
    await router.navigate({ to: target })
  }
  queryClient.clear()
  markAnonymous(queryClient)
}

/**
 * 根组件里挂一次:别的标签页改了本页这一边的会话 → 登出回登录页,其余按新会话刷新当前页面;
 * 改的是另一边的会话就不理(本页用的不是那个会话)。
 * queryClient 从路由 context 取,与守卫用的是同一个实例。
 */
export function useSessionSync(): void {
  const router = useRouter()
  useEffect(
    () =>
      onSessionChanged((reason, surface) => {
        if (surfaceOf(router.state.location.pathname) !== surface) {
          return
        }
        const { queryClient } = router.options.context
        void (reason === 'logout'
          ? leaveEndedSession(queryClient, router)
          : refreshSession(queryClient, router))
      }),
    [router],
  )
}

/** 渲染即挂监听的空组件,给 RootDocument 用。 */
export function SessionSync(): null {
  useSessionSync()
  return null
}
