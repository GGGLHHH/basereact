import { Button } from '@gedatou/cadenza-ui'
import type { ChangeEvent } from 'react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Spinner } from '@/components/spinner'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { getErrorMessage } from '@/lib/api-client'
import { nameInitials } from '@/lib/display-name'
import { MAX_UPLOAD_MB } from '@/lib/upload-limit'

/**
 * 换头像:选了图马上显示并上传(后端上传即绑定),没传上就退回原来那张、说原因。
 * 新头像的 id 由 `onUpload` 自己从返回值里记下来:之后全量保存资料要原样带上。
 */
export function AvatarUpload({
  name,
  onUpload,
  pending,
  url,
}: {
  name: string | null | undefined
  /** 上传;失败要抛出来。 */
  onUpload: (file: File) => Promise<void>
  pending: boolean
  /** 现在的头像(只在挂载时取一次)。 */
  url: string | null | undefined
}) {
  const { t } = useTranslation()
  const [preview, setPreview] = useState<string | null>(url ?? null)
  const localUrlRef = useRef<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // 离开页面时撤销还留着的本地地址,不然每换一次头像漏一张图的内存。
  useEffect(
    () => () => {
      if (localUrlRef.current !== null) {
        URL.revokeObjectURL(localUrlRef.current)
      }
    },
    [],
  )

  async function onPickFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // 清空,才能再选同一个文件。
    event.target.value = ''
    if (!file) {
      return
    }
    const previous = preview
    const next = URL.createObjectURL(file)
    setPreview(next)
    try {
      await onUpload(file)
      if (localUrlRef.current !== null) {
        URL.revokeObjectURL(localUrlRef.current)
      }
      localUrlRef.current = next
    } catch (error) {
      URL.revokeObjectURL(next)
      setPreview(previous)
      toast.error(getErrorMessage(error, t('profile.avatarUploadFailed')))
    }
  }

  return (
    <div className='flex items-center gap-4'>
      <div className='relative'>
        <Avatar size='lg'>
          <AvatarImage alt={name ?? ''} src={preview ?? undefined} />
          <AvatarFallback>{nameInitials(name)}</AvatarFallback>
        </Avatar>
        {pending ? (
          <span className='absolute inset-0 flex items-center justify-center rounded-full bg-background/60'>
            <Spinner className='size-4' />
          </span>
        ) : null}
      </div>
      <div className='flex flex-col gap-1'>
        <Button
          disabled={pending}
          size='sm'
          type='button'
          variant='outline'
          onClick={() => fileInputRef.current?.click()}
        >
          {t('profile.changeAvatar')}
        </Button>
        <p className='text-xs text-muted-foreground'>
          {t('profile.avatarHint', { max: MAX_UPLOAD_MB })}
        </p>
      </div>
      <input
        ref={fileInputRef}
        accept='image/*'
        className='hidden'
        type='file'
        onChange={event => {
          void onPickFile(event)
        }}
      />
    </div>
  )
}
