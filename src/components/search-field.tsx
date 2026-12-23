import { SearchIcon } from '@gedatou/cadenza-icons'
import type { SearchFieldProps as CadenzaSearchFieldProps } from '@gedatou/cadenza-ui'
import {
  InputGroup,
  InputGroupAddon,
  SearchField as CadenzaSearchField,
  SearchFieldClear,
  SearchFieldInput,
} from '@gedatou/cadenza-ui'
import { useTranslation } from 'react-i18next'

import { PlayOnHover } from '@/components/icon-motion'
import { defined } from '@/lib/defined'

export type SearchFieldProps = Omit<CadenzaSearchFieldProps, 'children'>

/**
 * cadenza 的 `SearchField`,部件照库的默认组合自己拼:默认组合里清除按钮的无障碍名称写死是「Clear search」,
 * 只有拼部件才换得掉。搜索框一律用这个。
 */
export function SearchField({ placeholder, ...props }: SearchFieldProps) {
  const { t } = useTranslation('common')
  return (
    <CadenzaSearchField {...props}>
      <PlayOnHover>
        <InputGroup>
          <InputGroupAddon>
            <SearchIcon aria-hidden />
          </InputGroupAddon>
          <SearchFieldInput {...defined({ placeholder })} />
          <SearchFieldClear aria-label={t('action.clearSearch')} />
        </InputGroup>
      </PlayOnHover>
    </CadenzaSearchField>
  )
}
