import type { TFunction } from 'i18next'

import type { Issue } from '@/generated/api-types'

import { dayTime, duration, ms, num, pct, secondsSince } from './format'
import { dependencyName, processName, taskName } from './names'

export interface IssueText {
  title: string
  /** 从什么时候开始、哪里出的、什么原因。只放数据,不写解释和建议。 */
  detail: string | null
}

function join(...parts: (string | null)[]) {
  return parts.filter(part => part !== null).join(' · ') || null
}
const ago = (since: string) => duration(secondsSince(since))

/** 一件事怎么说。新加的 `IssueCode` 不在这里写,编译就过不了。 */
export function issueText(t: TFunction, issue: Issue): IssueText {
  const subject = issue.subject ?? ''
  const value = issue.value ?? 0
  const limit = issue.limit ?? 0
  const { since } = issue
  const side = t(`monitoring.sides.${issue.audience ?? 'all'}`)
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
          side,
          value: pct(value),
        }),
        detail: join(processName(t, subject), started, reason),
      }
    case 'response_slow':
      return {
        title: t('monitoring.issues.response_slow', {
          side,
          value: ms(value),
        }),
        detail: join(processName(t, subject), started),
      }
    case 'requests_unanswered':
      return {
        title: t('monitoring.issues.requests_unanswered', { count: value, side }),
        detail: join(processName(t, subject), started, reason),
      }
    case 'pages_slow':
      return {
        title: t('monitoring.issues.pages_slow', { side, value: ms(value) }),
        detail: null,
      }
    case 'pool_nearly_full':
      return {
        title: t('monitoring.issues.pool_nearly_full', {
          limit: num(limit),
          subject,
          value: num(value),
        }),
        detail: null,
      }
    case 'connections_high':
      return {
        title: t('monitoring.issues.connections_high', { limit: num(limit), value: num(value) }),
        detail: null,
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
        detail: null,
      }
    case 'backlog_high':
      return {
        title: t('monitoring.issues.backlog_high', { subject, value: num(value) }),
        detail: null,
      }
    case 'outbox_stalled':
      return {
        title: t('monitoring.issues.outbox_stalled', { subject, value: duration(value) }),
        detail: null,
      }
    case 'task_stopped':
      return {
        title: t('monitoring.issues.task_stopped', { subject: taskName(t, subject) }),
        detail: null,
      }
    case 'task_restarted':
      return {
        title: t('monitoring.issues.task_restarted', {
          count: value,
          subject: taskName(t, subject),
        }),
        detail: null,
      }
    case 'host_report_stale':
      return {
        title: t('monitoring.issues.host_report_stale'),
        detail: since == null ? null : t('monitoring.issues.last_seen', { value: ago(since) }),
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
        detail: null,
      }
    case 'container_down':
      return {
        title: t('monitoring.issues.container_down', { subject }),
        detail: null,
      }
    case 'container_restarted':
      return {
        title: t('monitoring.issues.container_restarted', { count: value, subject }),
        detail: since == null ? null : dayTime(since),
      }
    case 'container_out_of_memory':
      return {
        title: t('monitoring.issues.container_out_of_memory', { subject }),
        detail: since == null ? null : dayTime(since),
      }
    case 'backup_failed':
      return {
        title: t('monitoring.issues.backup_failed'),
        detail: join(since == null ? null : dayTime(since), reason),
      }
    case 'backup_overdue':
      return {
        title: t('monitoring.issues.backup_overdue'),
        detail:
          since == null ? null : t('monitoring.issues.last_good_backup', { value: dayTime(since) }),
      }
  }
}
