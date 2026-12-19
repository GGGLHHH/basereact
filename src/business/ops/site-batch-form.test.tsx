// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { PanelSettingsResponse } from '@/generated/api-types'

import type { SiteBatchDraft } from './site-batch'
import { EMPTY_DRAFT } from './site-batch'
import { SiteBatchForm } from './site-batch-form'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to }: { children?: ReactNode; to: string }) => <a href={to}>{children}</a>,
}))

const h = vi.hoisted(() => ({ preview: vi.fn() }))
vi.mock('@/api/ops', () => ({
  useCreateSiteBatch: () => ({ isPending: false, mutateAsync: vi.fn() }),
  usePreviewSiteBatch: () => ({ isPending: false, mutate: h.preview }),
}))

beforeEach(() => {
  h.preview.mockReset()
})

afterEach(() => {
  cleanup()
})

function settings(patch: Partial<PanelSettingsResponse> = {}): PanelSettingsResponse {
  return {
    acme_account_email: '',
    address: 'http://127.0.0.1:27086',
    allowed_proxies: ['http://127.0.0.1:8868'],
    api_key_state: 'set',
    cloudflare_token_state: 'set',
    https_check_host: '127.0.0.1',
    master_key_configured: true,
    trusted_certificate: '',
    ...patch,
  }
}

/** 表单的草稿由页面保管,这里替页面保管。 */
function Harness({
  initial = EMPTY_DRAFT,
  settings: given,
}: {
  initial?: SiteBatchDraft
  settings: PanelSettingsResponse
}) {
  const [draft, setDraft] = useState<SiteBatchDraft>(initial)
  return (
    <SiteBatchForm draft={draft} settings={given} onDraftChange={setDraft} onSubmitted={vi.fn()} />
  )
}

describe('siteBatchForm', () => {
  it('cannot go through Cloudflare before a Cloudflare token is saved', () => {
    render(<Harness settings={settings({ cloudflare_token_state: 'missing' })} />)
    const cdn = screen.getByRole('checkbox', { name: 'Through Cloudflare CDN' })
    expect(cdn.getAttribute('aria-disabled')).toBe('true')
    expect(screen.getByText(/Save a Cloudflare API token/)).toBeTruthy()
  })

  it('previews a batch through Cloudflare when asked to', async () => {
    render(<Harness settings={settings()} />)
    fireEvent.change(screen.getByLabelText(/Domains/), { target: { value: 'a.example.com' } })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Through Cloudflare CDN' }))
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    await waitFor(() => expect(h.preview).toHaveBeenCalledTimes(1))
    expect(h.preview.mock.calls[0]?.[0]).toStrictEqual({
      cdn: 'cloudflare',
      domains: 'a.example.com',
      keep_certificate: false,
      proxy: 'http://127.0.0.1:8868',
    })
  })

  it('counts what it recognizes while typing and names what it does not', () => {
    render(<Harness settings={settings()} />)
    expect(screen.queryByText(/Domains recognized/)).toBeNull()
    const domains = screen.getByLabelText(/Domains/)
    fireEvent.change(domains, { target: { value: 'a.example.com, b.example.com localhost' } })
    expect(screen.getByText('Domains recognized: 2')).toBeTruthy()
    expect(screen.getByText('Not recognized: localhost')).toBeTruthy()

    const many = Array.from({ length: 101 }, (_, index) => `s${index}.example.com`).join('\n')
    fireEvent.change(domains, { target: { value: many } })
    expect(screen.getByText(/At most 100 in a batch/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Preview' })).toHaveProperty('disabled', true)
  })

  it('previews a plain batch by default', async () => {
    render(<Harness settings={settings()} />)
    fireEvent.change(screen.getByLabelText(/Domains/), { target: { value: 'a.example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    await waitFor(() => expect(h.preview).toHaveBeenCalledTimes(1))
    expect(h.preview.mock.calls[0]?.[0]).toMatchObject({ cdn: 'none' })
  })

  it('refuses to quietly drop Cloudflare from a retried batch when the token cannot be used', () => {
    render(
      <Harness
        initial={{ ...EMPTY_DRAFT, domains: 'a.example.com', throughCloudflare: true }}
        settings={settings({ cloudflare_token_state: 'unreadable' })}
      />,
    )
    expect(screen.getByText('This batch went through Cloudflare')).toBeTruthy()
    expect(screen.getByRole('link').getAttribute('href')).toBe('/admin/panel-settings')
    expect(screen.getByRole('button', { name: 'Preview' })).toHaveProperty('disabled', true)
  })
})
