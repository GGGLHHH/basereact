import type { TFunction } from 'i18next'

/** 底座自带的后台任务,有中文 / 英文名字;派生项目自己加的直接显示登记的名字。 */
const KNOWN_TASKS = [
  'auth_event_projector',
  'auth_event_retention',
  'monitoring_log_writer',
  'monitoring_minute_flusher',
  'monitoring_retention',
  'monitoring_sampler',
  'monitoring_watch',
  'outbox_relay',
  'search_projector',
  'table_retention',
  'widget_event_receiver',
] as const

const KNOWN_DEPENDENCIES = ['nats', 'object_storage', 'redis'] as const

const PROCESSES = ['app', 'combined', 'idm'] as const

export function taskName(t: TFunction, name: string): string {
  const known = KNOWN_TASKS.find(one => one === name)
  return known === undefined ? name : t(`monitoring.tasks.names.${known}`)
}

export function dependencyName(t: TFunction, name: string): string {
  const known = KNOWN_DEPENDENCIES.find(one => one === name)
  if (known !== undefined) return t(`monitoring.dependencies.names.${known}`)
  return t('monitoring.dependencies.names.database', { schema: name.replace(/^db_/, '') })
}

export function processName(t: TFunction, name: string): string {
  const known = PROCESSES.find(one => one === name)
  return known === undefined ? name : t(`monitoring.roles.${known}`)
}
