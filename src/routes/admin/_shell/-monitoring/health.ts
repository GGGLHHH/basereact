import type { HealthStatus, InstanceReport } from '@/generated/api-types'

import type { Health } from './status'

/** 后端的结论 → 页面上的样子。正不正常一律由后端判断(baserust 的 `assessment.rs`),这里不设门槛。 */
export const HEALTH_OF: Record<HealthStatus, Health> = {
  ok: 'ok',
  warning: 'warn',
  critical: 'down',
}

/** 单个进程:拉不到、有依赖不通就是异常。 */
export function instanceHealth(instance: InstanceReport): Health {
  const broken = instance.checks.filter(check => !check.ok)
  if (!instance.reachable || broken.some(check => check.required !== false)) return 'down'
  return broken.length > 0 ? 'warn' : 'ok'
}
