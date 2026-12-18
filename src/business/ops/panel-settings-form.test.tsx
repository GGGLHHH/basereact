// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { PanelSettingsResponse } from '@/generated/api-types'

import { PanelSettingsForm } from './panel-settings-form'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

const h = vi.hoisted(() => ({ save: vi.fn(), test: vi.fn() }))
vi.mock('@/api/ops', () => ({
  useReadPanelCertificate: () => ({ isPending: false, mutate: vi.fn(), reset: vi.fn() }),
  useTestPanelConnection: () => ({ data: undefined, isPending: false, mutate: h.test }),
  useUpdatePanelSettings: () => ({ isPending: false, mutate: h.save }),
}))

beforeEach(() => {
  h.save.mockReset()
  h.test.mockReset()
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
    cloudflare_token_state: 'missing',
    https_check_host: '127.0.0.1',
    master_key_configured: true,
    trusted_certificate: '',
    ...patch,
  }
}

describe('panelSettingsForm', () => {
  it('says the feature is not enabled when the server has no master key', () => {
    render(
      <PanelSettingsForm
        settings={settings({ api_key_state: 'missing', master_key_configured: false })}
      />,
    )
    expect(screen.getByText('Not enabled on this server')).toBeTruthy()
    expect(screen.getByLabelText('API key')).toHaveProperty('disabled', true)
    expect(screen.getByRole('button', { name: 'Test connection' })).toHaveProperty('disabled', true)
  })

  it('keeps the stored key when the key field is left blank', async () => {
    render(<PanelSettingsForm settings={settings()} />)
    fireEvent.change(screen.getByLabelText('Allowed proxy targets'), {
      target: { value: 'http://127.0.0.1:8868\n 127.0.0.1:8878 \n\n' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(1))
    expect(h.save.mock.calls[0]?.[0]).toStrictEqual({
      acme_account_email: '',
      address: 'http://127.0.0.1:27086',
      allowed_proxies: ['http://127.0.0.1:8868', '127.0.0.1:8878'],
      api_key: null,
      cloudflare_token: null,
      https_check_host: '127.0.0.1',
      trusted_certificate: '',
    })
  })

  it('offers the certificate field only for an https address', () => {
    render(<PanelSettingsForm settings={settings()} />)
    expect(screen.queryByText('Panel certificate')).toBeNull()
    fireEvent.change(screen.getByLabelText(/Panel address/), {
      target: { value: 'https://127.0.0.1:27086' },
    })
    expect(screen.getByText('Panel certificate')).toBeTruthy()
  })

  it('sends a new Cloudflare token and otherwise keeps the stored one', async () => {
    render(<PanelSettingsForm settings={settings({ cloudflare_token_state: 'set' })} />)
    const token = screen.getByLabelText('Cloudflare API token')
    expect(token).toHaveProperty('placeholder', 'Stored — leave blank to keep it')
    expect(token).toHaveProperty('type', 'password')
    fireEvent.change(token, { target: { value: '  cf-token  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(1))
    expect(h.save.mock.calls[0]?.[0]).toMatchObject({ api_key: null, cloudflare_token: 'cf-token' })
  })

  it('warns when the stored Cloudflare token cannot be read', () => {
    render(<PanelSettingsForm settings={settings({ cloudflare_token_state: 'unreadable' })} />)
    expect(screen.getByText('The stored Cloudflare token cannot be read')).toBeTruthy()
  })
})
