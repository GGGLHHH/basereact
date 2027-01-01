import type {
  GaugePoint,
  HistoryInstance,
  HistoryPoint,
  Marker,
  TrafficPoint,
} from '@/generated/api-types'

import type { Side } from './side'

/** 一张趋势图画什么。 */
export interface Curve {
  key: string
  title: string
  unit: string
  points: CurvePoint[]
  /** 用来对比的上一段,时间已经和 points 对齐。 */
  previous: CurvePoint[]
  format: (value: number) => string
  /** 参考线(上限 / 提醒线)。 */
  limit?: { value: number; label: string } | undefined
  /** 数的是个数:纵轴不出现小数。 */
  isCount?: boolean | undefined
  /** 纵轴的顶。不给就按数据定。 */
  max?: number | undefined
}

export interface CurvePoint {
  at: string
  value: number | null
}

/** 图和表格共用的一行:同一时刻的现在和上一段。 */
export interface CurveRow {
  at: string
  value: number | null
  previous: number | null
}

function byTime(points: CurvePoint[]) {
  return new Map(points.map(({ at, value }) => [Date.parse(at), value]))
}

/** 曲线覆盖的整段时间。 */
export interface Period {
  from: string
  to: string
  stepSecs: number
}

/**
 * 整段时间一格不落,没有数据的格子是空的:横轴是按格子排的,少了格子,曲线就会挤到一起,看不出中间停过。
 * 点的时间都落在 `from` 起每 `stepSecs` 一格上(后端保证)。
 */
export function curveRows(
  curve: Pick<Curve, 'points' | 'previous'>,
  { from, to, stepSecs }: Period,
): CurveRow[] {
  const now = byTime(curve.points)
  const before = byTime(curve.previous)
  const rows: CurveRow[] = []
  for (let time = Date.parse(from); time < Date.parse(to); time += stepSecs * 1000) {
    rows.push({
      at: new Date(time).toISOString(),
      previous: before.get(time) ?? null,
      value: now.get(time) ?? null,
    })
  }
  return rows
}

/** 前后都没有数据的点:连不成线,要单独画出来。 */
export function isolatedPoints(rows: CurveRow[]): Set<string> {
  return new Set(
    rows
      .filter(
        ({ value }, i) =>
          value !== null &&
          (rows[i - 1]?.value ?? null) === null &&
          (rows[i + 1]?.value ?? null) === null,
      )
      .map(({ at }) => at),
  )
}

/** 最后一个满足条件的(`findLast` 不在编译目标的库里)。 */
export function lastWhere<T>(items: T[], matches: (item: T) => boolean): T | undefined {
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const item = items[i]
    if (item !== undefined && matches(item)) return item
  }
  return undefined
}

export interface PlacedMarker {
  /** 落在哪一行上(横轴是一格一格的)。 */
  at: string
  markers: Marker[]
}

/** 把标记放到它所在的那一格;同一格的合在一起。比第一格还早的不要。 */
export function placeMarkers(rows: CurveRow[], markers: Marker[]): PlacedMarker[] {
  const placed = new Map<string, Marker[]>()
  for (const marker of markers) {
    const time = Date.parse(marker.at)
    const row = lastWhere(rows, ({ at }) => Date.parse(at) <= time)
    if (row !== undefined) {
      placed.set(row.at, [...(placed.get(row.at) ?? []), marker])
    }
  }
  return [...placed].map(([at, group]) => ({ at, markers: group }))
}

/** 每分钟多少次。 */
export function perMinute(points: TrafficPoint[], stepSecs: number): CurvePoint[] {
  return points.map(p => ({ at: p.at, value: (p.requests * 60) / stepSecs }))
}

/** 5xx 的百分比;没有请求就没有这个点。 */
export function errorPercent(points: TrafficPoint[]): CurvePoint[] {
  return points.map(p => ({
    at: p.at,
    value: p.requests > 0 ? (p.errors_5xx / p.requests) * 100 : null,
  }))
}

export function pick<Point extends { at: string }>(
  points: Point[],
  of: (p: Point) => number | null | undefined,
): CurvePoint[] {
  return points.map(p => ({ at: p.at, value: of(p) ?? null }))
}

export function gaugePoints(points: GaugePoint[] | undefined, scale = 1): CurvePoint[] {
  return (points ?? []).map(p => ({ at: p.at, value: p.value / scale }))
}

/** 一个进程的请求:整个的,或者只看一边。 */
export function trafficOf(
  instance: HistoryInstance | undefined,
  side: Side,
  which: 'points' | 'previous',
): TrafficPoint[] {
  const source = side === 'all' ? instance : instance?.sides.find(one => one.audience === side)
  return source?.[which] ?? []
}

function addUp<Point extends { at: string }>(
  points: Point[],
  add: (one: Point, other: Point) => Point,
): Point[] {
  const total = new Map<string, Point>()
  for (const point of points) {
    const known = total.get(point.at)
    total.set(point.at, known === undefined ? point : add(known, point))
  }
  return [...total.values()].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
}

/** 几个进程的请求合成一条:请求和错误相加,响应时间取慢的那个(分位数没法相加)。 */
export function wholeTraffic(
  instances: HistoryInstance[],
  side: Side,
  which: 'points' | 'previous',
): TrafficPoint[] {
  return addUp(
    instances.flatMap(instance => trafficOf(instance, side, which)),
    (one, other) => ({
      at: one.at,
      requests: one.requests + other.requests,
      errors_5xx: one.errors_5xx + other.errors_5xx,
      p95_ms: Math.max(one.p95_ms ?? 0, other.p95_ms ?? 0) || null,
    }),
  )
}

/** 几个进程的并发数相加。各进程的高峰不一定在同一刻,加起来是上限。 */
export function wholeConcurrency(
  instances: HistoryInstance[],
  which: 'points' | 'previous',
): CurvePoint[] {
  const points: Pick<HistoryPoint, 'at' | 'in_flight'>[] = addUp(
    instances.flatMap((instance): Pick<HistoryPoint, 'at' | 'in_flight'>[] => instance[which]),
    (one, other) => ({ at: one.at, in_flight: one.in_flight + other.in_flight }),
  )
  return pick(points, p => p.in_flight)
}
