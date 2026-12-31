import type { TFunction } from 'i18next'

import type { Issue } from '@/generated/api-types'

import { dayTime, duration, ms, num, pct, seconds, secondsSince } from './format'
import { dependencyName, processName, taskName } from './names'

export interface IssueText {
  title: string
  /** 补充说明:从什么时候开始、哪里出的、多半为什么。 */
  detail: string | null
}

function join(...parts: (string | null)[]) {
  return parts.filter(part => part !== null).join(' ') || null
}
const ago = (since: string) => duration(secondsSince(since))

/** 一件事怎么说。新加的 `IssueCode` 不在这里写,编译就过不了。 */
export function issueText(t: TFunction, issue: Issue): IssueText {
  const subject = issue.subject ?? ''
  const value = issue.value ?? 0
  const limit = issue.limit ?? 0
  const { since } = issue
  const reason = issue.detail == null || issue.detail === '' ? null : issue.detail
  const started = since == null ? null : t('monitoring.issues.started', { value: ago(since) })

  switch (issue.code) {
    case 'instance_unreachable':
      return {
        title: t('monitoring.issues.instance_unreachable', { subject: processName(t, subject) }),
        detail: reason,
      }
    case 'dependency_down':
      return {
        title: t('monitoring.issues.dependency_down', { subject: dependencyName(t, subject) }),
        detail: reason,
      }
    case 'error_rate_high':
      return {
        title: t('monitoring.issues.error_rate_high', {
          subject: processName(t, subject),
          value: pct(value),
        }),
        detail: join(
          started,
          reason === null ? null : t('monitoring.issues.mostly', { value: reason }),
        ),
      }
    case 'response_slow':
      return {
        title: t('monitoring.issues.response_slow', {
          subject: processName(t, subject),
          value: ms(value),
        }),
        detail: started,
      }
    case 'pages_slow':
      return {
        title: t('monitoring.issues.pages_slow', { value: seconds(value) }),
        detail: t('monitoring.issues.pages_slow_detail'),
      }
    case 'pool_nearly_full':
      return {
        title: t('monitoring.issues.pool_nearly_full', {
          limit: num(limit),
          subject,
          value: num(value),
        }),
        detail: t('monitoring.issues.pool_nearly_full_detail'),
      }
    case 'connections_high':
      return {
        title: t('monitoring.issues.connections_high', { limit: num(limit), value: num(value) }),
        detail: t('monitoring.issues.connections_high_detail'),
      }
    case 'lock_waiting':
      return {
        title: t('monitoring.issues.lock_waiting', { count: value }),
        detail: join(
          since == null ? null : t('monitoring.issues.longest_wait', { value: ago(since) }),
          reason === null ? null : t('monitoring.issues.blocked_by', { value: reason }),
        ),
      }
    case 'transaction_too_long':
      return {
        title: t('monitoring.issues.transaction_too_long', { value: duration(value) }),
        detail: t('monitoring.issues.transaction_too_long_detail'),
      }
    case 'backlog_high':
      return {
        title: t('monitoring.issues.backlog_high', { subject, value: num(value) }),
        detail: t('monitoring.issues.backlog_high_detail'),
      }
    case 'outbox_stalled':
      return {
        title: t('monitoring.issues.outbox_stalled', { subject, value: duration(value) }),
        detail: t('monitoring.issues.outbox_stalled_detail'),
      }
    case 'task_stopped':
      return {
        title: t('monitoring.issues.task_stopped', { subject: taskName(t, subject) }),
        detail: t('monitoring.issues.see_logs'),
      }
    case 'task_restarted':
      return {
        title: t('monitoring.issues.task_restarted', {
          count: value,
          subject: taskName(t, subject),
        }),
        detail: t('monitoring.issues.see_logs'),
      }
    case 'host_report_stale':
      return {
        title: t('monitoring.issues.host_report_stale'),
        detail:
          since == null
            ? t('monitoring.issues.host_report_missing')
            : t('monitoring.issues.last_seen', { value: ago(since) }),
      }
    case 'disk_nearly_full':
    case 'disk_filling_up':
      return {
        title: t(`monitoring.issues.${issue.code}`, { value: pct(value, 0) }),
        detail:
          issue.days_left == null
            ? null
            : t('monitoring.issues.days_left', { count: Math.max(1, Math.round(issue.days_left)) }),
      }
    case 'memory_high':
      return { title: t('monitoring.issues.memory_high', { value: pct(value, 0) }), detail: null }
    case 'cpu_high':
      return {
        title: t('monitoring.issues.cpu_high', { value: pct(value, 0) }),
        detail: t('monitoring.issues.cpu_high_detail'),
      }
    case 'container_down':
      return {
        title: t('monitoring.issues.container_down', { subject }),
        detail: t('monitoring.issues.container_down_detail'),
      }
    case 'container_restarted':
      return {
        title: t('monitoring.issues.container_restarted', { count: value, subject }),
        detail: since == null ? null : t('monitoring.issues.last_time', { value: dayTime(since) }),
      }
    case 'container_out_of_memory':
      return {
        title: t('monitoring.issues.container_out_of_memory', { subject }),
        detail: since == null ? null : t('monitoring.issues.last_time', { value: dayTime(since) }),
      }
    case 'backup_failed':
      return {
        title: t('monitoring.issues.backup_failed'),
        detail: join(
          since == null ? null : t('monitoring.issues.last_time', { value: dayTime(since) }),
          reason,
        ),
      }
    case 'backup_overdue':
      return {
        title: t('monitoring.issues.backup_overdue'),
        detail:
          since == null ? null : t('monitoring.issues.last_good_backup', { value: dayTime(since) }),
      }
  }
}
