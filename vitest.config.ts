import { defineConfig, mergeConfig } from 'vitest/config'

import viteConfig from './vite.config.ts'

// 测试里把 cadenza-ui 预打包成单文件再加载(Vite 的依赖预构建,和 dev server 给浏览器做的是同一件事)。
// 不预打包的话,每个渲染组件的测试文件都要让 Node 逐个解析、读取 cadenza-ui 入口静态引用的约
// 3500 个文件(react-aria 976、@base-ui/react 601、cadenza-icons 395、date-fns 304 ……),一个文件
// 就要几秒(改之前本机实测:23 个文件累计 137 s,占全部 import 耗时的 86%)。
//
// include 的边界 = cadenza-ui,加上与它共享模块级状态的包 —— 预打包产物自带一份依赖,同一个包
// 要是在别处又按原样加载,就成了两份实例:
// - motion/react:src/testing/vitest-setup.ts 改的 MotionGlobalConfig 必须是 cadenza-ui 用的那一份;
// - cadenza-icons:与 cadenza-ui 共用 motion / animate-ui;
// - @base-ui/react/tooltip:根文档直接用它的 Provider,库里的提示要认得(见 src/components/hint.test.tsx)。
// exclude react-dom:不打进产物,和 @testing-library/react 用同一份(react 本身 vitest 默认就排除)。
//
// 以后要留意:cadenza-ui 新引入「和应用代码共享 context / 全局配置」的依赖时,把它加进 include
// (或 exclude);被打进产物的包,对产物内部的代码 vi.mock 不到。
// 缓存在 node_modules/.vite/vitest,lockfile 变了自动重打。
const prebundle = {
  enabled: true,
  include: [
    '@base-ui/react/tooltip',
    '@gedatou/cadenza-ui',
    '@gedatou/cadenza-icons',
    'motion/react',
  ],
  exclude: ['react-dom'],
}

// vite.config 现为函数形态(按 command 决定是否挂 Nitro:仅 build 挂)。测试要
// serve 形态(不挂 Nitro,否则 teardown 挂句柄),显式以 serve 求值后再 merge。
export default defineConfig(
  mergeConfig(viteConfig({ command: 'serve', mode: 'test' }), {
    test: {
      setupFiles: ['./src/testing/vitest-setup.ts'],
      deps: {
        // client = happy-dom 环境的测试,ssr = node 环境的测试(route-menu.test.ts 经路由树也会加载 cadenza-ui)。
        optimizer: { client: prebundle, ssr: prebundle },
      },
    },
  }),
)
