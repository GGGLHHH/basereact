// 构建之后检查:每个页面第一次打开要下多少 JS。超出预算就失败,并列出是哪几块变大了。
//   pnpm bundle-budget            检查(CI 在构建之后跑)
//   pnpm bundle-budget --update   按这次构建重记。确实需要变大时用,连同 bundle-budget.json 一起提交
//
// 预算和记下来的各块大小在 scripts/bundle-budget.json,按路由 id 分;要多管一个页面,加一个键(值写 {})再重记。
// 顺带守住拆块的两条前提(见 client-chunks.ts):破了的话,每次发版老用户的缓存又会全部作废。
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { brotliCompressSync } from 'node:zlib'

const BUDGET_FILE = 'scripts/bundle-budget.json'
/** 重记时在实际大小上多留的余量:依赖的小升级不必每次都来改预算。 */
const HEADROOM = 1.05
/** 首屏共用的块:老缓存全靠它们的文件名稳定。 */
const STABLE_CHUNKS = new Set(['vendor', 'shared'])

const STATIC_IMPORT = /\b(?:from|import)\s*["'`]\.\/([^"'`]+\.js)["'`]/g
const DYNAMIC_IMPORT = /\bimport\(\s*["'`]\.\/([^"'`]+\.js)["'`]/g

interface Chunk {
  imports: string[]
  kb: number
  lazyImports: string[]
}
type Chunks = Map<string, Chunk>

/** TanStack Start 构建时写下的清单:每条路由要先下哪些文件,入口脚本是哪个。 */
interface StartManifest {
  routes: Record<
    string,
    | {
        preloads?: (string | { href: string })[]
        scripts?: { attrs?: { src?: string } }[]
      }
    | undefined
  >
}

interface PageBudget {
  /** 记预算时各块的大小(KB,brotli),超了好说清楚是谁变大了。 */
  chunks?: Record<string, number>
  limitKb?: number
}

const chunkName = (file: string) => file.replace(/-[\w-]{8}\.js$/, '')
const round = (kb: number) => Math.round(kb * 10) / 10

function readChunks(directory: string): Chunks {
  return new Map(
    readdirSync(directory)
      .filter(file => file.endsWith('.js'))
      .map(file => {
        const content = readFileSync(path.join(directory, file))
        const source = content.toString('utf8')
        const targets = (pattern: RegExp) => [
          ...new Set([...source.matchAll(pattern)].map(([, target = '']) => target)),
        ]
        return [
          file,
          {
            imports: targets(STATIC_IMPORT),
            kb: brotliCompressSync(content).length / 1024,
            lazyImports: targets(DYNAMIC_IMPORT),
          },
        ]
      }),
  )
}

async function readRoutes(directory: string): Promise<StartManifest['routes']> {
  const file = readdirSync(directory).find(name => name.startsWith('_tanstack-start-manifest'))
  if (file === undefined) {
    throw new Error(`${directory} 里没有 _tanstack-start-manifest*:TanStack Start 换了产物格式?`)
  }
  // 唯一的导出是个返回清单的函数;服务端产物压缩过,导出名不固定。
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 自己构建出来的文件
  const module = (await import(pathToFileURL(path.resolve(directory, file)).href)) as Record<
    string,
    () => StartManifest
  >
  return Object.values(module)[0]?.().routes ?? {}
}

/**
 * 第一次打开这个页面要下的各块(KB),按去掉哈希的块名合并:它和所有上级路由预载的,加上这些文件静态引用到的。
 */
function pageSizes(page: string, routes: StartManifest['routes'], chunks: Chunks) {
  const queue = Object.keys(routes)
    // 以 / 结尾的是 index 路由,没有下级。
    .filter(
      id => id === '__root__' || id === page || (!id.endsWith('/') && page.startsWith(`${id}/`)),
    )
    .flatMap(id => routes[id]?.preloads ?? [])
    .map(link => path.posix.basename(typeof link === 'string' ? link : link.href))
  const seen = new Set<string>()
  const sizes = new Map<string, number>()
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    const chunk = chunks.get(file)
    if (chunk !== undefined && !seen.has(file)) {
      seen.add(file)
      queue.push(...chunk.imports)
      sizes.set(chunkName(file), (sizes.get(chunkName(file)) ?? 0) + chunk.kb)
    }
  }
  return sizes
}

/** 比记下来的大了的块,涨得多的在前。 */
function growth(sizes: Map<string, number>, recorded: Record<string, number> = {}): string[] {
  return [...sizes]
    .map(([name, kb]) => ({ before: recorded[name], grown: kb - (recorded[name] ?? 0), kb, name }))
    .filter(({ grown }) => grown >= 0.1)
    .sort((a, b) => b.grown - a.grown)
    .map(({ before, grown, kb, name }) => {
      const from = before === undefined ? '新增' : `${before} →`
      return `    ${name}:${from} ${round(kb)} KB(+${round(grown)})`
    })
}

function cachingProblems(chunks: Chunks, entry: string): string[] {
  const found: string[] = []
  for (const [file, { imports, lazyImports }] of chunks) {
    if (imports.includes(entry)) {
      found.push(`✗ ${file} 引用了入口块:每次发版它都会跟着改名。它要的模块得挪出入口块`)
    }
    if (STABLE_CHUNKS.has(chunkName(file)) && lazyImports.length > 0) {
      found.push(
        `✗ ${file} 里有 import(${lazyImports.join('、')}):目标块一变它就改名。import() 挪到路由文件里`,
      )
    }
  }
  return found
}

if (!existsSync('.output/public/assets')) {
  throw new Error('没有构建产物:先跑 pnpm build')
}
const update = process.argv.includes('--update')
const chunks = readChunks('.output/public/assets')
const routes = await readRoutes('.output/server')
// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 本脚本自己写的文件
const budgets = JSON.parse(readFileSync(BUDGET_FILE, 'utf8')) as Record<string, PageBudget>

const entry = path.posix.basename(routes['__root__']?.scripts?.[0]?.attrs?.src ?? '')
const problems = cachingProblems(chunks, entry)
for (const page of Object.keys(budgets)) {
  if (routes[page] === undefined) {
    problems.push(`✗ ${page}:没有这个页面。路由改了名就改 ${BUDGET_FILE} 里的键,删了就删掉`)
    continue
  }
  const sizes = pageSizes(page, routes, chunks)
  const total = [...sizes.values()].reduce((sum, kb) => sum + kb, 0)
  if (update) {
    budgets[page] = {
      limitKb: Math.ceil(total * HEADROOM),
      chunks: Object.fromEntries(
        [...sizes.keys()].sort().map(name => [name, round(sizes.get(name) ?? 0)]),
      ),
    }
  }
  const { chunks: recorded, limitKb = 0 } = budgets[page] ?? {}
  if (total > limitKb) {
    problems.push(
      `✗ ${page}:${round(total)} KB,预算 ${limitKb} KB。比记下来的大了的块:`,
      ...growth(sizes, recorded),
    )
  } else {
    process.stdout.write(`✓ ${page}:${round(total)} KB,预算 ${limitKb} KB\n`)
  }
}

if (update) {
  writeFileSync(BUDGET_FILE, `${JSON.stringify(budgets, null, 2)}\n`)
}
if (problems.length > 0) {
  console.error(
    [
      ...problems,
      '变大的先看能不能等用到再下(lazyPart、LightButton);确实需要就 pnpm bundle-budget --update。',
    ].join('\n'),
  )
  process.exitCode = 1
}
