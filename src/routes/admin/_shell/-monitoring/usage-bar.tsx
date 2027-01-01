import { cn } from '@/lib/utils'

/** 占用条:长度是比例(0~1),过了提醒线变色。数字写在旁边的格子里,所以读屏时跳过它。 */
export function UsageBar({ ratio, isHigh = false }: { ratio: number; isHigh?: boolean }) {
  return (
    <div
      aria-hidden
      className={cn(
        'h-2 min-w-16 overflow-hidden rounded-full',
        isHigh ? 'bg-auth-warn/20' : 'bg-auth-accent/15',
      )}
    >
      <div
        className={cn('h-full rounded-full', isHigh ? 'bg-auth-warn' : 'bg-auth-accent')}
        style={{ width: `${Math.min(1, Math.max(0, ratio)) * 100}%` }}
      />
    </div>
  )
}
