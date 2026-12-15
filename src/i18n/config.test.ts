// @vitest-environment happy-dom

import { afterEach, describe, expect, it } from 'vitest'

import { LOCALE_COOKIE, migrateStoredLocale, negotiateLocale, normalizeLocale } from './config'

afterEach(() => {
  window.localStorage.clear()
  document.cookie = `${LOCALE_COOKIE}=; Path=/; Max-Age=0`
})

describe('normalizeLocale', () => {
  it('keeps exact matches', () => {
    expect(normalizeLocale('zh-CN')).toBe('zh-CN')
    expect(normalizeLocale('en-US')).toBe('en-US')
  })

  it('falls back by language prefix', () => {
    expect(normalizeLocale('zh')).toBe('zh-CN')
    expect(normalizeLocale('zh-TW')).toBe('zh-CN')
    expect(normalizeLocale('en-GB')).toBe('en-US')
  })

  it('defaults on unknown or empty input', () => {
    expect(normalizeLocale('fr-FR')).toBe('en-US')
    expect(normalizeLocale('')).toBe('en-US')
    expect(normalizeLocale(null)).toBe('en-US')
    expect(normalizeLocale(undefined)).toBe('en-US')
  })
})

describe('negotiateLocale', () => {
  it('prefers the language the user picked over the browser languages', () => {
    expect(
      negotiateLocale({
        acceptLanguage: 'en-US,en;q=0.9',
        cookie: `theme=dark; ${LOCALE_COOKIE}=zh-CN; other=1`,
      }),
    ).toBe('zh-CN')
  })

  it('ignores an unsupported cookie value', () => {
    expect(negotiateLocale({ acceptLanguage: 'zh-CN', cookie: `${LOCALE_COOKIE}=klingon` })).toBe(
      'zh-CN',
    )
  })

  it('takes the best supported browser language, not just the first one', () => {
    expect(negotiateLocale({ acceptLanguage: 'fr-FR,fr;q=0.9,zh-TW;q=0.8,en;q=0.7' })).toBe('zh-CN')
    expect(negotiateLocale({ acceptLanguage: 'en;q=0.5, zh-CN;q=0.8' })).toBe('zh-CN')
    expect(negotiateLocale({ acceptLanguage: 'zh-CN;q=0, en' })).toBe('en-US')
  })

  it('defaults when nothing matches', () => {
    expect(negotiateLocale({})).toBe('en-US')
    expect(negotiateLocale({ acceptLanguage: 'fr, *;q=0.1' })).toBe('en-US')
  })
})

describe('migrateStoredLocale', () => {
  it('moves the old localStorage choice into the cookie once', () => {
    window.localStorage.setItem(LOCALE_COOKIE, 'zh-CN')

    expect(migrateStoredLocale()).toBe('zh-CN')
    expect(negotiateLocale({ cookie: document.cookie })).toBe('zh-CN')
    expect(migrateStoredLocale()).toBeUndefined()
  })

  it('drops garbage without writing a cookie', () => {
    window.localStorage.setItem(LOCALE_COOKIE, 'klingon')

    expect(migrateStoredLocale()).toBeUndefined()
    expect(document.cookie).not.toMatch(/basereact\.locale=\w/)
    expect(window.localStorage.getItem(LOCALE_COOKIE)).toBeNull()
  })
})
