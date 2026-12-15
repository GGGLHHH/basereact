// 把线上前端错误的压缩调用栈还原到源码位置。
//   node scripts/resolve-stack.mjs <sourcemap 目录> < stack.txt
// 目录是那一版构建的 .sourcemaps(部署包构建时按版本归档,见 README),按文件名找 map。
import { readdirSync, readFileSync } from 'node:fs'
import { SourceMap } from 'node:module'
import path from 'node:path'
import process from 'node:process'

const directory = process.argv[2]
if (directory === undefined) {
  console.error('用法:node scripts/resolve-stack.mjs <sourcemap 目录> < stack.txt')
  process.exit(2)
}

const mapFiles = new Map(
  readdirSync(directory, { recursive: true, encoding: 'utf8' })
    .filter(file => file.endsWith('.map'))
    .map(file => [path.basename(file, '.map'), path.join(directory, file)]),
)
const loaded = new Map()

function resolve(match, script, line, column) {
  const file = mapFiles.get(script)
  if (file === undefined) {
    return match
  }
  if (!loaded.has(script)) {
    loaded.set(script, new SourceMap(JSON.parse(readFileSync(file, 'utf8'))))
  }
  // 调用栈的行列从 1 数,SourceMap.findEntry 从 0 数。
  const entry = loaded.get(script).findEntry(Number(line) - 1, Number(column) - 1)
  return entry.originalSource === undefined
    ? match
    : `${entry.originalSource}:${entry.originalLine + 1}:${entry.originalColumn + 1}`
}

// 每一处「…/文件名.js:行:列」都换掉,其余原样。
const stack = readFileSync(0, 'utf8')
process.stdout.write(
  stack.replaceAll(/(?:https?:\/\/[^\s()]*\/)?([\w.$-]+\.js):(\d+):(\d+)/g, resolve),
)
