import { XIcon } from '@gedatou/cadenza-icons'
import type { DialogPopupProps } from '@gedatou/cadenza-ui'
import { Button, DialogPopup as CadenzaDialogPopup, DialogClose } from '@gedatou/cadenza-ui'
import { useIsPresent } from 'motion/react'
import type { ReactNode } from 'react'
import { Fragment, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { PlayOnHover } from '@/components/icon-motion'

/**
 * 每次打开都是新的内容。关闭动画没放完之前旧内容还挂着,这时又打开(点了列表里的另一行),React 会接着用
 * 旧的表单实例:上一行的值、没提交的输入、幂等键都还在,保存就写到另一行上。重新打开时换 key,内容重新挂载。
 */
function FreshOnReopen({ children }: { children: ReactNode }) {
  const present = useIsPresent()
  const [wasPresent, setWasPresent] = useState(present)
  const [opening, setOpening] = useState(0)
  if (present !== wasPresent) {
    setWasPresent(present)
    if (present) {
      setOpening(count => count + 1)
    }
  }
  return <Fragment key={opening}>{children}</Fragment>
}

/**
 * cadenza 的 `DialogPopup`,右上角的关闭按钮换成能翻译的:库自带那颗的无障碍名称写死是「Close」,
 * 没有 prop 能改,所以关掉它、照原样自己放一颗。弹窗一律用这个。
 */
export function DialogPopup({ children, showCloseButton = true, ...props }: DialogPopupProps) {
  const { t } = useTranslation('common')
  return (
    <CadenzaDialogPopup {...props} showCloseButton={false}>
      <FreshOnReopen>{children}</FreshOnReopen>
      {showCloseButton ? (
        <PlayOnHover>
          <DialogClose
            aria-label={t('action.close')}
            render={<Button className='absolute inset-e-2 top-2' size='icon-sm' variant='ghost' />}
          >
            <XIcon />
          </DialogClose>
        </PlayOnHover>
      ) : null}
    </CadenzaDialogPopup>
  )
}
