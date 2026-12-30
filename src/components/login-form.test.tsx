// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiErrorClass } from '@/lib/api-client'

import { LoginForm } from './login-form'

const h = vi.hoisted(() => ({
  adminLogin: vi.fn(),
  navigate: vi.fn(),
  userLogin: vi.fn(),
}))

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@tanstack/react-router', async importOriginal => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useNavigate: () => h.navigate,
}))
vi.mock('@/api/auth', () => ({
  frontendLandingAfterLogin: vi.fn().mockResolvedValue('/frontend/home'),
  useAdminLogin: () => ({ isPending: false, mutateAsync: h.adminLogin }),
  useLogin: () => ({ isPending: false, mutateAsync: h.userLogin }),
}))
vi.mock('@tanstack/react-query', async importOriginal => ({
  ...(await importOriginal<typeof import('@tanstack/react-query')>()),
  useQueryClient: () => ({}),
}))

beforeEach(() => {
  h.adminLogin.mockReset()
  h.userLogin.mockReset()
  h.navigate.mockReset().mockResolvedValue(undefined)
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

async function submit(identifier: string, password: string) {
  fireEvent.change(screen.getByLabelText(/Email or username/), { target: { value: identifier } })
  fireEvent.change(screen.getByLabelText(/Password/), { target: { value: password } })
  fireEvent.click(screen.getByRole('button', { name: 'Login' }))
}

describe('loginForm', () => {
  it('explains tenant_required on the admin login in the UI language and stays on the login page', async () => {
    // 后台登录:账号不属于任何组织、也没有平台权限 → 后端 403 tenant_required,不发 token。
    h.adminLogin.mockRejectedValue(
      new ApiErrorClass('A current tenant is required', { code: 'tenant_required', status: 403 }),
    )
    render(<LoginForm />)

    await submit('lonely', 'pw')

    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    const message = vi.mocked(toast.error).mock.calls[0]?.[0]
    // 翻译过的说明(不属于任何组织、联系管理员),不是后端的英文原文。
    expect(message).toMatch(/does not belong to any organization/)
    expect(message).toMatch(/Contact an administrator/)
    expect(message).not.toBe('A current tenant is required')
    expect(h.navigate).not.toHaveBeenCalled()
  })

  it('offers no password recovery link while there is no recovery page', () => {
    render(<LoginForm />)
    expect(screen.queryAllByRole('link')).toHaveLength(0)
  })

  it('declares method=post so a submit before hydration never puts the password in the URL', () => {
    // 公开站的登录页是 SSR 的:脚本接管之前表单就在页面上了。没有 method 的话,那时的原生提交是 GET,
    // 账号密码会进地址栏(浏览器历史、Referer、访问日志)。提交按钮在水合前是禁用的,这里是第二道。
    const { container } = render(<LoginForm />)

    expect(container.querySelector('form')?.getAttribute('method')).toBe('post')
  })

  it('still shows the server message for other login errors', async () => {
    h.adminLogin.mockRejectedValue(
      new ApiErrorClass('Invalid credentials', { code: 'unauthorized', status: 401 }),
    )
    render(<LoginForm />)

    await submit('alice', 'wrong')

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Invalid credentials'))
    expect(h.navigate).not.toHaveBeenCalled()
  })

  it('names both empty fields and sends nothing', async () => {
    render(<LoginForm />)

    fireEvent.click(screen.getByRole('button', { name: 'Login' }))

    expect(await screen.findByText('Email or username is required')).toBeTruthy()
    expect(screen.getByText('Password is required')).toBeTruthy()
    expect(h.adminLogin).not.toHaveBeenCalled()
  })

  it('goes to the admin home after a successful admin login', async () => {
    h.adminLogin.mockResolvedValue({
      email_verified: false,
      id: 'u1',
      roles: [],
      username: 'alice',
    })
    render(<LoginForm />)

    await submit('alice', 'pw')

    await waitFor(() => expect(h.navigate).toHaveBeenCalledWith({ to: '/admin/home' }))
    expect(toast.error).not.toHaveBeenCalled()
  })
})
