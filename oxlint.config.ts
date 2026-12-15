import app from '@gedatou/cadenza-oxc/oxlint-app'
import { defineConfig } from 'oxlint'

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
  ignorePatterns: [
    // 生成的文件。
    'src/generated/**',
    'src/routeTree.gen.ts',
    // shadcn 源码,被 src/components/ui-lock.test.ts 钉住哈希。
    'src/components/ui/**',
  ],
})
