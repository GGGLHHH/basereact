---
name: state-machines
description: Use when UI logic tracks a process with more than three states or with async work, timeouts, retries or cancellation (upload queues, the video player, multi-step forms and wizards), or when a page shows an entity's lifecycle status. Decides XState v5 vs useState, keeps business states from the generated API types, keeps XState out of the H5 first-screen bundle.
---

# 状态机(前端)

## 两种状态,分开管

|              | 例子                                   | 谁说了算 | 前端怎么做                                                                                                                                 |
| ------------ | -------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **业务状态** | 剧已上架 / 已下线,视频转码中 / 失败    | **后端** | 直接用 `src/generated/api-types` 里的联合类型显示,**不在前端再推算一套**。按钮能不能点、文案是什么,用 `Record<状态, …>` 查表(缺项编译失败) |
| **过程状态** | 上传队列、播放器、多步表单、长任务轮询 | 前端     | 本节下面的规矩                                                                                                                             |

前端自己根据几个字段算出「未转码」「可上架」这类业务结论 = 两边各算一套,迟早对不上。后端没给就让后端给。

## 什么时候用 XState

- **多步异步,带超时、重试或取消** → XState v5(`xstate` + `@xstate/react`)。
- 开关、展开收起、一个请求的加载中 → `useState` / TanStack Query 自带的状态,不用 XState。
- 几个互斥的样子、没有异步 → 一个联合类型。状态多但只是改同一份数据 → `useReducer` + 纯函数。
- 过程已经有自己的类、只是流转散着 → 抽一张流转表,不必上 XState。

还没有页面用它,依赖还没加。**第一个用到的页面加 `xstate`、`@xstate/react`(固定版本),回来在这里写上版本和第一个样板的路径。**

## 写法

- 用 `setup({ types, actors, actions, guards }).createMachine(...)`,类型从 `setup` 推出来,不手写 `as`。
- 状态机定义放 `src/business/<资源>/<名字>.machine.ts`,纯定义、不碰 React;组件里 `useMachine` / `useActorRef`。
- 调接口走 `src/api/<资源>.ts` 的函数,包成 `fromPromise` actor;成功后缓存照 `optimistic-cache-updates` 更新。状态机里不直接 `fetch`。
- **每个「进行中」状态都有出口**:成功、失败、超时(`after`)、取消(用户关掉、离开页面)。失败状态能重试的给 `RETRY` 事件。
- 刷新页面后还要接着的过程(上传、转码进度),真实进度以后端为准:重新打开时按后端状态恢复,不靠内存里的状态机。
- 不在状态机里存后端业务数据的副本;要显示的数据从 Query 缓存读。

## 体积

`xstate` + `@xstate/react` 压缩后约 15 KB(2026-12 实测 5.33 / 6.1,不含 react)。**不许进 H5 首屏入口**:只在按需加载的路由块里引用(后台页面、播放页)。改完 `pnpm build`,确认它没出现在入口块里。

## 测试和图

- 状态机单测不渲染组件:`createActor(machine).start()`,发事件、断言状态;超时用 vitest 的假时钟。
- 状态图从定义导出 Mermaid,和 `docs/state-machines/<名字>.md` 比对(和后端同一个目录约定)。导出脚本第一个用到的人写。
- **不用 `@statelyai/inspect` 和 Stately 在线编辑器**:要连 stately.ai,本仓库不发外部请求。

## Red flags

- `const [uploading, setUploading] = useState(false)` + `const [failed, setFailed] = ...` + `const [retrying, ...]` 几个布尔凑状态 → 换成一个状态机
- `row.status === 'published' && row.video_ready && !row.deleted` 在前端推业务结论 → 让后端给一个字段
- 一个「加载中 / 处理中」没有超时或取消 → 加出口
- 首页、频道页等 H5 首屏文件 import 了 `xstate`
