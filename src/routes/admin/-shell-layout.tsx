import { ChevronDownIcon } from '@gedatou/cadenza-icons'
import {
  DropdownMenu,
  DropdownMenuPopup,
  DropdownMenuTrigger,
  ScrollArea,
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from '@gedatou/cadenza-ui'
import { useQuery } from '@tanstack/react-query'
import {
  getRouteApi,
  Link,
  Outlet,
  useMatches,
  useRouter,
  useRouterState,
} from '@tanstack/react-router'
import type { TFunction } from 'i18next'
import type { ReactNode } from 'react'
import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'

import { myPermissionsQueryOptions } from '@/api/auth'
import { AppSidebar } from '@/components/app-sidebar'
import { PlayOnHover } from '@/components/icon-motion'
import { FlyoutMenuNode } from '@/components/menu-flyout'
import { MENU_ICONS } from '@/components/menu-icons'
import { Spinner } from '@/components/spinner'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { Separator } from '@/components/ui/separator'
import type { AdminMenuEntry } from '@/lib/route-menu'
import { findMenuEntry } from '@/lib/route-menu'
import { ADMIN_SCROLL_ID } from '@/lib/scroll-ids'
import { useIsSessionChanging } from '@/lib/session-sync'
import { useAdminMenu } from '@/lib/use-admin-menu'
import { cn } from '@/lib/utils'

// 组件与路由定义分文件:路由文件只导出 Route(单一导出才吃得到代码分割 / fast refresh),
// 组件这边按 id 取路由 API,免回头 import Route 造成循环依赖。
const routeApi = getRouteApi('/admin/_shell')

// 面包屑走完整匹配链:每个带 titleKey 的路由一级。中间级链到自身 fullPath
// (有自己页面的父路由,含 /admin→重定向 home);纯分组(staticData.isGroup,
// 没有自己的页面)是纯文字;末级是当前页不可点。
// flatMap 条件收集,titleKey 在生成对象里收窄为非空,免非空断言。
// 图标与侧栏同一个(staticData.icon):可点的中间级悬停时播放,末级当前页进入时播一遍。
const CRUMB_CLASS = 'inline-flex items-center gap-1.5'
const CRUMB_ICON_CLASS = 'size-3.5 shrink-0'

// 纯分组那一级:悬停(点击、键盘也行)展开它的子菜单,和侧栏收起态的飞出层同一套
// 渲染(FlyoutMenuNode)。菜单里找不到它(权限还没加载 / 被裁掉)时退回不可点的文字,
// 带 data-disabled 吃 cadenza 统一的禁用光标。
function GroupCrumb({
  entry,
  label,
  pathname,
  t,
}: {
  entry: AdminMenuEntry | undefined
  label: ReactNode
  pathname: string
  t: TFunction<'route'>
}) {
  if (!entry || entry.children.length === 0) {
    return (
      <span className={CRUMB_CLASS} data-disabled>
        {label}
      </span>
    )
  }
  return (
    <DropdownMenu>
      <PlayOnHover>
        <DropdownMenuTrigger
          openOnHover
          className={cn(
            CRUMB_CLASS,
            'group/crumb cursor-pointer rounded-sm transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:text-foreground',
          )}
        >
          {label}
          <ChevronDownIcon className='size-3 transition-transform group-data-popup-open/crumb:rotate-180' />
        </DropdownMenuTrigger>
      </PlayOnHover>
      <DropdownMenuPopup align='start' className='min-w-40'>
        {entry.children.map(child => (
          <FlyoutMenuNode key={child.url} node={child} pathname={pathname} t={t} />
        ))}
      </DropdownMenuPopup>
    </DropdownMenu>
  )
}

function CurrentPageBreadcrumb() {
  const { routesById } = useRouter()
  // 标题、图标都是路由的静态数据,匹配到哪几个路由就定了。只取 id、内容一样就沿用上一次的:
  // 守卫、loader 每走一步都会换掉匹配对象,整个取来的话翻一页这里要渲染三遍。
  const routeIds = useMatches({
    select: matches => matches.map(match => match.routeId),
    structuralSharing: true,
  })
  const { t } = useTranslation('route')
  const { t: tCommon } = useTranslation('common')
  const menu = useAdminMenu()
  const pathname = useRouterState({ select: state => state.location.pathname })

  // 路由 fullPath 的联合含 index 路由的尾斜杠形态(/admin/、/admin/nested/),
  // 不在 Link 的 `to` 联合里;但带 titleKey 的都是 route.tsx/叶子(无尾斜杠),
  // 运行时恒可导航。谓词从匹配到的路由的 fullPath 联合(字面量)里 Exclude 掉
  // 尾斜杠形态,得 Link 能吃的子集,把不变量交给编译器,免 as。
  type MatchPath = (typeof routesById)[(typeof routeIds)[number]]['fullPath']
  const isNavigablePath = (fullPath: MatchPath): fullPath is Exclude<MatchPath, `${string}/`> =>
    !fullPath.endsWith('/')

  const crumbs = routeIds.flatMap(id => {
    const { fullPath, options } = routesById[id]
    const { icon, isGroup, titleKey } = options.staticData ?? {}
    return titleKey ? [{ fullPath, icon, isGroup: isGroup === true, titleKey }] : []
  })

  return (
    <Breadcrumb aria-label={tCommon('nav.breadcrumb')}>
      <BreadcrumbList>
        {crumbs.map((crumb, index) => {
          const isLast = index === crumbs.length - 1
          const Icon = crumb.icon === undefined ? undefined : MENU_ICONS[crumb.icon]
          const label = (
            <>
              {Icon ? <Icon animateOnView={isLast} className={CRUMB_ICON_CLASS} /> : null}
              {t(crumb.titleKey)}
            </>
          )
          return (
            <Fragment key={crumb.fullPath}>
              <BreadcrumbItem>
                {isLast ? (
                  <BreadcrumbPage className={CRUMB_CLASS}>{label}</BreadcrumbPage>
                ) : !crumb.isGroup && isNavigablePath(crumb.fullPath) ? (
                  <PlayOnHover>
                    <BreadcrumbLink
                      className={CRUMB_CLASS}
                      // exact:否则当前页在它下面时 Link 判为激活,给祖先级挂上
                      // aria-current="page"(当前页只有末级那个)。
                      render={<Link activeOptions={{ exact: true }} to={crumb.fullPath} />}
                    >
                      {label}
                    </BreadcrumbLink>
                  </PlayOnHover>
                ) : (
                  // 纯分组:悬停展开它的子菜单(见 GroupCrumb)。
                  <GroupCrumb
                    entry={findMenuEntry(menu, crumb.fullPath)}
                    label={label}
                    pathname={pathname}
                    t={t}
                  />
                )}
              </BreadcrumbItem>
              {isLast ? null : <BreadcrumbSeparator />}
            </Fragment>
          )
        })}
      </BreadcrumbList>
    </Breadcrumb>
  )
}

// 侧栏展开/收起持久化:SidebarProvider 切换时写 sidebar_state cookie,这里初始化读回。
// admin 子树 ssr:false,恒在客户端渲染,document 可用。
// ponytail: cookie 名对齐 cadenza SidebarProvider 写的 sidebar_state(它只写不读,读回是应用的事)。
function readSidebarOpen(): boolean {
  if (typeof document === 'undefined') {
    return true
  }
  const match = /(?:^|;\s*)sidebar_state=(true|false)/.exec(document.cookie)
  return match ? match[1] === 'true' : true
}

/**
 * 当前组织的身份标识,和账号 id 一起给页面区当 key 用;undefined = 还不知道(首次加载 / 切换后重取中)。
 * 取自有效权限(与守卫、菜单同一份缓存):切换组织时 resetQueries 把它清空 → 页面区立刻卸载,
 * 按新组织取回后以新 key 重新挂载 —— 上一个组织的页面连同页面内状态(打开着的、指向旧行的
 * 编辑 / 移除弹窗,表单草稿)一条不留,不会以新组织身份打到旧行上(复审 #1)。
 * 平台上下文没有当前组织,用固定的 'platform';权限读失败时不挡页面(页面自己的请求会报错)。
 */
function useTenantScopeKey(): string | undefined {
  const { data, isError } = useQuery(myPermissionsQueryOptions)
  if (data) {
    return data.tenant?.id ?? 'platform'
  }
  return isError ? 'unknown' : undefined
}

export function AdminShell() {
  const { t } = useTranslation('common')
  // 只取 me:守卫每次导航都给出新的 context 对象,整个取来的话翻页、搜索都会让侧栏和顶栏重渲染一遍。
  const me = routeApi.useRouteContext({ select: context => context.me })
  const tenantScopeKey = useTenantScopeKey()
  const isSessionChanging = useIsSessionChanging()
  // 页面区按「账号 + 组织」区分:别的标签页换了账号但组织没变时,组织 key 不变,只靠它也得重新挂载,
  // 上一个账号打开着的弹窗 / 表单草稿不能留到新账号身上。me 来自守卫(beforeLoad)写进的路由 context:
  // 会话变更后 refreshSession 先 resetQueries 再 router.invalidate(),守卫重跑、取回新账号,context 随之更新。
  // 权限先回来也要等守卫判完:这一页在新会话里不一定还能看。
  const sessionScopeKey =
    tenantScopeKey === undefined || isSessionChanging ? undefined : `${me.id}:${tenantScopeKey}`

  return (
    // 整壳锁在一屏高(h-svh):页面内容在下面的 ScrollArea 里滚,用组件库的滚动条,不出浏览器原生滚动条。
    <SidebarProvider defaultOpen={readSidebarOpen()} className='h-svh'>
      <AppSidebar variant='inset' user={{ avatar: '', email: me.email ?? '', name: me.username }} />
      {/* min-w-0:让 inset(sidebar 的 flex peer)能缩到 flex 轨道以下,宽表(如 users 8 列)
          转表格内部横滚,而非撑出页面级横滚。cadenza 的 SidebarInset 没带 min-w-0,在调用方补。 */}
      <SidebarInset className='min-h-0 min-w-0 overflow-hidden'>
        <header className='flex h-16 shrink-0 items-center gap-2 border-b transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12'>
          <div className='flex items-center gap-2 px-4'>
            <SidebarTrigger aria-label={t('nav.toggleSidebar')} className='-ml-1' />
            <Separator
              orientation='vertical'
              className='mr-2 data-[orientation=vertical]:h-4 data-vertical:self-center'
            />
            <CurrentPageBreadcrumb />
          </div>
        </header>
        {/* 滚动位置随路由:data-scroll-restoration-id 让 TanStack Router 按历史记录还原,
            新导航回顶靠 router 的 scrollToTopSelectors(见 router.tsx)。 */}
        <ScrollArea
          className='min-h-0 flex-1'
          viewportRender={<div data-scroll-restoration-id={ADMIN_SCROLL_ID} />}
        >
          <div className='flex min-h-full flex-col gap-4 p-4'>
            {sessionScopeKey === undefined ? (
              <div className='flex flex-1 items-center justify-center'>
                <Spinner className='size-6' />
              </div>
            ) : (
              <Outlet key={sessionScopeKey} />
            )}
          </div>
        </ScrollArea>
      </SidebarInset>
    </SidebarProvider>
  )
}
