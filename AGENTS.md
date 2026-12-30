# AGENTS.md — basereact

baserust 全家桶的前端**脚手架**:提供可复用的范式(不是业务逻辑)。业务项目从它派生,新页面照范式加、别另起炉灶。

- 人看的运行 / 命令 / 目录 / 部署 → `README.md`
- **怎么干活 → 本文 + `.claude/skills/`**
- **有哪些公共组件 → `docs/frontend-standards.md`**,写页面或组件前先看

## 在这干活的铁律

1. **做有 skill 的事,先读对应 skill**(`.claude/skills/`):
   - 新建 / 挪 / 拆组件、hook,抽公共组件,决定状态放哪 → **`component-structure`**(引用只往下走,lint 拦着)
   - 加 / 挪 / 重构后台页面路由 → **`structuring-route-sections`**(嵌套、菜单与面包屑标题、准入声明放哪)
   - 路由文件里的页面组件要被测试或别处引用 → **`tanstack-route-page-split`**(`-` 前缀文件;路由文件只导出 `Route`)
   - 任何跳转 → **`navigate-via-router`**(不用 `window.location` / `history`)
   - 增删改之后缓存怎么跟上 → **`optimistic-cache-updates`**
   - 通用组件要留可定制区域 → **`composable-slots`**(插槽,不加 `xxxLabel` props)
   - 超过 3 个状态或有异步 / 超时 / 重试 / 取消的过程(上传、播放器、多步表单),或页面要显示实体的生命周期状态 → **`state-machines`**(业务状态用生成的类型不自己推算 / 过程状态用 XState v5 / 每个进行中的状态有出口 / XState 不进 H5 首屏)
2. **每个改动过 `pnpm fmt:check && pnpm lint && pnpm tsc && pnpm test`**(`pnpm check` = 自动修复、格式化 + 后两个)。改了构建、SSR、依赖再跑 `pnpm build`。
   - 不为了过 lint 改行为。规则确实不适用的那一处:`// oxlint-disable-next-line <规则> -- <原因>`;整条规则不适用才改 `oxlint.config.ts`,同样写原因。所有前端都该改的规则,去 cadenza 的 `packages/oxc` 改。
   - 可能是 undefined 的值传给第三方组件 / 生成的 client:`{...defined({ className })}`(`src/lib/defined.ts`);自己的类型写 `x?: T | undefined`。
3. **提交需许可**:未经明确同意不要 commit / push。
4. `AGENTS.md` 和 `CLAUDE.md` 内容必须逐字节相同,改一份就同步另一份(`src/agents-md.test.ts` 守着)。

## 不手改的文件

- `src/generated/*`:`pnpm generate` 从运行中的后端生成。接口类型、路径、闭集枚举、准入策略都从这里来,**不手写平行的类型**。
- `src/routeTree.gen.ts`:`pnpm dev` / `pnpm build` 自动重生成。
- `src/components/ui/*`:shadcn 源码,被 `ui-lock.test.ts` 钉住哈希。新组件用 `@gedatou/cadenza-ui`,不往这里加。

## 固定做法

- **分层**:`src/routes`(路由定义 + 页面组合)→ `src/business/<资源>`(表格、弹窗、表单分区)→ `src/api/<资源>.ts`(TanStack Query hooks)→
  `src/generated`,引用只往下走。跨目录一律 `@/` 导入。`src/components` 不认识业务。
- **列表页**:照 `src/routes/admin/_shell/-widgets-page.tsx`。分页在 URL search(`pagedSearchParsers` + `stripSearchParams(PAGED_SEARCH_DEFAULTS)`),
  表格用 `PagedDataTable`,`{...pagedTableState(query)}` 和 `{...pageHandlers(update)}` 展开给它 —— 加载、失败重试、总数、翻页都接好了,
  自己只写列定义和「没有数据」的文案。`update` 是**合并**补丁(`{ ...prev, ...patch }`)。
  路由的 `loader` 用 `startForRoute` 先把列表发出去、不等它,options 和页面的 hook 共用一份(`xxxQueryOptions`),照 `widgets.tsx`。
- **二次确认**:`ConfirmDialog`。目标会被清空的,文案用 `useOpenSnapshot` 取快照。
- **首屏要小**:路由文件随入口块进每个页面的首屏,拆得走的只有 `component`。所以路由文件里不引 zod(`validateSearch` 用 `src/lib/search-params.ts` 的函数),
  菜单图标写 `MENU_ICONS` 的键名,`pendingComponent` 单独放一个文件。首屏共用组件里的按钮用 `LightButton`;页面里可以晚一步到的(图表、弹窗里的表单)用 `lazyPart`。
  `pnpm bundle-budget` 在构建后检查(CI 也跑),超了会列出是哪几块变大。
- **表单校验**用 `import * as z from 'zod/mini'`(规则写在 `.check(…)` 里),不引完整的 `zod`。
- **进列定义的回调引用要稳**(`setState`、`useCallback`):cadenza-ui 从 0.13.2 的下一版起靠列的引用跳过没变的格子;0.13.2 还不会,父级一动整张表都重画。
- **请求**:都经 `src/lib/api-client.ts`(401 自动刷新并重试,刷新不了才跳登录页)。面向用户的错误文案用 `getErrorMessage(error)`。
  前台、后台**各一个会话**(后端各一对 cookie):api-client 按所在页面给每个请求带 `x-auth-surface`(`src/lib/surface.ts`),后台页面调前台接口也用后台会话;
  会话变更的广播(`broadcastSessionChanged(reason, surface)`)只让同一边的标签页跟着刷新。
  EventSource 走不了它,断线要自己探会话再重连,照 `-auth-log/use-live.ts`。
  列表、搜索的 `queryFn` 把 `signal` 传给接口:换了条件、离开了页面,旧请求就停掉。守卫和 loader 会等的(me、权限、详情)不传 ——
  订阅它的组件一卸载就取消,等着的那边会落到错误页。
- **会话结束**(登出、改密码、注销):走 `src/api/auth.ts` 里现成的 hook。顺序必须是先导航再清缓存(`leaveEndedSession`),反过来会打出一串 401。
- **准入**:菜单、守卫、按钮都按后端 operation 名判断(路由 `staticData.accessPolicyKeys`、`usePolicyGranted`),不按角色名。真正的拦截在后端。
- **多语言**:文案全部走 i18next,`en-US` 是基准(key 类型从它推导),两种语言的 key 必须一致(`src/i18n/locales.test.ts`)。
  首屏语言由服务端按 cookie / `Accept-Language` 定,所以渲染期不要读 `navigator.language` 或 `localStorage`。
  组件里用 `useTranslation`;服务端会执行的代码不要用全局 `i18next.t`(那是浏览器的单例)。
- **SSR**:`frontend/` 服务端渲染,`admin/` 纯客户端。首屏共用的代码(根路由、`router.tsx`、api-client)引什么就给每个页面加什么体积。
- **颜色**只用 `src/styles/tokens.css` 里的主题变量,不写原始调色板类(lint 会拦)。
- **依赖**升级由底座统一做;有意压住的大版本和原因写在 `.github/dependabot.yml`。

## 测试

Vitest + Testing Library,文件和被测代码放一起。按可读文案查询(测试环境内联了真实的 `en-US` 资源)。整站流程的冒烟在上一级 baserust-stack 的 `e2e/`。
修 bug 先写会失败的测试。
