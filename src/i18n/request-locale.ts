import type { AppLocale } from './config'
import { createIsomorphicFn } from '@tanstack/react-start'
import { getRequestHeader, setResponseHeader } from '@tanstack/react-start/server'

import { negotiateLocale, normalizeLocale } from './config'

/**
 * 这次渲染用什么语言。服务端按请求头定;浏览器照服务端写在 `<html lang>` 上的来,不自己再判断一遍 ——
 * 两边算出不同结果,水合就对不上。
 */
export const resolveLocale = createIsomorphicFn()
  .server((): AppLocale => {
    // 同一个地址按语言出不同内容:中间有缓存时要按这两个头分开存。
    setResponseHeader('Vary', 'Accept-Language, Cookie')
    return negotiateLocale({
      acceptLanguage: getRequestHeader('accept-language'),
      cookie: getRequestHeader('cookie'),
    })
  })
  .client((): AppLocale => normalizeLocale(document.documentElement.lang))
