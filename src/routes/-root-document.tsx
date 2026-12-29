import { TooltipProvider } from '@gedatou/cadenza-ui'
import { TanStackDevtools } from '@tanstack/react-devtools'
import { HeadContent, Scripts } from '@tanstack/react-router'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { Toaster } from '@/components/feedback/toaster'
import { ThemeProvider } from '@/components/theme-provider'
import { migrateStoredLocale } from '@/i18n/config'
import { installErrorReporting } from '@/lib/error-reporting'
import { SessionSync } from '@/lib/session-sync'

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

// 前端错误上报(只在生产构建里开,见 lib/error-reporting.ts)。
function ErrorReporting() {
  useEffect(() => installErrorReporting(), [])
  return null
}

export function RootDocument({ children }: { children: React.ReactNode }) {
  const { i18n } = useTranslation()
  return (
    // translate='no' + notranslate:界面有自己的 i18n(中 / 英),禁止浏览器整页机翻。
    // 界面语言和浏览器语言不一致时(用户自己选的)Chrome 会自动翻译;
    // 翻译会替换文字节点,之后 React 对这些节点的更新全部丢失(分页显示「本页 0 · 共 0 条」
    // 一直停在首帧)。
    <html lang={i18n.language} translate='no' suppressHydrationWarning>
      <head>
        <meta name='google' content='notranslate' />
        <HeadContent />
      </head>
      <body>
        <ThemeProvider>
          <StoredLocaleMigration />
          <ErrorReporting />
          {/* 别的标签页切了组织 / 登录 / 登出:按新会话刷新或回登录页(见 lib/session-sync.ts)。 */}
          <SessionSync />
          {/* 提示全站共用一个延迟:停一下才出来,挨着的几个之间移动时立刻换。 */}
          <TooltipProvider delay={300}>{children}</TooltipProvider>
          <Toaster />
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
