import { describe, expect, it } from 'vitest'

import type { HistoryInstance, HistoryPoint, Marker } from '@/generated/api-types'

import {
  curveRows,
  errorPercent,
  isolatedPoints,
  perMinute,
  placeMarkers,
  trafficOf,
  wholeConcurrency,
  wholeTraffic,
} from './curve'

const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString()

function point(minute: number, patch: Partial<HistoryPoint> = {}): HistoryPoint {
  return {
    at: at(minute),
    db_calls: 0,
    errors_4xx: 0,
    errors_5xx: 0,
    in_flight: 0,
    outbox_published: 0,
    pool_in_use: 0,
    pool_max: 0,
    projector_pending: 0,
    projector_processed: 0,
    requests: 0,
    sse_connections: 0,
    ...patch,
  }
}

describe('curveRows', () => {
  const period = { from: at(0), stepSecs: 60, to: at(4) }

  it('covers the whole period, whether or not there is data', () => {
    const rows = curveRows(
      {
        points: [{ at: at(1), value: 1 }],
        previous: [
          // 后端写时间不带小数秒,按时刻对。
          { at: '2026-01-01T00:01:00Z', value: 5 },
          { at: at(3), value: 7 },
        ],
      },
      period,
    )
    expect(rows.map(row => [row.at, row.value, row.previous])).toStrictEqual([
      [at(0), null, null],
      [at(1), 1, 5],
      [at(2), null, null],
      [at(3), null, 7],
    ])
  })

  it('finds the points that no line connects', () => {
    const values = [3, null, 4, 5]
    const rows = values.map((value, minute) => ({ at: at(minute), previous: null, value }))
    expect([...isolatedPoints(rows)]).toStrictEqual([at(0)])
    expect(isolatedPoints([]).size).toBe(0)
  })
})

describe('placeMarkers', () => {
  const rows = [0, 5, 10].map(minute => ({ at: at(minute), previous: null, value: 1 }))
  const marker = (minute: number, label: string): Marker => ({
    at: at(minute),
    kind: 'release',
    label,
  })

  it('puts a marker on the step it falls in, and merges those that share one', () => {
    const placed = placeMarkers(rows, [marker(5, 'a'), marker(9, 'b'), marker(12, 'c')])
    expect(placed.map(one => [one.at, one.markers.map(({ label }) => label)])).toStrictEqual([
      [at(5), ['a', 'b']],
      [at(10), ['c']],
    ])
  })

  it('leaves out what happened before the first step', () => {
    expect(placeMarkers(rows.slice(1), [marker(1, 'early')])).toStrictEqual([])
    expect(placeMarkers([], [marker(1, 'no data')])).toStrictEqual([])
  })
})

describe('rates', () => {
  it('counts per minute whatever the step', () => {
    expect(perMinute([point(0, { requests: 300 })], 300)[0]?.value).toBe(60)
  })

  it('has no error rate without requests', () => {
    const [none, some] = errorPercent([point(0), point(1, { errors_5xx: 1, requests: 50 })])
    expect([none?.value, some?.value]).toStrictEqual([null, 2])
  })
})

describe('whole system', () => {
  const instance = (points: HistoryPoint[], sides: HistoryInstance['sides'] = []) => ({
    db_operations: [],
    points,
    previous: [],
    role: 'app' as const,
    routes: [],
    sides,
    traffic: { errors_4xx: 0, errors_5xx: 0, requests: 0 },
  })
  const admin = {
    audience: 'admin' as const,
    points: [{ at: at(0), errors_5xx: 1, p95_ms: 90, requests: 2 }],
    previous: [],
    routes: [],
  }
  const instances = [
    instance([point(0, { in_flight: 2, p95_ms: 10, requests: 1 }), point(1, { requests: 5 })]),
    instance([point(0, { errors_5xx: 1, in_flight: 3, p95_ms: 90, requests: 2 })], [admin]),
  ]

  it('adds the processes up and takes the slower one', () => {
    const [both, alone] = wholeTraffic(instances, 'all', 'points')
    expect(both).toMatchObject({ errors_5xx: 1, p95_ms: 90, requests: 3 })
    expect(alone).toMatchObject({ requests: 5 })
    expect(wholeConcurrency(instances, 'points')[0]?.value).toBe(5)
  })

  it('looks at one side only', () => {
    expect(wholeTraffic(instances, 'admin', 'points')).toStrictEqual(admin.points)
    expect(trafficOf(instances[1], 'frontend', 'points')).toStrictEqual([])
  })
})
