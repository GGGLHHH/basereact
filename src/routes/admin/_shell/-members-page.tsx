import { UserPlusIcon } from '@gedatou/cadenza-icons'
import { Button } from '@gedatou/cadenza-ui'
import { getRouteApi } from '@tanstack/react-router'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useMembers, useRemoveMember, useSetMemberRoles } from '@/api/members'
import { AddMemberDialog } from '@/business/member/add-member-dialog'
import { EditMemberRolesDialog } from '@/business/member/edit-member-roles-dialog'
import { RemoveMemberDialog } from '@/business/member/remove-member-dialog'
import { MEMBER_SORTABLE_COLUMNS } from '@/business/member/sort'
import { MemberTable } from '@/business/member/table'
import { canManageMember } from '@/business/user/roles'
import { PlayOnHover } from '@/components/icon-motion'
import { ListToolbar } from '@/components/table/list-toolbar'
import { pagedTableState, pageHandlers } from '@/components/table/pagination'
import { sortChangeHandler, toSortDescriptor } from '@/components/table/sorting'
import { UrlSearchField } from '@/components/url-search-field'
import type { MemberView } from '@/generated/api-types'
import { defined } from '@/lib/defined'
import { useMyPermissions, usePolicyGranted } from '@/lib/use-access-policy'
import { useCurrentUserId } from '@/lib/use-current-session'

// 组件与路由定义分文件(tanstack-route-page-split):按 id 取路由 API,免回头 import Route。
const routeApi = getRouteApi('/admin/_shell/members')

export function MembersPage() {
  const search = routeApi.useSearch()
  const { page, size, q, sort_by, order } = search
  const navigate = routeApi.useNavigate()
  // 翻页 / 搜索 / 筛选只换 search,留在原位(见 router.tsx 的滚动约定);合并补丁,别的条件不动。
  const update = (patch: Partial<typeof search>) =>
    void navigate({ resetScroll: false, search: prev => ({ ...prev, ...patch }) })
  const { t } = useTranslation('common')
  // 排序由后端按 sort_by / order 排(表头只开了「加入时间」)。
  const members = useMembers({ order, page, size, sort_by, ...defined({ q }) })

  // 按钮级准入(真正的拦截在后端):没有 members:admin 只能看。
  const canAdd = usePolicyGranted('addMember')
  const canSetRoles = usePolicyGranted('setMemberRoles')
  const canRemove = usePolicyGranted('removeMember')

  const currentUserId = useCurrentUserId()
  // 持平台角色的成员要后端给出的 manage_permission 才能改角色 / 移出:其余组织管理员看不到这两个按钮。
  const permissions = useMyPermissions()
  const canManage = useCallback(
    (member: MemberView) => canManageMember(member, permissions),
    [permissions],
  )
  const setRoles = useSetMemberRoles()
  const remove = useRemoveMember()

  const [addOpen, setAddOpen] = useState(false)
  // 待操作目标即弹窗开合信号。
  const [rolesTarget, setRolesTarget] = useState<MemberView | null>(null)
  const [removeTarget, setRemoveTarget] = useState<MemberView | null>(null)

  return (
    <>
      <ListToolbar
        actions={
          canAdd ? (
            <PlayOnHover>
              <Button onClick={() => setAddOpen(true)}>
                <UserPlusIcon className='size-4' />
                {t('members.add')}
              </Button>
            </PlayOnHover>
          ) : null
        }
      >
        <UrlSearchField
          aria-label={t('members.searchPlaceholder')}
          className='flex-none inline-64'
          placeholder={t('members.searchPlaceholder')}
          value={q}
          // q 变即回第 1 页;提交的值已归一化(trim 后空串 → undefined)。
          onCommit={next => update({ page: 1, q: next })}
        />
      </ListToolbar>
      <MemberTable
        {...pagedTableState(members)}
        {...pageHandlers(update)}
        canManage={canManage}
        currentUserId={currentUserId}
        filtered={q !== undefined}
        onClearFilters={() => update({ page: 1, q: undefined })}
        limit={size}
        page={page}
        onEditRoles={canSetRoles ? setRolesTarget : undefined}
        onRemove={canRemove ? setRemoveTarget : undefined}
        onSortChange={sortChangeHandler(MEMBER_SORTABLE_COLUMNS, update)}
        sortDescriptor={toSortDescriptor({ order, sort_by }, MEMBER_SORTABLE_COLUMNS)}
      />
      <AddMemberDialog open={addOpen} onOpenChange={setAddOpen} />
      <EditMemberRolesDialog
        member={rolesTarget}
        open={rolesTarget !== null}
        onOpenChange={open => {
          if (!open) {
            setRolesTarget(null)
          }
        }}
        onSubmit={async roles => {
          if (rolesTarget) {
            await setRoles.mutateAsync({ roles, userId: rolesTarget.id })
          }
        }}
      />
      <RemoveMemberDialog
        member={removeTarget}
        open={removeTarget !== null}
        onConfirm={async () => {
          if (removeTarget) {
            await remove.mutateAsync(removeTarget.id)
          }
        }}
        onOpenChange={open => {
          if (!open) {
            setRemoveTarget(null)
          }
        }}
      />
    </>
  )
}
