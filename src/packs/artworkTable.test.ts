import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { sourcesOf } from '../testing/imports'
import { artworkAndPacksAsOneTable, isArtworkFile, isReadAsTable } from './artworkTable'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const HERE = 'src/packs'

/**
 * What the bundler's own glob gives for each pattern of the named modules: the module, the pattern as the module
 * writes it, and the same files asked from this folder. This file is no named module, so each glob here is the
 * bundler's: one module a file, in the bundler's order.
 */
const BY_THE_BUNDLER: Record<string, Record<string, Record<string, string>>> = {
  'src/art/registry.ts': { '../../builtin/*/iconSet/*.svg': import.meta.glob('../../builtin/*/iconSet/*.svg', { query: '?raw', import: 'default', eager: true }) },
  'src/art/official/loader.ts': { '../../../builtin/aws/official/first/*.svg': import.meta.glob('../../builtin/aws/official/first/*.svg', { query: '?raw', import: 'default', eager: true }) },
  'src/art/official/rest.ts': { '../../../builtin/aws/official/rest/*.svg': import.meta.glob('../../builtin/aws/official/rest/*.svg', { query: '?raw', import: 'default', eager: true }) },
  'src/art/official/resources.ts': { '../../../builtin/aws/official/resources/*.svg': import.meta.glob('../../builtin/aws/official/resources/*.svg', { query: '?raw', import: 'default', eager: true }) },
  'src/packs/shipped.ts': {
    '../../builtin/*/superglass-pack.json': import.meta.glob('../../builtin/*/superglass-pack.json', { query: '?raw', import: 'default', eager: true }),
    '../../builtin/*/shapes/*.json': import.meta.glob('../../builtin/*/shapes/*.json', { query: '?raw', import: 'default', eager: true }),
    '../../builtin/*/service-rows.json': import.meta.glob('../../builtin/*/service-rows.json', { query: '?raw', import: 'default', eager: true }),
    '../../builtin/*/resource-types.json': import.meta.glob('../../builtin/*/resource-types.json', { query: '?raw', import: 'default', eager: true }),
    '../../builtin/*/own-words.json': import.meta.glob('../../builtin/*/own-words.json', { query: '?raw', import: 'default', eager: true }),
    '../../builtin/*/shapes/*.svg': import.meta.glob('../../builtin/*/shapes/*.svg', { query: '?raw', import: 'default', eager: true }),
  },
}

/** Two folders of which one's name begins the other's, with a hyphen after it (whole paths and folders sort them differently), and a file whose name begins with a dot. */
const ORDER_BY_THE_BUNDLER: Record<string, string> = import.meta.glob('./testing/tableOrder/*/*.txt', { query: '?raw', import: 'default', eager: true })

/** The eager globs of raw texts that stand in files of src that are no named module, each with why it stays a glob. */
const STAY_GLOBS: Record<string, string> = {
  'src/art/testing/setFiles.ts': 'read by tests alone',
  'src/extend/view/testing.ts': 'read by tests alone',
  'src/export/testing/accountSign.ts': 'read by tests alone',
}

/** An eager glob of raw texts however its options are written, with its pattern. */
const EAGER_TEXTS = /import\.meta\.glob\(\s*'([^']+)'(?=[^)]*\?raw)(?=[^)]*eager: true)[^)]*\)/g
const patternsIn = (code: string): string[] => [...code.matchAll(EAGER_TEXTS)].map(([, pattern]) => pattern)

const stops = (message: string): never => {
  throw new Error(message)
}

/** The plugin's two steps as a row calls them: what the runner says of itself, and the text of a module. */
interface Steps {
  configureVitest: (context: { vitest: { config: { watch: boolean } } }) => void
  transform: (this: { error: typeof stops }, code: string, id: string) => { code: string } | null
}

/** The text of a module as the plugin hands it on, or null where the plugin leaves the module alone. */
function answered(file: string, code: string, { watch = false } = {}): string | null {
  const steps = artworkAndPacksAsOneTable() as unknown as Steps
  steps.configureVitest({ vitest: { config: { watch } } })
  return steps.transform.call({ error: stops }, code, resolve(ROOT, file))?.code ?? null
}

/** The tables that stand in an answered text, in their order. Read by hand: a text of megabytes is no work for a pattern. */
function tablesIn(code: string): Record<string, string>[] {
  const OPENS = 'JSON.parse('
  const tables: Record<string, string>[] = []
  for (let at = code.indexOf(OPENS); at !== -1; at = code.indexOf(OPENS, at + 1)) {
    let end = at + OPENS.length + 1
    while (code[end] !== '"') end += code[end] === '\\' ? 2 : 1
    tables.push(JSON.parse(JSON.parse(code.slice(at + OPENS.length, end + 1))))
  }
  return tables
}

/** A table as its rows in their order: the file by its path from the repository's root, and its text. */
const rowsOf = (table: Record<string, string>, folder: string): [string, string][] => Object.entries(table).map(([key, text]) => [relative(ROOT, resolve(ROOT, folder, key)), text])

const aGlobOf = (pattern: string): string => `const texts = import.meta.glob('${pattern}', { query: '?raw', import: 'default', eager: true })`

