import {
  Button,
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  Input,
  Textarea,
} from '@gedatou/cadenza-ui'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useTestPanelConnection, useUpdatePanelSettings } from '@/api/ops'
import type { PanelSettingsResponse } from '@/generated/api-types'
import { getErrorMessage } from '@/lib/api-client'
import { formatDateTime } from '@/lib/datetime'

import { Notice } from './notice'
import { TrustedCertificateField } from './trusted-certificate-field'

interface PanelSettingsValues {
  acmeAccountEmail: string
  address: string
  allowedProxies: string
  apiKey: string
  cloudflareToken: string
  httpsCheckHost: string
  trustedCertificate: string
}

const FIELDS = [
  'acmeAccountEmail',
  'address',
  'allowedProxies',
  'apiKey',
  'cloudflareToken',
  'httpsCheckHost',
  'trustedCertificate',
] as const satisfies readonly (keyof PanelSettingsValues)[]

function initialValues(settings: PanelSettingsResponse): PanelSettingsValues {
  return {
    acmeAccountEmail: settings.acme_account_email,
    address: settings.address,
    allowedProxies: settings.allowed_proxies.join('\n'),
    // 后端不返回密钥;留空提交表示沿用存着的那把。
    apiKey: '',
    cloudflareToken: '',
    httpsCheckHost: settings.https_check_host,
    trustedCertificate: settings.trusted_certificate,
  }
}

const API_KEY_STATE_KEYS = {
  missing: 'ops.panel.fields.apiKey.state.missing',
  set: 'ops.panel.fields.apiKey.state.set',
  unreadable: 'ops.panel.fields.apiKey.state.unreadable',
} as const satisfies Record<PanelSettingsResponse['api_key_state'], string>

const CLOUDFLARE_TOKEN_STATE_KEYS = {
  missing: 'ops.panel.fields.cloudflareToken.state.missing',
  set: 'ops.panel.fields.cloudflareToken.state.set',
  unreadable: 'ops.panel.fields.cloudflareToken.state.unreadable',
} as const satisfies Record<PanelSettingsResponse['cloudflare_token_state'], string>

