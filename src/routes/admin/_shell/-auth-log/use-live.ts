// 实时:SSE(/admin/auth/auth-events/stream)。EventSource 同源走 httponly cookie 鉴权,断线重连见 useAuthEventStream。
// 新事件置顶 tape;KPI/图表/分布 = stats 快照 + 快照之后的 SSE 事件逐条叠加(见 useLiveStats)。

import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'

import { probeAdminSession } from '@/api/auth'
import type { AuthEvent } from '@/business/auth-log/types'
import { streamAuthEvents } from '@/generated/api'
import type { AuthEventRow } from '@/generated/api-types'
import { API_BASE_URL } from '@/lib/api-client'

import type { MappedStats } from './data'
import { toAuthEvent } from './data'

// path 来自生成的 path builder(同 profile.ts 的 buildSetUserAvatarPath 套路)——
// EventSource 要的是纯 URL 不是 fetch,绕过 fetch 客户端但仍吃后端真路径,不手写字面量。
const STREAM_URL = `${API_BASE_URL}/${streamAuthEvents()}`
const CAP = 120

/** 断线重连的等待:1 秒起,每失败一次翻倍,封顶 30 秒。 */
export const RECONNECT_MIN_MS = 1000
export const RECONNECT_MAX_MS = 30_000

export interface AuthEventStream {
  /** 自连接以来收到的事件,新的在前,封顶 CAP 条(见 useLiveStats 的说明)。 */
  events: AuthEvent[]
  /** 最新一条的 id(界面给它播入场高亮)。 */
  freshId: string | null
  /** 流此刻是通的。没通又没暂停 = 正在连 / 正在重连,界面要说清楚,不能还显示「实时」。 */
  connected: boolean
  paused: boolean
  togglePaused: () => void
}

/**
 * 登录日志的事件流。`onResumed` 在断线(或暂停)后重新连上时调一次:中间漏掉的事件 SSE 不会补发,
 * 由调用方重取快照补上。
 *
 * 重连自己管,不靠 EventSource 内建的:它只在网络断开时自动重连,响应不是 200(会话过期的 401、网关的
 * 502)就永久关闭,而且拿不到状态码。这里一出错就关掉、退避等待,再用一个普通接口探一次 ——
 * 探测走 api-client,access token 过期会顺带续上(会话真的没了则由它跳登录页);探测通过才重建连接。
 */
export function useAuthEventStream({ onResumed }: { onResumed: () => void }): AuthEventStream {
  const [events, setEvents] = useState<AuthEvent[]>([])
  const [connected, setConnected] = useState(false)
  const [paused, setPaused] = useState(false)
  const everConnectedRef = useRef(false)
  const notifyResumed = useEffectEvent(onResumed)

  useEffect(() => {
    if (paused) {
      return
    }
    let source: EventSource | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let disposed = false
    let failures = 0

    // 同一帧里到的事件攒着一次写完:被撞库时一秒上百条,来一条渲染一次会把主线程占满。
    // 标签页在后台时没有帧,不渲染,切回来一次补齐。
    let arrived: AuthEvent[] = []
    let frame: number | undefined

    function flush() {
      frame = undefined
      const batch = arrived
      arrived = []
      setEvents(prev => [...batch, ...prev].slice(0, CAP))
    }

    // SSE 帧的 data 永远是文本(MessageEvent<string>),标出来 JSON.parse 才不是在吃 any。
    const onAuthEvent = (e: MessageEvent<string>) => {
      let row: AuthEventRow
      try {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 后端发的事件,类型由 openapi 生成
        row = JSON.parse(e.data) as AuthEventRow
      } catch {
        return
      }
      arrived = [toAuthEvent(row), ...arrived].slice(0, CAP)
      frame ??= requestAnimationFrame(flush)
    }

    function scheduleReconnect() {
      const wait = Math.min(RECONNECT_MIN_MS * 2 ** failures, RECONNECT_MAX_MS)
      failures += 1
      timer = setTimeout(() => {
        probeAdminSession().then(
          () => {
            if (!disposed) connect()
          },
          () => {
            if (!disposed) scheduleReconnect()
          },
        )
      }, wait)
    }

    function connect() {
      const es = new EventSource(STREAM_URL, { withCredentials: true })
      source = es
      es.onopen = () => {
        failures = 0
        setConnected(true)
        if (everConnectedRef.current) notifyResumed()
        everConnectedRef.current = true
      }
      es.onerror = () => {
        es.close()
        setConnected(false)
        scheduleReconnect()
      }
      // 监听器跟着连接一起没:出错、暂停、卸载都会 close() 掉它。
      // oxlint-disable-next-line react-extra/web-api-no-leaked-event-listener -- 见上
      es.addEventListener('auth_event', onAuthEvent)
    }

    connect()
    return () => {
      disposed = true
      clearTimeout(timer)
      source?.close()
      if (frame !== undefined) {
        // 暂停的那一刻还没上屏的,先写进去。
        cancelAnimationFrame(frame)
        flush()
      }
      setConnected(false)
    }
  }, [paused])

  return {
    events,
    freshId: events[0]?.id ?? null,
    connected,
    paused,
    togglePaused: () => setPaused(p => !p),
  }
}

