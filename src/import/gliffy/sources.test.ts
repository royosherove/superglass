import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fileOf, importsOf, loadedWith, sourcesOf } from '../../testing/imports'

/** What the reader of a Gliffy file may import from outside its folder: the shared files of the imports, the model, and the cleaner of a label. */
const READS = /^src\/(import\/[a-zA-Z]+\.ts$|import\/placed\/|model\/|drawio\/label\.ts$)/

describe('the sources of the reader of a Gliffy file', () => {
  it('load no store, nothing of the scene, of the interface or of the commands, and no package: a command line and a server can load it', () => {
    const { files, packages } = loadedWith('src/import/gliffy/index.ts')
    expect(files.filter((one) => /^src\/(store|scene|ui|commands|persistence|remote|export|app)\//.test(one))).toEqual([])
    expect([...packages.keys()]).toEqual([])
  })

  it('import the shared files of the imports, the model and the cleaner of a label, and nothing else outside their folder', () => {
    const sources = sourcesOf('src/import/gliffy').filter((file) => !file.includes('/testing/'))
    const outside = sources.flatMap((file) => importsOf(file).map(({ from }) => fileOf(from, file) ?? from)).filter((file) => !file.startsWith('src/import/gliffy/'))
    expect(sources.length).toBeGreaterThan(4)
    expect(outside.filter((file) => !READS.test(file))).toEqual([])
  })

  it('name no way to ask an address, to parse a drawing or to run a text: the one file that is loaded late is the reader itself', () => {
    const NEVER = /\b(fetch|XMLHttpRequest|WebSocket|EventSource|importScripts|eval|Function|DOMParser|Worker|innerHTML|outerHTML|sendBeacon)\b|\bnew\s+Image\b/
    const text = (file: string): string => readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8')
    const sources = sourcesOf('src/import/gliffy')
    expect(sources.filter((file) => NEVER.test(text(file)))).toEqual([])
    expect(sources.flatMap((file) => importsOf(file).filter(({ from }) => /^node:|^https?:/.test(from)))).toEqual([])
    expect(sources.filter((file) => /\bimport\(/.test(text(file)))).toEqual(['src/import/gliffy/format.ts'])
  })
})
