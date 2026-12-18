import { Button } from '@gedatou/cadenza-ui'
import { useTranslation } from 'react-i18next'

import { usePanelSettings } from '@/api/ops'
import { PanelSettingsForm } from '@/business/ops/panel-settings-form'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function PanelSettingsPage() {
  const { t } = useTranslation('common')
  const settings = usePanelSettings()

  return (
    <Card className='w-full max-w-3xl'>
      <CardHeader>
        <CardTitle>{t('ops.panel.title')}</CardTitle>
        <CardDescription>{t('ops.panel.description')}</CardDescription>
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
          <PanelSettingsForm
            // 保存后服务端会规整取值,换 key 让表单按新值重新初始化。
            key={settings.data.updated_at ?? 'empty'}
            settings={settings.data}
          />
        )}
      </CardContent>
    </Card>
  )
}
