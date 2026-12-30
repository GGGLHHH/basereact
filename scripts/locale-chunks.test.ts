import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type { Rolldown } from 'vite'
import { createBuilder } from 'vite'
import { afterEach, describe, expect, it } from 'vitest'

import { localeChunks } from './locale-chunks.ts'

let root: string | undefined

afterEach(() => {
  if (root !== undefined) {
    rmSync(root, { force: true, recursive: true })
    root = undefined
  }
})

function project(files: Record<string, string>): string {
  root = mkdtempSync(join(tmpdir(), 'locale-chunks-'))
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(join(root, name, '..'), { recursive: true })
    writeFileSync(join(root, name), content)
  }
  return root
}

function chunks(built: unknown): Rolldown.OutputChunk[] {
  return (built as Rolldown.RolldownOutput).output.filter(file => file.type === 'chunk')
}

describe('localeChunks', () => {
  it('tells the server build which files the client build put each language in', async () => {
    const dir = project({
      'src/client.js': `
        window.loaders = [
          () => import('./i18n/locales/en-US/common.json'),
          () => import('./i18n/locales/zh-CN/common.json'),
          () => import('./i18n/locales/zh-CN/route.json'),
          () => import('./page.js'),
        ]`,
      'src/i18n/locales/en-US/common.json': '{"hello":"Hello"}',
      'src/i18n/locales/zh-CN/common.json': '{"hello":"你好"}',
      'src/i18n/locales/zh-CN/route.json': '{"home":"首页"}',
      'src/page.js': 'window.page = 1',
      'src/server.js': "export { default } from 'virtual:locale-chunks'",
    })
    const builder = await createBuilder({
      base: '/base/',
      configFile: false,
      environments: {
        client: {
          build: { rolldownOptions: { input: join(dir, 'src/client.js') }, write: false },
        },
        ssr: {
          build: {
            rolldownOptions: { input: join(dir, 'src/server.js') },
            ssr: true,
            write: false,
          },
        },
      },
      logLevel: 'silent',
      plugins: [localeChunks()],
      root: dir,
    })
    const client = chunks(await builder.build(builder.environments['client']!))
    const [server] = chunks(await builder.build(builder.environments['ssr']!))
    const module: unknown = await import(
      /* @vite-ignore */ `data:text/javascript,${encodeURIComponent(server!.code)}`
    )

    const urlOf = (source: string) =>
      `/base/${client.find(chunk => chunk.facadeModuleId?.replaceAll('\\', '/').endsWith(source))!.fileName}`
    expect(module).toMatchObject({
      default: {
        'en-US': [urlOf('en-US/common.json')],
        'zh-CN': [urlOf('zh-CN/common.json'), urlOf('zh-CN/route.json')],
      },
    })
  })
})
