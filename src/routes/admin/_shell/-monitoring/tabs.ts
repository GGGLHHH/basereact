import type { Part } from '@/generated/api-types'

export const MONITORING_TABS = ['overview', 'app', 'database', 'server', 'tasks', 'logs'] as const

export type MonitoringTab = (typeof MONITORING_TABS)[number]

/** 各部分的详情在哪一页。 */
export const TAB_OF: Record<Part, MonitoringTab> = {
  web: 'app',
  app: 'app',
  idm: 'app',
  database: 'database',
  redis: 'database',
  nats: 'database',
  object_storage: 'database',
  server: 'server',
  containers: 'server',
  tasks: 'tasks',
  backups: 'tasks',
}
