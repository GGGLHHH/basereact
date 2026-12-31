import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import process from 'node:process'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const SCRIPT = join(import.meta.dirname, 'bundle-budget.ts')

let root: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'bundle-budget-'))
})

afterEach(() => {
  rmSync(root, { force: true, recursive: true })
})

function put(name: string, content: string) {
  mkdirSync(dirname(join(root, name)), { recursive: true })
  writeFileSync(join(root, name), content)
}

/** 一段压不动的代码,brotli 之后约 `kb` KB。 */
function code(kb: number, seed: string): string {
  let bytes = Buffer.alloc(0)
  for (let block = seed; bytes.length < kb * 1024;) {
    const digest = createHash('sha512').update(block).digest()
    bytes = Buffer.concat([bytes, digest])
    block = digest.toString('hex')
  }
  return `/*${bytes.subarray(0, kb * 1024).toString('base64')}*/`
}

const chunk = (name: string, content: string) => put(`.output/public/assets/${name}`, content)

/** 一次构建的产物:首页 = 入口 + vendor + home;后台列表另有外壳、列表和它静态引用的 table。 */
function build({ home = 10 }: { home?: number } = {}) {
  chunk(
    'index-AAAAAAAA.js',
    `import"./vendor-BBBBBBBB.js";import("./home-CCCCCCCC.js");${code(5, 'i')}`,
  )
  chunk('vendor-BBBBBBBB.js', code(50, 'v'))
  chunk(
    'home-CCCCCCCC.js',
    `import{a}from"./vendor-BBBBBBBB.js";import("./chart-FFFFFFFF.js");${code(home, 'h')}`,
  )
  chunk('_shell-DDDDDDDD.js', `import{a}from"./vendor-BBBBBBBB.js";${code(20, 's')}`)
  chunk('users-EEEEEEEE.js', `import{a}from"./table-GGGGGGGG.js";${code(3, 'u')}`)
  chunk('table-GGGGGGGG.js', `import{a}from"./vendor-BBBBBBBB.js";${code(12, 't')}`)
  chunk('chart-FFFFFFFF.js', code(90, 'c'))
  put(
    '.output/server/_tanstack-start-manifest_v-x.mjs',
    `const m=()=>({routes:{
      __root__:{preloads:["/assets/index-AAAAAAAA.js","/assets/vendor-BBBBBBBB.js"],scripts:[{attrs:{src:"/assets/index-AAAAAAAA.js"}}]},
      "/":{preloads:["/assets/chart-FFFFFFFF.js"]},
      "/home":{preloads:[{href:"/assets/home-CCCCCCCC.js"}]},
      "/admin/_shell":{preloads:["/assets/_shell-DDDDDDDD.js"]},
      "/admin/_shell/users/":{preloads:["/assets/users-EEEEEEEE.js"]},
    }});export{m as t}`,
  )
}

function budget(...args: string[]) {
  const { status, stderr, stdout } = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: root,
    encoding: 'utf8',
  })
  return { output: stdout + stderr, status }
}

/** 记下的预算。 */
function recorded() {
  return JSON.parse(readFileSync(join(root, 'scripts/bundle-budget.json'), 'utf8')) as Record<
    string,
    { chunks: Record<string, number>; limitKb: number }
  >
}

/** 取整再比:压缩后的零头随 Node 自带的 brotli 版本变。 */
function rounded(chunks: Record<string, number>) {
  return Object.fromEntries(Object.entries(chunks).map(([name, kb]) => [name, Math.round(kb)]))
}

const PAGES = '{"/home":{},"/admin/_shell/users/":{}}'

describe('bundle budget', () => {
  it('counts what the page needs up front: its parents, static imports once, nothing lazy', () => {
    build()
    put('scripts/bundle-budget.json', PAGES)
    expect(budget('--update').status).toBe(0)

    const { '/admin/_shell/users/': users, '/home': home } = recorded()
    // 图表是 import() 的;根路径的 index 路由不是它们的上级。
    expect(rounded(home!.chunks)).toStrictEqual({ home: 10, index: 5, vendor: 50 })
    expect(rounded(users!.chunks)).toStrictEqual({
      _shell: 20,
      index: 5,
      table: 12,
      users: 3,
      vendor: 50,
    })
    // 留了约 5%。
    expect(home!.limitKb).toBeGreaterThan(65)
    expect(home!.limitKb).toBeLessThan(72)
    const { output, status } = budget()
    expect(status).toBe(0)
    expect(output).toMatch(
      /^✓ \/home:65\S* KB,预算 \d+ KB\n✓ \/admin\/_shell\/users\/:90\S* KB,预算 \d+ KB\n$/,
    )
  })

  it('lets a page grow a little, then fails and names the chunks that did it', () => {
    build()
    put('scripts/bundle-budget.json', PAGES)
    budget('--update')
    build({ home: 13 })
    expect(budget().status).toBe(0)

    chunk('home-CCCCCCCC.js', `import"./extra-HHHHHHHH.js";${code(11, 'h')}`)
    chunk('extra-HHHHHHHH.js', code(4, 'e'))
    const { output, status } = budget()
    expect(status).toBe(1)
    expect(output).toMatch(
      /✗ \/home:70\S* KB,预算 \d+ KB。比记下来的大了的块:\n {4}extra:新增 4\S* KB\(\+4\S*\)\n {4}home:10\S* → 11\S* KB\(\+1\S*\)\n/,
    )
    // 没变的不列,没超的页面照常过。
    expect(output).not.toContain('vendor:')
    expect(output).toContain('✓ /admin/_shell/users/')
  })

  it('fails when a chunk imports the entry: every release would rename it', () => {
    build()
    put('scripts/bundle-budget.json', PAGES)
    budget('--update')
    chunk('users-EEEEEEEE.js', 'import{a}from"./index-AAAAAAAA.js";')
    const { output, status } = budget()
    expect(status).toBe(1)
    expect(output).toContain('✗ users-EEEEEEEE.js 引用了入口块')
  })

  it('fails when a shared chunk holds an import(): it would be renamed with its target', () => {
    build()
    put('scripts/bundle-budget.json', PAGES)
    budget('--update')
    chunk('vendor-BBBBBBBB.js', 'import("./chart-FFFFFFFF.js")')
    const { output, status } = budget()
    expect(status).toBe(1)
    expect(output).toContain('✗ vendor-BBBBBBBB.js 里有 import(chart-FFFFFFFF.js)')
  })

  it('fails on a page that no longer exists, instead of silently checking nothing', () => {
    build()
    put('scripts/bundle-budget.json', '{"/gone":{"limitKb":1}}')
    const { output, status } = budget()
    expect(status).toBe(1)
    expect(output).toContain('✗ /gone:没有这个页面')
  })

  it('asks for a build first', () => {
    put('scripts/bundle-budget.json', PAGES)
    const { output, status } = budget()
    expect(status).toBe(1)
    expect(output).toContain('没有构建产物:先跑 pnpm build')
  })
})
