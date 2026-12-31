import { Button } from '@gedatou/cadenza-ui'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

/** 页面里只有一小块没取到时,那一块的位置上写「加载失败」和「重试」。`className` 给原来那块的宽高。 */
export function LoadFailed({ className, onRetry }: { className?: string; onRetry: () => void }) {
  const { t } = useTranslation('common')
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-1 text-center text-xs text-muted-foreground',
        className,
      )}
    >
      {t('loading.failed')}
      <Button size='xs' variant='outline' onClick={onRetry}>
        {t('action.retry')}
      </Button>
    </div>
  )
}
