import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'

import type { HealthStatus, Issue, MonitoringReport } from '@/generated/api-types'
import { useCurrentUserId } from '@/lib/use-current-session'

/**
 * 「已读」只是这个人在这个浏览器里把提醒收起来,不改结论:别人照样看得到,状态也还是原来的。
 *
 * 出现下面任何一种,又算没读过:变严重了、读过之后又发生了一次、好了以后再犯、读了满 7 天还没处理。
 */
interface ReadMark {
  /** 读的时候那份报告的时间。用服务器的钟,和 `since` 才比得了。 */
  at: string
  status: HealthStatus
}
export type ReadMarks = Record<string, ReadMark | undefined>

const REMEMBERED_MS = 7 * 24 * 60 * 60 * 1000
const SEVERITY: Record<HealthStatus, number> = { ok: 0, warning: 1, critical: 2 }

/** 同一件事的标识:什么事、哪一边、出在谁身上。 */
export function issueKey({ audience, code, subject }: Issue): string {
  return [code, audience, subject].filter(part => part != null).join(' ')
}

export function isIssueRead(marks: ReadMarks, issue: Issue, now: string): boolean {
  const mark = marks[issueKey(issue)]
  if (mark === undefined || SEVERITY[issue.status] > SEVERITY[mark.status]) return false
  const readAt = Date.parse(mark.at)
  if (issue.since != null && Date.parse(issue.since) > readAt) return false
  return Date.parse(now) - readAt < REMEMBERED_MS
}

/** 已经好了的不再记着,再犯就是新的。没有变化时返回原来那份。 */
export function withoutResolved(marks: ReadMarks, issues: Issue[]): ReadMarks {
  const current = new Set(issues.map(issueKey))
  const kept = Object.entries(marks).filter(([key]) => current.has(key))
  return kept.length === Object.keys(marks).length ? marks : Object.fromEntries(kept)
}

const listeners = new Set<() => void>()
/** 浏览器不让存(隐私模式)时放这里,刷新就没了。 */
const unsaved = new Map<string, string>()

function load(key: string): string | null {
  try {
    return unsaved.get(key) ?? window.localStorage.getItem(key)
  } catch {
    return unsaved.get(key) ?? null
  }
}

function save(key: string, marks: ReadMarks) {
  const text = JSON.stringify(marks)
  try {
    window.localStorage.setItem(key, text)
    unsaved.delete(key)
  } catch {
    unsaved.set(key, text)
  }
  for (const listener of listeners) listener()
}

function isMark(value: unknown): value is ReadMark {
  return (
    typeof value === 'object' &&
    value !== null &&
    'at' in value &&
    typeof value.at === 'string' &&
    'status' in value &&
    typeof value.status === 'string' &&
    value.status in SEVERITY
  )
}

/** 存的东西谁都能改,认不出的当没有。 */
export function parseMarks(text: string | null): ReadMarks {
  if (text === null) return {}
  try {
    const stored: unknown = JSON.parse(text)
    if (typeof stored !== 'object' || stored === null) return {}
    return Object.fromEntries(
      Object.entries(stored).filter((entry): entry is [string, ReadMark] => isMark(entry[1])),
    )
  } catch {
    return {}
  }
}

/** 别的标签页改了也跟着变。 */
function subscribe(listener: () => void) {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

export interface ReadIssues {
  isRead: (issue: Issue) => boolean
  setRead: (issue: Issue, read: boolean) => void
}

export function useReadIssues(report: MonitoringReport | undefined): ReadIssues {
  const key = `basereact.monitoring.read:${useCurrentUserId() ?? ''}`
  const text = useSyncExternalStore(
    subscribe,
    () => load(key),
    () => null,
  )
  const marks = useMemo(() => parseMarks(text), [text])
  const issues = report?.assessment.issues
  const now = report?.generated_at ?? ''

  useEffect(() => {
    if (issues === undefined) return
    const kept = withoutResolved(marks, issues)
    if (kept !== marks) save(key, kept)
  }, [issues, key, marks])

  const isRead = useCallback((issue: Issue) => isIssueRead(marks, issue, now), [marks, now])
  const setRead = useCallback(
    (issue: Issue, read: boolean) => {
      save(key, {
        ...marks,
        [issueKey(issue)]: read ? { at: now, status: issue.status } : undefined,
      })
    },
    [key, marks, now],
  )
  return { isRead, setRead }
}
