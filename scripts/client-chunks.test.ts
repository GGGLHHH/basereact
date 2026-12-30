import { readdirSync } from 'node:fs'
import { join, relative } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  ADMIN_SHELL_UI,
  APP_UI,
  BASIC_UI,
  CLIENT_CHUNK_GROUPS,
  isSharedModule,
  isVendorModule,
} from './client-chunks.ts'

const ROOT = join(import.meta.dirname, '..')

const DIRECTORIES = [
  'node_modules/@gedatou/cadenza-ui/dist/components',
  'node_modules/@gedatou/cadenza-icons/dist/animate-ui',
  'src/components',
  'src/components/ui',
]

/** 真实存在的文件里正则圈到的那些。 */
function filesMatching(pattern: RegExp): string[] {
  return DIRECTORIES.flatMap(dir =>
    readdirSync(join(ROOT, dir), { withFileTypes: true })
      .filter(entry => entry.isFile() && !entry.name.endsWith('.d.mts'))
      .map(entry => join(ROOT, dir, entry.name)),
  )
    .filter(file => pattern.test(file))
    .map(file => relative(ROOT, file).split('\\').join('/').replace('node_modules/@gedatou/', ''))
    .sort()
}

describe('first-load chunks', () => {
  it('puts third-party code and the preload helper into vendor', () => {
    expect(isVendorModule('/repo/node_modules/react-dom/index.js')).toBe(true)
    expect(isVendorModule('C:\\repo\\node_modules\\ky\\index.js')).toBe(true)
    // 留在入口块的话,每个有懒加载的块都会反过来引用入口块,一发版全部改名。
    expect(isVendorModule('\0vite/preload-helper.js')).toBe(true)
  })

  it('keeps the start runtime out of vendor: it imports the app routes back', () => {
    expect(isVendorModule('/repo/node_modules/@tanstack/react-start/dist/client.js')).toBe(false)
    expect(isVendorModule('/repo/node_modules/@tanstack/start-client-core/dist/x.js')).toBe(false)
    expect(isVendorModule('/repo/node_modules/@tanstack/react-router/dist/x.js')).toBe(true)
  })

  it('shares app code except the modules that carry lazy chunk file names', () => {
    expect(isSharedModule('/repo/src/lib/api-client.ts')).toBe(true)
    expect(isSharedModule('C:\\repo\\src\\lib\\api-client.ts')).toBe(true)
    expect(
      [
        '/repo/src/routes/__root.tsx',
        '/repo/src/routeTree.gen.ts',
        '/repo/src/router.tsx',
        '/repo/src/i18n/index.ts',
        'C:\\repo\\src\\routes\\admin\\_shell.tsx',
      ].filter(isSharedModule),
    ).toStrictEqual([])
    expect(isSharedModule('/repo/node_modules/pkg/src/index.js')).toBe(false)
  })
})

describe('lazy ui chunks', () => {
  // 组件库或目录改了名,正则就圈不到东西:构建照样成功,只是又碎回几十个小块。在这里拦下来。
  it('still points at files that exist', () => {
    expect(filesMatching(BASIC_UI)).toStrictEqual(
      expect.arrayContaining([
        'cadenza-icons/dist/animate-ui/chevron-down.mjs',
        'cadenza-ui/dist/components/button.mjs',
        'cadenza-ui/dist/components/input.mjs',
      ]),
    )
    expect(filesMatching(ADMIN_SHELL_UI)).toStrictEqual([
      'cadenza-ui/dist/components/collapsible.mjs',
      'cadenza-ui/dist/components/dropdown-menu.mjs',
      'cadenza-ui/dist/components/scroll-area.mjs',
      'cadenza-ui/dist/components/sidebar.mjs',
      'cadenza-ui/dist/components/tooltip.mjs',
    ])
    expect(filesMatching(APP_UI)).toStrictEqual([
      'src/components/icon-motion.tsx',
      'src/components/ui/card.tsx',
      'src/components/use-hover-play.ts',
    ])
  })

  it('keeps app code out of the library chunks: they would be renamed along with shared', () => {
    const library = [...filesMatching(BASIC_UI), ...filesMatching(ADMIN_SHELL_UI)]
    expect(library.filter(file => file.startsWith('src/'))).toStrictEqual([])
  })

  it('ranks the groups with distinct, non-negative priorities', () => {
    // 负数会被 rolldown 当成无符号数,排到最前面:后台的组件库就全进首屏了。
    expect(CLIENT_CHUNK_GROUPS.map(group => [group.name, group.priority])).toStrictEqual([
      ['vendor', 5],
      ['shared', 4],
      ['ui', 3],
      ['admin-ui', 2],
      ['app-ui', 1],
      ['charts', 0],
    ])
  })
})
