import type { SpinnerProps } from '@gedatou/cadenza-ui'
import { Spinner as CadenzaSpinner } from '@gedatou/cadenza-ui'
import { useTranslation } from 'react-i18next'

/** cadenza 的 `Spinner`,播报的名称跟着界面语言(库里写死是「Loading」)。旁边已经有文字的传 `aria-hidden`。 */
export function Spinner(props: SpinnerProps) {
  const { t } = useTranslation('common')
  return <CadenzaSpinner aria-label={t('loading.loading')} {...props} />
}
