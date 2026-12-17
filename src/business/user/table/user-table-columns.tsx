import { EyeIcon, PencilIcon, Trash2Icon } from '@gedatou/cadenza-icons'
import type { DataTableColumn } from '@gedatou/cadenza-ui'
import { Button } from '@gedatou/cadenza-ui'
import type { TFunction } from 'i18next'

import { dash } from '@/business/common'
import { RoleBadges, VerifiedBadge } from '@/business/user/user-badges'
import { PlayOnHover } from '@/components/icon-motion'
import { stopRowActivation } from '@/components/table/stop-row-activation'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import type { AdminUserView } from '@/generated/api-types'
import { formatDateTime } from '@/lib/datetime'
import { nameInitials } from '@/lib/display-name'

export type UserColumnDef = DataTableColumn<AdminUserView>

export interface UserRowActions {
  onView?: ((user: AdminUserView) => void) | undefined
  onEdit?: ((user: AdminUserView) => void) | undefined
  onDelete?: ((user: AdminUserView) => void) | undefined
  /**
   * 这一行能不能编辑 / 删除(缺省 = 都能)。持平台角色的账号按分级才能管(所有者 / 超管要 platform:superadmins,平台管理员要 platform:roles)——
   * 不能管的行不出现编辑 / 删除按钮(查看照旧),后端兜底 403。
   */
  canManage?: ((user: AdminUserView) => boolean) | undefined
}

// pinned: 'end' 取代了原先在 DataTable 上传的 pinnedColumns={{right:['actions']}} ——
// cadenza 把「钉哪一列」放回列自己身上。钉列必须有数字 width,偏移量由它算出来。
// hideable: false —— 操作列不该被列显隐控件藏掉。
function actionsColumn(t: TFunction, actions: UserRowActions): UserColumnDef {
  return {
    id: 'actions',
    header: t('users.actions'),
    width: 132,
    pinned: 'end',
    hideable: false,
    cell: user => {
      const manageable = actions.canManage?.(user) ?? true
      return (
        <div className='flex items-center gap-0.5'>
          {actions.onView ? (
            <PlayOnHover>
              <Button
                aria-label={t('action.view')}
                onKeyDown={stopRowActivation}
                onClick={event => {
                  event.stopPropagation()
                  actions.onView?.(user)
                }}
                size='icon-sm'
                variant='ghost'
              >
                <EyeIcon className='size-4' />
              </Button>
            </PlayOnHover>
          ) : null}
          {actions.onEdit && manageable ? (
            <PlayOnHover>
              <Button
                aria-label={t('action.edit')}
                onKeyDown={stopRowActivation}
                onClick={event => {
                  event.stopPropagation()
                  actions.onEdit?.(user)
                }}
                size='icon-sm'
                variant='ghost'
              >
                <PencilIcon className='size-4' />
              </Button>
            </PlayOnHover>
          ) : null}
          {actions.onDelete && manageable ? (
            <PlayOnHover>
              <Button
                aria-label={t('action.delete')}
                className='text-destructive hover:text-destructive'
                onKeyDown={stopRowActivation}
                onClick={event => {
                  event.stopPropagation()
                  actions.onDelete?.(user)
                }}
                size='icon-sm'
                variant='ghost'
              >
                <Trash2Icon className='size-4' />
              </Button>
            </PlayOnHover>
          ) : null}
        </div>
      )
    },
  }
}

// 身份优先的用户列表:头像+用户名+邮箱合成一列,角色/验证走凭证词汇的 chips/印章。
// (原来一列一字段的 id/avatar_url/email_verified 原样铺陈太密,收敛进身份列 + 徽章。)
export function createUserColumns(t: TFunction, actions?: UserRowActions): UserColumnDef[] {
  const columns: UserColumnDef[] = [
    {
      // rowHeader:这一列给读屏当行的名字。不写的话 cadenza 默认取第一列,
      // 结果一样,但写出来才是声明而非巧合。
      id: 'username',
      header: t('users.columns.username'),
      rowHeader: true,
      hideable: false,
      cell: u => (
        <div className='flex items-center gap-3'>
          <Avatar>
            <AvatarImage alt={u.display_name ?? u.username} src={u.avatar_url ?? undefined} />
            <AvatarFallback>{nameInitials((u.display_name ?? '') || u.username)}</AvatarFallback>
          </Avatar>
          <div className='flex min-w-0 flex-col'>
            <span className='truncate font-medium'>{u.username}</span>
            <span className='truncate text-xs text-muted-foreground'>{dash(u.email)}</span>
          </div>
        </div>
      ),
    },
    {
      id: 'display_name',
      header: t('users.columns.displayName'),
      cell: u => dash(u.display_name),
    },
    {
      id: 'roles',
      header: t('users.columns.roles'),
      width: 180,
      cell: u => <RoleBadges className='flex-nowrap' max={2} roles={u.roles} />,
    },
    {
      id: 'email_verified',
      header: t('users.columns.emailVerified'),
      cell: u => <VerifiedBadge verified={u.email_verified} />,
    },
    // 列 id = 后端的 sort_by(见 business/user/sort.ts);sortable 只是让表头可点,顺序由后端排。
    {
      id: 'created_at',
      header: t('users.columns.createdAt'),
      sortable: true,
      cell: u => (
        <span className='text-sm text-muted-foreground'>{formatDateTime(u.created_at)}</span>
      ),
    },
    {
      // 账号最后一次被改(用户名 / 邮箱等;改密码、改角色不算)。后端升级后、跑 rebuild_search 回填前可能为空。
      id: 'updated_at',
      header: t('users.columns.updatedAt'),
      sortable: true,
      cell: u => (
        <span className='text-sm text-muted-foreground'>
          {u.updated_at == null ? '—' : formatDateTime(u.updated_at)}
        </span>
      ),
    },
  ]

  if (actions && (actions.onView || actions.onEdit || actions.onDelete)) {
    columns.push(actionsColumn(t, actions))
  }

  return columns
}
