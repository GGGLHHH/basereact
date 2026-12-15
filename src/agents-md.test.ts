import { readFileSync } from 'node:fs'

import { expect, it } from 'vitest'

// 两份给不同的代理读,内容要一样:只改了一份的话,另一边会按过时的约定干活。
it('keeps AGENTS.md and CLAUDE.md identical', () => {
  const read = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')
  expect(read('CLAUDE.md')).toBe(read('AGENTS.md'))
})
