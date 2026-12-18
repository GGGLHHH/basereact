import type {
  CertificatePreviewChange,
  SiteBatchCdnOutcome,
  SiteBatchCertificateOutcome,
  SiteBatchDomainStatus,
  SiteBatchHttpsOutcome,
  SiteBatchPreviewResponse,
  SiteBatchResponse,
  SiteBatchSiteOutcome,
  SiteBatchStatus,
} from '@/generated/api-types'

/** 建站表单里填的东西。`proxy` 为空表示还没选过。 */
export interface SiteBatchDraft {
  domains: string
  keepCertificate: boolean
  proxy: string
  /** 这批域名在 Cloudflare 开了代理。 */
  throughCloudflare: boolean
}

export const EMPTY_DRAFT: SiteBatchDraft = {
  domains: '',
  keepCertificate: false,
  proxy: '',
  throughCloudflare: false,
}

/**
 * 确认提交后会被整个删掉重建的网站数。
 *
 * 同一个网站只算一次:预览是按域名列的,不同域名可能指到同一个网站。
 */
export function countSitesToDelete(preview: Pick<SiteBatchPreviewResponse, 'domains'>): number {
  const names = preview.domains.flatMap(domain =>
    domain.sites.filter(site => site.change === 'delete').map(site => site.name),
  )
  return new Set(names).size
}

/** 一批里没成功的域名。 */
export function failedDomains(batch: Pick<SiteBatchResponse, 'domains'>): string[] {
  return batch.domains.filter(item => item.status === 'failed').map(item => item.domain)
}

/** 有了结果的域名占比,0~100。 */
export function batchProgress(batch: Pick<SiteBatchResponse, 'domains'>): number {
  const finished = batch.domains.filter(
    item => item.status === 'succeeded' || item.status === 'failed',
  ).length
  return batch.domains.length === 0 ? 0 : Math.round((finished / batch.domains.length) * 100)
}

/** 重试一批里失败的域名:反代地址、证书选项、走不走 CDN 照那一批的,不然域名会被指到别的后端去。 */
export function retryDraft(
  batch: Pick<SiteBatchResponse, 'cdn' | 'domains' | 'keep_certificate' | 'proxy'>,
): SiteBatchDraft {
  return {
    domains: failedDomains(batch).join('\n'),
    keepCertificate: batch.keep_certificate,
    proxy: batch.proxy,
    throughCloudflare: batch.cdn === 'cloudflare',
  }
}

/** 实际要用的反代地址;空串表示选过的那个已经不在允许的清单里,得重新选。 */
export function resolveProxy(selected: string, allowed: readonly string[]): string {
  if (selected === '') {
    return allowed[0] ?? ''
  }
  return allowed.includes(selected) ? selected : ''
}

// 闭集取值 → 文案 key。键跟着生成的类型走:后端加了取值,这里编译报错。
export const BATCH_STATUS_KEYS = {
  completed: 'ops.batch.status.completed',
  interrupted: 'ops.batch.status.interrupted',
  running: 'ops.batch.status.running',
} as const satisfies Record<SiteBatchStatus, string>

export const DOMAIN_STATUS_KEYS = {
  failed: 'ops.batch.domainStatus.failed',
  running: 'ops.batch.domainStatus.running',
  succeeded: 'ops.batch.domainStatus.succeeded',
  waiting: 'ops.batch.domainStatus.waiting',
} as const satisfies Record<SiteBatchDomainStatus, string>

export const CERTIFICATE_OUTCOME_KEYS = {
  failed: 'ops.batch.certificateOutcome.failed',
  issued: 'ops.batch.certificateOutcome.issued',
  replaced: 'ops.batch.certificateOutcome.replaced',
  reused: 'ops.batch.certificateOutcome.reused',
} as const satisfies Record<SiteBatchCertificateOutcome, string>

export const SITE_OUTCOME_KEYS = {
  created: 'ops.batch.siteOutcome.created',
  failed: 'ops.batch.siteOutcome.failed',
  replaced: 'ops.batch.siteOutcome.replaced',
  split: 'ops.batch.siteOutcome.split',
} as const satisfies Record<SiteBatchSiteOutcome, string>

export const HTTPS_OUTCOME_KEYS = {
  active: 'ops.batch.httpsOutcome.active',
  failed: 'ops.batch.httpsOutcome.failed',
} as const satisfies Record<SiteBatchHttpsOutcome, string>

export const CERTIFICATE_CHANGE_KEYS = {
  replace: 'ops.batch.preview.certificate.replace',
  request: 'ops.batch.preview.certificate.request',
  retry: 'ops.batch.preview.certificate.retry',
  reuse: 'ops.batch.preview.certificate.reuse',
  wait: 'ops.batch.preview.certificate.wait',
} as const satisfies Record<CertificatePreviewChange, string>

export const CDN_OUTCOME_KEYS = {
  active: 'ops.batch.cdnOutcome.active',
  unverified: 'ops.batch.cdnOutcome.unverified',
} as const satisfies Record<SiteBatchCdnOutcome, string>
