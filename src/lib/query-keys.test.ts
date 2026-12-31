import { partialMatchKey } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'

import { queryKeys } from './query-keys'

const request = { page: 2, size: 20 }

// 写完之后按前缀改缓存:前缀和具体的 key 对不上,改动就悄悄落空。
describe('queryKeys', () => {
  it.each([
    ['users', queryKeys.users.lists(), queryKeys.users.list(request)],
    ['user options', queryKeys.users.options(), queryKeys.users.optionsInfiniteList(request)],
    ['members', queryKeys.members.lists(), queryKeys.members.list(request)],
    ['tenants', queryKeys.tenants.lists(), queryKeys.tenants.list(request)],
    ['tenant members', queryKeys.tenants.allMembers(), queryKeys.tenants.memberList('t1', request)],
    [
      'members of one tenant',
      queryKeys.tenants.members('t1'),
      queryKeys.tenants.memberList('t1', request),
    ],
    ['widgets', queryKeys.widgets.lists(), queryKeys.widgets.list(request)],
  ])('finds the cached pages of %s by their prefix', (_name, prefix, key) => {
    expect(partialMatchKey(key, prefix)).toBe(true)
  })

  it('leaves details, options and other tenants out of a list update', () => {
    expect(partialMatchKey(queryKeys.users.detail('u1'), queryKeys.users.lists())).toBe(false)
    expect(partialMatchKey(queryKeys.users.optionsInfiniteList(), queryKeys.users.lists())).toBe(
      false,
    )
    expect(partialMatchKey(queryKeys.tenants.detail('t1'), queryKeys.tenants.lists())).toBe(false)
    expect(
      partialMatchKey(queryKeys.tenants.memberList('t2'), queryKeys.tenants.members('t1')),
    ).toBe(false)
  })
})
