import type { StaticDataRouteOption } from '@tanstack/react-router'

import { isStaticDataGranted } from '@/lib/access-control'

// 分组键指向 route 命名空间(消费端 t() 译),与 titleKey/menuTitleKey 同范式。
type GroupKey = NonNullable<StaticDataRouteOption['groupKey']>

export interface AdminMenuEntry<TPath extends string = string> {
  /** 嵌套子项(按 fullPath 前缀构建);叶子为 []。 */
  children: AdminMenuEntry<TPath>[]
  icon?: StaticDataRouteOption['icon'] | undefined
  /** 硬编码 fallback(menuTitle ?? title),labelKey 缺席时用。 */
  label?: string | undefined
  labelKey?: StaticDataRouteOption['menuTitleKey'] | undefined
  order: number
  url: TPath
}

export interface AdminMenuGroup<TPath extends string = string> {
  entries: AdminMenuEntry<TPath>[]
  labelKey: GroupKey
}

const DEFAULT_ORDER = Number.MAX_SAFE_INTEGER

// 菜单构建只需要每条路由的这两块;结构化最小类型而非 RegisteredRouter['routesById']:
// 后者是字面量 key 的 mapped type,没有索引签名,Object.values 会落到
// `(o: {}): any[]` 兜底重载,循环变量静默塌成 any。Record 有真索引签名,
// 第一重载命中;TPath 泛型让 fullPath 的路由字面量类型一路保到
// AdminMenuEntry.url,消费端 <Link to={entry.url}> 吃到完整路由联合类型。
export interface MenuSourceRoute<TPath extends string = string> {
  fullPath: TPath
  options: { staticData?: StaticDataRouteOption }
}

// 内部工作节点:多带 staticData/group 供建树、授权裁剪、分组,输出前抹掉。
interface WorkNode<TPath extends string> {
  children: WorkNode<TPath>[]
  fullPath: TPath
  group: GroupKey
  icon?: StaticDataRouteOption['icon'] | undefined
  label?: string | undefined
  labelKey?: StaticDataRouteOption['menuTitleKey'] | undefined
  order: number
  staticData: StaticDataRouteOption
}

