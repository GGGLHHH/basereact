import type { Audience, InstanceReport } from '@/generated/api-types'

/** 看哪一边的请求。 */
export type Side = Audience | 'all'
export const SIDES = ['all', 'frontend', 'admin'] as const satisfies readonly Side[]

/** 一个进程实时的请求:整个的,或者只看一边。 */
export function liveTraffic(instance: InstanceReport, side: Side) {
  return side === 'all' ? instance : instance.sides?.find(one => one.audience === side)
}
