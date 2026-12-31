import { PlusIcon } from '@gedatou/cadenza-icons'
import {
  Button,
  InfiniteSelectClear,
  InfiniteSelectClose,
  InfiniteSelectFooter,
} from '@gedatou/cadenza-ui'
import { getRouteApi } from '@tanstack/react-router'
import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useUsers } from '@/api/users'
import { RoleInfiniteSelect } from '@/business/role/select/role-infinite-select'
import { DeleteUserDialog } from '@/business/user/delete-user-dialog'
import {
  canManageAccount,
  FILTERABLE_PLATFORM_ROLE_NAMES,
  ROLE_LABEL_KEYS,
} from '@/business/user/roles'
import { USER_SORT_FIELDS } from '@/business/user/sort'
import { UserTable } from '@/business/user/table'
import { PlayOnHover } from '@/components/icon-motion'
import { PickerTrigger } from '@/components/select/picker-trigger'
import { ListToolbar } from '@/components/table/list-toolbar'
import { pagedTableState, pageHandlers } from '@/components/table/pagination'
import { sortChangeHandler, toSortDescriptor } from '@/components/table/sorting'
import { Separator } from '@/components/ui/separator'
import { UrlSearchField } from '@/components/url-search-field'
import type { AdminUserView, RoleView } from '@/generated/api-types'
import { defined } from '@/lib/defined'
import { useMyPermissions } from '@/lib/use-access-policy'

// 组件与路由定义分文件:路由文件只导出 Route(单一导出才吃得到代码分割 / fast refresh),
// 组件这边按 id 取路由 API,免回头 import Route 造成循环依赖。
const routeApi = getRouteApi('/admin/_shell/users/')

export function UsersPage() {
  const search = routeApi.useSearch()
  const { page, size, q, role, sort_by, order } = search
  const navigate = routeApi.useNavigate()
  // 翻页 / 搜索 / 筛选只换 search,留在原位(见 router.tsx 的滚动约定);合并补丁,别的条件不动。
  const update = (patch: Partial<typeof search>) =>
    void navigate({ resetScroll: false, search: prev => ({ ...prev, ...patch }) })
  const { t } = useTranslation('common')
  // role 存角色名:直接喂后端 filter(RoleName),也是选择器候选的键。
  // 排序(创建时间 / 更新时间,点表头切换)由后端按 sort_by / order 排。
  const users = useUsers({ order, page, size, sort_by, ...defined({ q, role }) })
  // 角色筛选的候选 = 可见的平台角色(账号列表的角色列就是平台角色;系统所有者对任何人都不可见,不在候选里),
  // 不用 /roles 目录 —— 那只列「调用者能授出的」,平台管理员拿到的是空目录,却仍要能按超管 / 平台管理员筛。
  const roleFilterOptions = useMemo<RoleView[]>(
    () =>
      FILTERABLE_PLATFORM_ROLE_NAMES.map(name => ({
        display_name: t(ROLE_LABEL_KEYS[name]),
        id: name,
        name,
      })),
    [t],
  )
  const roleCount = role?.length ?? 0

  // 待删目标即弹窗开合信号;删掉的行当场消失,后面的行随后补上来(useDeleteUser 负责)。
  const [deleteTarget, setDeleteTarget] = useState<AdminUserView | null>(null)
  // 持平台角色的账号按分级才能管(所有者 / 超管要 platform:superadmins,平台管理员要 platform:roles):其余操作者看不到它们的编辑 / 删除。
  const permissions = useMyPermissions()
  const canManage = useCallback(
    (user: AdminUserView) => canManageAccount(user, permissions),
    [permissions],
  )

  // 进列定义的回调引用要稳:cadenza-ui 从 0.13.2 的下一版起靠列的引用跳过没变的格子。
  const goDetail = useCallback(
    (user: AdminUserView) =>
      void navigate({ params: { userId: user.id }, to: '/admin/users/$userId' }),
    [navigate],
  )
  const goEdit = useCallback(
    (user: AdminUserView) =>
      void navigate({ params: { userId: user.id }, to: '/admin/users/$userId/edit' }),
    [navigate],
  )

  return (
    <>
      <ListToolbar
        actions={
          <PlayOnHover>
            <Button
              onClick={() => {
                void navigate({ to: '/admin/users/new' })
              }}
            >
              <PlusIcon className='size-4' />
              {t('users.new')}
            </Button>
          </PlayOnHover>
        }
      >
        <UrlSearchField
          aria-label={t('users.searchPlaceholder')}
          className='flex-none inline-64'
          placeholder={t('users.searchPlaceholder')}
          value={q}
          // q 变即回第 1 页;提交的值已归一化(trim 后空串 → undefined)。
          onCommit={next => update({ page: 1, q: next })}
        />
        <RoleInfiniteSelect
          commitOnClose
          options={roleFilterOptions}
          selectionMode='multiple'
          value={role ?? []}
          // 候选的 id 就是角色名(固定闭集)→ 直接存名字。
          onValueChange={items => {
            const picked = items.map(r => r.name)
            update({ page: 1, role: picked.length > 0 ? picked : undefined })
          }}
          slots={
            <InfiniteSelectFooter>
              <InfiniteSelectClear>{t('action.clear')}</InfiniteSelectClear>
              <Separator orientation='vertical' />
              <InfiniteSelectClose>{t('action.confirm')}</InfiniteSelectClose>
            </InfiniteSelectFooter>
          }
        >
          <PickerTrigger
            label={roleCount === 0 ? undefined : `${t('users.filterRoles')} (${roleCount})`}
            placeholder={t('users.filterRoles')}
          />
        </RoleInfiniteSelect>
      </ListToolbar>
      <UserTable
        {...pagedTableState(users)}
        {...pageHandlers(update)}
        limit={size}
        page={page}
        canManage={canManage}
        filtered={q !== undefined || role !== undefined}
        onClearFilters={() => update({ page: 1, q: undefined, role: undefined })}
        onDelete={setDeleteTarget}
        onEdit={goEdit}
        onRowClick={goDetail}
        onSortChange={sortChangeHandler(USER_SORT_FIELDS, update)}
        onView={goDetail}
        sortDescriptor={toSortDescriptor({ order, sort_by }, USER_SORT_FIELDS)}
      />
      <DeleteUserDialog
        open={deleteTarget !== null}
        user={deleteTarget}
        onOpenChange={open => {
          if (!open) {
            setDeleteTarget(null)
          }
        }}
      />
    </>
  )
}
