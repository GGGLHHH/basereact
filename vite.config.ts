import process from 'node:process'
import { fileURLToPath } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import { devtools } from '@tanstack/devtools-vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { codeInspectorPlugin } from 'code-inspector-plugin'
import { nitro } from 'nitro/vite'
import { defineConfig, loadEnv } from 'vite'
import { openapiCodegen } from 'vite-plugin-openapi-codegen'

import { CLIENT_CHUNK_GROUPS } from './scripts/client-chunks.ts'
import { localeChunks } from './scripts/locale-chunks.ts'
import { privateSourcemaps } from './scripts/private-sourcemaps.ts'

// 端口不写死:读仓库根的 .env(没有该文件也行,?? 后的兜底即原来的值)。见 .env.example。
// envDir 用本文件所在目录而非 cwd —— vitest.config.ts 也调本函数,不能假定 cwd。
// prefix 传 '' = 连非 VITE_ 前缀的也读到(只用于配 dev server / codegen,不进客户端产物)。
const config = defineConfig(({ command, mode }) => {
  const root = fileURLToPath(new URL('.', import.meta.url))
  const env = loadEnv(mode, root, '')
  const backend = env['BACKEND_ORIGIN'] ?? 'http://localhost:8137'

  return {
    resolve: { tsconfigPaths: true },
    environments: {
      client: {
        build: {
          rolldownOptions: { output: { codeSplitting: { groups: CLIENT_CHUNK_GROUPS } } },
        },
      },
    },
    // oxlint-disable-next-line typescript/no-unsafe-assignment -- code-inspector-plugin 的返回类型是 any
    plugins: [
      // 关 consolePiping(服务端 console → 浏览器):Vite 8 的 server.forwardConsole 在 agent
      // 启动时默认开(浏览器 console → 终端),两者互喂 → 一条 console.error 就无限回环。
      devtools({ consolePiping: { enabled: false } }),
      openapiCodegen({
        input: `${backend}/api-docs/openapi.json`,
        output: 'src/generated',
        pathPrefix: '/api/v1/',
        typeAliases: true,
        httpClient: {
          module: '@/lib/api-client',
        },
        generateOnDev: false,
        generateOnHmr: false,
      }),
      tailwindcss(),
      tanstackStart(),
      // Node/Docker 部署:官方要求经 Nitro 出自包含 server(.output/server/index.mjs,
      // 自带静态资产 + SSR + 监听 PORT)。见 docs/framework/react/guide/hosting。
      // 仅 build 期挂 Nitro:dev 用 TanStack Start(Vite)自带 dev server,才认下面
      // server.proxy 的 /api 转发到后端;Nitro dev server 不认 Vite proxy,挂了 /api
      // 就落到 SSR handler 返回 HTML(500 Only HTML requests are supported here)。
      // 测试环境也排除:nitro 会在 vitest teardown 时挂住句柄(close timed out)。
      // compressPublicAssets:构建时给 .output/public 里 ≥ 1 KB 的可压缩文件(js / css / svg ……,
      // woff2 这类已压缩的不算)各出一份 .br 和 .gz,Nitro 的静态处理按请求的 Accept-Encoding
      // 直接发预压缩文件(br 优先),运行时零压缩开销。前面的 nginx 没开 gzip,压缩全靠这里。
      // SSR 出的 HTML 文档不在此列(不是静态文件),仍是不压缩的。
      // minify:压缩 .output/server 的 JS。Nitro 默认不压缩服务端包,会原样留下可读的组件 / 函数名
      // (镜像里能直接看到前端逻辑)。客户端产物 Vite build 本来就压缩;服务端这份只在镜像里,压缩后同样不留可读源码。
      ...(command === 'build' && process.env['VITEST'] !== 'true'
        ? [nitro({ compressPublicAssets: { brotli: true, gzip: true }, minify: true })]
        : []),
      codeInspectorPlugin({
        bundler: 'vite',
        dev: () => process.env['NODE_ENV'] === 'development' && process.env['VITEST'] !== 'true',
      }),
      viteReact(),
      privateSourcemaps(root),
      localeChunks(),
    ],
    server: {
      port: Number(env['FRONTEND_DEV_PORT'] ?? 7621),
      proxy: {
        '/api': {
          target: backend,
          changeOrigin: true,
          secure: false,
        },
      },
    },
    test: {
      // Node 24+ 遮蔽 happy-dom 的 Web Storage → 补内存版兜底(见 src/test-setup.ts)。
      setupFiles: ['./src/test-setup.ts'],
    },
  }
})

export default config
