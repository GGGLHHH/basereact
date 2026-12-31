import { useTheme } from 'next-themes'
import type { CSSProperties } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ToasterProps } from 'sonner'
import { Toaster as Sonner } from 'sonner'

import { oneOf } from '@/lib/search-params'

const STYLE: CSSProperties & Record<`--${string}`, string> = {
  '--normal-bg': 'var(--popover)',
  '--normal-text': 'var(--popover-foreground)',
  '--normal-border': 'transparent',
  '--border-radius': 'var(--radius)',
}

type ToastIcons = NonNullable<ToasterProps['icons']>
type LoadToastIcons = () => Promise<{ TOAST_ICONS: ToastIcons }>

/** 图标还没到就弹了:先占住位置,并去取(上一次没取到的话,这里再试一次)。 */
function PendingIcon({ load }: { load: () => void }) {
  useEffect(load, [load])
  return <span className='size-5' />
}

/**
 * 状态图标是动画图标,背后是整个动画库,不能进每个页面的首屏:访客第一次点击、按键或聚焦时才去取
 * (提示几乎都是操作引出来的,等接口回来弹提示时图标已经在手)。
 *
 * 跟着操作只取这一次。没取到就等真有提示要弹时再试,提示的文字不等它 —— 发过新版以后旧的那块已经没了,
 * 每按一个键都去要的话,服务端每次都得渲染一张 404 页。
 */
function useToastIcons(load: LoadToastIcons): ToastIcons {
  const [icons, setIcons] = useState<ToastIcons>()
  const loadingRef = useRef(false)
  const warmedUpRef = useRef(false)
  const fetchIcons = useCallback(() => {
    if (loadingRef.current) {
      return
    }
    loadingRef.current = true
    load().then(
      loaded => setIcons(loaded.TOAST_ICONS),
      () => {
        loadingRef.current = false
      },
    )
  }, [load])
  useEffect(() => {
    const events = ['focusin', 'keydown', 'pointerdown'] as const
    const warmUp = () => {
      if (!warmedUpRef.current) {
        warmedUpRef.current = true
        fetchIcons()
      }
    }
    for (const event of events) {
      window.addEventListener(event, warmUp, { capture: true, passive: true })
    }
    return () => {
      for (const event of events) {
        window.removeEventListener(event, warmUp, { capture: true })
      }
    }
  }, [fetchIcons])
  const pending = <PendingIcon load={fetchIcons} />
  return (
    icons ?? { success: pending, info: pending, warning: pending, error: pending, loading: pending }
  )
}

export function Toaster({ loadIcons, ...props }: ToasterProps & { loadIcons: LoadToastIcons }) {
  const { t } = useTranslation('common')
  const { theme = 'system' } = useTheme()

  return (
    <Sonner
      className='group'
      containerAriaLabel={t('nav.notifications')}
      position='top-center'
      visibleToasts={5}
      duration={3000}
      icons={useToastIcons(loadIcons)}
      style={STYLE}
      theme={oneOf(theme, ['light', 'dark', 'system'], 'system')}
      toastOptions={{
        classNames: {
          // 图形约定:弹层用 popover 皮肤,无边、圆角、内边距 + 抬升阴影;图标 20x20 归零边距。
          toast:
            'cn-toast font-sans! text-popover-foreground text-sm! leading-[22px]! border-0! px-4! py-2! gap-2! shadow-lg!',
          icon: 'size-5! m-0! [&_svg]:m-0!',
        },
      }}
      {...props}
    />
  )
}
