import type { ReactNode } from 'react'
import { memo, useMemo } from 'react'

import { useAuthEventsList, useAuthEventsStats } from '@/api/auth-events'
import { AgoTickContext } from '@/business/auth-log/ago-tick'

import { ActivityChart } from './activity-chart'
import { Breakdowns } from './breakdowns'
import { mapStats, toAuthEvent } from './data'
import { EventTape } from './event-tape'
import { KpiTiles } from './kpi-tiles'
import { useAuthEventStream, useLiveStats, useThrottledEvents } from './use-live'

// 来一条事件下面就重渲染一次,而这三块的数据按 500 毫秒节流:数据没换就不重画。
const StableKpiTiles = memo(KpiTiles)
const StableActivityChart = memo(ActivityChart)
const StableBreakdowns = memo(Breakdowns)

/**
 * 跟着事件流走的那部分:指标、曲线、分布、滚动条目。每来一条事件这里重渲染一次。
 *
 * 事件表不吃事件流,作为 `children` 传进来:它的元素由外面的页面建好,这里重渲染时引用不变,React 直接跳过。
 */
export function LivePanels({ children }: { children: ReactNode }) {
  const stats = useAuthEventsStats()
  const list = useAuthEventsList(80)
  const stream = useAuthEventStream({
    // 断线期间的事件流里没有:重取快照,数字和列表才接得上。
    onResumed: () => {
      void stats.refetch()
      void list.refetch()
    },
  })

  // tape 用 stream.events 原始未节流,事件到达即刻上 tape(乐观、不等)。
  // KPI/图表/分布这层重算+重渲染较贵,吃节流后的版本(见 use-live.ts 的 useThrottledEvents)。
  const throttledEvents = useThrottledEvents(stream.events)
  const base = useMemo(() => mapStats(stats.data), [stats.data])
  const mapped = useLiveStats(base, stats.dataUpdatedAt, throttledEvents)

  // tape + 表的近期事件:live 流置顶 + 列表首页(按 id 去重),封顶。
  const seed = useMemo(() => (list.data?.items ?? []).map(toAuthEvent), [list.data])
  const recent = useMemo(() => {
    const live = stream.events
    const seen = new Set(live.map(e => e.id))
    return [...live, ...seed.filter(e => !seen.has(e.id))].slice(0, 200)
  }, [stream.events, seed])

  return (
    <>
      <StableKpiTiles kpi={mapped.kpi} />

      {/* 主区:左(活动 + 分布)占 2 栏,右为事件流 rail。零猜测等高:tape 的直接
          grid 子项是 `lg:relative` 这个空壳——它自己没有内容(内容在 absolute 里),
          对 grid 行高的自动计算贡献几乎是 0,所以行高**完全由左栏的天然内容高度决定**。
          定完行高,grid 默认 stretch 把这个空壳拉伸到跟左栏一样高(它没内容不影响
          "拉伸"这个动作本身);壳内 `lg:absolute lg:inset-0` 的层精确填满这个刚被拉
          伸出来的高度,EventTape 在里面 h-full + 内部 overflow-y-auto 滚动。全程没有
          任何写死的像素/rem——不管左栏内容变多变少,右栏永远精确等高,tape 内部滚动
          兜底多余的行。lg 以下堆叠单列,两层壳都不吃 relative/absolute,退化成普通块。 */}
      <div className='grid grid-cols-1 gap-4 lg:grid-cols-3'>
        <div className='flex flex-col gap-4 lg:col-span-2'>
          <StableActivityChart data={mapped.activity} />
          <StableBreakdowns reasons={mapped.reasons} types={mapped.types} topIps={mapped.topIps} />
        </div>
        <div className='lg:relative'>
          <div className='lg:absolute lg:inset-0'>
            <EventTape
              events={recent}
              connected={stream.connected}
              paused={stream.paused}
              onTogglePaused={stream.togglePaused}
              freshId={stream.freshId}
            />
          </div>
        </div>
      </div>

      <AgoTickContext value={stream}>{children}</AgoTickContext>
    </>
  )
}
