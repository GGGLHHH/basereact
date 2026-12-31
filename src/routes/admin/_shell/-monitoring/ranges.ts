import type { HistoryRange } from '@/generated/api-types'

/** 趋势可选的时间范围(后端 `HistoryRange`)。 */
export const TREND_RANGES = [
  '1h',
  '24h',
  '7d',
  '30d',
  '90d',
  '1y',
] as const satisfies readonly HistoryRange[]
