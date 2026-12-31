import { PlusIcon } from '@gedatou/cadenza-icons'
import { Button } from '@gedatou/cadenza-ui'
import { getRouteApi } from '@tanstack/react-router'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useTenants } from '@/api/tenants'
import { CreateTenantDialog } from '@/business/tenant/create-tenant-dialog'
import { TenantTable } from '@/business/tenant/table'
import { TenantStatusDialog } from '@/business/tenant/tenant-status-dialog'
import { PlayOnHover } from '@/components/icon-motion'
import { ListToolbar } from '@/components/table/list-toolbar'
import { pagedTableState, pageHandlers } from '@/components/table/pagination'
import type { TenantView } from '@/generated/api-types'

const routeApi = getRouteApi('/admin/_shell/tenants/')

export function TenantsPage() {
  const search = routeApi.useSearch()
  const { page, size } = search
  const navigate = routeApi.useNavigate()
  // 翻页 / 搜索 / 筛选只换 search,留在原位(见 router.tsx 的滚动约定);合并补丁,别的条件不动。
  const update = (patch: Partial<typeof search>) =>
    void navigate({ resetScroll: false, search: prev => ({ ...prev, ...patch }) })
  const { t } = useTranslation('common')
  const tenants = useTenants({ page, size })

  const [createOpen, setCreateOpen] = useState(false)
  // 待停用 / 恢复的目标即确认框开合信号。
  const [statusTarget, setStatusTarget] = useState<TenantView | null>(null)

  // 进列定义的回调引用要稳,原因见账号页(-users-page.tsx)。
  const goDetail = useCallback(
    (tenant: Pick<TenantView, 'id'>) =>
      void navigate({ params: { tenantId: tenant.id }, to: '/admin/tenants/$tenantId' }),
    [navigate],
  )

  return (
    <>
      <ListToolbar
        actions={
          <PlayOnHover>
            <Button onClick={() => setCreateOpen(true)}>
              <PlusIcon className='size-4' />
              {t('tenants.new')}
            </Button>
          </PlayOnHover>
        }
      />
      <TenantTable
        {...pagedTableState(tenants)}
        {...pageHandlers(update)}
        limit={size}
        page={page}
        onManage={goDetail}
        onRowClick={goDetail}
        onToggleStatus={setStatusTarget}
      />
      <CreateTenantDialog
        open={createOpen}
        // 建好直接进详情:新租户还没有成员,下一步就是指定第一个管理员。
        onCreated={goDetail}
        onOpenChange={setCreateOpen}
      />
      <TenantStatusDialog
        open={statusTarget !== null}
        tenant={statusTarget}
        onOpenChange={open => {
          if (!open) {
            setStatusTarget(null)
          }
        }}
      />
    </>
  )
}
