---
name: component-structure
description: Use when creating, moving or splitting a component, hook or helper, deciding which directory it belongs in, extracting a shared component, removing duplicated UI, or deciding where a piece of state should live (derived, TanStack Query, URL search, form, useState, context). Covers import direction between routes / business / api / components / lib, when to extract, and how to shape props.
---

# 组件和代码放哪

## 引用只往下走

```
src/routes          路由定义 + 页面组合
src/business/<资源>  认识业务的组件、hook、纯函数
src/api/<资源>.ts    TanStack Query hooks
src/generated       生成的类型和 client

src/components      不认识业务的界面件   上面各层都能用,
src/hooks           不认识业务的 hook    它们不引 business / routes
src/lib             不碰界面的工具
```

- `oxlint.config.ts` 拦着反方向的引用。被拦住说明东西放错了层:**挪下去,不加禁用注释**。两层都要用的放更低的那层。
- `components` 不取数据(登录、外壳那几个除外,名单在 lint 配置里,不再增加)。
- 接口调用只在 `src/api` 里,页面和组件不碰 `@/generated/client`。
- 一个资源可以用另一个资源的**业务组件**。只想借它的外壳或工具(弹层、空状态、复制),说明那东西该挪到 `components` / `hooks` / `lib`。
- 跨目录用 `@/`,同目录用 `./`。不建只做转手的 `index.ts`。

放哪,从上往下第一个符合的:

| 问题 | 放 |
|---|---|
| 只有一个页面用 | 路由旁边的 `-xxx.tsx`,或同一个文件里的小组件 |
| 认识某个业务资源 | `src/business/<资源>/` |
| 换个项目照样能用,有界面 | 先查 cadenza 和本项目的公共组件,没有再写进 `src/components/` |
| 换个项目照样能用,是 hook / 不碰界面 | `src/hooks/` / `src/lib/` |

## 什么时候抽

- **同样的界面或逻辑出现第 2 次,先看能不能共用;第 3 次必须抽。** 长得像、但改动原因不同的不合并。
- 一段界面有自己的状态、请求或 effect,拆成组件,让状态跟着它走。
- 能写成纯函数的放同目录 `.ts`,直接测。
- 文件过 500 行想想怎么拆;依据是职责,不是行数。

## 怎么写

- 一个文件一个主要组件,文件名是它的短横线写法。具名导出(`lazy` 要的除外)。
- 组件文件不混着导出常量、hook、纯函数(热更新会失效)。
- 能由别的 props 算出来的不加。**不用几个互斥的布尔**(`isEdit` + `isCreate`),用一个 `mode`。
- 要让调用方定制一块内容 → `composable-slots`。
- 通用组件不写业务文案、不判断权限;权限(`usePolicyGranted`)放在用它的业务组件里。
- 页面只读地址参数、取数据、拼组件。弹窗、列定义、表单分区放 `business`。

## 状态放哪

从上往下第一个符合的:

| 值 | 放 |
|---|---|
| 能由已有的 props / state / 查询结果算出来 | 不存,渲染时算 |
| 后端的数据 | TanStack Query 缓存,不抄进 `useState` |
| 刷新、分享、后退之后还要在 | 地址参数(`src/lib/search-params.ts`) |
| 表单正在填的 | `useAppForm` |
| 只在这个组件里 | `useState` |
| 一片子树共用 | Context,放在用得到的最低一层;不引入全局 store |

- 不用 `useEffect` 把一个状态同步到另一个。effect 只接 React 之外的东西(DOM 事件、定时器、连接)。
- 总是一起变的几个值合成一个,改法写成纯函数。
- 状态多、有异步 → `state-machines`。

## Red flags

- 从别的资源目录里 import 一个弹层、空状态、格式化函数
- 照着另一个文件抄了一段 `navigator.clipboard` / 选文件 / 焦点和 Esc 处理
- 一个组件里七八个 `useState`,一次操作要连着 set 好几个
- 为了过分层的 lint 加禁用注释
