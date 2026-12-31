import { expect, it } from 'vitest'

import { surfaceOf } from './surface'

it.each([
  ['/admin', 'admin'],
  ['/admin/users', 'admin'],
  // 后台守卫把没有后台权限的人带到这里,切换器换的是后台会话。
  ['/403', 'admin'],
  ['/', 'frontend'],
  ['/404', 'frontend'],
  ['/administration', 'frontend'],
  ['/frontend/403', 'frontend'],
] as const)('%s belongs to the %s session', (pathname, surface) => {
  expect(surfaceOf(pathname)).toBe(surface)
})
