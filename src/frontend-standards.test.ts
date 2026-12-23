import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, it } from 'vitest'

const ROOT = path.resolve(import.meta.dirname, '..')

/** 公共组件表是给人照着用的:列着的组件改名、删了,表要跟着改。 */
it('lists only shared components that exist', () => {
  const doc = readFileSync(path.join(ROOT, 'docs/frontend-standards.md'), 'utf8')
  const names = doc
    .split('\n')
    .filter(line => line.startsWith('| ') && !line.includes('cadenza'))
    .flatMap(line => (line.split('|')[2] ?? '').match(/(?<=`)\w+(?=`)/g) ?? [])
  const source = readdirSync(path.join(ROOT, 'src'), { recursive: true, encoding: 'utf8' })
    .filter(file => /\.tsx?$/.test(file) && !file.includes('.test.'))
    .map(file => readFileSync(path.join(ROOT, 'src', file), 'utf8'))
    .join('\n')

  expect(names.length).toBeGreaterThan(15)
  expect(
    names.filter(
      name =>
        !new RegExp(`export (?:\\{ |const \\{ |const |function |type )${name}\\b`).test(source),
    ),
  ).toStrictEqual([])
})
