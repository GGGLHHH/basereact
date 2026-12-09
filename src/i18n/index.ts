import type { i18n, ResourceLanguage } from 'i18next'
import type { AppLocale } from './config'

import i18next from 'i18next'
import resourcesToBackend from 'i18next-resources-to-backend'
import { initReactI18next } from 'react-i18next'

import { DEFAULT_LOCALE, normalizeLocale, SUPPORTED_LOCALES } from './config'

const localeModules = import.meta.glob<{ default: ResourceLanguage }>('./locales/*/*.json')

async function loadLocaleResource(language: string, namespace: string): Promise<ResourceLanguage> {
  const moduleKey = `./locales/${normalizeLocale(language)}/${namespace}.json`
  const loader: (() => Promise<{ default: ResourceLanguage }>) | undefined
    = localeModules[moduleKey]

  if (loader === undefined) {
    throw new Error(`Missing locale resource: ${moduleKey}`)
  }

  const resourceModule = await loader()
  return resourceModule.default
}

async function init(instance: i18n, locale: AppLocale): Promise<i18n> {
  await instance
    .use(
      resourcesToBackend((language: string, namespace: string) =>
        loadLocaleResource(language, namespace),
      ),
    )
    .init({
      debug: import.meta.env.DEV && import.meta.env.MODE !== 'test' && !import.meta.env.SSR,
      lng: locale,
      fallbackLng: DEFAULT_LOCALE,
      supportedLngs: SUPPORTED_LOCALES,
      load: 'currentOnly',
      defaultNS: 'common',
      ns: ['common', 'route'],
      interpolation: {
        // React 自己转义,i18next 再转义会把 & 之类双重编码
        escapeValue: false,
      },
      react: {
        // 资源在渲染之前就装好了(setupI18n 等它),用不着挂起。
        useSuspense: false,
      },
    })
  return instance
}

const serverInstances = new Map<AppLocale, Promise<i18n>>()

/**
 * 装好 `locale` 的文案,返回渲染要用的 i18next 实例。渲染之前等它完成,首屏就是对的语言、对的文案。
 *
 * - 服务端:**每种语言一个实例**,跨请求复用,从不在上面切语言 —— 并发的中英文请求各用各的,不会串。
 * - 浏览器:就用全局单例。组件之外的代码(api-client 的错误文案、toast)直接调 `i18next.t`,得是同一个。
 *
 * 组件拿哪个实例由 router.tsx 的 I18nextProvider 决定,不靠 react-i18next 的全局默认。
 */
export async function setupI18n(locale: AppLocale): Promise<i18n> {
  if (import.meta.env.SSR) {
    let instance = serverInstances.get(locale)
    if (!instance) {
      instance = init(i18next.createInstance(), locale)
      serverInstances.set(locale, instance)
    }
    return instance
  }
  return i18next.isInitialized ? i18next : init(i18next.use(initReactI18next), locale)
}
