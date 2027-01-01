import { Badge, Tabs, TabsList, TabsTab } from '@gedatou/cadenza-ui'
import { getRouteApi } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  useMonitoring,
  useMonitoringDependencies,
  useMonitoringGauges,
  useMonitoringHistory,
  useMonitoringPages,
  useMonitoringServer,
} from '@/api/monitoring'
import { Card } from '@/components/ui/card'
import type {
  HistoryRange,
  HistoryReport,
  InstanceRole,
  Issue,
  MonitoringReport,
  Part,
} from '@/generated/api-types'
import { defined } from '@/lib/defined'
import { cn } from '@/lib/utils'

import {
  databaseCurves,
  onlineCurves,
  pageCurves,
  periodOf,
  processCurves,
  serverCurves,
  systemCurves,
} from './-monitoring/curves'
import { DatabaseDetails } from './-monitoring/database-tab'
import { bytes, dayTime, hms, num, pct, seconds } from './-monitoring/format'
import { HEALTH_OF, instanceHealth } from './-monitoring/health'
import { InstanceHeader } from './-monitoring/instance-header'
import { LogsPanel } from './-monitoring/logs-panel'
import { KeyFigures, PartsTable, Verdict } from './-monitoring/overview-tab'
import { PagesTable } from './-monitoring/pages-table'
import { useReadIssues } from './-monitoring/read-issues'
import { ServerDetails, ServerMissing } from './-monitoring/server-tab'
import type { Side } from './-monitoring/side'
import { liveTraffic } from './-monitoring/side'
import { SideSwitch } from './-monitoring/side-switch'
import { HealthDot } from './-monitoring/status'
import { DbTable, RoutesTable } from './-monitoring/tables'
import type { MonitoringTab } from './-monitoring/tabs'
import { MONITORING_TABS, TAB_OF } from './-monitoring/tabs'
import { BackupsTable, TasksTables } from './-monitoring/tasks-tab'
import { TrendCharts } from './-monitoring/trend-charts'
import type { TrendView } from './-monitoring/trend-toolbar'
import { TrendToolbar } from './-monitoring/trend-toolbar'

// 组件与路由定义分文件:路由文件只导出 Route(代码分割 / fast refresh),见 tanstack-route-page-split。
const routeApi = getRouteApi('/admin/_shell/monitoring')

/** 还没有数据时的空列表:用同一个引用,下面的 memo 才认得出「没变」。 */
const NONE: never[] = []

// 报告每 5 秒来一份,页面跟着重渲染,而曲线和这几张表一分钟才换一次:没变就不重画。
const StableTrendCharts = memo(TrendCharts)
const StableRoutesTable = memo(RoutesTable)
const StableDbTable = memo(DbTable)
const StablePagesTable = memo(PagesTable)

/** 换页签、换范围、点曲线去看日志,都是改 URL。 */
function useMonitoringNavigation() {
  const navigate = routeApi.useNavigate()
  const openTab = useCallback(
    (tab: MonitoringTab, side?: Side) =>
      void navigate({
        resetScroll: true,
        search: prev => ({
          ...prev,
          ...defined({ side }),
          from: undefined,
          page: 1,
          tab,
          to: undefined,
        }),
      }),
    [navigate],
  )
  const changeRange = useCallback(
    (range: HistoryRange) =>
      void navigate({ resetScroll: false, search: prev => ({ ...prev, range }) }),
    [navigate],
  )
  const changeSide = useCallback(
    (side: Side) => void navigate({ resetScroll: false, search: prev => ({ ...prev, side }) }),
    [navigate],
  )
  const openLogsAt = useCallback(
    (at: string, stepSecs: number) => {
      const to = new Date(Date.parse(at) + stepSecs * 1000).toISOString()
      void navigate({
        resetScroll: true,
        search: prev => ({ ...prev, from: at, page: 1, tab: 'logs', to }),
      })
    },
    [navigate],
  )
  return { changeRange, changeSide, openLogsAt, openTab }
}

