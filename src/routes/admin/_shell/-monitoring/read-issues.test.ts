import { describe, expect, it } from 'vitest'

import type { Issue } from '@/generated/api-types'

import { isIssueRead, parseMarks } from './read-issues'

const issue: Issue = { code: 'backup_failed', part: 'backups', status: 'warning' }
const marks = { 'backup_failed ': { at: '2026-01-01T12:00:00Z', status: 'warning' as const } }

describe('isIssueRead', () => {
  it.each([
    ['stays read', issue, '2026-01-07T12:00:00Z', true],
    ['expires after a week', issue, '2026-01-08T12:00:00Z', false],
    ['got worse', { ...issue, status: 'critical' as const }, '2026-01-01T12:01:00Z', false],
    [
      'is the occurrence that was read',
      { ...issue, since: '2026-01-01T03:30:00Z' },
      '2026-01-02T12:00:00Z',
      true,
    ],
    ['happened again', { ...issue, since: '2026-01-02T03:30:00Z' }, '2026-01-02T12:00:00Z', false],
    ['is about something else', { ...issue, subject: 'x' }, '2026-01-01T12:01:00Z', false],
  ])('%s', (_name, current, now, expected) => {
    expect(isIssueRead(marks, current, now)).toBe(expected)
  })
})

it('ignores stored text it does not recognise', () => {
  expect(parseMarks('{"a":{"at":"x","status":"odd"},"b":1}')).toStrictEqual({})
  expect(parseMarks('not json')).toStrictEqual({})
  expect(parseMarks(JSON.stringify(marks))).toStrictEqual(marks)
})
