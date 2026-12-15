import shared from '@gedatou/cadenza-oxc/oxfmt'
import { defineConfig } from 'oxfmt'

// 共用的排版选项在 @gedatou/cadenza-oxc 里,这里只写本项目特有的。oxfmt 的版本在 package.json 里写死:
// 它还没到 1.0,升级可能改变排版结果,升级时单独提交一次全仓格式化。
export default defineConfig({
  ...shared,
  jsxSingleQuote: true,
  sortTailwindcss: {
    stylesheet: './src/styles.css',
    functions: ['cn', 'clsx', 'cva'],
  },
  ignorePatterns: [
    // 生成的文件。
    'src/generated/**',
    'src/routeTree.gen.ts',
    // shadcn 源码,被 src/components/ui-lock.test.ts 钉住哈希。
    'src/components/ui/**',
    // 中文文档手工排版:自动对齐表格只会让 diff 变大。
    '**/*.md',
  ],
})
