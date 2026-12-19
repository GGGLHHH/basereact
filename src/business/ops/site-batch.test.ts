import { describe, expect, it } from 'vitest'

import type { SiteBatchDomain } from '@/generated/api-types'

import {
  batchProgress,
  countSitesToDelete,
  failedDomains,
  recognizeDomains,
  resolveProxy,
  retryDraft,
} from './site-batch'

function domain(name: string, status: SiteBatchDomain['status']): SiteBatchDomain {
  return { domain: name, note: '', status }
}

describe('site batch helpers', () => {
  it('recognizes domains the way the server splits them', () => {
    expect(
      recognizeDomains(
        'a.example.com, A.example.com.\uFF0Chttps://b.example.com/path?q=1\uFF1B10.0.0.1 ::1\u3001c.example.com',
      ),
    ).toStrictEqual({ invalid: [], total: 3 })
    expect(recognizeDomains('中文.com xn--fiq228c.com')).toStrictEqual({ invalid: [], total: 1 })
    expect(
      recognizeDomains('*.example.com d.example.com:8080 localhost -a.com 1.2.3 a_b.com localhost'),
    ).toStrictEqual({
      invalid: ['*.example.com', 'd.example.com:8080', 'localhost', '-a.com', '1.2.3', 'a_b.com'],
      total: 0,
    })
    expect(recognizeDomains(' \n')).toStrictEqual({ invalid: [], total: 0 })
  })

  it('counts each rebuilt site once', () => {
    const preview = {
      domains: [
        {
          certificate: 'request' as const,
          domain: 'a.example.com',
          shares_certificate_with: [],
          sites: [{ change: 'delete' as const, name: 'old', other_domains: [] }],
        },
        {
          certificate: 'request' as const,
          domain: 'b.example.com',
          shares_certificate_with: [],
          sites: [
            { change: 'delete' as const, name: 'old', other_domains: [] },
            { change: 'split' as const, name: 'shared', other_domains: ['c.example.com'] },
          ],
        },
      ],
    }
    expect(countSitesToDelete(preview)).toBe(1)
  })

  it('reports progress and failed domains', () => {
    const batch = {
      domains: [
        domain('a.example.com', 'succeeded'),
        domain('b.example.com', 'failed'),
        domain('c.example.com', 'running'),
        domain('d.example.com', 'waiting'),
      ],
    }
    expect(batchProgress(batch)).toBe(50)
    expect(failedDomains(batch)).toStrictEqual(['b.example.com'])
    expect(batchProgress({ domains: [] })).toBe(0)
  })

  it('retries failed domains with the same proxy and certificate choice', () => {
    expect(
      retryDraft({
        cdn: 'cloudflare',
        domains: [domain('a.example.com', 'failed'), domain('b.example.com', 'failed')],
        keep_certificate: true,
        proxy: 'http://127.0.0.1:8868',
      }),
    ).toStrictEqual({
      domains: 'a.example.com\nb.example.com',
      keepCertificate: true,
      proxy: 'http://127.0.0.1:8868',
      throughCloudflare: true,
    })
  })

  it('falls back to the first allowed proxy and drops one no longer allowed', () => {
    const allowed = ['http://127.0.0.1:8868', 'http://127.0.0.1:8878']
    expect(resolveProxy('', allowed)).toBe('http://127.0.0.1:8868')
    expect(resolveProxy('http://127.0.0.1:8878', allowed)).toBe('http://127.0.0.1:8878')
    expect(resolveProxy('http://127.0.0.1:9999', allowed)).toBe('')
    expect(resolveProxy('', [])).toBe('')
  })
})
