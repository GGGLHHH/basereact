import { mkdir, rename, rm } from 'node:fs/promises'
import path from 'node:path'

import type { Plugin } from 'vite'

/** 浏览器端 sourcemap 的去处(仓库根下,已 gitignore)。里面保持 `assets/…` 的相对路径。 */
export const SOURCEMAP_DIRECTORY = '.sourcemaps'

/**
 * 给浏览器端产物生成 sourcemap,但不放在对外的静态目录里:构建一写完就挪到 {@link SOURCEMAP_DIRECTORY}。
 *
 * 线上的前端错误上报带的是压缩后的调用栈,有 map 才能还原到源码(`pnpm resolve-stack`);而 map 里是
 * 完整源码,留在 public/ 下任何人都能下载。要在 Nitro 预压缩静态文件之前挪走 —— 它在最后一步,这里在
 * 浏览器端构建写完时就做。
 */
export function privateSourcemaps(root: string): Plugin {
  return {
    name: 'basereact:private-sourcemaps',
    apply: 'build',
    configEnvironment(name) {
      // hidden:产物末尾不留 sourceMappingURL 注释,浏览器不会去找它。
      return name === 'client' ? { build: { sourcemap: 'hidden' } } : undefined
    },
    async buildStart() {
      // 文件名带哈希,不清掉就会和上一次构建的混在一起。
      if (this.environment.name === 'client') {
        await rm(path.join(root, SOURCEMAP_DIRECTORY), { force: true, recursive: true })
      }
    },
    async writeBundle(options, bundle) {
      if (this.environment.name !== 'client' || options.dir === undefined) {
        return
      }
      const { dir } = options
      await Promise.all(
        Object.keys(bundle)
          .filter(name => name.endsWith('.map'))
          .map(async fileName => {
            const target = path.join(root, SOURCEMAP_DIRECTORY, fileName)
            await mkdir(path.dirname(target), { recursive: true })
            await rename(path.join(dir, fileName), target)
          }),
      )
    },
  }
}
