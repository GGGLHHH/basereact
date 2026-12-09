import type { QueryClient } from '@tanstack/react-query'
import type { i18n } from 'i18next'
import { createRootRouteWithContext } from '@tanstack/react-router'
import { NotFoundScreen } from '@/components/error-state'

import appCss from '../styles.css?url'
import { RootDocument } from './-root-document'

export const Route = createRootRouteWithContext<{ i18n: i18n, queryClient: QueryClient }>()({
  head: ({ match }) => ({
    meta: [
      {
        charSet: 'utf-8',
      },
      {
        name: 'viewport',
        content: 'width=device-width, initial-scale=1',
      },
      {
        title: match.context.i18n.t('appTitle'),
      },
    ],
    links: [
      {
        rel: 'stylesheet',
        href: appCss,
      },
    ],
  }),
  notFoundComponent: NotFoundScreen,
  shellComponent: RootDocument,
})
