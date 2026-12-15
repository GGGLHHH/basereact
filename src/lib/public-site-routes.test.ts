// @vitest-environment happy-dom

import { QueryClient } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { requestJson } from './api-client'
import { globalRouter } from './global-router'
import { leaveEndedSession } from './session-sync'

// 派生项目把公开站做在别的路径下时只改 src/site.ts:这里换一套地址,确认跳转都跟着它走。
vi.mock('@/site', () => ({
  PUBLIC_SITE: { home: '/start', login: '/sign-in', noTenant: '/no-org' },
}))

const fetchMock = vi.fn<typeof fetch>()

const OriginalRequest = globalThis.Request
class BaseUrlRequest extends OriginalRequest {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(
      typeof input === 'string' && input.startsWith('/') ? `http://localhost${input}` : input,
      init,
    )
  }
}

beforeEach(() => {
  vi.stubGlobal('Request', BaseUrlRequest)
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  fetchMock.mockReset()
  globalRouter.instance = null
})

function jsonResponse(status: number, body: unknown = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

// 刷新成功、重试仍 401 = 终态失效。刷新成功会清掉 api-client「已处理过一次」的标记,用例之间互不影响。
function sessionEndsAfterRefresh() {
  fetchMock.mockImplementation(async input => {
    const request = input as Request
    if (request.url.endsWith('/auth/refresh')) {
      return jsonResponse(200)
    }
    return jsonResponse(401, { error: 'expired' })
  })
}

function fakeRouter(pathname: string) {
  const navigate = vi.fn<(options: { to: string }) => Promise<void>>().mockResolvedValue(undefined)
  const router = {
    navigate,
    options: { context: { queryClient: new QueryClient() } },
    state: { location: { pathname } },
  }
  return { navigate, router }
}

it('sends a public page to the configured login when the session ends', async () => {
  const { navigate, router } = fakeRouter('/start')
  globalRouter.instance = router as unknown as typeof globalRouter.instance
  sessionEndsAfterRefresh()

  await expect(requestJson('frontend/widgets', { method: 'GET' })).rejects.toMatchObject({
    status: 401,
  })
  expect(navigate).toHaveBeenCalledWith({ to: '/sign-in' })
})

it('still sends an admin page to the admin login', async () => {
  const { navigate, router } = fakeRouter('/admin/widgets')
  globalRouter.instance = router as unknown as typeof globalRouter.instance
  sessionEndsAfterRefresh()

  await expect(requestJson('admin/widgets', { method: 'GET' })).rejects.toMatchObject({
    status: 401,
  })
  expect(navigate).toHaveBeenCalledWith({ to: '/admin/login' })
})

it('sends a tenant-less public visitor to the configured empty state', async () => {
  const { navigate, router } = fakeRouter('/start')
  globalRouter.instance = router as unknown as typeof globalRouter.instance
  fetchMock.mockImplementation(async () =>
    jsonResponse(403, { code: 'tenant_required', error: 'A current tenant is required' }),
  )

  await expect(requestJson('frontend/widgets', { method: 'GET' })).rejects.toMatchObject({
    status: 403,
  })
  expect(navigate).toHaveBeenCalledWith({ to: '/no-org' })
})

it('leaves an ended session on a public page for the configured login', async () => {
  const { navigate, router } = fakeRouter('/start')

  await leaveEndedSession(router.options.context.queryClient, router)

  expect(navigate).toHaveBeenCalledWith({ to: '/sign-in' })
})
