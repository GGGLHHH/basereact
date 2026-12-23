import { PlugZapIcon } from '@gedatou/cadenza-icons'
import { createFileRoute } from '@tanstack/react-router'

import { withUnsavedFormsGuard } from '@/components/feedback/with-unsaved-forms-guard'

import { PanelSettingsPage } from './-panel-settings-page'

export const Route = createFileRoute('/admin/_shell/panel-settings')({
  component: withUnsavedFormsGuard(PanelSettingsPage),
  staticData: {
    titleKey: 'titles.adminPanelSettings',
    menuTitleKey: 'titles.adminPanelSettings',
    icon: PlugZapIcon,
    groupKey: 'menuGroups.ops',
    order: 1,
    // ops:manage(系统所有者独占):缺权限时菜单不出现、直连进壳内 403。
    accessPolicyKeys: ['getPanelSettings'],
  },
})