// 数据源用 router.routesById(拍平路由表)而非递归走 routeTree。
// 入菜单的判据是"显式给了菜单标题"(menuTitleKey / menuTitle),
// 只有 titleKey 的路由(登录页、面包屑专用、父路由的 index)不进菜单。
//
// 菜单是树:子项按 fullPath 前缀挂到最近的菜单祖先下,消费端渲染折叠子菜单。
// permissions = 有效权限集;授权裁剪按树做——未授权节点连同其整棵子树一起隐藏
// (子路由的准入被守卫链 AND,父不通子必不可达)。这与守卫(requireAdmin 按完整
// 匹配链 AND)在"菜单节点即策略声明处"时一致;仅当某条策略声明在非菜单的中间
// 路由(如 _shell)才会与守卫分歧,当前无此类路由。fail-closed:权限集未加载
// (默认 [])时,声明了准入的节点先不出现,加载后补上。
export function buildAdminMenu<TPath extends string>(
  routesById: Record<string, MenuSourceRoute<TPath>>,
  permissions: readonly string[] = [],
): AdminMenuGroup<TPath>[] {
  const nodes: WorkNode<TPath>[] = []
  for (const route of Object.values(routesById)) {
    const staticData = route.options.staticData ?? {}
    if (
      route.fullPath.startsWith('/admin/') &&
      !staticData.hideInMenu &&
      ((staticData.menuTitleKey ?? '') !== '' || (staticData.menuTitle ?? '') !== '')
    ) {
      nodes.push({
        children: [],
        fullPath: route.fullPath,
        group: staticData.groupKey ?? 'menuGroups.general',
        icon: staticData.icon,
        label: staticData.menuTitle ?? staticData.title,
        labelKey: staticData.menuTitleKey,
        order: staticData.order ?? DEFAULT_ORDER,
        staticData,
      })
    }
  }

  // 建树:父在前(fullPath 短)才能被子挂上。每个节点挂到 fullPath 前缀最长的
  // 那个菜单祖先;无祖先则为根。前缀判定带 '/' 边界,防 /admin/nested 误吞
  // /admin/nested2。
  const byDepth = [...nodes].sort((a, b) => a.fullPath.length - b.fullPath.length)
  const roots: WorkNode<TPath>[] = []
  for (const node of byDepth) {
    let parent: WorkNode<TPath> | undefined
    for (const candidate of byDepth) {
      if (
        candidate !== node &&
        node.fullPath.startsWith(`${candidate.fullPath}/`) &&
        (!parent || candidate.fullPath.length > parent.fullPath.length)
      ) {
        parent = candidate
      }
    }
    if (parent) {
      parent.children.push(node)
    } else {
      roots.push(node)
    }
  }

  // 授权裁剪 + 同级排序 + 抹掉内部字段,自顶向下递归(未授权即断子树)。
  const prune = (list: WorkNode<TPath>[]): AdminMenuEntry<TPath>[] =>
    list
      .filter(node => isStaticDataGranted(node.staticData, permissions))
      .sort((a, b) => a.order - b.order || a.fullPath.localeCompare(b.fullPath))
      .map(node => ({
        children: prune(node.children),
        icon: node.icon,
        label: node.label,
        labelKey: node.labelKey,
        order: node.order,
        url: node.fullPath,
      }))

  // 组顺序 = 各组首个根(按 order)出现的顺序,与老行为一致。
  const groups = new Map<GroupKey, WorkNode<TPath>[]>()
  for (const root of roots.sort(
    (a, b) => a.order - b.order || a.fullPath.localeCompare(b.fullPath),
  )) {
    const existing = groups.get(root.group)
    if (existing) {
      existing.push(root)
    } else {
      groups.set(root.group, [root])
    }
  }

  const result: AdminMenuGroup<TPath>[] = []
  for (const [labelKey, rootList] of groups) {
    const entries = prune(rootList)
    if (entries.length > 0) {
      result.push({ entries, labelKey })
    }
  }
  return result
}

// 侧栏高亮目标 = 覆盖当前 pathname 的最深菜单项 url(前缀最长的那个)。
// 当前页本身入菜单时精确命中;不入菜单时(如详情 /admin/users/$id)回落到最近的
// 入菜单祖先(/admin/users),激活态"留在父路由"。带 '/' 边界,防 /admin/users
// 误配 /admin/users-archive。无覆盖者返回 undefined(pill 隐去)。
export function pickActiveMenuUrl<TPath extends string>(
  groups: AdminMenuGroup<TPath>[],
  pathname: string,
): TPath | undefined {
  let best: TPath | undefined
  const visit = (entries: AdminMenuEntry<TPath>[]): void => {
    for (const entry of entries) {
      if (
        (pathname === entry.url || pathname.startsWith(`${entry.url}/`)) &&
        (best === undefined || entry.url.length > best.length)
      ) {
        best = entry.url
      }
      visit(entry.children)
    }
  }
  for (const group of groups) {
    visit(group.entries)
  }
  return best
}

// 按 url 找菜单树里的那一项(含它的子树);不在菜单里(或被权限裁掉)返回 undefined。
export function findMenuEntry<TPath extends string>(
  groups: AdminMenuGroup<TPath>[],
  url: string,
): AdminMenuEntry<TPath> | undefined {
  const visit = (entries: AdminMenuEntry<TPath>[]): AdminMenuEntry<TPath> | undefined => {
    for (const entry of entries) {
      const found = entry.url === url ? entry : visit(entry.children)
      if (found) {
        return found
      }
    }
    return undefined
  }
  for (const group of groups) {
    const found = visit(group.entries)
    if (found) {
      return found
    }
  }
  return undefined
}
