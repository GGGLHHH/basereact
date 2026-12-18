import type { AdminUserView, MemberView, Perm, RoleName } from '@/generated/api-types'
import { objectKeys } from '@/lib/object-keys'

// 角色闭集的显示名 key(Record<RoleName, …> 穷尽:后端加角色、前端不补这里 = 编译错,不会静默显示机器码)。
// 平台角色走 users.roles.*,组织角色复用成员页的 members.roles.*。
export const ROLE_LABEL_KEYS = {
  owner: 'users.roles.owner',
  superadmin: 'users.roles.superadmin',
  platform_admin: 'users.roles.platform_admin',
  admin: 'members.roles.admin',
  user: 'members.roles.user',
} as const satisfies Record<RoleName, string>

// 角色闭集的取值(给 URL search 的校验用),从上面的穷尽表派生,不手写第二份 union。
export const ROLE_NAMES = objectKeys(ROLE_LABEL_KEYS)

// 哪些是平台角色(与后端 RoleName::scope 对齐;穷尽表,加角色必须表态)。
const IS_PLATFORM_ROLE = {
  owner: true,
  superadmin: true,
  platform_admin: true,
  admin: false,
  user: false,
} as const satisfies Record<RoleName, boolean>

/** 平台角色闭集(账号列表的角色列:全部平台角色,不看能不能授出)。 */
export const PLATFORM_ROLE_NAMES: RoleName[] = ROLE_NAMES.filter(role => IS_PLATFORM_ROLE[role])

// 对任何人都不可见的角色(与后端 `HIDDEN_PLATFORM_ROLES` 对齐;穷尽表,加角色必须表态):持有它的账号不出现在任何列表 /
// 搜索 / 选择器里,角色本身也不出现在任何选项里。系统所有者只用来任免超管、看系统监控,日常管理用超管。
const IS_HIDDEN_ROLE = {
  owner: true,
  superadmin: false,
  platform_admin: false,
  admin: false,
  user: false,
} as const satisfies Record<RoleName, boolean>

/** 可以拿来筛选的角色(URL search 的校验):隐藏的角色不在里面(按它筛只会得到空列表,也暴露了它的存在)。 */
export const FILTERABLE_ROLE_NAMES: RoleName[] = ROLE_NAMES.filter(role => !IS_HIDDEN_ROLE[role])

/** 账号列表角色筛选的候选:可见的平台角色(不看能不能授出)。 */
export const FILTERABLE_PLATFORM_ROLE_NAMES: RoleName[] = PLATFORM_ROLE_NAMES.filter(
  role => !IS_HIDDEN_ROLE[role],
)

/**
 * 管理持某角色的账号**额外**要的权限(防接管分级,与后端 `platform_authority_required` 同口径;穷尽表,加角色必须表态):
 * 系统所有者 / 超管 → `platform:superadmins`(只有系统所有者有),平台管理员 → `platform:roles`(超管与所有者有)。
 */
const MANAGE_PERMISSION = {
  owner: 'platform:superadmins',
  superadmin: 'platform:superadmins',
  platform_admin: 'platform:roles',
  admin: null,
  user: null,
} as const satisfies Record<RoleName, Perm | null>

/** 多个角色时取最高一级:要 `platform:superadmins` 的压过要 `platform:roles` 的。 */
function managePermissionFor(roles: readonly RoleName[]): Perm | null {
  const required = new Set<Perm | null>(roles.map(role => MANAGE_PERMISSION[role]))
  if (required.has('platform:superadmins')) return 'platform:superadmins'
  if (required.has('platform:roles')) return 'platform:roles'
  return null
}

/** 账号持有任一平台角色(系统所有者 / 超管 / 平台管理员)。 */
export function holdsPlatformRole(roles: readonly RoleName[]): boolean {
  return roles.some(role => IS_PLATFORM_ROLE[role])
}

/**
 * 当前操作者能不能对这个账号做账号管理写操作(编辑 / 删除 / 重置密码 / 改角色)。
 * 按目标持有的平台角色分级:系统所有者 / 超管只有 platform:superadmins(系统所有者)能管,平台管理员要 platform:roles
 * —— 按钮显隐用,后端兜底 403。permissions 未加载(空集)时按没有处理(fail closed)。
 */
export function canManageAccount(
  target: Pick<AdminUserView, 'roles'>,
  permissions: readonly string[],
): boolean {
  const required = managePermissionFor(target.roles)
  return required === null || permissions.includes(required)
}

/**
 * 能不能在组织里改这个成员的角色 / 移出他:后端按他持有的平台角色(看原始角色名)给出要的权限 `manage_permission`,
 * 没有(null / 缺省)= 不额外要求。按钮显隐用,后端兜底 403。
 */
export function canManageMember(
  member: Pick<MemberView, 'manage_permission'>,
  permissions: readonly string[],
): boolean {
  const required = member.manage_permission ?? null
  return required === null || permissions.includes(required)
}

/** 系统所有者的角色不经任何接口改动(只由 seed 声明):它的「角色」区不出现。 */
export function rolesEditable(target: Pick<AdminUserView, 'roles'>): boolean {
  return !target.roles.includes('owner')
}
