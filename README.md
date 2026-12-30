# basereact

baserust 全家桶的前端:TanStack Start(React 19 + TanStack Router / Query,SSR 走 Nitro)+ Tailwind v4,
组件库用 [`@gedatou/cadenza-ui`](https://github.com/GGGLHHH/cadenza)(表单 `@gedatou/cadenza-form`、动画图标
`@gedatou/cadenza-icons`)。后端是同仓库组里的 baserust,接口类型从它的 OpenAPI 生成。

## 本地开发

```bash
pnpm install
cp .env.example .env   # 可选:不建 .env 时用 vite.config.ts 里的默认值
pnpm dev               # http://localhost:7621,/api 代理到 BACKEND_ORIGIN(默认 http://localhost:8137)
```

后端怎么起、整栈怎么用 Docker 起,见上一级 baserust-stack 的 README。

## 常用命令

| 命令 | 作用 |
|---|---|
| `pnpm dev` | 开发服务器(端口 `FRONTEND_DEV_PORT`) |
| `pnpm build` / `pnpm start` | 生产构建(产物 `.output/`)/ 本地跑构建产物 |
| `pnpm lint` | Oxlint 检查(共用规则和关掉的原因在 `@gedatou/cadenza-oxc`,本项目特有的在 `oxlint.config.ts`) |
| `pnpm fmt` / `pnpm fmt:check` | Oxfmt 格式化 / 只检查 |
| `pnpm fix` | Oxlint 自动修复 + 格式化。自动修复偶尔会改坏类型,修完跑 `pnpm tsc` |
| `pnpm tsc` | 类型检查 |
| `pnpm test` | Vitest 单元 / 组件测试(happy-dom) |
| `pnpm bundle-budget` | 构建后检查各页面首次打开要下的 JS 有没有超预算,见下 |
| `pnpm resolve-stack <目录>` | 用 sourcemap 还原线上前端错误的调用栈,见下 |
| `pnpm check` | `fix` + `tsc` + `test` |
| `pnpm generate` | 从运行中的后端(`${BACKEND_ORIGIN}/api-docs/openapi.json`)重新生成 `src/generated/*` |
| `pnpm generate-routes` | 重新生成 `src/routeTree.gen.ts`(`pnpm dev` / `pnpm build` 也会自动重生成) |

CI(`.github/workflows/ci.yml`)依次跑 fmt:check、lint、tsc、test、build、bundle-budget。

## 目录

| 路径 | 内容 |
|---|---|
| `src/routes/` | 文件路由。`admin/` 后台(纯客户端渲染,`_shell` 带侧栏和准入守卫),`frontend/` 公开站(SSR)。`-` 前缀的文件不进路由生成,放页面组件和测试 |
| `src/api/` | 按资源分的 TanStack Query hooks,调 `src/generated/client.ts` |
| `src/business/` | 业务组件(表格、弹窗、表单分区) |
| `src/components/` | 通用组件;`ui/` 是 shadcn 生成、被 `ui-lock.test.ts` 钉住哈希的少数几个,新组件用 cadenza-ui |
| `src/lib/` | api-client(ky + 401 刷新梯)、路由守卫、菜单、会话同步、错误上报等 |
| `src/i18n/` | i18next,`en-US` 是基准语言(key 类型从它推导),另有 `zh-CN`。首屏语言由服务端按 cookie / `Accept-Language` 定 |
| `src/generated/`、`src/routeTree.gen.ts` | 生成文件,不手改 |
| `scripts/` | 构建与排错脚本(拆块、文案块清单、包体预算、sourcemap 归档、调用栈还原) |
| `AGENTS.md`(= `CLAUDE.md`)、`.claude/skills/` | 本仓库的写法约定 |
| `docs/frontend-standards.md` | 公共组件表 |

## 部署

`Dockerfile` 构建 Nitro 自包含 server(`.output/server/index.mjs`,监听 `$PORT`,默认 3000)。容器本身不处理 `/api`:
生产由前面的 nginx 把 `/api` 转给后端、其余转给本容器(见 baserust-stack 的 `compose.yaml` 和 `deploy/`)。
构建时传 `APP_RELEASE` 会作为前端版本号随错误上报带给后端。

静态资源在构建时预压缩:`.output/public` 里 ≥ 1 KB 的 js / css 等各带一份 `.br` 和 `.gz`(`vite.config.ts` 里 Nitro 的
`compressPublicAssets`),server 按请求的 `Accept-Encoding` 直接发预压缩文件。SSR 出的 HTML 文档不压缩,要压得在 nginx 上开。

### 拆块与包体预算

浏览器端代码怎么拆块写在 `scripts/client-chunks.ts`:第三方库、首屏共用的应用代码、入口(路由表)各一块,页面按需加载。
文件名带内容哈希、缓存一年,所以发版后老用户只重下真正变了的块。

`pnpm bundle-budget` 读构建产物,检查 `scripts/bundle-budget.json` 里列的页面(公开首页、登录页、后台列表页)第一次打开要下多少 JS
(brotli 后),超出预算就失败并列出变大的块。确实需要变大时跑 `pnpm bundle-budget --update` 重记(在实际大小上留 5%),把改动一起提交。
派生项目的页面和体积不一样,第一次构建后按自己的重记一遍。

### 还原线上错误的调用栈

后台「系统监控 → 日志」里的前端错误带的是压缩后的调用栈。构建会给浏览器端产物生成 sourcemap,放在 `.sourcemaps/`,
**不进** `.output/public`(里面是完整源码,不能对外)。用部署包发布时,baserust-stack 的 `scripts/prod/build.sh` 会按前端版本号把它归档到本机;
单独导出:`docker build --target sourcemaps --output type=local,dest=<目录> .`。

把日志详情里的调用栈存成文件,用同一版本(日志里的 `release`)的 sourcemap 还原:

```bash
pnpm --silent resolve-stack <sourcemap 目录> < stack.txt
```
