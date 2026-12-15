import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

// 首屏守卫:根路由(__root.tsx)引用的模块会进**每个页面**的首屏。
// error-state.tsx 就是这样一个模块(根路由的 notFoundComponent 用它的 NotFoundScreen),所以它不能
// 再引用租户切换器 —— 那会把侧边栏、下拉菜单一起带进首屏(实测 116 KB,gzip 36 KB)。
// 带切换器的全屏 403 放在 forbidden-screen.tsx,只跟着 /403 路由加载。
describe('error-state module', () => {
  it('stays free of the tenant switcher so it does not weigh down every first load', () => {
    const source = readFileSync(
      fileURLToPath(new URL('./error-state.tsx', import.meta.url)),
      'utf8',
    )

    // 只看 import 语句(文件里的注释会提到这两个模块名)。
    expect(source).not.toMatch(/from\s+['"][^'"]*(?:team-switcher|forbidden-screen)['"]/)
    expect(source).toMatch(/from\s+['"]@gedatou\/cadenza-ui['"]/)
  })
})
