import { describe, expect, it } from 'vitest'

import { arrayOf, intInRange, nonBlank, oneOf, parseSearch, stringOr } from './search-params'

describe('intInRange', () => {
  const page = (value: unknown) => intInRange(value, { fallback: 1, min: 1 })
  const size = (value: unknown) => intInRange(value, { fallback: 20, max: 100, min: 1 })

  it('keeps safe integers inside the range', () => {
    expect(page(1)).toBe(1)
    expect(page(37)).toBe(37)
    expect(size(100)).toBe(100)
  })

  it('falls back on missing, non-number, fractional and out-of-range values', () => {
    for (const bad of [
      undefined,
      null,
      '2',
      '',
      true,
      [],
      {},
      1.5,
      0,
      -1,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      2 ** 53,
    ]) {
      expect(page(bad)).toBe(1)
    }
    expect(size(0)).toBe(20)
    expect(size(101)).toBe(20)
  })
})

describe('oneOf', () => {
  it('keeps a listed value and falls back otherwise', () => {
    const tabs = ['overview', 'logs'] as const
    expect(oneOf('logs', tabs, 'overview')).toBe('logs')
    for (const bad of [undefined, null, 'bogus', '', 1, ['logs']]) {
      expect(oneOf(bad, tabs, 'overview')).toBe('overview')
    }
  })
})

describe('stringOr', () => {
  it('keeps any string untouched and falls back otherwise', () => {
    expect(stringOr(' a ', '')).toBe(' a ')
    expect(stringOr('', 'x')).toBe('')
    expect(stringOr(123, '')).toBe('')
    expect(stringOr(null, undefined)).toBeUndefined()
  })
})

describe('nonBlank', () => {
  it('trims and drops blank or non-string values', () => {
    expect(nonBlank(' abc ')).toBe('abc')
    for (const bad of [undefined, null, '', '   ', 123, ['a']]) {
      expect(nonBlank(bad)).toBeUndefined()
    }
  })
})

describe('arrayOf', () => {
  const roles = ['admin', 'user'] as const

  it('keeps arrays whose items are all listed, as a copy', () => {
    const input = ['user', 'admin']
    const output = arrayOf(input, roles)
    expect(output).toStrictEqual(['user', 'admin'])
    expect(output).not.toBe(input)
    expect(arrayOf([], roles)).toStrictEqual([])
  })

  it('rejects the whole array when any item is not listed, and non-arrays', () => {
    for (const bad of [undefined, null, 'admin', ['admin', 'bogus'], [1], {}]) {
      expect(arrayOf(bad, roles)).toBeUndefined()
    }
  })
})

describe('parseSearch', () => {
  interface Search {
    page: number
    q?: string
  }
  function parse(search: object): Search {
    return parseSearch<Search>(search, {
      page: value => intInRange(value, { fallback: 1, min: 1 }),
      q: nonBlank,
    })
  }

  it('drops undeclared keys and fills defaults', () => {
    expect(parse({ extra: 'x' })).toStrictEqual({ page: 1 })
    expect(parse({ page: 3, q: ' a ' })).toStrictEqual({ page: 3, q: 'a' })
  })

  it('omits an absent optional key but keeps a present one as undefined', () => {
    // 缺失的可选参数不占键;带了但不合法的,键留着、值是 undefined。
    expect(Object.keys(parse({}))).toStrictEqual(['page'])
    expect(Object.keys(parse({ q: '' }))).toStrictEqual(['page', 'q'])
    expect(parse({ q: '' }).q).toBeUndefined()
  })
})