describe('the artwork and the files of the packs as one table for a test run', () => {
  const made: string[] = []
  afterAll(() => {
    for (const folder of made) rmSync(folder, { recursive: true, force: true })
  })

  it.each(Object.keys(BY_THE_BUNDLER))('answers each glob of %s with what the glob itself gives: key for key, in the same order, text for text', (file) => {
    const code = readFileSync(join(ROOT, file), 'utf8')
    const asked = BY_THE_BUNDLER[file]
    expect(patternsIn(code)).toEqual(Object.keys(asked))

    const out = answered(file, code) ?? ''
    expect(patternsIn(out)).toEqual([])
    const tables = tablesIn(out)
    // Reading nothing is no pass: each glob names files.
    expect(tables.map((table) => Object.keys(table).length).every((count) => count > 0)).toBe(true)
    // A key is written as the module writes its pattern: what stands before the first star stands before the name.
    Object.keys(asked).forEach((pattern, at) => expect(Object.keys(tables[at]).filter((key) => !key.startsWith(pattern.slice(0, pattern.indexOf('*'))))).toEqual([]))
    expect(tables.map((table) => rowsOf(table, dirname(file)))).toEqual(Object.values(asked).map((table) => rowsOf(table, HERE)))
  })

  it('takes the files that the bundler takes, in its order: sorted as whole paths, so a folder with a hyphen after the name of another comes first, and no name that begins with a dot', () => {
    const [table] = tablesIn(answered('src/art/registry.ts', aGlobOf('../packs/testing/tableOrder/*/*.txt')) ?? '')
    const rows = rowsOf(table, 'src/art')
    expect(rows.map(([file]) => file)).toEqual([`${HERE}/testing/tableOrder/set-more/orderSooner.txt`, `${HERE}/testing/tableOrder/set/orderLater.txt`])
    expect(rows).toEqual(rowsOf(ORDER_BY_THE_BUNDLER, HERE))
  })

  it('reads the files when the module is asked for: a picture that changed on the disk is in the next table', () => {
    const root = mkdtempSync(join(tmpdir(), 'artwork-table-'))
    made.push(root)
    mkdirSync(join(root, 'src/art/pictures'), { recursive: true })
    const module = relative(ROOT, join(root, 'src/art/registry.ts'))
    const picture = join(root, 'src/art/pictures/one.svg')
    writeFileSync(picture, '<svg id="first"/>')
    expect(tablesIn(answered(module, aGlobOf('./pictures/*.svg')) ?? '')).toEqual([{ './pictures/one.svg': '<svg id="first"/>' }])
    writeFileSync(picture, '<svg id="second"/>')
    expect(tablesIn(answered(module, aGlobOf('./pictures/*.svg')) ?? '')).toEqual([{ './pictures/one.svg': '<svg id="second"/>' }])
  })

  it('stops the run at a named module in which no such glob stands, and at a pattern that it does not read as the bundler does', () => {
    expect(() => answered('src/art/registry.ts', 'export {}')).toThrow(/no eager glob of raw texts was found/)
    expect(() => answered('src/art/registry.ts', aGlobOf('../../builtin/**/*.svg'))).toThrow(/is not one that artworkAndPacksAsOneTable reads/)
  })

  it.each(['vite.config.ts', 'server/vitest.config.ts'])('stands among the plugins of %s: every suite of tests reads the table', (file) => {
    expect(readFileSync(join(ROOT, file), 'utf8')).toMatch(/^ *plugins: \[.*\bartworkAndPacksAsOneTable\(\)/m)
  })

  it('leaves every module alone that is not named', () => {
    expect(answered('src/art/testing/setFiles.ts', readFileSync(join(ROOT, 'src/art/testing/setFiles.ts'), 'utf8'))).toBeNull()
  })

  it('the module of the packs is no artwork: the worker\'s build, which leaves the artwork out, keeps the packs', () => {
    expect(isReadAsTable('/src/packs/shipped.ts')).toBe(true)
    expect(isArtworkFile('/src/packs/shipped.ts')).toBe(false)
  })

  it('leaves a named module alone where it is asked for in another form, as its text: only the module itself holds a glob that runs', () => {
    const text = `export default ${JSON.stringify(readFileSync(join(ROOT, 'src/art/registry.ts'), 'utf8'))}`
    expect(answered('src/art/registry.ts?raw', text)).toBeNull()
  })

  it('leaves the globs to the bundler while the runner watches the files: a picture that changes is then a module that changed', () => {
    expect(answered('src/art/registry.ts', aGlobOf('../../builtin/*/iconSet/*.svg'), { watch: true })).toBeNull()
  })

  it('every eager glob of raw texts in a file of src stands in a named module, or is said here with why it stays a glob', () => {
    const globbing = sourcesOf('src').filter((file) => patternsIn(readFileSync(join(ROOT, file), 'utf8')).length > 0)
    expect(globbing.filter((file) => isReadAsTable(`/${file}`))).toEqual(Object.keys(BY_THE_BUNDLER).sort())
    expect(globbing.filter((file) => !isReadAsTable(`/${file}`))).toEqual(Object.keys(STAY_GLOBS).sort())
  })
})