export function MonitoringPage() {
  const { t } = useTranslation('common')
  const { tab } = routeApi.useSearch()
  const { openTab } = useMonitoringNavigation()
  const live = useMonitoring()
  const report = live.data
  const { isRead } = useReadIssues(report)
  const tabListRef = useRef<HTMLDivElement>(null)
  const { isPending } = live

  // 窄屏上页签栏放不下:把当前页签滚进来。等报告到了再滚,角标出来会改变宽度。
  useEffect(() => {
    if (isPending) return
    const tabs = tabListRef.current?.querySelectorAll('[role=tab]')
    tabs?.item(MONITORING_TABS.indexOf(tab)).scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [tab, isPending])

  return (
    <div className='flex flex-col gap-4'>
      <header className='flex flex-wrap items-end justify-between gap-3'>
        <h1 className='text-lg font-semibold tracking-tight'>{t('monitoring.title')}</h1>
        <span className='inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs text-muted-foreground'>
          <span
            aria-hidden
            className={cn(
              'inline-block size-1.5 rounded-full',
              live.isError ? 'bg-auth-fail' : 'bg-auth-success',
            )}
          />
          {report != null
            ? t('monitoring.updatedAt', { time: hms(report.generated_at) })
            : t('monitoring.loading')}
        </span>
      </header>

      <Tabs
        value={tab}
        onValueChange={value => {
          const next = MONITORING_TABS.find(one => one === value)
          if (next !== undefined) openTab(next)
        }}
      >
        {/* 窄屏时横着滑,不显示滚动条:页签底下藏着的下划线多出 1px,会招来竖的;
            横的会把页签压扁。右边还有没有,看边缘的渐隐。 */}
        <TabsList
          className='max-w-full scroll-fade-x scrollbar-none justify-start overflow-x-auto overflow-y-hidden'
          ref={tabListRef}
        >
          {MONITORING_TABS.map(one => (
            <TabsTab key={one} className='gap-1.5' value={one}>
              {t(`monitoring.tabs.${one}`)}
              <IssueCount
                issues={
                  report?.assessment.issues.filter(
                    issue => TAB_OF[issue.part] === one && !isRead(issue),
                  ) ?? NONE
                }
              />
            </TabsTab>
          ))}
        </TabsList>
      </Tabs>

      {tab === 'logs' ? (
        <LogsPanel />
      ) : report != null ? (
        <TabContent report={report} tab={tab} />
      ) : live.isError ? (
        <Card className='p-6 text-center text-sm text-auth-fail'>{t('monitoring.loadFailed')}</Card>
      ) : null}
    </div>
  )
}

/** 这一页里有几件事要处理(读过的不算)。 */
function IssueCount({ issues }: { issues: Issue[] }) {
  const { t } = useTranslation('common')
  const [worst] = issues
  if (worst === undefined) return null
  return (
    <Badge
      aria-label={t('monitoring.verdict.count', { count: issues.length })}
      className={cn(
        'px-1.5',
        HEALTH_OF[worst.status] === 'down'
          ? 'bg-auth-fail/15 text-auth-fail'
          : 'bg-auth-warn/20 text-foreground',
      )}
      variant='secondary'
    >
      {issues.length}
    </Badge>
  )
}

function TabContent({
  report,
  tab,
}: {
  report: MonitoringReport
  tab: Exclude<MonitoringTab, 'logs'>
}) {
  switch (tab) {
    case 'overview':
      return <OverviewTab report={report} />
    case 'app':
      return <AppTab report={report} />
    case 'database':
      return <DatabaseTab report={report} />
    case 'server':
      return <ServerTab />
    case 'tasks':
      return <TasksTab report={report} />
  }
}

/** 图表靠引用认「没变」:同一份报告给同一个对象。 */
function usePeriod(report: Parameters<typeof periodOf>[0]) {
  return useMemo(() => periodOf(report), [report])
}

function useHistoryNotice(history: HistoryReport | undefined): string | undefined {
  const { t } = useTranslation('common')
  return history !== undefined && !history.persistent
    ? t('monitoring.charts.notPersistent')
    : undefined
}

function OverviewTab({ report }: { report: MonitoringReport }) {
  const { t } = useTranslation('common')
  const { range, side } = routeApi.useSearch()
  const { changeRange, changeSide, openLogsAt, openTab } = useMonitoringNavigation()
  const [view, setView] = useState<TrendView>('plot')
  const history = useMonitoringHistory(range)
  const server = useMonitoringServer().data
  const dependencies = useMonitoringDependencies().data
  const pages = useMonitoringPages(range).data
  const gauges = useMonitoringGauges(range, 'users').data
  const curves = useMemo(() => systemCurves(t, history.data, side), [history.data, side, t])
  const online = useMemo(() => onlineCurves(t, gauges), [gauges, t])
  const curveList = useMemo(
    () => [
      curves.requests,
      curves.errors,
      curves.latency,
      curves.concurrency,
      online.frontend,
      online.admin,
    ],
    [curves, online],
  )
  const { assessment, instances } = report
  const readIssues = useReadIssues(report)

  const readings = useMemo((): Partial<Record<Part, ReactNode>> => {
    const errorRate = (roles: InstanceRole[]) => {
      const traffic = instances.find(one => roles.includes(one.role))?.recent?.traffic
      return traffic === undefined
        ? undefined
        : t('monitoring.parts.errorRate', {
            value: pct(traffic.requests > 0 ? traffic.errors_5xx / traffic.requests : 0),
          })
    }
    const host = server?.report
    const database = dependencies?.database
    const redis = dependencies?.redis
    const nats = dependencies?.nats
    const storage = instances
      .flatMap(one => one.checks)
      .find(check => check.name === 'object_storage')
    const tasks = instances.flatMap(one => one.tasks ?? [])
    const [backup] = server?.backups ?? []
    const slowest = pages?.points.at(-1)?.p75_ms
    return {
      web:
        slowest == null ? undefined : t('monitoring.parts.pageLoad', { value: seconds(slowest) }),
      app: errorRate(['app', 'combined']),
      idm: errorRate(['idm']),
      database:
        database == null
          ? undefined
          : t('monitoring.parts.connections', {
              max: num(database.max_connections),
              used: num(database.connections),
            }),
      redis: redis == null ? undefined : bytes(redis.memory_bytes),
      nats: nats == null ? undefined : bytes(nats.storage_bytes),
      object_storage: storage?.ok === true ? `${storage.latency_ms} ms` : undefined,
      server:
        host == null
          ? undefined
          : t('monitoring.parts.server', {
              disk: pct(
                host.disk.used_bytes / (host.disk.used_bytes + host.disk.available_bytes),
                0,
              ),
              memory: pct(host.memory_used_bytes / host.memory_total_bytes, 0),
            }),
      containers:
        host == null
          ? undefined
          : t('monitoring.parts.running', {
              count: host.containers.filter(one => one.state === 'running').length,
              total: host.containers.length,
            }),
      tasks: t('monitoring.parts.running', {
        count: tasks.filter(one => one.running).length,
        total: tasks.length,
      }),
      backups:
        backup === undefined
          ? undefined
          : `${dayTime(backup.at)} ${t(
              backup.succeeded ? 'monitoring.backups.succeeded' : 'monitoring.backups.failed',
            )}`,
    }
  }, [dependencies, instances, pages, server, t])

  return (
    <>
      <Verdict assessment={assessment} readIssues={readIssues} onOpen={openTab} />
      <TrendToolbar range={range} view={view} onRangeChange={changeRange} onViewChange={setView}>
        <SideSwitch side={side} onChange={changeSide} />
      </TrendToolbar>
      <KeyFigures
        assessment={assessment}
        curves={curves}
        instances={instances}
        online={report.online}
        onlineBefore={online}
        range={range}
        side={side}
        onOpen={openTab}
      />
      <StableTrendCharts
        curves={curveList}
        isLoading={history.isPending}
        markers={history.data?.markers ?? NONE}
        notice={useHistoryNotice(history.data)}
        range={range}
        period={usePeriod(history.data)}
        view={view}
        onPick={openLogsAt}
      />
      <PartsTable parts={assessment.parts} readings={readings} onOpen={openTab} />
    </>
  )
}

function AppTab({ report }: { report: MonitoringReport }) {
  const { t } = useTranslation('common')
  const { range, side } = routeApi.useSearch()
  const { changeRange, changeSide, openLogsAt } = useMonitoringNavigation()
  const [view, setView] = useState<TrendView>('plot')
  const history = useMonitoringHistory(range)
  const [selected, setSelected] = useState<InstanceRole | null>(null)
  const { instances } = report
  const current = instances.find(one => one.role === selected) ?? instances[0]
  const past = history.data?.instances.find(one => one.role === current?.role)
  const stepSecs = history.data?.step_secs ?? 60
  const pages = useMonitoringPages(range).data
  const curves = useMemo(
    () => [...processCurves(t, past, stepSecs, side), ...pageCurves(t, pages, side)],
    [pages, past, side, stepSecs, t],
  )
  const shownPages = useMemo(
    () => pages?.pages.filter(page => side === 'all' || page.audience === side) ?? NONE,
    [pages, side],
  )
  const notPersistent = useHistoryNotice(history.data)
  const period = usePeriod(history.data)
  // 明细按小时存:一小时的范围用进程内存里实时的那份,更长的才读历史。
  const isLive = range === '1h'
  const pastTraffic = side === 'all' ? past : past?.sides.find(one => one.audience === side)
  const liveRoutes = current === undefined ? undefined : liveTraffic(current, side)?.routes
  const routes = (isLive ? liveRoutes : pastTraffic?.routes) ?? NONE
  const operations = (isLive ? current?.db_operations : past?.db_operations) ?? NONE
  const isPartial =
    history.data !== undefined && !isLive && history.data.details_from > history.data.from
  if (current === undefined) return null

  return (
    <>
      {instances.length > 1 ? (
        <Tabs
          value={current.role}
          onValueChange={value =>
            setSelected(instances.find(one => one.role === value)?.role ?? null)
          }
        >
          <TabsList>
            {instances.map(one => (
              <TabsTab key={one.role} className='gap-1.5' value={one.role}>
                <HealthDot health={instanceHealth(one)} />
                {t(`monitoring.roles.${one.role}`)}
              </TabsTab>
            ))}
          </TabsList>
        </Tabs>
      ) : null}
      <InstanceHeader instance={current} />
      <TrendToolbar range={range} view={view} onRangeChange={changeRange} onViewChange={setView}>
        <SideSwitch side={side} onChange={changeSide} />
      </TrendToolbar>
      <StableTrendCharts
        curves={curves}
        isLoading={history.isPending}
        markers={history.data?.markers ?? NONE}
        notice={
          notPersistent ??
          (isPartial
            ? t('monitoring.charts.detailsSince', { from: dayTime(history.data.details_from) })
            : undefined)
        }
        range={range}
        period={period}
        view={view}
        onPick={openLogsAt}
      />
      <div className='grid grid-cols-1 gap-4 2xl:grid-cols-5'>
        <div className='min-w-0 2xl:col-span-3'>
          <StableRoutesTable routes={routes} />
        </div>
        <div className='min-w-0 2xl:col-span-2'>
          <StableDbTable ops={operations} />
        </div>
      </div>
      <StablePagesTable pages={shownPages} />
    </>
  )
}

function DatabaseTab({ report }: { report: MonitoringReport }) {
  const { t } = useTranslation('common')
  const { range } = routeApi.useSearch()
  const { changeRange, openLogsAt } = useMonitoringNavigation()
  const [view, setView] = useState<TrendView>('plot')
  const gauges = useMonitoringGauges(range, 'database')
  const history = useMonitoringHistory(range)
  const dependencies = useMonitoringDependencies()
  const maxConnections = dependencies.data?.database?.max_connections
  const curves = useMemo(
    () => databaseCurves(t, gauges.data, history.data, maxConnections),
    [gauges.data, history.data, maxConnections, t],
  )
  return (
    <>
      <TrendToolbar range={range} view={view} onRangeChange={changeRange} onViewChange={setView} />
      <StableTrendCharts
        curves={curves}
        isLoading={gauges.isPending || history.isPending}
        markers={gauges.data?.markers ?? NONE}
        notice={useHistoryNotice(history.data)}
        range={range}
        period={usePeriod(gauges.data)}
        view={view}
        onPick={openLogsAt}
      />
      {dependencies.data === undefined ? null : (
        <DatabaseDetails
          assessment={report.assessment}
          dependencies={dependencies.data}
          instances={report.instances}
        />
      )}
    </>
  )
}

function ServerTab() {
  const { t } = useTranslation('common')
  const { range } = routeApi.useSearch()
  const { changeRange, openLogsAt } = useMonitoringNavigation()
  const [view, setView] = useState<TrendView>('plot')
  const gauges = useMonitoringGauges(range, 'server')
  const server = useMonitoringServer().data
  const period = usePeriod(gauges.data)
  const curves = useMemo(() => serverCurves(t, gauges.data), [gauges.data, t])
  if (server === undefined) return null
  if (server.report == null) return <ServerMissing server={server} />
  return (
    <>
      <TrendToolbar range={range} view={view} onRangeChange={changeRange} onViewChange={setView} />
      <StableTrendCharts
        curves={curves}
        isLoading={gauges.isPending}
        markers={gauges.data?.markers ?? NONE}
        range={range}
        period={period}
        view={view}
        onPick={openLogsAt}
      />
      <ServerDetails server={server} />
    </>
  )
}

function TasksTab({ report }: { report: MonitoringReport }) {
  return (
    <>
      <BackupsTable server={useMonitoringServer().data} />
      <TasksTables instances={report.instances} />
    </>
  )
}
