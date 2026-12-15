// 把线上前端错误的压缩调用栈还原到源码位置。
//   node scripts/resolve-stack.ts <sourcemap 目录> < stack.txt
// 目录是那一版构建的 .sourcemaps(部署包构建时按版本归档,见 README),按文件名找 map。
import { readdirSync, readFileSync } from 'node:fs'
import type { SourceMapPayload } from 'node:module'
import { SourceMap } from 'node:module'
import path from 'node:path'
import process from 'node:process'

// 调用栈里的每一处「…/文件名.js:行:列」。
const POSITION = /(?:https?:\/\/[^\s()]*\/)?([\w.$-]+\.js):(\d+):(\d+)/g

function resolveStack(stack: string, directory: string): string {
  const mapFiles = new Map(
    readdirSync(directory, { recursive: true, encoding: 'utf8' })
      .filter(file => file.endsWith('.map'))
      .map(file => [path.basename(file, '.map'), path.join(directory, file)]),
  )
  const loaded = new Map<string, SourceMap>()

  function load(script: string): SourceMap | undefined {
    const file = mapFiles.get(script)
    if (file === undefined) {
      return undefined
    }
    let map = loaded.get(script)
    if (map === undefined) {
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 自己构建出来的 .map 文件
      map = new SourceMap(JSON.parse(readFileSync(file, 'utf8')) as SourceMapPayload)
      loaded.set(script, map)
    }
    return map
  }

  // 认出来的换掉,其余原样。
  return stack.replaceAll(POSITION, (match, script: string, line: string, column: string) => {
    // 调用栈的行列从 1 数,SourceMap.findEntry 从 0 数。
    const entry = load(script)?.findEntry(Number(line) - 1, Number(column) - 1)
    return entry !== undefined && 'originalSource' in entry
      ? `${entry.originalSource}:${entry.originalLine + 1}:${entry.originalColumn + 1}`
      : match
  })
}

const directory = process.argv[2]
if (directory === undefined) {
  console.error('用法:node scripts/resolve-stack.ts <sourcemap 目录> < stack.txt')
  process.exitCode = 2
} else {
  process.stdout.write(resolveStack(readFileSync(0, 'utf8'), directory))
}
