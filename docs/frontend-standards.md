# 公共组件

写页面、组件之前先看有没有现成的。代码放哪、什么时候抽组件、状态放哪见
[`component-structure`](../.claude/skills/component-structure/SKILL.md)。派生项目在这份后面接着加自己的。

找组件的顺序:**下面这张表 → `@gedatou/cadenza-ui` → 自己写**。`src/components/ui/` 锁定,不往里加。
表里有的,不直接用 cadenza 的同名件:本项目的版本补了翻译、离开提醒这些。

| 要做什么 | 用 | 在哪 |
|---|---|---|
| 分页列表 | `PagedDataTable` + `pagedTableState` + `pageHandlers` | `components/table/` |
| 不分页的表 | `AutoFitDataTable` | `components/table/` |
| 工具栏(左边搜索筛选,右边按钮) | `ListToolbar` | `components/table/` |
| 筛选后没有结果 | `FilteredEmpty` | `components/table/` |
| 行尾操作 | `RowActionButton` | `components/table/` |
| 行里别的能点的东西(不误触发整行) | `RowControl` | `components/table/` |
| 搜索框 | `UrlSearchField`(和地址同步)/ `SearchField` | `components/` |
| 下拉筛选 | `FilterSelect` | `components/select/` |
| 无限下拉 | `useInfiniteCursorList` + `getInfiniteComboboxSelectionProps` + `PickerTrigger` | `lib/`、`components/select/` |
| 选账号、选角色 | `UserInfiniteSelect` / `RoleInfiniteSelect` | `business/user/`、`business/role/` |
| 列表里的头像(滚到跟前才取图) | `ListAvatar` | `components/` |
| 表单 | `useAppForm` + `formProps` | `components/form/` |
| 只有文字框的表单(登录),不带下拉框的代码 | `useTextForm` + `formProps` | `components/form/` |
| 后端说某一项不对,改了就去掉 | `clearServerError` | `components/form/` |
| 表单弹窗(没保存就关会先问) | `FormDialog` | `components/feedback/` |
| 普通弹窗 | `Dialog`(cadenza)+ `DialogPopup` | `components/feedback/` |
| 页面上的表单,没保存就离开会先问 | `withUnsavedFormsGuard` / `UnsavedFormsGuard` | `components/feedback/` |
| 不用 `useAppForm` 的,自己报改没改过 | `useReportDirty` | `components/feedback/` |
| 二次确认 | `ConfirmDialog` + `useOpenSnapshot` | `components/feedback/`、`hooks/` |
| 换头像 | `AvatarUpload` | `business/profile/` |
| 上传文件 | `useContentUpload` | `hooks/` |
| 出错、没找到、没权限 | `ErrorState` / `NotFoundScreen` / `ForbiddenScreen` | `components/` |
| 首屏(公开页、出错页)里的按钮 | `LightButton` / `LightLinkButton` | `components/` |
| 可以晚一步到的一块,不挡页面先出来(图表;弹窗里的表单,配 `FormPending`) | `lazyPart` | `components/` |
| 页面里一小块没取到 | `LoadFailed` | `components/` |
| 带图标的徽章 | `IconBadge` | `components/` |
| 加载圈 | `Spinner` | `components/` |
| 图标悬停动画 | `PlayOnHover` / `HostHoverIcon`;表格行这种一页几十上百个的 `useHoverPlay` | `components/` |
| 错误文案 | `getErrorMessage` | `lib/api-client.ts` |
| 路由 loader 里取数(悬停预取带探针头) | `startForRoute`(不等)/ `queryForRoute`(等) | `lib/route-query.ts` |
| 写完之后,缓存里的列表怎么跟上 | `patchRow` / `addToPages` / `removeFromPages` + `refetchAfterWrite`;读投影的列表,取回来的过一遍 `catchUp` | `lib/paged-cache.ts` |
| 按权限显示 | `usePolicyGranted` | `lib/` |

新增公共组件:文件头用一两句写明什么时候用,在上表加一行(名字写错或组件没了,`src/frontend-standards.test.ts` 会失败),至少一条测试。
