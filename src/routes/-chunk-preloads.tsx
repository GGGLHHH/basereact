import { useRouter } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import localeChunks from 'virtual:locale-chunks'

import { DEFAULT_LOCALE } from '@/i18n/config'
import { openedWithAdminSession } from '@/lib/admin-session'
import { clientRenderedChunks } from '@/lib/client-rendered-chunks'

/**
 * 马上要用、但浏览器得先跑起脚本才发现的代码块,由服务端直接写进 `<head>`,和入口脚本同时下:
 *
 * - 文案:等当前语言和备用语言(缺文案时用)都到了才开始水合,否则入口下完还要再多等一趟;
 * - 后台页面自己的块:后台不在服务端渲染,不写的话要等守卫的接口回来才开始下。都是公开的静态文件;
 *   没带后台会话的请求会被守卫送去登录页,列的就是登录页的。
 *
 * 放在路由器自己输出的预载前面、不降优先级:Chrome 对低优先级的请求同时只放 10 个,后台一页三四十个块会
 * 一批一批排队,每批多等一个往返,反而比不预载还慢。
 *
 * 只在服务端输出,浏览器里什么都不渲染:React 不拿 `<head>` 里的 `<link>` 和服务端逐个对,不会报水合不一致。
 */
export function ChunkPreloads() {
  const router = useRouter()
  const { i18n } = useTranslation()
  if (!import.meta.env.SSR) {
    return null
  }
  const languages = new Set([i18n.language, DEFAULT_LOCALE])
  const hrefs = [
    ...[...languages].flatMap(language => localeChunks[language] ?? []),
    ...clientRenderedChunks(router, openedWithAdminSession()),
  ]
  return hrefs.map(href => <link key={href} href={href} rel='modulepreload' />)
}
