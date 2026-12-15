import regexp from 'eslint-plugin-regexp'
import { defineConfig } from 'oxlint'

// 规则能开就开,一律 error:warn 没人看。关掉的每一条都写原因。
// 排版归 oxfmt(oxfmt.config.ts),这里不放管空格、换行、顺序的规则。
// 版本在 package.json 里写死:JS 插件那部分 API 还是 alpha。
//
// 压掉某一处:// oxlint-disable-next-line <规则> -- <原因>。用不上的禁用注释会报错。
const RAW_PALETTE =
  '^(.*:)?(text|bg|border|ring|ring-offset|fill|stroke|from|to|via|divide|outline|decoration|shadow|accent|caret)-(zinc|gray|slate|neutral|stone|blue|green|red)-'
const RAW_BLACK_WHITE =
  '^(.*:)?(text|bg|border|ring|fill|stroke|from|to|via|divide|outline|decoration|shadow|accent|caret)-(black|white)\\b'

export default defineConfig({
  plugins: [
    'eslint',
    'typescript',
    'unicorn',
    'oxc',
    'react',
    'jsx-a11y',
    'import',
    'promise',
    'node',
    'jsdoc',
  ],
  // Oxlint 没有自带、靠原来的 ESLint 插件补的规则。它们拿不到类型信息。
  jsPlugins: [
    'eslint-plugin-better-tailwindcss',
    'eslint-plugin-regexp',
    'eslint-plugin-antfu',
    { name: 'react-extra', specifier: '@eslint-react/eslint-plugin' },
    { name: 'tanstack-query', specifier: '@tanstack/eslint-plugin-query' },
    { name: 'tanstack-router', specifier: '@tanstack/eslint-plugin-router' },
  ],
  categories: {
    correctness: 'error',
    suspicious: 'error',
    perf: 'error',
    pedantic: 'error',
  },
  options: {
    // 要类型信息的规则,由 oxlint-tsgolint(TypeScript 7)跑。类型错误本身仍由 `pnpm tsc` 报。
    typeAware: true,
    reportUnusedDisableDirectives: 'error',
    denyWarnings: true,
  },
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
  rules: {
    // ── 关掉或调松的 ──────────────────────────────────────────────
    // 新 JSX 转换不需要 React 在作用域里。
    'react/react-in-jsx-scope': 'off',
    // 要求每个参数都是深只读类型,React 的 props、DOM 类型都过不了。
    'typescript/prefer-readonly-parameter-types': 'off',
    // 只数长度的规则:拆不拆看职责,不看行数。
    'max-lines': 'off',
    'max-lines-per-function': 'off',
    'max-classes-per-file': 'off',
    'import/max-dependencies': 'off',
    'no-inline-comments': 'off',
    // `if (!x) … else …` 哪个分支在前由语义定。
    'no-negated-condition': 'off',
    'unicorn/no-negated-condition': 'off',
    // 由 typescript/require-await 管,它认得返回 Promise 的函数。
    'require-await': 'off',
    // 正则由 eslint-plugin-regexp 管;全仓正则只匹配 ASCII。
    'require-unicode-regexp': 'off',
    // 把 BroadcastChannel / Worker 的 postMessage 也当成 window.postMessage 报。
    'unicorn/require-post-message-target-origin': 'off',
    // 参数和返回值的类型写在 TypeScript 里,JSDoc 只在有话要说时写。
    'jsdoc/require-param': 'off',
    'jsdoc/require-returns': 'off',
    // tsconfig 的 lib 是 ES2022(产物直接进用户的浏览器),没有 toSorted / toReversed。
    'unicorn/no-array-sort': 'off',
    'unicorn/no-array-reverse': 'off',
    // 传给 map / filter 的函数,参数对不对由 TypeScript 查。
    'unicorn/no-array-callback-reference': 'off',
    // EventSource、BroadcastChannel 都是自己建自己关的,on* 只有一个持有者。
    'unicorn/prefer-add-event-listener': 'off',
    // 漏掉返回值由 tsconfig 的 noImplicitReturns 查;effect 里「要么返回清理函数、要么直接 return」是正常写法。
    'typescript/consistent-return': 'off',
    // 拆字符串用 Array.from(s):展开写法会被 typescript/no-misused-spread 拦,两条只能留一条。
    'unicorn/prefer-spread': 'off',
    // Base UI 的 `render={<button />}`:文字由外层组件塞进去,规则看不见。
    'jsx-a11y/control-has-associated-label': 'off',
    // i18next 这类默认导出对象本来就是 `i18next.t` 这样用。
    'import/no-named-as-default-member': 'off',
    // React 19 的 ReactNode 包含 Promise:它的自动修复会把同步的渲染回调变成 async,每次渲染都挂起。
    'typescript/promise-function-async': 'off',
    // `== null` 同时判 null 和 undefined,保留。
    eqeqeq: ['error', 'smart'],
    // `() => setOpen(true)` 这种一行箭头函数放行,其余照查。
    'typescript/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
    'typescript/restrict-template-expressions': ['error', { allowNumber: true }],
    // 可选的布尔 prop(undefined 当 false)放行;字符串、数字、对象不能直接当条件的规矩不变。
    'typescript/strict-boolean-expressions': ['error', { allowNullableBoolean: true }],
    // 布尔值之间的 `a || b` 就是「或」,换成 ?? 反而是错的。
    'typescript/prefer-nullish-coalescing': [
      'error',
      { ignoreBooleanCoercion: true, ignorePrimitives: { boolean: true } },
    ],
    // `fn(undefined)` 常常是类型要求的(参数必填、类型含 undefined)。
    'unicorn/no-useless-undefined': ['error', { checkArguments: false }],
    // 链尾的 then 不用返回值。
    'promise/always-return': ['error', { ignoreLastCallback: true }],
    // TanStack Router 的跳转就是 `throw redirect()` / `throw notFound()`。
    'typescript/only-throw-error': [
      'error',
      {
        allow: [
          {
            from: 'package',
            package: '@tanstack/router-core',
            name: ['Redirect', 'NotFoundError'],
          },
        ],
      },
    ],

    // ── typescript-eslint strict / stylistic 里不属于上面四类的 ──────────
    'typescript/adjacent-overload-signatures': 'error',
    'typescript/array-type': 'error',
    'typescript/class-literal-property-style': 'error',
    'typescript/consistent-generic-constructors': 'error',
    'typescript/consistent-indexed-object-style': 'error',
    'typescript/consistent-type-assertions': 'error',
    'typescript/consistent-type-definitions': 'error',
    'typescript/consistent-type-exports': 'error',
    'typescript/consistent-type-imports': [
      'error',
      { disallowTypeAnnotations: false, fixStyle: 'separate-type-imports' },
    ],
    'typescript/dot-notation': ['error', { allowIndexSignaturePropertyAccess: true }],
    'typescript/method-signature-style': 'error',
    'typescript/no-dynamic-delete': 'error',
    'typescript/no-empty-object-type': ['error', { allowInterfaces: 'with-single-extends' }],
    'typescript/no-explicit-any': 'error',
    'typescript/no-import-type-side-effects': 'error',
    'typescript/no-inferrable-types': 'error',
    'typescript/no-invalid-void-type': 'error',
    'typescript/no-namespace': 'error',
    'typescript/no-non-null-assertion': 'error',
    'typescript/no-require-imports': 'error',
    'typescript/no-unnecessary-qualifier': 'error',
    'typescript/non-nullable-type-assertion-style': 'error',
    'typescript/parameter-properties': 'error',
    'typescript/prefer-find': 'error',
    'typescript/prefer-for-of': 'error',
    'typescript/prefer-function-type': 'error',
    'typescript/prefer-literal-enum-member': 'error',
    'typescript/prefer-readonly': 'error',
    'typescript/prefer-reduce-type-parameter': 'error',
    'typescript/prefer-regexp-exec': 'error',
    'typescript/prefer-return-this-type': 'error',
    'typescript/prefer-string-starts-ends-with': 'error',
    'typescript/unified-signatures': 'error',
    'typescript/use-unknown-in-catch-callback-variable': 'error',

    // ── 语言 ────────────────────────────────────────────────────
    curly: ['error', 'multi-line'],
    'default-case-last': 'error',
    'default-param-last': 'error',
    'grouped-accessor-pairs': 'error',
    'guard-for-in': 'error',
    'logical-assignment-operators': 'error',
    'new-cap': ['error', { capIsNew: false }],
    'no-alert': 'error',
    'no-bitwise': 'error',
    'no-console': ['error', { allow: ['warn', 'error'] }],
    'no-empty': ['error', { allowEmptyCatch: true }],
    'no-empty-function': 'error',
    'no-implicit-coercion': 'error',
    'no-labels': 'error',
    'no-lone-blocks': 'error',
    'no-multi-assign': 'error',
    'no-multi-str': 'error',
    'no-new-func': 'error',
    'no-param-reassign': 'error',
    'no-proto': 'error',
    'no-restricted-globals': [
      'error',
      { name: 'global', message: '用 globalThis。' },
      { name: 'self', message: '用 globalThis。' },
    ],
    'no-return-assign': 'error',
    'no-script-url': 'error',
    'no-sequences': 'error',
    'no-template-curly-in-string': 'error',
    'no-unused-vars': ['error', { argsIgnorePattern: '^_', ignoreRestSiblings: true }],
    'no-use-before-define': ['error', { classes: false, functions: false }],
    'no-useless-computed-key': 'error',
    'no-var': 'error',
    'object-shorthand': ['error', 'always', { avoidQuotes: true }],
    'one-var': ['error', { initialized: 'never' }],
    'operator-assignment': 'error',
    'prefer-arrow-callback': 'error',
    'prefer-const': ['error', { destructuring: 'all' }],
    'prefer-exponentiation-operator': 'error',
    'prefer-object-has-own': 'error',
    'prefer-object-spread': 'error',
    'prefer-regex-literals': ['error', { disallowRedundantWrapping: true }],
    'prefer-rest-params': 'error',
    'prefer-spread': 'error',
    'prefer-template': 'error',
    yoda: 'error',

    // ── 模块 ────────────────────────────────────────────────────
    'import/consistent-type-specifier-style': ['error', 'prefer-top-level'],
    'import/first': 'error',
    'import/no-cycle': 'error',
    'import/no-duplicates': 'error',
    'import/no-mutable-exports': 'error',
    'import/no-named-default': 'error',
    // 跨目录一律 `@/` 导入(AGENTS.md「分层」)。
    'import/no-relative-parent-imports': 'error',
    'unicorn/prefer-node-protocol': 'error',

    // ── unicorn ─────────────────────────────────────────────────
    'unicorn/catch-error-name': 'error',
    'unicorn/consistent-date-clone': 'error',
    'unicorn/consistent-existence-index-check': 'error',
    'unicorn/error-message': 'error',
    'unicorn/no-abusive-eslint-disable': 'error',
    'unicorn/no-array-for-each': 'error',
    'unicorn/no-array-reduce': 'error',
    'unicorn/no-await-expression-member': 'error',
    'unicorn/no-length-as-slice-end': 'error',
    'unicorn/no-process-exit': 'error',
    'unicorn/no-unreadable-array-destructuring': 'error',
    'unicorn/prefer-array-index-of': 'error',
    'unicorn/prefer-dom-node-text-content': 'error',
    'unicorn/prefer-export-from': 'error',
    'unicorn/prefer-includes': 'error',
    'unicorn/prefer-keyboard-event-key': 'error',
    'unicorn/prefer-logical-operator-over-ternary': 'error',
    'unicorn/prefer-modern-dom-apis': 'error',
    'unicorn/prefer-modern-math-apis': 'error',
    'unicorn/prefer-negative-index': 'error',
    'unicorn/prefer-number-properties': 'error',
    'unicorn/prefer-object-from-entries': 'error',
    'unicorn/prefer-optional-catch-binding': 'error',
    'unicorn/prefer-string-trim-start-end': 'error',
    'unicorn/prefer-structured-clone': 'error',
    'unicorn/throw-new-error': 'error',

    // ── React ───────────────────────────────────────────────────
    'react/button-has-type': 'error',
    'react/hook-use-state': 'error',
    'react/jsx-boolean-value': 'error',
    'react/jsx-curly-brace-presence': 'error',
    'react/jsx-fragments': 'error',
    'react/jsx-pascal-case': 'error',
    'react/no-clone-element': 'error',
    // 当 prop 传的渲染回调(图表的 formatter、表格的 cell)不是组件。
    'react/no-unstable-nested-components': ['error', { allowAsProps: true }],
    'react/no-danger': 'error',
    'react/no-unknown-property': 'error',
    'react/only-export-components': ['error', { allowConstantExport: true }],
    'react/self-closing-comp': 'error',
    'react/unsupported-syntax': 'error',
    'react-extra/dom-no-flush-sync': 'error',
    'react-extra/dom-no-hydrate': 'error',
    'react-extra/dom-no-render': 'error',
    'react-extra/dom-no-unsafe-iframe-sandbox': 'error',
    'react-extra/dom-no-use-form-state': 'error',
    'react-extra/jsx-no-key-after-spread': 'error',
    'react-extra/jsx-no-leaked-dollar': 'error',
    'react-extra/jsx-no-leaked-semicolon': 'error',
    'react-extra/naming-convention-context-name': 'error',
    'react-extra/naming-convention-id-name': 'error',
    'react-extra/naming-convention-ref-name': 'error',
    'react-extra/no-children-count': 'error',
    'react-extra/no-children-for-each': 'error',
    'react-extra/no-children-map': 'error',
    'react-extra/no-children-only': 'error',
    'react-extra/no-children-to-array': 'error',
    'react-extra/no-context-provider': 'error',
    'react-extra/no-create-ref': 'error',
    'react-extra/no-forward-ref': 'error',
    'react-extra/no-nested-lazy-component-declarations': 'error',
    'react-extra/no-unnecessary-use-prefix': 'error',
    'react-extra/no-use-context': 'error',
    'react-extra/web-api-no-leaked-event-listener': 'error',
    'react-extra/web-api-no-leaked-fetch': 'error',
    'react-extra/web-api-no-leaked-intersection-observer': 'error',
    'react-extra/web-api-no-leaked-interval': 'error',
    'react-extra/web-api-no-leaked-resize-observer': 'error',
    'react-extra/web-api-no-leaked-timeout': 'error',

    // ── TanStack ────────────────────────────────────────────────
    'tanstack-query/exhaustive-deps': 'error',
    'tanstack-query/infinite-query-property-order': 'error',
    'tanstack-query/mutation-property-order': 'error',
    'tanstack-query/no-rest-destructuring': 'error',
    'tanstack-query/no-unstable-deps': 'error',
    'tanstack-query/stable-query-client': 'error',
    'tanstack-router/create-route-property-order': 'error',

    // ── Tailwind ────────────────────────────────────────────────
    // 类名顺序和多余空格归 oxfmt 的 sortTailwindcss。
    'better-tailwindcss/enforce-canonical-classes': 'error',
    'better-tailwindcss/enforce-consistent-important-position': 'error',
    'better-tailwindcss/enforce-consistent-variable-syntax': 'error',
    'better-tailwindcss/enforce-consistent-variant-order': 'error',
    'better-tailwindcss/enforce-shorthand-classes': 'error',
    'better-tailwindcss/no-duplicate-classes': 'error',
    // 下面三条没有自动修复,抓的是写了却不生效的类。
    'better-tailwindcss/no-conflicting-classes': 'error',
    'better-tailwindcss/no-deprecated-classes': 'error',
    'better-tailwindcss/no-unknown-classes': 'error',
    // 颜色只走 src/styles/tokens.css 的主题变量。
    'better-tailwindcss/no-restricted-classes': [
      'error',
      {
        restrict: [
          {
            pattern: RAW_PALETTE,
            message:
              'Use a theme token (foreground/muted/info/success/destructive/border ...) instead of a raw Tailwind palette color.',
          },
          {
            pattern: RAW_BLACK_WHITE,
            message: 'Use a theme token (foreground/background ...) instead of raw black/white.',
          },
        ],
      },
    ],

    // ── 其他 ────────────────────────────────────────────────────
    ...regexp.configs['flat/recommended'].rules,
    'antfu/top-level-function': 'error',
  },
  overrides: [
    {
      files: ['**/*.test.{ts,tsx}', 'src/testing/**', 'src/test-setup.ts'],
      plugins: ['vitest'],
      rules: {
        // `vi.fn()` 的类型由赋值处推出来,逐个写泛型只是重复。
        'vitest/require-mock-type-parameters': 'off',
        // 测试里的空函数就是「什么都不做的回调」。
        'no-empty-function': 'off',
        // 测试里的 ! 和 as 就是断言:不成立时测试自己会红(Rust 那边同样放行测试里的 unwrap)。
        'typescript/no-non-null-assertion': 'off',
        'typescript/no-unsafe-type-assertion': 'off',
        // 假实现写成 async 只为返回 Promise;里面按请求分支也不是「测试里有条件」。
        'typescript/require-await': 'off',
        'vitest/no-conditional-in-test': 'off',
        // 把 vi.fn() 传给要 void 回调的地方。
        'typescript/strict-void-return': 'off',
        // 只有一条用例用到的组件和小函数写在用例里更好读。
        'unicorn/consistent-function-scoping': 'off',
        'vitest/consistent-test-it': ['error', { fn: 'it', withinDescribe: 'it' }],
        'vitest/no-duplicate-hooks': 'error',
        'vitest/no-identical-title': 'error',
        'vitest/no-import-node-test': 'error',
        'vitest/prefer-hooks-in-order': 'error',
        'vitest/prefer-hooks-on-top': 'error',
        'vitest/prefer-lowercase-title': ['error', { ignore: ['describe'] }],
        'vitest/prefer-strict-equal': 'error',
        'vitest/prefer-to-be': 'error',
        'vitest/prefer-to-contain': 'error',
        'vitest/prefer-to-have-length': 'error',
      },
    },
  ],
})
