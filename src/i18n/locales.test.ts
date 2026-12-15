import { describe, expect, it } from 'vitest'

import { DEFAULT_LOCALE, SUPPORTED_LOCALES } from './config'

const modules = import.meta.glob<{ default: object }>('./locales/*/*.json', { eager: true })

function keysOf(value: object, prefix = ''): string[] {
  return Object.entries(value).flatMap(([key, child]: [string, unknown]) =>
    typeof child === 'object' && child !== null
      ? keysOf(child, `${prefix}${key}.`)
      : [`${prefix}${key}`],
  )
}

// key 的类型只从 DEFAULT_LOCALE 推导(types/i18next.d.ts),别的语言少了 key 编译期查不出来,靠这里守。
describe.each(SUPPORTED_LOCALES.filter(locale => locale !== DEFAULT_LOCALE))('%s', locale => {
  it.each(['common', 'route'])(`%s has the same keys as ${DEFAULT_LOCALE}`, namespace => {
    const keys = (language: string) =>
      keysOf(modules[`./locales/${language}/${namespace}.json`]!.default).sort()
    expect(keys(locale)).toStrictEqual(keys(DEFAULT_LOCALE))
  })
})
