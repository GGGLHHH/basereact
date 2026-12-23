import type { FunctionComponent } from 'react'

import { UnsavedFormsGuard } from './unsaved-forms-guard'

/** 给路由的 `component`:整页包上 {@link UnsavedFormsGuard}。 */
export function withUnsavedFormsGuard(Page: FunctionComponent): FunctionComponent {
  return function GuardedPage() {
    return (
      <UnsavedFormsGuard>
        <Page />
      </UnsavedFormsGuard>
    )
  }
}
