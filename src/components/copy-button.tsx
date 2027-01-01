import { CheckIcon, CopyIcon } from '@gedatou/cadenza-icons'
import { Button } from '@gedatou/cadenza-ui'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

const CONFIRMED_MS = 2000

/** 复制一段文字。成了按钮变「已复制」,两秒后变回来。 */
export function CopyButton({ text }: { text: string }) {
  const { t } = useTranslation('common')
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    const id = copied ? setTimeout(() => setCopied(false), CONFIRMED_MS) : undefined
    return () => clearTimeout(id)
  }, [copied])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      // 浏览器不让写剪贴板(没给权限,或者不是 https)。
      toast.error(t('copy.failed'))
    }
  }
  return (
    <Button size='sm' variant='outline' onClick={() => void copy()}>
      {copied ? <CheckIcon className='size-4' /> : <CopyIcon className='size-4' />}
      {t(copied ? 'copy.done' : 'copy.action')}
    </Button>
  )
}
