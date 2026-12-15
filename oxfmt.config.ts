import { defineConfig } from 'oxfmt'

// 格式全由 oxfmt 定,lint 不管排版。版本在 package.json 里写死:它还没到 1.0,升级可能改变排版结果,
// 升级时单独提交一次全仓格式化。
export default defineConfig({
  // 和 Rust 那边 rustfmt 的 max_width 一致。
  printWidth: 100,
  semi: false,
  singleQuote: true,
  jsxSingleQuote: true,
  arrowParens: 'avoid',
  sortImports: true,
  // 字段顺序保持手写的:派生项目合并底座时 package.json 本来就最容易冲突。
  sortPackageJson: false,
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
