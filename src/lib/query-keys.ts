// 全部查询的 key 都从这里来,不在用的地方手拼。`lists()` / `options()` / `allMembers()` 是一组查询的共同前缀,
// 给「改了一行,哪些缓存要跟着变」用;带参数的那个是具体的一份。
export const queryKeys = {
  // admin 与 frontend 两个 surface 的会话缓存隔离,互不失效。
  admin: {
    auth: {
      all: ['admin', 'auth'] as const,
      me: () => [...queryKeys.admin.auth.all, 'me'] as const,
      // 有效权限集(getMyPermissions)。挂在 admin.auth 前缀下:
      // 登录 / 登出都 clear() 全部缓存,自动连带失效,无独立生命周期。
      permissions: () => [...queryKeys.admin.auth.all, 'permissions'] as const,
    },
  },
  auth: {
    all: ['auth'] as const,
    me: () => [...queryKeys.auth.all, 'me'] as const,
    // 我的租户列表(GET /frontend/auth/tenants)。登录 / 登出 / 切换租户时整体清掉。
    tenants: () => [...queryKeys.auth.all, 'tenants'] as const,
  },
  profile: {
    all: ['profile'] as const,
    me: () => [...queryKeys.profile.all, 'me'] as const,
    // 管理员按 user_id 查/改他人资料(GET/PUT /admin/users/{id}/profile);与 me() 分开缓存。
    detail: (userId: string) => [...queryKeys.profile.all, 'detail', userId] as const,
  },
  contents: {
    all: ['contents'] as const,
  },
  widgets: {
    all: ['widgets'] as const,
    lists: () => [...queryKeys.widgets.all, 'list'] as const,
    list: (request?: unknown) => [...queryKeys.widgets.lists(), request ?? {}] as const,
  },
  // 本租户成员(GET /admin/auth/members,租户级)。切换租户时随全部查询一起 resetQueries(见 lib/session-sync.ts)。
  members: {
    all: ['members'] as const,
    lists: () => [...queryKeys.members.all, 'list'] as const,
    list: (request?: unknown) => [...queryKeys.members.lists(), request ?? {}] as const,
  },
  // 平台租户管理(/admin/platform/tenants*,平台级)。某租户的成员单独一支,不挂在 detail 下:
  // 改名 / 停用只动 detail 与列表,不连带重取成员表。
  tenants: {
    all: ['tenants'] as const,
    lists: () => [...queryKeys.tenants.all, 'list'] as const,
    list: (request?: unknown) => [...queryKeys.tenants.lists(), request ?? {}] as const,
    detail: (id: string) => [...queryKeys.tenants.all, 'detail', id] as const,
    allMembers: () => [...queryKeys.tenants.all, 'members'] as const,
    members: (id: string) => [...queryKeys.tenants.allMembers(), id] as const,
    memberList: (id: string, request?: unknown) =>
      [...queryKeys.tenants.members(id), request ?? {}] as const,
  },
  roles: {
    all: ['roles'] as const,
    list: () => [...queryKeys.roles.all, 'list'] as const,
    optionsInfiniteList: () => [...queryKeys.roles.all, 'options-infinite'] as const,
  },
  users: {
    all: ['users'] as const,
    lists: () => [...queryKeys.users.all, 'list'] as const,
    list: (request?: unknown) => [...queryKeys.users.lists(), request ?? {}] as const,
    detail: (id: string) => [...queryKeys.users.all, 'detail', id] as const,
    options: () => [...queryKeys.users.all, 'options-infinite'] as const,
    optionsInfiniteList: (request?: unknown) =>
      [...queryKeys.users.options(), request ?? {}] as const,
  },
  // 登录日志:统计和事件流的种子各是一份快照,list 是下面那张翻页的表。
  authEvents: {
    all: ['auth-events'] as const,
    stats: () => [...queryKeys.authEvents.all, 'stats'] as const,
    recent: (size: number) => [...queryKeys.authEvents.all, 'recent', size] as const,
    list: (request?: unknown) => [...queryKeys.authEvents.all, 'list', request ?? {}] as const,
  },
  // 自己刚写的、列表可能还没跟上的(lib/paged-cache.ts)。不是哪个接口的数据,放在缓存里是为了跟着会话一起清掉。
  ownWrites: () => ['own-writes'] as const,
  monitoring: {
    all: ['monitoring'] as const,
    report: () => [...queryKeys.monitoring.all, 'report'] as const,
    history: (range: string) => [...queryKeys.monitoring.all, 'history', range] as const,
    gauges: (range: string, group: string) =>
      [...queryKeys.monitoring.all, 'gauges', range, group] as const,
    pages: (range: string) => [...queryKeys.monitoring.all, 'pages', range] as const,
    server: () => [...queryKeys.monitoring.all, 'server'] as const,
    dependencies: () => [...queryKeys.monitoring.all, 'dependencies'] as const,
    logs: (filters: unknown) => [...queryKeys.monitoring.all, 'logs', filters] as const,
  },
}
