import {
  Button,
  Checkbox,
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  LinkButton,
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@gedatou/cadenza-ui'
import { Link } from '@tanstack/react-router'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useCreateSiteBatch, usePreviewSiteBatch } from '@/api/ops'
import type { PanelSettingsResponse, SiteBatchPreviewResponse } from '@/generated/api-types'
import { getErrorMessage } from '@/lib/api-client'

import { Notice } from './notice'
import type { SiteBatchDraft } from './site-batch'
import { MAX_BATCH_DOMAINS, recognizeDomains, resolveProxy } from './site-batch'
import { SiteBatchPreview } from './site-batch-preview'

interface SiteBatchFormProps {
  draft: SiteBatchDraft
  settings: PanelSettingsResponse
  onDraftChange: (draft: SiteBatchDraft) => void
  onSubmitted: (batchId: string) => void
}

/**
 * 填域名 → 预览影响 → 确认提交。
 *
 * 预览里的 fingerprint 绑定「这次的输入 + 面板当时的现状」,所以输入一改预览就作废,得重新来一遍;后端也会再核一次。
 */
export function SiteBatchForm({ draft, onDraftChange, onSubmitted, settings }: SiteBatchFormProps) {
  const { t } = useTranslation('common')
  const id = useId()
  const [previewed, setPreviewed] = useState<{ input: string; preview: SiteBatchPreviewResponse }>()
  const preview = usePreviewSiteBatch()
  const create = useCreateSiteBatch()

  const proxies = settings.allowed_proxies
  const proxy = resolveProxy(draft.proxy, proxies)
  // 没存 Cloudflare Token 时这一项勾不上。重试一批走过 CDN 的,Token 却用不了:不许悄悄按普通批次
  // 提交(会删站重建、改用 HTTP 验证、不开真实 IP),得先把 Token 填好。
  const cloudflareReady = settings.cloudflare_token_state === 'set'
  const throughCloudflare = draft.throughCloudflare && cloudflareReady
  const cloudflareLost = draft.throughCloudflare && !cloudflareReady
  const body = {
    cdn: throughCloudflare ? ('cloudflare' as const) : ('none' as const),
    domains: draft.domains,
    keep_certificate: draft.keepCertificate,
    proxy,
  }
  const input = JSON.stringify(body)
  const recognized = recognizeDomains(draft.domains)
  const tooMany = recognized.total > MAX_BATCH_DOMAINS
  const current = previewed?.input === input ? previewed.preview : undefined

  if (!settings.master_key_configured || settings.api_key_state !== 'set' || proxies.length === 0) {
    return (
      <Notice title={t('ops.batch.notConfigured.title')}>
        <p>{t('ops.batch.notConfigured.description')}</p>
        <LinkButton
          className='mt-2'
          render={<Link to='/admin/panel-settings' />}
          size='sm'
          variant='outline'
        >
          {t('ops.batch.notConfigured.link')}
        </LinkButton>
      </Notice>
    )
  }

  const proxyItems = proxies.map(item => ({ label: item, value: item }))

  return (
    <div className='flex flex-col gap-5'>
      <FieldGroup className='max-w-2xl gap-5'>
        <Field>
          <FieldLabel htmlFor={`${id}-domains`} required>
            {t('ops.batch.fields.domains.label')}
          </FieldLabel>
          <Textarea
            className='font-mono'
            disabled={preview.isPending}
            id={`${id}-domains`}
            placeholder={'a.example.com\nb.example.com'}
            rows={6}
            value={draft.domains}
            onChange={event => onDraftChange({ ...draft, domains: event.target.value })}
          />
          {draft.domains.trim() === '' ? null : (
            <output className='flex flex-col gap-1 text-sm'>
              <span className={tooMany ? 'text-destructive' : 'text-muted-foreground'}>
                {t('ops.batch.fields.domains.recognized', { total: recognized.total })}
                {tooMany
                  ? ` · ${t('ops.batch.fields.domains.tooMany', { max: MAX_BATCH_DOMAINS })}`
                  : null}
              </span>
              {recognized.invalid.length > 0 ? (
                <span className='wrap-anywhere text-destructive'>
                  {t('ops.batch.fields.domains.invalid', { list: recognized.invalid.join(' ') })}
                </span>
              ) : null}
            </output>
          )}
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-proxy`}>{t('ops.batch.fields.proxy.label')}</FieldLabel>
          <Select
            disabled={preview.isPending}
            items={proxyItems}
            value={proxy}
            onValueChange={value => {
              if (value !== null) {
                onDraftChange({ ...draft, proxy: value })
              }
            }}
          >
            <SelectTrigger className='w-full max-w-sm' id={`${id}-proxy`}>
              {/* proxy 为空 = 选过的地址已不在允许的清单里 */}
              <SelectValue
                placeholder={t('ops.batch.fields.proxy.unavailable', { proxy: draft.proxy })}
              />
            </SelectTrigger>
            <SelectPopup>
              {proxyItems.map(item => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </Field>
        <Field orientation='horizontal'>
          <Checkbox
            checked={draft.keepCertificate}
            disabled={preview.isPending}
            id={`${id}-keep`}
            onCheckedChange={checked => onDraftChange({ ...draft, keepCertificate: checked })}
          />
          <FieldContent>
            <FieldLabel htmlFor={`${id}-keep`}>
              {t('ops.batch.fields.keepCertificate.label')}
            </FieldLabel>
          </FieldContent>
        </Field>
        <Field orientation='horizontal'>
          <Checkbox
            checked={throughCloudflare}
            disabled={preview.isPending || !cloudflareReady}
            id={`${id}-cloudflare`}
            onCheckedChange={checked => onDraftChange({ ...draft, throughCloudflare: checked })}
          />
          <FieldContent>
            <FieldLabel htmlFor={`${id}-cloudflare`}>
              {t('ops.batch.fields.cloudflare.label')}
            </FieldLabel>
            {cloudflareReady ? null : (
              <FieldDescription>{t('ops.batch.fields.cloudflare.needsToken')}</FieldDescription>
            )}
          </FieldContent>
        </Field>
      </FieldGroup>
      {cloudflareLost ? (
        <Notice title={t('ops.batch.cloudflareLost.title')} tone='destructive'>
          <p>{t('ops.batch.cloudflareLost.description')}</p>
          <LinkButton
            className='mt-2'
            render={<Link to='/admin/panel-settings' />}
            size='sm'
            variant='outline'
          >
            {t('ops.batch.notConfigured.link')}
          </LinkButton>
        </Notice>
      ) : null}
      <div>
        <Button
          disabled={
            draft.domains.trim() === '' ||
            tooMany ||
            proxy === '' ||
            preview.isPending ||
            cloudflareLost
          }
          variant={current === undefined ? 'default' : 'outline'}
          onClick={() =>
            preview.mutate(body, {
              onError: error => {
                toast.error(getErrorMessage(error))
              },
              onSuccess: result => setPreviewed({ input, preview: result }),
            })
          }
        >
          {preview.isPending ? t('ops.batch.actions.previewing') : t('ops.batch.actions.preview')}
        </Button>
      </div>
      {current === undefined ? null : (
        <SiteBatchPreview
          preview={current}
          onConfirm={async () => {
            try {
              const batch = await create.mutateAsync({ ...body, fingerprint: current.fingerprint })
              setPreviewed(undefined)
              onSubmitted(batch.id)
            } catch (error) {
              // 409 多半是面板变了或刚有一批在跑,这份预览已经没用了。
              setPreviewed(undefined)
              throw error
            }
          }}
        />
      )}
    </div>
  )
}
