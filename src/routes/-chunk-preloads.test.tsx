import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, it, vi } from 'vitest'

import { ChunkPreloads } from './-chunk-preloads'

const request = vi.hoisted(() => ({ hasAdminSession: true, language: 'zh-CN' }))

vi.mock('virtual:locale-chunks', () => ({
  default: { 'en-US': ['/assets/en.js'], 'zh-CN': ['/assets/zh.js'] },
}))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { language: request.language } }),
}))
vi.mock('@/lib/admin-session', () => ({ openedWithAdminSession: () => request.hasAdminSession }))
vi.mock('@tanstack/react-router', () => ({
  useRouter: () => ({
    getMatchedRoutes: (pathname: string) => [
      pathname === '/admin/login'
        ? [{ id: '__root__' }, { id: '/admin/login' }]
        : [{ id: '__root__' }, { id: '/admin/_shell' }, { id: '/admin/_shell/users/' }],
      {},
    ],
    latestLocation: { pathname: '/admin/users' },
    ssr: {
      manifest: {
        routes: {
          '/admin/_shell/users/': { preloads: ['/assets/users.js'] },
          '/admin/login': { preloads: ['/assets/login.js'] },
          __root__: { preloads: ['/assets/index.js'] },
        },
      },
    },
    state: { matches: [{ ssr: true }, { ssr: false }] },
  }),
}))

/** 服务端输出的预载,按出现的顺序。 */
function preloaded(): string[] {
  const html = renderToStaticMarkup(<ChunkPreloads />)
  return [...html.matchAll(/<link href="([^"]+)" rel="modulepreload"\/>/g)].map(
    ([, href = '']) => href,
  )
}

beforeEach(() => {
  request.hasAdminSession = true
  request.language = 'zh-CN'
})

it('preloads the copy of both languages first, then the chunks of the page', () => {
  expect(preloaded()).toStrictEqual([
    '/assets/zh.js',
    '/assets/en.js',
    '/assets/index.js',
    '/assets/users.js',
  ])
})

it('lists the fallback language once when it is the current one', () => {
  request.language = 'en-US'
  expect(preloaded()).toStrictEqual(['/assets/en.js', '/assets/index.js', '/assets/users.js'])
})

it('does not make a visitor without an admin session download the admin page', () => {
  request.hasAdminSession = false
  expect(preloaded()).toStrictEqual([
    '/assets/zh.js',
    '/assets/en.js',
    '/assets/index.js',
    '/assets/login.js',
  ])
})
