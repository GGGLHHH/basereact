import type { Rolldown } from 'vite'

const NODE_MODULES = /[\\/]node_modules[\\/]/
/** 它们反过来引用应用的路由:收进第三方块,整个应用都会被一起吸进去,等于没拆。 */
const START_RUNTIME = /[\\/]@tanstack[\\/](?:react-start|start-)/
/** `import()` 的公共函数,每个有懒加载的块都引用它:留在入口块的话,所有块又都引用回入口块。 */
const PRELOAD_HELPER = 'vite/preload-helper'
/**
 * 留在入口块里的应用代码:里面写着懒加载块的文件名(路由表、路由文件、按语言取文案),
 * 哪个页面变了它都跟着变。
 */
const HOLDS_CHUNK_NAMES = /[\\/]src[\\/](?:routes[\\/]|routeTree|router|i18n[\\/]index)/
const APP_SOURCE = /[\\/]src[\\/]/

/** 登录页和后台外壳都要的组件;它们依赖的动效和 Base UI 内部模块会一起收进来。 */
export const BASIC_UI =
  /cadenza-ui[\\/]dist[\\/]components[\\/](?:button|input)\.mjs$|cadenza-icons[\\/]dist[\\/]animate-ui[\\/]chevron/
/** 后台外壳(侧栏、顶栏)用、登录页不用的组件。 */
export const ADMIN_SHELL_UI =
  /cadenza-ui[\\/]dist[\\/]components[\\/](?:sidebar|dropdown-menu|tooltip|scroll-area|collapsible)\.mjs$/
/** 图表库。几张图各用到一部分,默认按这个拆成好几块,加起来反而多 6 KB。 */
export const CHARTS = /[\\/]node_modules[\\/]recharts[\\/]/
/** 应用自己的小零件,登录页和后台都用。 */
export const APP_UI =
  /[\\/]src[\\/]components[\\/](?:ui[\\/]card|icon-motion|use-hover-play)\.tsx?$/

export function isVendorModule(id: string): boolean {
  return id.includes(PRELOAD_HELPER) || (NODE_MODULES.test(id) && !START_RUNTIME.test(id))
}

export function isSharedModule(id: string): boolean {
  return APP_SOURCE.test(id) && !NODE_MODULES.test(id) && !HOLDS_CHUNK_NAMES.test(id)
}

/**
 * 浏览器端代码怎么拆块。
 *
 * 首屏(`$initial`,每个页面都要下)拆三块,发版以后老用户手里的缓存还能用:
 *
 * - `vendor`:第三方库,升级依赖才变;
 * - `shared`:首屏共用的应用代码(api-client、守卫、出错页……);
 * - 入口块:路由表和路由文件,每次发版都变。
 *
 * 文件名带内容哈希,而入口块里存着每个懒加载块的文件名。三样放在一个块里的话,改一行页面代码 → 入口块改名 →
 * 引用它的块(几乎全部)跟着改名,缓存全部作废。分开以后,改一个页面只有它自己和入口块改名。
 * 两条要守住,`scripts/bundle-budget.ts` 在构建后检查:别的块不引用入口块;`shared` 里没有 `import()`。
 *
 * 懒加载的部分默认按「被哪些页面用到」拆,后台外壳必然要的组件会碎成二十多个几百字节的块,
 * HTTP/1.1 下一次只能下 6 个,要多排几轮。`ui` / `admin-ui` / `app-ui` 把它们合起来,各页面要下的总量不变。
 * 前两个只圈组件库,应用自己的放 `app-ui`:混在一起的话,`shared` 一改名,一百多 KB 的组件库也跟着改名。
 *
 * `priority` 不能写负数:rolldown 按无符号数读,负的会排到最前面。
 */
export const CLIENT_CHUNK_GROUPS: Rolldown.CodeSplittingGroup[] = [
  { name: 'vendor', priority: 5, tags: ['$initial'], test: isVendorModule },
  { name: 'shared', priority: 4, tags: ['$initial'], test: isSharedModule },
  { name: 'ui', priority: 3, test: BASIC_UI },
  { name: 'admin-ui', priority: 2, test: ADMIN_SHELL_UI },
  { name: 'app-ui', priority: 1, test: APP_UI },
  { name: 'charts', priority: 0, test: CHARTS },
]