// 触发防抖(带 maxWait,非纯 debounce):静默期内合并多条更新,但持续来事件时也保证每
// `ms` 至少刷新一次——纯 debounce 会在持续攻击(登录失败连环炸)时被不断重置、一直不触发,
// 安全大屏最不该在真出事的时候画面冻住。tape 不吃这层,单独直接用 stream.events(见
// -auth-log-page.tsx)——新事件要立刻上 tape,这层只挡"重算图表/分布"这种贵操作的触发频率。
function useThrottledValue<T>(value: T, ms: number): T {
  const [throttled, setThrottled] = useState(value)
  const lastAtRef = useRef(0)
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => {
    const wait = Math.max(0, ms - (Date.now() - lastAtRef.current))
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      lastAtRef.current = Date.now()
      setThrottled(value)
    }, wait)
    return () => clearTimeout(timerRef.current)
  }, [value, ms])
  return throttled
}

/** KPI/图表/分布这层重算触发用——tape 不要用这个,见上面注释。 */
export function useThrottledEvents(events: AuthEvent[], ms = 500): AuthEvent[] {
  return useThrottledValue(events, ms)
}

function hourStart(iso: string): number {
  const d = new Date(iso)
  d.setUTCMinutes(0, 0, 0)
  return d.getTime()
}

// 事件折进快照:activity 命中所在小时桶就 +1,没有就新开一桶(边界很少见——仪表盘一般
// 开着的时候"现在"这小时桶后端已经给了);reasons/types/topIps 同理,键存在就加,不存在
// 就插入一条 count=1;topIps 每次重新按 failures desc, total desc 排序、封顶 6 条,跟后端
// 排序规则一致。
function foldEvent(acc: MappedStats, e: AuthEvent): MappedStats {
  const fail = e.outcome === 'failure'
  const h = hourStart(e.occurredAt)
  let hit = false
  const activity = acc.activity.map(b => {
    if (hourStart(b.t) !== h) {
      return b
    }
    hit = true
    return { ...b, success: b.success + (fail ? 0 : 1), failure: b.failure + (fail ? 1 : 0) }
  })
  if (!hit) {
    activity.push({ t: e.occurredAt, success: fail ? 0 : 1, failure: fail ? 1 : 0 })
  }

  let reasons = acc.reasons
  if (fail && e.failureReason) {
    const i = reasons.findIndex(r => r.key === e.failureReason)
    reasons =
      i !== -1
        ? reasons.map((r, idx) => (idx === i ? { ...r, count: r.count + 1 } : r))
        : [...reasons, { key: e.failureReason, count: 1 }]
  }

  const ti = acc.types.findIndex(t => t.key === e.eventType)
  const types =
    ti !== -1
      ? acc.types.map((t, idx) => (idx === ti ? { ...t, count: t.count + 1 } : t))
      : [...acc.types, { key: e.eventType, count: 1 }]

  const ii = acc.topIps.findIndex(i => i.ip === e.ip)
  const topIps = (
    ii !== -1
      ? acc.topIps.map((i, idx) =>
          idx === ii ? { ...i, total: i.total + 1, failures: i.failures + (fail ? 1 : 0) } : i,
        )
      : [...acc.topIps, { ip: e.ip, total: 1, failures: fail ? 1 : 0 }]
  )
    .sort((a, b) => b.failures - a.failures || b.total - a.total)
    .slice(0, 6)

  const totalEvents = acc.kpi.totalEvents + 1
  const failedCount = acc.kpi.failedCount + (fail ? 1 : 0)
  return {
    kpi: {
      ...acc.kpi,
      totalEvents,
      failedCount,
      successRate: totalEvents ? (totalEvents - failedCount) / totalEvents : 1,
    },
    activity,
    reasons,
    types,
    topIps,
  }
}

// KPI/图表/分布 = stats 快照 + 快照之后到达的 SSE 事件逐条折进去。用 occurredAt 而非"连接
// 后收到的全部事件"来分界:stats 偶尔因窗口重新聚焦被 react-query 悄悄重取时,base 会前移,
// 这样重取之前已经算过的事件不会被二次叠加。
// uniqueIps 不参与折算——base 只给计数不给具体 IP 集合,没法去重,维持 stats 快照时的值,
// 下次快照刷新自然更新。ponytail: 需要精确可加一个后端"新增独立 IP"字段。
export function useLiveStats(base: MappedStats, baseAt: number, events: AuthEvent[]): MappedStats {
  return useMemo(() => {
    const fresh = events.filter(e => new Date(e.occurredAt).getTime() > baseAt).reverse()
    let stats = base
    for (const event of fresh) {
      stats = foldEvent(stats, event)
    }
    return stats
  }, [base, baseAt, events])
}
