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

/** 一批最多几个域名(后端同一个数)。 */
export const MAX_BATCH_DOMAINS = 100

const DOMAIN_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?!$)|$)){4}$/
const IPV6 = /^(?=(?:.*:){2})[\da-f:.]+$/i

/** 一段输入里的域名(小写、中文转成 punycode);认不出来 → null。接受带协议、带路径、结尾带点的写法。 */
function toDomain(raw: string): string | null {
  const host = raw
    .toLowerCase()
    .replace(/^[a-z][a-z\d+.-]*:\/\//, '')
    .replace(/[/?#].*$/, '')
    .replace(/\.$/, '')
  let name = host
  if (/[\u0080-\uFFFF]/.test(host) && !/[:*]/.test(host)) {
    try {
      name = new URL(`http://${host}`).hostname
    } catch {
      return null
    }
  }
  const labels = name.split('.')
  const valid =
    name.length <= 253 &&
    labels.length > 1 &&
    labels.every(label => DOMAIN_LABEL.test(label)) &&
    !/^\d+$/.test(labels.at(-1) ?? '')
  return valid ? name : null
}

/**
 * 边输入边数认出了几个域名。和后端拆分输入的规则一样:空白、逗号、分号、顿号都是分隔符,单独的 IP 跳过,重复的算一个。
 * 只用来提示,真正要处理哪些以预览为准。
 */
export function recognizeDomains(text: string): { invalid: string[]; total: number } {
  const domains = new Set<string>()
  const invalid = new Set<string>()
  for (const raw of text.split(/[\s,;\u3001\uFF0C\uFF1B]+/)) {
    if (raw === '' || IPV4.test(raw) || IPV6.test(raw)) {
      continue
    }
    const domain = toDomain(raw)
    if (domain === null) {
      invalid.add(raw)
    } else {
      domains.add(domain)
    }
  }
  return { invalid: [...invalid], total: domains.size }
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
