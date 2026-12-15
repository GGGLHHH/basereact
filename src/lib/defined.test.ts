import { expect, expectTypeOf, it } from 'vitest'

import { defined } from './defined'

it('drops the keys whose value is undefined and keeps every other value', () => {
  const result = defined({ a: 1, b: undefined, c: null, d: '', e: false, f: 0 })

  expect(Object.keys(result)).toStrictEqual(['a', 'c', 'd', 'e', 'f'])
  expect(result).toStrictEqual({ a: 1, c: null, d: '', e: false, f: 0 })
})

it('turns "may be undefined" into "may be absent" in the type', () => {
  const name = 'x' as string | undefined
  const result = defined({ id: 1, name })

  expectTypeOf(result.id).toEqualTypeOf<number>()
  // 能赋给不收 undefined 的可选字段,就是要的效果。
  const target: { id: number; name?: string } = result
  expect(target).toStrictEqual({ id: 1, name: 'x' })
})
