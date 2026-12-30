// @vitest-environment happy-dom

import { afterEach, describe, expect, it } from 'vitest'

import { ADMIN_SESSION_ATTRIBUTE, hasAdminSession, openedWithAdminSession } from './admin-session'

afterEach(() => {
  document.documentElement.removeAttribute(ADMIN_SESSION_ATTRIBUTE)
})

describe('hasAdminSession', () => {
  it('sees either cookie: the access token is gone long before the refresh token', () => {
    expect(hasAdminSession('admin_access_token=a; admin_refresh_token=r')).toBe(true)
    expect(hasAdminSession('basereact.locale=zh-CN;admin_refresh_token=r')).toBe(true)
  })

  it('does not take the public session, a lookalike or no cookie at all for one', () => {
    expect(hasAdminSession('access_token=a; refresh_token=r')).toBe(false)
    expect(hasAdminSession('not_admin_access_token=a; theme=admin_access_token')).toBe(false)
    expect(hasAdminSession('')).toBe(false)
    expect(hasAdminSession(undefined)).toBe(false)
  })
})

describe('openedWithAdminSession in the browser', () => {
  it('goes by what the server wrote on the document: the cookies are out of reach there', () => {
    expect(openedWithAdminSession()).toBe(false)

    document.documentElement.setAttribute(ADMIN_SESSION_ATTRIBUTE, '')
    expect(openedWithAdminSession()).toBe(true)
  })
})
