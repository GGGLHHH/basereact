import { use } from 'react'

import { AgoTickContext } from '@/business/auth-log/ago-tick'
import { ago } from '@/business/auth-log/format'

/** 距现在多久(`12s` / `3m` / `5h`),按这一次渲染的时刻算;什么时候重算见 {@link AgoTickContext}。 */
export function Ago({ iso }: { iso: string }) {
  use(AgoTickContext)
  return ago(iso)
}
