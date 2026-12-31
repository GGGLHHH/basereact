import { Tooltip } from '@base-ui/react/tooltip'
import { TanStackDevtools } from '@tanstack/react-devtools'
import { HeadContent, Scripts, useRouter } from '@tanstack/react-router'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { Toaster } from '@/components/feedback/toaster'
import { SpringButtonsContext } from '@/components/light-button-upgrade'
import { ThemeProvider } from '@/components/theme-provider'
import { migrateStoredLocale } from '@/i18n/config'
import { ADMIN_SESSION_ATTRIBUTE, openedWithAdminSession } from '@/lib/admin-session'
import { installErrorReporting } from '@/lib/error-reporting'
import { installPageTiming } from '@/lib/page-timing'
import { SessionSync } from '@/lib/session-sync'

import { ChunkPreloads } from './-chunk-preloads'

// 首屏用不上、但每个页面都可能要的两块,用到时才取。import() 写在这里而不是组件自己的文件里:它会把目标块的
// 文件名写进所在的块,那些文件在首屏共用块里,跟着改名的话老用户的缓存就白留了(见 scripts/client-chunks.ts)。
const loadSpringButtons = () => import('@/components/spring-buttons')
const loadToastIcons = () => import('@/components/feedback/toast-icons')

// 旧版把语言选择存在 localStorage,服务端看不到:搬进 cookie,和这次渲染的语言不同就切过去。
function StoredLocaleMigration() {
  const { i18n } = useTranslation()
  useEffect(() => {
    const locale = migrateStoredLocale()
    if (locale !== undefined && locale !== i18n.language) {
      void i18n.changeLanguage(locale)
    }
  }, [i18n])

  return null
}

// 前端错误和页面打开时间的上报(只在生产构建里开,见 lib/error-reporting.ts、lib/page-timing.ts)。
function BrowserReporting() {
  const router = useRouter()
  useEffect(() => {
    // 路由模板,不带实际的 id:后台按页面统计用。index 路由的 fullPath 末尾多一个斜杠,去掉。
    const route = () => router.state.matches.at(-1)?.fullPath.replace(/(.)\/$/, '$1')
    const stopErrors = installErrorReporting(route)
    const stopTiming = installPageTiming(route())
    return () => {
      stopErrors()
      stopTiming()
    }
  }, [router])
  return null
}

export function RootDocument({ children }: { children: React.ReactNode }) {
  const { i18n } = useTranslation()
  return (
    // translate='no' + notranslate:界面有自己的 i18n(中 / 英),禁止浏览器整页机翻。
    // 界面语言和浏览器语言不一致时(用户自己选的)Chrome 会自动翻译;
    // 翻译会替换文字节点,之后 React 对这些节点的更新全部丢失(分页显示「本页 0 · 共 0 条」
    // 一直停在首帧)。
    <html
      {...(openedWithAdminSession() ? { [ADMIN_SESSION_ATTRIBUTE]: '' } : {})}
      lang={i18n.language}
      translate='no'
      suppressHydrationWarning
    >
      <head>
        <meta name='google' content='notranslate' />
        <ChunkPreloads />
        <HeadContent />
      </head>
      <body>
        <ThemeProvider>
          <StoredLocaleMigration />
          <BrowserReporting />
          {/* 别的标签页切了组织 / 登录 / 登出:按新会话刷新或回登录页(见 lib/session-sync.ts)。 */}
          <SessionSync />
          {/* 提示全站共用一个延迟:停一下才出来,挨着的几个之间移动时立刻换。
              直接用 Base UI 的 Provider:cadenza 的 TooltipProvider 就是它,但和提示弹层在同一个模块里,
              引它会把弹层定位和动画库带进每个页面的首屏。 */}
          <Tooltip.Provider delay={300}>
            <SpringButtonsContext value={loadSpringButtons}>{children}</SpringButtonsContext>
          </Tooltip.Provider>
          <Toaster loadIcons={loadToastIcons} />
          <TanStackDevtools
            config={{
              position: 'bottom-right',
            }}
            plugins={[
              {
                name: 'Tanstack Router',
                render: <TanStackRouterDevtoolsPanel />,
              },
            ]}
          />
        </ThemeProvider>
        <Scripts />
      </body>
    </html>
  )
}
