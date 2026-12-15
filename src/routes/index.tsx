import { createFileRoute, redirect } from '@tanstack/react-router'

import { PUBLIC_SITE } from '@/site'

// root 落地:重定向到公开站首页(地址在 src/site.ts)。
export const Route = createFileRoute('/')({
  beforeLoad: () => {
    throw redirect({ to: PUBLIC_SITE.home })
  },
})
