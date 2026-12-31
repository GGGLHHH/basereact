import { getRouteApi } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAuthEventsPage } from '@/api/auth-events'
import { AuthEventTable } from '@/business/auth-log/table'
import type { AuthOutcome } from '@/business/auth-log/types'
import { FilterSelect } from '@/components/select/filter-select'
import { ListToolbar } from '@/components/table/list-toolbar'
import { pagedTableState, pageHandlers } from '@/components/table/pagination'
import { UrlSearchField } from '@/components/url-search-field'

import { toAuthEvent } from './data'

const routeApi = getRouteApi('/admin/_shell/auth-log')

/**
 * 事件表:**服务端**过滤(`q` 联合模糊搜 actor/identifier/ip + `outcome` 状态)+ offset 分页 + total
 * ——全历史检索,不吃事件流。page/size 进 URL search(同 users 路由);q/outcome 本地态
 * (不进 URL),`q` 由搜索框去抖后回填。表纯展示,数据由这层注入。
 */
export function EventsSection() {
  const { t } = useTranslation('common')
  const search = routeApi.useSearch()
  const { page, size } = search
  const navigate = routeApi.useNavigate()
  const [outcome, setOutcome] = useState<'all' | AuthOutcome>('all')
  const [q, setQ] = useState<string>()
  const outcomeItems: { value: 'all' | AuthOutcome; label: string }[] = [
    { value: 'all', label: t('authLog.table.allOutcomes') },
    { value: 'success', label: t('authLog.chart.success') },
    { value: 'failure', label: t('authLog.chart.failure') },
  ]

  // 过滤变化回第一页;保留 size。翻页 / 改每页行数只换 search,resetScroll:false 留在原地,
  // 不让路由把后台主滚动区拉回顶部(新页面才回顶,见 router.tsx 的 scrollToTopSelectors)。
  const update = (patch: Partial<typeof search>) =>
    void navigate({ resetScroll: false, search: prev => ({ ...prev, ...patch }) })

  const table = useAuthEventsPage({ page, size, q: q ?? '', outcome })
  const pageRows = useMemo(() => (table.data?.items ?? []).map(toAuthEvent), [table.data])

  return (
    <div className='flex flex-col gap-3'>
      <h2 className='text-xs font-medium tracking-[0.12em] text-muted-foreground uppercase'>
        {t('authLog.table.title')}
      </h2>
      <ListToolbar>
        <UrlSearchField
          aria-label={t('authLog.table.search')}
          className='flex-none inline-64'
          placeholder={t('authLog.table.search')}
          value={q}
          onCommit={next => {
            setQ(next)
            update({ page: 1 })
          }}
        />
        <FilterSelect
          items={outcomeItems}
          label={t('authLog.table.allOutcomes')}
          value={outcome}
          onChange={next => {
            setOutcome(next)
            update({ page: 1 })
          }}
        />
      </ListToolbar>
      <AuthEventTable
        {...pagedTableState(table)}
        {...pageHandlers(update)}
        data={pageRows}
        filtered={q !== undefined || outcome !== 'all'}
        onClearFilters={() => {
          setQ(undefined)
          setOutcome('all')
          update({ page: 1 })
        }}
        limit={size}
        page={page}
      />
    </div>
  )
}
