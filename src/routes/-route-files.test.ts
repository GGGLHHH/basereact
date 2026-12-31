import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

import { describe, expect, it } from 'vitest'

// 路由插件只把 `component` 拆成懒加载块,`pendingComponent` 留在首屏(每个页面都要下)。两个组件写在同一个
// 文件里,那个文件首屏就要用,整个页面的代码会跟着占位一起进首屏。所以占位单独放一个文件。
const ROUTES = import.meta.dirname

function routeFiles(): string[] {
  return readdirSync(ROUTES, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && /^[^-].*\.tsx$/.test(entry.name))
    .map(entry => join(entry.parentPath, entry.name))
    .filter(file => !/[\\/]-/.test(relative(ROUTES, file)))
}

/** 源码里 `import { A, B } from 'x'` 的 A、B 各来自哪个模块。 */
function importedFrom(source: string): Map<string, string> {
  return new Map(
    [...source.matchAll(/import \{([^}]+)\} from '([^']+)'/g)].flatMap(
      ([, names = '', from = '']) => names.split(',').map(name => [name.trim(), from] as const),
    ),
  )
}

describe('route files', () => {
  it('keep the pending component in a file of its own', () => {
    const withPending = routeFiles().flatMap(file => {
      const source = readFileSync(file, 'utf8')
      const pending = /pendingComponent: (\w+)/.exec(source)?.[1]
      if (pending === undefined) {
        return []
      }
      const modules = importedFrom(source)
      const component = /\bcomponent: (\w+)/.exec(source)?.[1]
      return [
        {
          component: component === undefined ? undefined : modules.get(component),
          file: relative(ROUTES, file).split('\\').join('/'),
          pending: modules.get(pending),
        },
      ]
    })

    expect(withPending.map(route => route.file)).toContain('frontend/_shell/about.tsx')
    expect(
      withPending.filter(
        ({ component, pending }) => pending === undefined || pending === component,
      ),
    ).toStrictEqual([])
  })
})
