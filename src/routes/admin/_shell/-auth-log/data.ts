// 接口的样子 → 本页的领域类型。数据从 api/auth-events.ts 来:各取一次快照,之后靠 SSE 往前滚(见 use-live.ts)。

import type {
  AuthEvent,
  AuthEventType,
  Count,
  FailureReason,
  HourBucket,
  IpStat,
  Kpi,
} from '@/business/auth-log/types'
import type { AuthEventRow, AuthStats } from '@/generated/api-types'

// 展示主体:后端读模型的 actor(登录成功等事件写的是用户名);没有 actor 时退回提交的
// identifier(失败事件),再退回 user_id。
export function toAuthEvent(row: AuthEventRow): AuthEvent {
  return {
    id: row.id,
    eventType: row.event_type,
    occurredAt: row.occurred_at,
    channel: row.channel,
    outcome: row.outcome,
    actor: row.actor ?? row.identifier_attempted ?? row.user_id ?? null,
    userId: row.user_id ?? null,
    failureReason: row.failure_reason ?? null,
    ip: row.ip ?? '',
    userAgent: row.user_agent ?? '',
    country: row.country ?? null,
    city: row.city ?? null,
  }
}

export interface MappedStats {
  kpi: Kpi
  activity: HourBucket[]
  reasons: Count<FailureReason>[]
  types: Count<AuthEventType>[]
  topIps: IpStat[]
}

const ZERO_KPI: Kpi = {
  totalEvents: 0,
  successRate: 1,
  failedCount: 0,
  uniqueIps: 0,
  totalDelta: 0,
  failedDelta: 0,
}

/** AuthStats(后端)→ 组件领域形状。delta 由后端按上一等长窗口算好(total_delta / failed_delta)。 */
export function mapStats(s: AuthStats | undefined): MappedStats {
  if (!s) {
    return { kpi: ZERO_KPI, activity: [], reasons: [], types: [], topIps: [] }
  }
  return {
    kpi: {
      totalEvents: s.kpi.total_events,
      failedCount: s.kpi.failed_count,
      uniqueIps: s.kpi.unique_ips,
      successRate: s.kpi.success_rate,
      totalDelta: s.kpi.total_delta,
      failedDelta: s.kpi.failed_delta,
    },
    activity: s.activity.map(b => ({ t: b.t, success: b.success, failure: b.failure })),
    reasons: s.reasons.map(c => ({ key: c.key, count: c.count })),
    types: s.types.map(c => ({ key: c.key, count: c.count })),
    topIps: s.top_ips.map(i => ({ ip: i.ip, failures: i.failures, total: i.total })),
  }
}
