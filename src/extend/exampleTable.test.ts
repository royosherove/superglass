import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { createFromOps } from '../api'
import { checkIconSet } from '../art/check'
import { NAME } from '../name.mjs'
import { sourcesOf } from '../testing/imports'
import { registerBuiltInKinds } from './builtInKinds'
import { EXAMPLES_PAGE, EXTRA_SHAPES_TYPED, examples, moreExamples, savedExample } from './exampleTable'
import type { ExampleLine, ExampleRow } from './exampleTable'
import { EXTENSION_SUFFIX } from './format'
import { isExtensionId } from './id'
import { kinds } from './kinds'
import { readPackAddresses } from './packs/source'
import { EXTRA_SHAPES, everyWay, PACK_WAY } from './ways'

/**
 * The examples of what can be added, listed from the folders, and the page of the skill that shows them. The
 * page is MADE from the list: nobody types it, and `WRITES_THE_PAGE` writes it anew.
 */
const ROOT = resolve(__dirname, '../..')
const BUILTIN = resolve(ROOT, 'builtin')
const PAGE = resolve(ROOT, 'skills', NAME.command, EXAMPLES_PAGE)
const WRITES_THE_PAGE = 'npx vitest run src/extend/exampleTable.test.ts -u'
const old = `skills/${NAME.command}/${EXAMPLES_PAGE} no longer says what the folders hold. Write it anew with "${WRITES_THE_PAGE}" and read the difference before you commit it.`

const read = (file: string): string => readFileSync(resolve(ROOT, file), 'utf8')

/** The folders of builtin/ that hold a folder of this name. */
const builtinWith = (inner: string): string[] => readdirSync(BUILTIN).filter((folder) => existsSync(resolve(BUILTIN, folder, inner)))

/** A text as one cell of a table. */
const cell = (text: string): string => text.replaceAll('|', '\\|')

/** How to get a thing, as the page says it: the sentence, then what is typed as code. */
const how = (line: ExampleLine): string => (line.typed === undefined ? line.get : `${line.get} \`${line.typed}\``)

/** The lines under the table: what becomes of a saved example, then what is not listed one by one. */
const underTheTable = (): readonly ExampleLine[] => [savedExample(), ...moreExamples()]

