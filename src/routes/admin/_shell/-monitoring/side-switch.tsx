import { ToggleGroup, ToggleGroupItem } from '@gedatou/cadenza-ui'
import { useTranslation } from 'react-i18next'

import type { Side } from './side'
import { SIDES } from './side'

/** 全部 / 前台 / 后台。 */
export function SideSwitch({ side, onChange }: { side: Side; onChange: (side: Side) => void }) {
  const { t } = useTranslation('common')
  return (
    <ToggleGroup
      aria-label={t('monitoring.sides.label')}
      value={[side]}
      onValueChange={value => {
        const next = SIDES.find(one => one === value[0])
        if (next !== undefined) onChange(next)
      }}
      variant='outline'
      size='sm'
      spacing={0}
    >
      {SIDES.map(one => (
        <ToggleGroupItem key={one} value={one}>
          {t(`monitoring.sides.${one}`)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
