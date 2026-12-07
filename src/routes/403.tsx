import { createFileRoute } from '@tanstack/react-router'

import { ForbiddenScreen } from '@/components/forbidden-screen'

export const Route = createFileRoute('/403')({
  component: ForbiddenScreen,
  staticData: {
    titleKey: 'titles.forbidden',
    accessPublic: true,
  },
})
