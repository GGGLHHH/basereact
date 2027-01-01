import type { TFunction } from 'i18next'

import type {
  GaugesReport,
  HistoryInstance,
  HistoryPoint,
  HistoryReport,
  PagePoint,
  PagesReport,
} from '@/generated/api-types'

import type { Curve, CurvePoint, Period } from './curve'
import {
  errorPercent,
  gaugePoints,
  perMinute,
  pick,
  trafficOf,
  wholeConcurrency,
  wholeTraffic,
} from './curve'
import { num } from './format'
import type { Side } from './side'

const MB = 1024 * 1024

const whole = (value: number) => num(Math.round(value))
/** 小的数留一位小数,大的取整。 */
const short = (value: number) => (value < 10 ? value.toFixed(1) : whole(value))

export interface SystemCurves {
  requests: Curve
  errors: Curve
  latency: Curve
  concurrency: Curve
}

/** 全系统的曲线(各进程合在一起)。并发数挤的是同一份资源,不分前后台。 */
export function systemCurves(
  t: TFunction,
  history: HistoryReport | undefined,
  side: Side,
): SystemCurves {
  const instances = history?.instances ?? []
  const stepSecs = history?.step_secs ?? 60
  const now = wholeTraffic(instances, side, 'points')
  const before = wholeTraffic(instances, side, 'previous')
  return {
    requests: {
      key: 'requests',
      title: t('monitoring.kpi.requests'),
      unit: t('monitoring.units.perMinute'),
      points: perMinute(now, stepSecs),
      previous: perMinute(before, stepSecs),
      format: whole,
      isCount: true,
    },
    errors: errorCurve(t, errorPercent(now), errorPercent(before)),
    latency: latencyCurve(
      t,
      pick(now, p => p.p95_ms),
      pick(before, p => p.p95_ms),
    ),
    concurrency: concurrencyCurve(
      t,
      wholeConcurrency(instances, 'points'),
      wholeConcurrency(instances, 'previous'),
    ),
  }
}

function concurrencyCurve(t: TFunction, points: CurvePoint[], previous: CurvePoint[]): Curve {
  return {
    key: 'concurrency',
    title: t('monitoring.charts.concurrency'),
    unit: '',
    points,
    previous,
    format: whole,
    isCount: true,
  }
}

export interface OnlineCurves {
  frontend: Curve
  admin: Curve
}

/** 在线人数,前台、后台各一条。 */
export function onlineCurves(t: TFunction, report: GaugesReport | undefined): OnlineCurves {
  const of = (side: 'frontend' | 'admin'): Curve => {
    const series = report?.series.find(one => one.gauge === `online_${side}_users`)
    return {
      key: `online-${side}`,
      title: t(`monitoring.charts.online.${side}`),
      unit: t('monitoring.units.people'),
      points: gaugePoints(series?.points),
      previous: gaugePoints(series?.previous),
      format: whole,
      isCount: true,
    }
  }
  return { frontend: of('frontend'), admin: of('admin') }
}

export function errorCurve(t: TFunction, points: CurvePoint[], previous: CurvePoint[]): Curve {
  return {
    key: 'errors',
    title: t('monitoring.charts.errorRate'),
    unit: '%',
    points,
    previous,
    format: value => value.toFixed(1),
    limit: { value: 1, label: t('monitoring.charts.limit', { value: '1%' }) },
  }
}

export function latencyCurve(t: TFunction, points: CurvePoint[], previous: CurvePoint[]): Curve {
  return {
    key: 'latency',
    title: t('monitoring.charts.p95'),
    unit: 'ms',
    points,
    previous,
    format: whole,
    limit: { value: 1000, label: t('monitoring.charts.limit', { value: '1,000 ms' }) },
  }
}

/** 单个进程的曲线。请求的三条跟着 `side` 走,资源的不分前后台。 */
export function processCurves(
  t: TFunction,
  history: HistoryInstance | undefined,
  stepSecs: number,
  side: Side,
): Curve[] {
  const traffic = trafficOf(history, side, 'points')
  const trafficBefore = trafficOf(history, side, 'previous')
  const now = history?.points ?? []
  const before = history?.previous ?? []
  const both = (of: (p: HistoryPoint) => number | null | undefined) => ({
    points: pick(now, of),
    previous: pick(before, of),
  })
  return [
    {
      key: 'requests',
      title: t('monitoring.kpi.requests'),
      unit: t('monitoring.units.perMinute'),
      points: perMinute(traffic, stepSecs),
      previous: perMinute(trafficBefore, stepSecs),
      format: whole,
      isCount: true,
    },
    errorCurve(t, errorPercent(traffic), errorPercent(trafficBefore)),
    latencyCurve(
      t,
      pick(traffic, p => p.p95_ms),
      pick(trafficBefore, p => p.p95_ms),
    ),
    concurrencyCurve(
      t,
      pick(now, p => p.in_flight),
      pick(before, p => p.in_flight),
    ),
    {
      key: 'memory',
      title: t('monitoring.charts.memory'),
      unit: 'MB',
      ...both(p => (p.rss_bytes == null ? null : p.rss_bytes / MB)),
      format: whole,
    },
    {
      key: 'cpu',
      title: t('monitoring.charts.cpu'),
      unit: '%',
      ...both(p => p.cpu_percent),
      format: short,
    },
    {
      key: 'pool',
      title: t('monitoring.charts.pool'),
      unit: '',
      ...both(p => p.pool_in_use),
      format: whole,
      isCount: true,
    },
  ]
}

