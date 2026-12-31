import { ClockIcon } from '@gedatou/cadenza-icons'
import { useTranslation } from 'react-i18next'

import { EventsSection } from './-auth-log/events-section'
import { LivePanels } from './-auth-log/live-panels'

// 组件与路由定义分文件:路由文件只导出 Route(单一导出才吃得到代码分割 / fast refresh)。
export function AuthLogPage() {
  const { t } = useTranslation('common')

  return (
    <div className='flex flex-col gap-4'>
      <header className='flex flex-wrap items-end justify-between gap-3'>
        <h1 className='text-lg font-semibold tracking-tight'>{t('authLog.title')}</h1>
        <span className='inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs text-muted-foreground'>
          {/* 说明性徽标:进入视口时播一遍。 */}
          <ClockIcon animateOnView className='size-3.5' />
          {t('authLog.window')}
        </span>
      </header>

      {/* 事件流的状态收在 LivePanels 里,这个页面本身不订阅:被撞库时一秒上百条事件,
          下面整张事件表(连同筛选、分页)不跟着重渲染。 */}
      <LivePanels>
        <EventsSection />
      </LivePanels>
    </div>
  )
}
