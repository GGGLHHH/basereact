'use client'

import type { AppLocale } from '@/i18n/config'
import { CheckIcon, GlobeIcon } from '@gedatou/cadenza-icons'

import { DropdownMenu, DropdownMenuItem, DropdownMenuPopup, DropdownMenuTrigger, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from '@gedatou/cadenza-ui'

import { useRouter } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { PlayOnHover } from '@/components/icon-motion'
import {
  LOCALE_NATIVE_NAMES,
  normalizeLocale,
  persistLocale,
  SUPPORTED_LOCALES,
} from '@/i18n/config'

// 语言切换:侧栏底部一枚图标按钮,dropdown 列出各语言(原生名 + 当前项打勾)。
// 选择写进 cookie,下次由服务端直接按它出首屏。
// 收起态:label sr-only(留可读名),dropdown 向右飞出。
export function LanguageSwitcher() {
  const { i18n, t } = useTranslation()
  const { isMobile } = useSidebar()
  const current = normalizeLocale(i18n.language)
  const router = useRouter()

  async function switchTo(locale: AppLocale) {
    persistLocale(locale)
    await i18n.changeLanguage(locale)
    // 页面标题在路由的 head 里算,组件重渲染管不到它。
    await router.invalidate()
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <PlayOnHover>
            <DropdownMenuTrigger
              render={(
                <SidebarMenuButton
                  aria-label={t('language')}
                  tooltip={LOCALE_NATIVE_NAMES[current]}
                />
              )}
            >
              <GlobeIcon />
              <span className='group-data-[collapsible=icon]:sr-only'>
                {LOCALE_NATIVE_NAMES[current]}
              </span>
            </DropdownMenuTrigger>
          </PlayOnHover>
          <DropdownMenuPopup
            side={isMobile ? 'bottom' : 'right'}
            align='end'
            className='min-w-40'
          >
            {SUPPORTED_LOCALES.map(locale => (
              <DropdownMenuItem
                key={locale}
                onClick={() => void switchTo(locale)}
              >
                <span className='flex-1'>{LOCALE_NATIVE_NAMES[locale]}</span>
                {/* 当前项的勾:菜单打开时画一遍。 */}
                {locale === current
                  ? (
                      <CheckIcon
                        animate
                        className='size-4'
                      />
                    )
                  : null}
              </DropdownMenuItem>
            ))}
          </DropdownMenuPopup>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
