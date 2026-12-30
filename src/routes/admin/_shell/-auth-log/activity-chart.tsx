import { useTranslation } from 'react-i18next'

import type { HourBucket } from '@/business/auth-log/types'
import { lazyPart } from '@/components/lazy-part'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

const ActivityPlot = lazyPart(() => import('./activity-plot'), { className: 'h-66 w-full' })

export function ActivityChart({ data }: { data: HourBucket[] }) {
  const { t } = useTranslation('common')

  return (
    <Card className='gap-3'>
      <CardHeader className='pb-0'>
        <CardTitle className='flex items-baseline justify-between text-sm font-medium'>
          <span>{t('authLog.chart.activityTitle')}</span>
          <span className='text-xs font-normal text-muted-foreground'>{t('authLog.window')}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className='pt-0'>
        <ActivityPlot data={data} />
      </CardContent>
    </Card>
  )
}
