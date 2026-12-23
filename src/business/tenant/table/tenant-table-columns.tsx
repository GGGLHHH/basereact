import { PauseIcon, PlayIcon, SettingsIcon } from '@gedatou/cadenza-icons'
import type { DataTableColumn } from '@gedatou/cadenza-ui'
import type { TFunction } from 'i18next'

import { TenantStatusBadge } from '@/business/tenant/tenant-badges'
import { RowActionButton } from '@/components/table/row-action-button'
import type { TenantView } from '@/generated/api-types'
import { formatDateTime } from '@/lib/datetime'

export type TenantColumnDef = DataTableColumn<TenantView>

export interface TenantRowActions {
  onManage?: ((tenant: TenantView) => void) | undefined
  /** 停用 / 恢复(方向由当前状态决定);调用方负责弹确认框,不要直接改。 */
  onToggleStatus?: ((tenant: TenantView) => void) | undefined
}

function actionsColumn(t: TFunction, actions: TenantRowActions): TenantColumnDef {
  return {
    id: 'actions',
    header: t('tenants.actions'),
    width: 96,
    pinned: 'end',
    hideable: false,
    cell: tenant => (
      <div className='flex items-center gap-0.5'>
        {actions.onManage ? (
          <RowActionButton
            icon={<SettingsIcon className='size-4' />}
            label={t('tenants.manage')}
            onPress={() => actions.onManage?.(tenant)}
          />
        ) : null}
        {actions.onToggleStatus ? (
          <RowActionButton
            destructive={tenant.status === 'active'}
            icon={
              tenant.status === 'active' ? (
                <PauseIcon className='size-4' />
              ) : (
                <PlayIcon className='size-4' />
              )
            }
            label={
              tenant.status === 'active' ? t('tenants.suspend.action') : t('tenants.resume.action')
            }
            onPress={() => actions.onToggleStatus?.(tenant)}
          />
        ) : null}
      </div>
    ),
  }
}

export function createTenantColumns(t: TFunction, actions?: TenantRowActions): TenantColumnDef[] {
  const columns: TenantColumnDef[] = [
    {
      id: 'name',
      header: t('tenants.columns.name'),
      rowHeader: true,
      hideable: false,
      cell: tenant => <span className='font-medium'>{tenant.name}</span>,
    },
    {
      id: 'slug',
      header: t('tenants.columns.slug'),
      cell: tenant => (
        <span className='font-mono text-sm text-muted-foreground'>{tenant.slug}</span>
      ),
    },
    {
      id: 'status',
      header: t('tenants.columns.status'),
      width: 110,
      cell: tenant => <TenantStatusBadge status={tenant.status} />,
    },
    {
      id: 'created_at',
      header: t('tenants.columns.createdAt'),
      cell: tenant => (
        <span className='text-sm text-muted-foreground'>{formatDateTime(tenant.created_at)}</span>
      ),
    },
  ]
  if (actions && (actions.onManage || actions.onToggleStatus)) {
    columns.push(actionsColumn(t, actions))
  }
  return columns
}
