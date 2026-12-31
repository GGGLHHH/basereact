import { describe, expect, it } from 'vitest'

import type { RouterInRender } from './client-rendered-chunks'
import { clientRenderedChunks } from './client-rendered-chunks'

const MANIFEST = {
  routes: {
    __root__: { preloads: ['/assets/index.js', '/assets/vendor.js'] },
    '/admin/_shell': { preloads: [{ href: '/assets/shell.js' }] },
    '/admin/_shell/users/': { preloads: ['/assets/users.js'] },
    '/admin/login': { preloads: ['/assets/login.js'] },
    '/frontend/_shell/about': { preloads: ['/assets/about.js'] },
    '/frontend/home': { preloads: ['/assets/home.js'] },
  },
}

/** 地址 → 匹配到的路由(没有自己的块的不在清单里);第二项里的 `**` 是没对上的那一截。 */
const MATCHED: Record<string, readonly [string[], Record<string, string>]> = {
  '/admin/login': [['/admin', '/admin/login'], {}],
  '/admin/users': [['/admin', '/admin/_shell', '/admin/_shell/users', '/admin/_shell/users/'], {}],
  '/admin/users/a/b/c': [['/admin', '/admin/_shell', '/admin/_shell/users'], { '**': 'a/b/c' }],
  '/frontend/about': [['/frontend/_shell', '/frontend/_shell/about'], {}],
  '/frontend/home': [['/frontend/home'], {}],
}

function router(pathname: string, isRenderedByServer = false): RouterInRender {
  return {
    getMatchedRoutes: path => {
      const [ids, params] = MATCHED[path]!
      return [['__root__', ...ids].map(id => ({ id })), params]
    },
    latestLocation: { pathname },
    ssr: { manifest: MANIFEST },
    state: { matches: [{ ssr: true }, { ssr: isRenderedByServer }] },
  }
}

describe('clientRenderedChunks', () => {
  it('lists every chunk of the matched routes when the page is left to the browser', () => {
    expect(clientRenderedChunks(router('/admin/users'), true)).toStrictEqual([
      '/assets/index.js',
      '/assets/vendor.js',
      '/assets/shell.js',
      '/assets/users.js',
    ])
  })

  it('lists the login page instead for someone the guard will send there', () => {
    const login = ['/assets/index.js', '/assets/vendor.js', '/assets/login.js']

    expect(clientRenderedChunks(router('/admin/users'), false)).toStrictEqual(login)
    // 登录页自己不用会话。
    expect(clientRenderedChunks(router('/admin/login'), false)).toStrictEqual(login)
  })

  it('does not ask for an admin session outside the admin shell', () => {
    expect(clientRenderedChunks(router('/frontend/about'), false)).toContain('/assets/about.js')
  })

  it('adds nothing to a 404: none of the page it almost matched is drawn', () => {
    expect(clientRenderedChunks(router('/admin/users/a/b/c'), true)).toStrictEqual([])
    expect(clientRenderedChunks(router('/admin/users/a/b/c'), false)).toStrictEqual([])
  })

  it('adds nothing to a page the server rendered in full', () => {
    expect(clientRenderedChunks(router('/frontend/home', true), true)).toStrictEqual([])
  })

  it('adds nothing without a build manifest (dev server)', () => {
    const page = router('/admin/users')

    expect(clientRenderedChunks({ ...page, ssr: undefined }, true)).toStrictEqual([])
    expect(clientRenderedChunks({ ...page, ssr: { manifest: undefined } }, true)).toStrictEqual([])
  })
})