/** The page: a line for every example, then the lines under the table. */
function pageOf(rows: readonly ExampleRow[], more: readonly ExampleLine[]): string {
  const wayNamed = new Map(everyWay().map((way) => [way.id, way.name]))
  return [
    '# Examples of what can be added',
    '',
    `One row for each example that comes with ${NAME.display}. What each thing is and the steps to make one: \`extend.md\`.`,
    '',
    'With no terminal, you explain and offer: the person types the commands.',
    '',
    `A path starts at the folder of ${NAME.display}, on the machine where it runs. A copy installed from npm has no \`src/\`.`,
    '',
    '| Example | Of what | What it shows | Its files | How to get it |',
    '| --- | --- | --- | --- | --- |',
    ...rows.map((row) => `| ${[row.name, wayNamed.get(row.way) ?? row.way, row.shows, `\`${row.files}\``, [how(row), ...(row.keep === undefined ? [] : [row.keep])].join(' ')].map(cell).join(' | ')} |`),
    '',
    ...more.map((line) => `- ${how(line)}`),
    '',
  ].join('\n')
}

describe('the examples of what can be added', () => {
  beforeEach(() => registerBuiltInKinds())

  it('lists every icon set that a folder of builtin/ holds, by the name and the sentence of its small file', async () => {
    const sets = builtinWith('iconSet')
    expect(sets.length).toBeGreaterThan(0)
    const rows = (await examples()).filter((row) => row.files.startsWith('builtin/'))
    expect(rows.map((row) => row.files).sort()).toEqual(sets.map((id) => `builtin/${id}/iconSet`).sort())
    for (const row of rows) {
      const says = JSON.parse(read(`${row.files}/../superglass-pack.json`)) as { name: string; about: string }
      expect([row.name, row.shows, row.way], row.files).toEqual([says.name, says.about, 'icons'])
    }
  })

  it('gives for each icon set the operation that puts it on a diagram, and a diagram takes it', async () => {
    for (const row of (await examples()).filter((one) => one.files.startsWith('builtin/'))) {
      const op = JSON.parse(row.typed ?? '') as { op: 'setSettings'; shapeTheme: string }
      expect(op, row.files).toEqual({ op: 'setSettings', shapeTheme: row.files.split('/')[1] })
      expect(createFromOps('A drawing', [op]).doc.settings.shapeTheme, row.files).toBe(op.shapeTheme)
    }
  })

  it('lists every pack of examples/packs as a pack to copy, by the name and the sentence of its small file', async () => {
    const packs = readdirSync(resolve(ROOT, 'examples/packs'))
    expect(packs).toContain('hello')
    const rows = (await examples()).filter((row) => row.way === 'pack')
    expect(rows.map((row) => row.files)).toEqual(packs.sort().map((id) => `examples/packs/${id}`))
    for (const row of rows) {
      const says = JSON.parse(read(`${row.files}/superglass-pack.json`)) as { name: string; about: string }
      expect([row.name, row.shows, row.typed], row.files).toEqual([says.name, says.about, PACK_WAY.check])
    }
  })

  it('holds an example pack with an icon set, a grammar and pictures of its own, that passes the check of an added set', () => {
    const withSet = readdirSync(resolve(ROOT, 'examples/packs')).filter((id) => existsSync(resolve(ROOT, 'examples/packs', id, 'iconSet/grammar.json')))
    expect(withSet.length).toBeGreaterThan(0)
    for (const id of withSet) {
      const folder = `examples/packs/${id}/iconSet`
      const drawn = readdirSync(resolve(ROOT, folder)).filter((file) => file.endsWith('.svg'))
      expect(drawn.length, folder).toBeGreaterThan(0)
      const pictures = Object.fromEntries(drawn.map((file) => [file.slice(0, -'.svg'.length), read(`${folder}/${file}`)]))
      expect(checkIconSet({ grammar: JSON.parse(read(`${folder}/grammar.json`)) as unknown, pictures }), folder).toEqual([])
      expect((JSON.parse(read(`examples/packs/${id}/superglass-pack.json`)) as { brings: object }).brings, folder).toHaveProperty('iconSet')
    }
  })

  it('lists the example files of every kind, each under the name that the loader of its kind gives it', async () => {
    const rows = (await examples()).filter((row) => row.files.startsWith('src/'))
    expect(rows.length).toBeGreaterThan(kinds().length)
    for (const kind of kinds()) {
      const loaded = ((await kind.examples?.()) ?? []).map((example) => example.name).sort()
      expect(rows.filter((row) => row.way === kind.id).map((row) => row.name).sort(), kind.id).toEqual(loaded)
    }
    expect(rows.filter((row) => !kinds().some((kind) => kind.id === row.way))).toEqual([])
  })

  it('says of an example of a kind where the app offers it, in the words of the app', async () => {
    const said = new Set((await examples()).filter((row) => row.files.startsWith('src/')).map(how))
    expect([...said]).toEqual(['In the app: File, Extensions, "Try an example".'])
    expect(read('src/ui/extend/commands.ts')).toContain("id: 'extend.manage', title: 'Extensions', group: 'File'")
    expect(read('src/ui/extend/ExtensionsBody.tsx')).toContain('Try an example')
  })

  it('says of every example that is one file of a kind how it is saved as a file, and of no pack to copy and no set that ships', async () => {
    const rows = await examples()
    const files = rows.filter((row) => row.files.endsWith(EXTENSION_SUFFIX))
    expect(files.length).toBeGreaterThan(0)
    expect(rows.filter((row) => row.keep !== undefined)).toEqual(files)
    const saying = pageOf(rows, underTheTable()).split('\n').filter((line) => line.startsWith('| ') && line.includes('"Save as a file"'))
    expect(saying).toHaveLength(files.length)
    for (const row of files) expect(saying.filter((line) => line.includes(`\`${row.files}\``)), row.files).toHaveLength(1)
  })

  it('says once under the table what becomes of a saved example, in the words of the app and with the ending of its file', () => {
    const { get } = savedExample()
    expect(pageOf([], underTheTable()).split('\n').filter((line) => line.includes('"Save as a file"'))).toEqual([`- ${get}`])
    expect(get).toContain(`\`${EXTENSION_SUFFIX}\``)
    expect(get).toContain('File, Extensions, "Add from a file"')
    expect(read('src/ui/extendGuide/guideWords.ts')).toContain('File, Extensions, “Add from a file”')
    expect(read('src/ui/extend/ExtensionsBody.tsx')).toContain('Add from a file')
    expect(get).toContain('"Put back"')
    expect(read('src/ui/extend/ExtensionsBody.tsx')).toContain('Put back')
  })

  it('says the form of an id as the app takes one', () => {
    const [, most] = /`x-`, then lower-case letters, digits and hyphens, (\d+) characters at most in all\.$/.exec(savedExample().get) ?? []
    const ofLength = (length: number): string => `x-${'a'.repeat(length - 'x-'.length)}`
    expect([isExtensionId(ofLength(Number(most))), isExtensionId(ofLength(Number(most) + 1))]).toEqual([true, false])
    expect(['x-a1-b', 'x-A', 'x-a_b', 'a1-b'].map(isExtensionId)).toEqual([true, false, false, false])
  })

  it('gives every row a way of the table of the ways, a name, a sentence, and files that are there', async () => {
    const rows = await examples()
    for (const row of rows) {
      expect(everyWay().map((way) => way.id), row.name).toContain(row.way)
      for (const text of [row.name, row.shows, how(row)]) expect(text, row.files).toMatch(/^\S[^\n]*$/)
      expect(existsSync(resolve(ROOT, row.files)), row.files).toBe(true)
    }
    expect(new Set(rows.map((row) => row.files)).size).toBe(rows.length)
  })

  it('lists outside src/ only what the package ships, and the package ships no src/', async () => {
    const { files } = JSON.parse(read('package.json')) as { files: string[] }
    expect(files.filter((file) => file === 'src' || file.startsWith('src/'))).toEqual([])
    const outside = (await examples()).filter((row) => !row.files.startsWith('src/'))
    expect(outside.filter((row) => !files.some((file) => row.files === file || row.files.startsWith(`${file}/`)))).toEqual([])
  })

  it('counts the packs of shapes of builtin/ in one line', () => {
    const packs = builtinWith('shapes')
    expect(packs.length).toBeGreaterThan(0)
    expect(moreExamples().filter((line) => line.get.startsWith(`${packs.length} packs of shapes come with ${NAME.display}`))).toHaveLength(1)
  })

  it('names the extra packs in one line by the one address, which is read and never asked', async () => {
    const lines = moreExamples().filter((line) => line.get.includes(EXTRA_SHAPES))
    expect(lines.map((line) => line.typed)).toEqual([`${NAME.command} pack install ${EXTRA_SHAPES_TYPED}`])
    const taken = readPackAddresses([EXTRA_SHAPES_TYPED])
    if ('refused' in taken) throw new Error(taken.refused)
    expect(`https://${taken.host}/${taken.owner}/${taken.repo}`).toBe(EXTRA_SHAPES)
    expect((await examples()).filter((row) => row.files.includes('extra-shapes'))).toEqual([])
  })

  it('says of the line that installs the extra packs that the person types it', () => {
    const lines = moreExamples().filter((line) => line.typed?.startsWith(`${NAME.command} pack install`))
    expect(lines).toHaveLength(1)
    for (const line of lines) expect(line.get).toMatch(/ the person types:$/)
  })

  it('the code types the repository of the extra packs in one place: whatever shows it reads it from there', () => {
    const repo = EXTRA_SHAPES_TYPED.split('/')[1]
    expect(['src', 'cli', 'server', 'mcp'].flatMap(sourcesOf).filter((file) => read(file).includes(repo))).toEqual(['src/extend/ways.ts'])
  })

  it('the pages that name the repository of the extra packs name it as the one address does', () => {
    const repo = EXTRA_SHAPES_TYPED.split('/')[1]
    const named = (file: string): string[] => [...read(file).matchAll(new RegExp(`[\\w.-]+/${repo}`, 'g'))].map(([found]) => found)
    for (const file of ['README.md', 'docs/README.md', 'docs/cli.md']) expect(named(file).filter((found) => found !== EXTRA_SHAPES_TYPED && found !== `github.com/${repo}`), file).toEqual([])
    expect(read('README.md')).toContain(`](${EXTRA_SHAPES})`)
    expect(read('README.md')).toContain(`\`${NAME.command} pack install ${EXTRA_SHAPES_TYPED}/`)
  })

  it('the page of the skill holds the table that the folders make', async () => {
    await expect(pageOf(await examples(), underTheTable()), old).toMatchFileSnapshot(PAGE)
  })
})
