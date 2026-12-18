import { Button } from '@gedatou/cadenza-ui'
import { getRouteApi } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { usePanelSettings } from '@/api/ops'
import type { SiteBatchDraft } from '@/business/ops/site-batch'
import { EMPTY_DRAFT } from '@/business/ops/site-batch'
import { SiteBatchForm } from '@/business/ops/site-batch-form'
import { SiteBatchHistory } from '@/business/ops/site-batch-history'
import { SiteBatchResult } from '@/business/ops/site-batch-result'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

const route = getRouteApi('/admin/_shell/site-batches')

export function SiteBatchesPage() {
  const { t } = useTranslation('common')
  const search = route.useSearch()
  const navigate = route.useNavigate()
  const settings = usePanelSettings()
  const [draft, setDraft] = useState<SiteBatchDraft>(EMPTY_DRAFT)
  const formRef = useRef<HTMLDivElement>(null)
  // 正在看哪一批、历史翻到第几页都写进地址栏:刷新不丢。合并补丁,别的条件不动。
  const update = (patch: Partial<typeof search>) =>
    void navigate({ replace: true, resetScroll: false, search: prev => ({ ...prev, ...patch }) })

  return (
    <div className='flex w-full flex-col gap-6'>
      <Card ref={formRef}>
        <CardHeader>
          <CardTitle>{t('ops.batch.title')}</CardTitle>
          <CardDescription>{t('ops.batch.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          {settings.data === undefined ? (
            settings.isError ? (
              <div className='flex items-center gap-3 text-sm'>
                {t('loading.failed')}
                <Button size='sm' variant='outline' onClick={() => void settings.refetch()}>
                  {t('action.retry')}
                </Button>
              </div>
            ) : (
              <p className='text-sm text-muted-foreground'>{t('ops.loading')}</p>
            )
          ) : (
            <SiteBatchForm
              draft={draft}
              settings={settings.data}
              onDraftChange={setDraft}
              onSubmitted={id => {
                setDraft(current => ({ ...current, domains: '' }))
                update({ batch: id, page: 1 })
              }}
            />
          )}
        </CardContent>
      </Card>
      {search.batch === undefined ? null : (
        <SiteBatchResult
          id={search.batch}
          onClose={() => update({ batch: undefined })}
          onRetry={failed => {
            setDraft(failed)
            formRef.current?.scrollIntoView({ behavior: 'smooth' })
          }}
        />
      )}
      <Card>
        <CardHeader>
          <CardTitle>{t('ops.batch.history.title')}</CardTitle>
        </CardHeader>
        <CardContent className='flex flex-col gap-3'>
          <SiteBatchHistory
            page={search.page}
            selected={search.batch}
            size={search.size}
            onPageChange={page => update({ page })}
            onSelect={batch => update({ batch })}
            onSizeChange={size => update({ page: 1, size })}
          />
        </CardContent>
      </Card>
    </div>
  )
}
