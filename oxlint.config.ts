import app from '@gedatou/cadenza-oxc/oxlint-app'
import type { OxlintOverride } from 'oxlint'
import { defineConfig } from 'oxlint'

// 引用只能往下走:routes → business → api → generated;components / hooks / lib 谁都能用,它们不认识业务。
// 见 .claude/skills/component-structure。
const ROUTES = {
  group: ['@/routes/**'],
  message: '页面不给下层引用:把要共用的挪到 business 或更低的层。',
}
const BUSINESS = {
  group: ['@/business/**'],
  message: '这一层不认识业务:把要用的挪下来,或者由调用方传进来。',
}
const COMPONENTS = {
  group: ['@/components/**'],
  message: '接口层和工具不引界面:不带界面的部分挪到 src/lib。',
}
const API = { group: ['@/api/**'], message: '通用组件不取数据:由调用方传进来。' }
const CLIENT = { group: ['@/generated/client'], message: '接口调用包在 src/api/<资源>.ts 里。' }

const HINT = '悬停提示用 @/components/hint 的 <Hint>,不用原生 title。'

function layer(files: string[], patterns: { group: string[]; message: string }[]): OxlintOverride {
  return {
    excludeFiles: ['**/*.test.{ts,tsx}', '**/test-fixtures.{ts,tsx}'],
    files,
    rules: { 'no-restricted-imports': ['error', { patterns }] },
  }
}

// 规则和关掉的原因都在 @gedatou/cadenza-oxc 里(源码:cadenza 仓库 packages/oxc),这里只写本项目特有的。
// 要改所有前端都该遵守的规则,去那边改,发版后升级。
//
// 压掉某一处:// oxlint-disable-next-line <规则> -- <原因>。用不上的禁用注释会报错。
export default defineConfig({
  extends: [app],
  settings: {
    'better-tailwindcss': {
      entryPoint: 'src/styles.css',
      // enforce-canonical-classes 靠它把 px 换算成刻度(mt-[16px] → mt-4)。src/styles/tokens.css 的注释指着这个值。
      rootFontSize: 16,
    },
  },
  rules: {
    'react/forbid-component-props': [
      'error',
      {
        forbid: [
          {
            disallowedFor: ['Badge', 'Button', 'Link', 'LinkButton'],
            message: HINT,
            propName: 'title',
          },
        ],
      },
    ],
    'react/forbid-dom-props': ['error', { forbid: [{ message: HINT, propName: 'title' }] }],
  },
  overrides: [
    layer(['src/routes/**'], [CLIENT]),
    layer(['src/business/**'], [ROUTES, CLIENT]),
    layer(['src/api/**'], [ROUTES, BUSINESS, COMPONENTS]),
    layer(['src/hooks/**', 'src/lib/**'], [ROUTES, BUSINESS, COMPONENTS]),
    layer(['src/components/**'], [ROUTES, BUSINESS, API, CLIENT]),
    // 登录和外壳:本来就是取会话、换组织的。不再增加。
    layer(
      ['login-form', 'nav-user', 'no-tenant-state', 'team-switcher'].map(
        name => `src/components/${name}.tsx`,
      ),
      [ROUTES, BUSINESS, CLIENT],
    ),
  ],
  ignorePatterns: [
    // 生成的文件。
    'src/generated/**',
    'src/routeTree.gen.ts',
    // shadcn 源码,被 src/components/ui-lock.test.ts 钉住哈希。
    'src/components/ui/**',
  ],
})
