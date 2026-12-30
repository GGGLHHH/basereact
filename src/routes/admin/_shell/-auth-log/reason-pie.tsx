import { Pie, PieChart } from 'recharts'

import type { Count, FailureReason } from '@/business/auth-log/types'
import type { ChartConfig } from '@/components/ui/chart'
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart'

/** 失败原因的环图本身,由 breakdowns.tsx 按需加载。 */
export default function ReasonPie({
  config,
  slices,
}: {
  config: ChartConfig
  /** 逐片着色挂在数据项上(recharts 3 废弃了 <Cell>):sector 会把数据项自带的展示属性铺开。 */
  slices: (Count<FailureReason> & { fill: string })[]
}) {
  return (
    <ChartContainer config={config} className='aspect-square! size-33'>
      <PieChart>
        <ChartTooltip
          content={<ChartTooltipContent nameKey='key' hideLabel className='font-mono' />}
        />
        <Pie
          data={slices}
          dataKey='count'
          nameKey='key'
          innerRadius={44}
          outerRadius={62}
          stroke='var(--card)'
          strokeWidth={2}
          paddingAngle={2}
        />
      </PieChart>
    </ChartContainer>
  )
}
