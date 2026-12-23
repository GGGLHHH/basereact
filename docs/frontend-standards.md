# 公共组件

写页面、组件之前先看有没有现成的。代码放哪、什么时候抽组件、状态放哪见
[`component-structure`](../.claude/skills/component-structure/SKILL.md)。派生项目在这份后面接着加自己的。

找组件的顺序:**下面这张表 → `@gedatou/cadenza-ui` → 自己写**。`src/components/ui/` 锁定,不往里加。

| 要做什么 | 用 | 在哪 |
|---|---|---|
| 分页列表 | `PagedDataTable` + `pagedTableState` + `pageHandlers` | `components/table/` |
| 不分页的表 | `AutoFitDataTable` | `components/table/` |
| 行里按钮的键盘操作不误触发整行 | `stopRowActivation` | `components/table/` |
| 无限下拉 | `useInfiniteCursorList` + `getInfiniteComboboxSelectionProps` | `lib/`、`components/select/` |
| 选账号、选角色 | `UserInfiniteSelect` / `RoleInfiniteSelect` | `business/user/`、`business/role/` |
| 表单 | `useAppForm` + `formProps` | `components/form/` |
| 后端说某一项不对,改了就去掉 | `clearServerError` | `components/form/` |
| 二次确认 | `ConfirmDialog` + `useOpenSnapshot` | `components/feedback/`、`hooks/` |
| 换头像 | `AvatarUpload` | `business/profile/` |
| 上传文件 | `useContentUpload` | `hooks/` |
| 出错、没找到、没权限 | `ErrorState` / `NotFoundScreen` / `ForbiddenScreen` | `components/` |
| 图标悬停动画 | `PlayOnHover` / `HostHoverIcon` | `components/` |
| 错误文案 | `getErrorMessage` | `lib/api-client.ts` |
| 按权限显示 | `usePolicyGranted` | `lib/` |

新增公共组件:文件头用一两句写明什么时候用,在上表加一行(名字写错或组件没了,`src/frontend-standards.test.ts` 会失败),至少一条测试。
