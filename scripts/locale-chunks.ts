import type { Plugin, Rolldown } from 'vite'

const MODULE_ID = 'virtual:locale-chunks'
const RESOLVED_ID = `\0${MODULE_ID}`
const LOCALE_FILE = /[\\/]src[\\/]i18n[\\/]locales[\\/]([^\\/]+)[\\/][^\\/]+\.json$/

/** 浏览器端构建出来的文案块,按语言分:`{ 'zh-CN': ['/assets/common-….js', …] }`。 */
export function localeChunkUrls(
  bundle: Rolldown.OutputBundle,
  base: string,
): Record<string, string[]> {
  const urls: Record<string, string[]> = {}
  for (const file of Object.values(bundle)) {
    const locale = file.type === 'chunk' ? LOCALE_FILE.exec(file.facadeModuleId ?? '')?.[1] : null
    if (locale != null) {
      ;(urls[locale] ??= []).push(base + file.fileName)
    }
  }
  return urls
}

/**
 * 让服务端知道每种语言的文案在哪几个文件里(`virtual:locale-chunks`),好在 HTML 里先预载
 * (见 src/routes/-chunk-preloads.tsx)。文件名带哈希,只有浏览器端构建完才知道;TanStack Start 总是先构建浏览器端、
 * 再构建服务端,两边共用这一个插件实例。开发时没有构建产物,是空的 —— 不预载,照常工作。
 */
export function localeChunks(): Plugin {
  let urls: Record<string, string[]> = {}
  return {
    name: 'basereact:locale-chunks',
    resolveId: id => (id === MODULE_ID ? RESOLVED_ID : undefined),
    load: id => (id === RESOLVED_ID ? `export default ${JSON.stringify(urls)}` : undefined),
    generateBundle(_options, bundle) {
      if (this.environment.name === 'client') {
        urls = localeChunkUrls(bundle, this.environment.config.base)
      }
    },
  }
}