/** 数据库:连接数(读数)和操作耗时(各进程里取慢的)。 */
export function databaseCurves(
  t: TFunction,
  gauges: GaugesReport | undefined,
  history: HistoryReport | undefined,
  maxConnections: number | undefined,
): Curve[] {
  const connections = gauges?.series.find(one => one.gauge === 'database_connections')
  const latency = (which: 'points' | 'previous') => {
    const slowest = new Map<string, number>()
    for (const point of history?.instances.flatMap(one => pick(one[which], p => p.db_p95_ms)) ??
      []) {
      if (point.value !== null) {
        slowest.set(point.at, Math.max(slowest.get(point.at) ?? 0, point.value))
      }
    }
    return [...slowest].map(([at, value]) => ({ at, value }))
  }
  return [
    {
      key: 'connections',
      title: t('monitoring.charts.connections'),
      unit: '',
      points: gaugePoints(connections?.points),
      previous: gaugePoints(connections?.previous),
      format: whole,
      ...(maxConnections === undefined
        ? {}
        : {
            limit: {
              value: maxConnections,
              label: t('monitoring.charts.limit', { value: num(maxConnections) }),
            },
            max: maxConnections,
          }),
    },
    {
      key: 'dbLatency',
      title: t('monitoring.charts.dbP95'),
      unit: 'ms',
      points: latency('points'),
      previous: latency('previous'),
      format: short,
    },
  ]
}

export function serverCurves(t: TFunction, report: GaugesReport | undefined): Curve[] {
  const of = (gauge: GaugesReport['series'][number]['gauge'], scale = 1) => {
    const series = report?.series.find(one => one.gauge === gauge)
    return {
      points: gaugePoints(series?.points, scale),
      previous: gaugePoints(series?.previous, scale),
    }
  }
  const alertAt = (value: number) => ({
    value,
    label: t('monitoring.charts.alertLine', { value: `${value}%` }),
  })
  return [
    {
      key: 'disk',
      title: t('monitoring.server.disk'),
      unit: '%',
      ...of('host_disk_percent'),
      format: whole,
      limit: alertAt(80),
      max: 100,
    },
    {
      key: 'memory',
      title: t('monitoring.server.memory'),
      unit: '%',
      ...of('host_memory_percent'),
      format: whole,
      limit: alertAt(85),
      max: 100,
    },
    {
      key: 'cpu',
      title: t('monitoring.server.cpu'),
      unit: '%',
      ...of('host_cpu_percent'),
      format: whole,
      limit: alertAt(85),
      max: 100,
    },
    {
      key: 'received',
      title: t('monitoring.server.received'),
      unit: 'MB/s',
      ...of('host_network_received_bytes', MB),
      format: short,
    },
    {
      key: 'sent',
      title: t('monitoring.server.sent'),
      unit: 'MB/s',
      ...of('host_network_sent_bytes', MB),
      format: short,
    },
  ]
}

/** 用户那边:页面打开时间、前端报错。 */
export function pageCurves(t: TFunction, report: PagesReport | undefined, side: Side): Curve[] {
  const source = side === 'all' ? report : report?.sides.find(one => one.audience === side)
  const both = (of: (p: PagePoint) => number | null | undefined) => {
    const points = (list: PagePoint[] | undefined) =>
      (list ?? []).map(p => ({ at: p.at, value: of(p) ?? null }))
    return { points: points(source?.points), previous: points(source?.previous) }
  }
  return [
    {
      key: 'pageLoad',
      title: t('monitoring.charts.pageLoad'),
      unit: t('monitoring.units.seconds'),
      ...both(p => (p.p75_ms == null ? null : p.p75_ms / 1000)),
      format: value => value.toFixed(1),
      limit: {
        value: 2.5,
        label: t('monitoring.charts.limit', { value: `2.5 ${t('monitoring.units.seconds')}` }),
      },
    },
    {
      key: 'clientErrors',
      title: t('monitoring.charts.clientErrors'),
      unit: '',
      ...both(p => p.errors),
      format: whole,
      isCount: true,
    },
  ]
}

/** 报告覆盖的时间段(四份报告的字段一样)。 */
export function periodOf(
  report: { from: string; to: string; step_secs: number } | undefined,
): Period | undefined {
  return report === undefined
    ? undefined
    : { from: report.from, stepSecs: report.step_secs, to: report.to }
}