/** 留空 = 沿用存着的那个,发 null。 */
function secretOrNull(value: string): null | string {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

/** 1Panel 连接设置。父组件在保存后用新的 `updated_at` 换 key,表单按服务端规整后的值重新初始化。 */
export function PanelSettingsForm({ settings }: { settings: PanelSettingsResponse }) {
  const { t } = useTranslation('common')
  const id = useId()
  const save = useUpdatePanelSettings()
  const test = useTestPanelConnection()
  const [values, setValues] = useState(() => initialValues(settings))
  const [addressError, setAddressError] = useState(false)
  const initial = initialValues(settings)
  const isDirty = FIELDS.some(key => values[key] !== initial[key])
  const address = values.address.trim()
  const usesHttps = /^https:\/\//i.test(address)
  const busy = save.isPending

  const update = (patch: Partial<PanelSettingsValues>) => setValues(prev => ({ ...prev, ...patch }))

  const handleSubmit = () => {
    if (address === '') {
      setAddressError(true)
      return
    }
    save.mutate(
      {
        acme_account_email: values.acmeAccountEmail.trim(),
        address,
        allowed_proxies: values.allowedProxies
          .split('\n')
          .map(line => line.trim())
          .filter(line => line !== ''),
        api_key: secretOrNull(values.apiKey),
        cloudflare_token: secretOrNull(values.cloudflareToken),
        https_check_host: values.httpsCheckHost.trim(),
        trusted_certificate: usesHttps ? values.trustedCertificate : '',
      },
      {
        onError: error => {
          toast.error(getErrorMessage(error))
        },
        onSuccess: () => {
          toast.success(t('ops.panel.saved'))
        },
      },
    )
  }

  return (
    <form
      className='flex max-w-2xl flex-col gap-5'
      noValidate
      onSubmit={event => {
        event.preventDefault()
        handleSubmit()
      }}
    >
      {settings.master_key_configured ? null : (
        <Notice title={t('ops.panel.disabled.title')} tone='destructive'>
          {t('ops.panel.disabled.description')}
        </Notice>
      )}
      {settings.api_key_state === 'unreadable' ? (
        <Notice title={t('ops.panel.unreadable.title')} tone='destructive'>
          {t('ops.panel.unreadable.description')}
        </Notice>
      ) : null}
      {settings.cloudflare_token_state === 'unreadable' ? (
        <Notice title={t('ops.panel.cloudflareUnreadable.title')} tone='destructive'>
          {t('ops.panel.cloudflareUnreadable.description')}
        </Notice>
      ) : null}
      <FieldGroup className='gap-5'>
        <Field data-invalid={addressError || undefined}>
          <FieldLabel htmlFor={`${id}-address`} required>
            {t('ops.panel.fields.address.label')}
          </FieldLabel>
          <Input
            aria-invalid={addressError || undefined}
            autoComplete='off'
            disabled={busy}
            id={`${id}-address`}
            placeholder='http://127.0.0.1:10086'
            value={values.address}
            onChange={event => {
              setAddressError(false)
              update({ address: event.target.value })
            }}
          />
          <FieldDescription>{t('ops.panel.fields.address.hint')}</FieldDescription>
          {addressError ? <FieldError>{t('ops.panel.addressRequired')}</FieldError> : null}
        </Field>
        {usesHttps ? (
          <TrustedCertificateField
            address={address}
            disabled={busy}
            value={values.trustedCertificate}
            onChange={trustedCertificate => update({ trustedCertificate })}
          />
        ) : null}
        <Field>
          <FieldLabel htmlFor={`${id}-api-key`}>{t('ops.panel.fields.apiKey.label')}</FieldLabel>
          <Input
            // new-password:别让浏览器把登录密码填进来。
            autoComplete='new-password'
            disabled={busy || !settings.master_key_configured}
            id={`${id}-api-key`}
            placeholder={t(API_KEY_STATE_KEYS[settings.api_key_state])}
            type='password'
            value={values.apiKey}
            onChange={event => update({ apiKey: event.target.value })}
          />
          <FieldDescription>{t('ops.panel.fields.apiKey.hint')}</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-check-host`}>
            {t('ops.panel.fields.checkHost.label')}
          </FieldLabel>
          <Input
            autoComplete='off'
            disabled={busy}
            id={`${id}-check-host`}
            placeholder={t('ops.panel.fields.checkHost.placeholder')}
            value={values.httpsCheckHost}
            onChange={event => update({ httpsCheckHost: event.target.value })}
          />
          <FieldDescription>{t('ops.panel.fields.checkHost.hint')}</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-acme`}>{t('ops.panel.fields.acmeAccount.label')}</FieldLabel>
          <Input
            autoComplete='off'
            disabled={busy}
            id={`${id}-acme`}
            placeholder={t('ops.panel.fields.acmeAccount.placeholder')}
            value={values.acmeAccountEmail}
            onChange={event => update({ acmeAccountEmail: event.target.value })}
          />
          <FieldDescription>{t('ops.panel.fields.acmeAccount.hint')}</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-proxies`}>
            {t('ops.panel.fields.allowedProxies.label')}
          </FieldLabel>
          <Textarea
            className='font-mono'
            disabled={busy}
            id={`${id}-proxies`}
            placeholder={'http://127.0.0.1:8868\nhttp://127.0.0.1:8878'}
            rows={4}
            value={values.allowedProxies}
            onChange={event => update({ allowedProxies: event.target.value })}
          />
          <FieldDescription>{t('ops.panel.fields.allowedProxies.hint')}</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-cloudflare-token`}>
            {t('ops.panel.fields.cloudflareToken.label')}
          </FieldLabel>
          <Input
            autoComplete='new-password'
            disabled={busy || !settings.master_key_configured}
            id={`${id}-cloudflare-token`}
            placeholder={t(CLOUDFLARE_TOKEN_STATE_KEYS[settings.cloudflare_token_state])}
            type='password'
            value={values.cloudflareToken}
            onChange={event => update({ cloudflareToken: event.target.value })}
          />
          <FieldDescription>{t('ops.panel.fields.cloudflareToken.hint')}</FieldDescription>
        </Field>
      </FieldGroup>
      {test.data !== undefined && !isDirty ? (
        test.data.connected ? (
          <Notice title={t('ops.panel.connection.ok')}>
            {t('ops.panel.connection.details', {
              account: test.data.acme_account_email ?? '',
              http: test.data.http_port ?? '',
              https: test.data.https_port ?? '',
            })}
            {test.data.cloudflare === 'verified' ? (
              <p>{t('ops.panel.connection.cloudflareVerified')}</p>
            ) : null}
          </Notice>
        ) : (
          <Notice title={t('ops.panel.connection.failed')} tone='destructive'>
            {test.data.reason}
          </Notice>
        )
      ) : null}
      <div className='flex flex-wrap items-center gap-3'>
        <Button disabled={busy || !isDirty} type='submit'>
          {busy ? t('ops.panel.actions.saving') : t('ops.panel.actions.save')}
        </Button>
        <Button
          // 测的是存着的设置,有没保存的改动时测出来的结果会误导人。
          disabled={isDirty || test.isPending || settings.api_key_state !== 'set'}
          type='button'
          variant='outline'
          onClick={() =>
            test.mutate(undefined, {
              onError: error => {
                toast.error(getErrorMessage(error))
              },
            })
          }
        >
          {test.isPending ? t('ops.panel.actions.testing') : t('ops.panel.actions.test')}
        </Button>
        {settings.updated_at === null || settings.updated_at === undefined ? null : (
          <span className='text-sm text-muted-foreground'>
            {t('ops.panel.updatedBy', {
              account: settings.updated_by ?? '',
              time: formatDateTime(settings.updated_at),
            })}
          </span>
        )}
      </div>
    </form>
  )
}
