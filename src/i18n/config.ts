export const SUPPORTED_LOCALES = ['en-US', 'zh-CN'] as const

export type AppLocale = (typeof SUPPORTED_LOCALES)[number]

/** 用户没选过、浏览器语言也都不支持时用它;同时是文案缺失时的回退语言。 */
export const DEFAULT_LOCALE: AppLocale = 'en-US'

// 各语言的原生名(切换器按各自文字显示,不走翻译)。
export const LOCALE_NATIVE_NAMES: Record<AppLocale, string> = {
  'en-US': 'English',
  'zh-CN': '简体中文',
}

/**
 * 用户选的语言放 cookie:服务端渲染首屏时就要知道,localStorage 到不了服务端。
 * 以前存在同名的 localStorage 里,{@link migrateStoredLocale} 负责搬过来。
 */
export const LOCALE_COOKIE = 'basereact.locale'
const LOCALE_COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60

/** 精确命中优先,退语言前缀(zh-TW 归 zh-CN,en-GB 归 en-US);都不支持 → undefined。 */
function matchLocale(locale: string): AppLocale | undefined {
  const exact = SUPPORTED_LOCALES.find(candidate => candidate === locale)
  if (exact) {
    return exact
  }
  const language = locale.toLowerCase().split('-')[0]
  return SUPPORTED_LOCALES.find(candidate => candidate.toLowerCase().startsWith(`${language}-`))
}

export function normalizeLocale(locale?: string | null): AppLocale {
  return matchLocale(locale ?? '') ?? DEFAULT_LOCALE
}

function readCookie(header: string, name: string): string | undefined {
  for (const pair of header.split(';')) {
    const separator = pair.indexOf('=')
    if (separator !== -1 && pair.slice(0, separator).trim() === name) {
      return pair.slice(separator + 1).trim()
    }
  }
  return undefined
}

/** Accept-Language → 按 q 从高到低的语言列表(q=0 是「不要」,去掉)。 */
function acceptedLanguages(header: string): string[] {
  return header
    .split(',')
    .map(part => {
      const [tag = '', ...parameters] = part.split(';').map(piece => piece.trim())
      const quality = parameters.find(parameter => parameter.startsWith('q='))
      return { quality: quality === undefined ? 1 : Number(quality.slice(2)), tag }
    })
    .filter(({ quality, tag }) => tag !== '' && quality > 0)
    .sort((a, b) => b.quality - a.quality)
    .map(({ tag }) => tag)
}

/** 一个请求该用什么语言:用户选过的(cookie)→ 浏览器语言里第一个支持的 → 默认。 */
export function negotiateLocale({
  acceptLanguage,
  cookie,
}: {
  acceptLanguage?: string | undefined
  cookie?: string | undefined
}): AppLocale {
  const chosen = readCookie(cookie ?? '', LOCALE_COOKIE)
  const candidates = [
    ...(chosen === undefined ? [] : [chosen]),
    ...acceptedLanguages(acceptLanguage ?? ''),
  ]
  for (const candidate of candidates) {
    const locale = matchLocale(candidate)
    if (locale) {
      return locale
    }
  }
  return DEFAULT_LOCALE
}

export function persistLocale(locale: AppLocale): void {
  document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${LOCALE_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax`
}

/** 把旧版存在 localStorage 里的语言选择搬进 cookie(只搬一次),返回搬过来的值;没有旧值 → undefined。 */
export function migrateStoredLocale(): AppLocale | undefined {
  try {
    const stored = window.localStorage.getItem(LOCALE_COOKIE)
    if (stored === null) {
      return undefined
    }
    window.localStorage.removeItem(LOCALE_COOKIE)
    const locale = matchLocale(stored)
    if (locale) {
      persistLocale(locale)
    }
    return locale
  } catch {
    // localStorage 不可用(隐私模式):没有旧值可搬。
    return undefined
  }
}
