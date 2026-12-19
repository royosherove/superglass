import { readFileSync } from 'node:fs'
import { cp, mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createFromOps } from '../src/api'
import { registerBuiltInKinds } from '../src/extend/builtInKinds'
import { EXAMPLES_PAGE } from '../src/extend/exampleTable'
import { PACK_WAY, ways } from '../src/extend/ways'
import type { WayRow } from '../src/extend/ways'
import { CONCEPT_GROUPS, KINDS } from '../src/model/defaults'
import { NAME } from '../src/name.mjs'
import { GLOBAL_OPTIONS } from './command'
import { EXIT } from './errors'
import type { Io } from './io'
import { skillDir } from './paths'
import { listFiles } from './skillFiles'
import { COMMANDS, run } from './run'

/**
 * `extend.md`, the page of the skill that says how the app is extended, held to the code. Its table of what
 * can be added and its line for each kind are MADE from the one table of the ways (src/extend/ways.ts), and
 * its line of where the examples are listed from the name of that page: nobody types them, and
 * `WRITES_THE_PAGE` writes them anew. Its fences are files of the starter pack, its
 * commands are the command line's, and the check of the starter ends as the page says.
 */
const FILE = 'extend.md'
const PAGE = path.join(skillDir(), FILE)
const HELLO = path.resolve(__dirname, '../examples/packs/hello')
const WRITES_THE_PAGE = 'npx vitest run --config server/vitest.config.ts cli/skillExtend.test.ts -u'
const old = `skills/${NAME.command}/${FILE} no longer says what src/extend/ways.ts says. Write its made lines anew with "${WRITES_THE_PAGE}" and read the difference before you commit it.`

const page = (): string => readFileSync(PAGE, 'utf8')

/** The page with each sentence on one line: a sentence is held whatever line it breaks at. */
const sentences = (): string => page().replace(/\s+/g, ' ')

/** Who makes a thing, as the page says it of a person: the table of the ways holds a word of code. */
const WHO_MAKES: Record<WayRow['whoMakes'], string> = {
  chat: 'The chat\'s agent, or the person\'s own',
  ownAgentOrHand: 'The person\'s own agent with a terminal, or the person by hand',
}

/** A text as one cell of a table. */
const cell = (text: string): string => text.replaceAll('|', '\\|')

/** Where the steps of a row stand, as the page names a file of the skill and a heading in it. */
const steps = (row: WayRow): string => `\`${row.page.file}\`, "${row.page.heading}"`

/** The table of what can be added: a line for every row of the ways. */
const tableOfWays = (rows: readonly WayRow[]): string =>
  [
    '| What | What it is | The person says | Who makes it | The check | The steps |',
    '| --- | --- | --- | --- | --- | --- |',
    ...rows.map((row) => `| ${[row.name, row.about, `"${row.ask}"`, WHO_MAKES[row.whoMakes], `\`${row.check}\``, steps(row)].map(cell).join(' | ')} |`),
  ].join('\n')

/** One line for every kind of the registry: what to read first, and where its steps are. */
const linesOfKinds = (rows: readonly WayRow[]): string =>
  rows
    .filter((row) => row.id !== PACK_WAY.id)
    .map((row) => `- **${row.name}**: read \`${NAME.command} extension contract ${row.id}\` first, then follow \`${row.page.file}\`.`)
    .join('\n')

/** Where the examples are listed: the page that src/extend/exampleTable.test.ts makes from the folders. */
const LINE_OF_EXAMPLES = `Examples of each: \`${EXAMPLES_PAGE}\`.`

/** A page with `made` between its two marks of a name; nothing for a page that does not have each mark once, in their order. */
function withMade(text: string | undefined, name: string, made: string): string | undefined {
  const [start, end] = [`<!-- ${name}:start -->`, `<!-- ${name}:end -->`]
  const [before, rest, ...more] = text?.split(start) ?? []
  const [, after, ...again] = rest?.split(end) ?? []
  return after === undefined || more.length + again.length > 0 ? undefined : `${before}${start}\n${made}\n${end}${after}`
}

/** Every fence of the page with the file that the words before it name: the last span of code of the line that ends in a colon. */
const fences = (text: string): { file: string; body: string }[] =>
  [...text.matchAll(/`([^`\n]+)`:\n\n```[a-z]*\n([\s\S]*?)```\n/g)].map(([, file, body]) => ({ file, body }))

/** Every command line that the page shows, as its words after the command's own name. */
const typed = (text: string): string[][] => [...text.matchAll(new RegExp(`\`${NAME.pattern.command} ([^\`\\n]+)\``, 'g'))].map(([, words]) => words.split(/\s+/))

/** The names that a sentence of the page lists after a word, each a span of code, up to the end of the sentence. */
const listed = (text: string, after: string): string[] => [...(new RegExp(`${after}((?:[\\s,]|and|\`[^\`\\n]+\`)+)`).exec(text)?.[1] ?? '').matchAll(/`([^`]+)`/g)].map(([, name]) => name)

describe('the page of the skill that says how the app is extended', () => {
  beforeAll(() => registerBuiltInKinds())

  it('holds the table of what can be added and a line for each kind as the one table of the ways gives them, and the line that names the page of the examples', async () => {
    const made = withMade(withMade(withMade(page(), 'ways', tableOfWays(ways())), 'examples', LINE_OF_EXAMPLES), 'kinds', linesOfKinds(ways()))
    expect(made, `${FILE} holds its made lines between one pair of marks "ways", one pair "examples" and one pair "kinds": put them back.`).toBeDefined()
    await expect(made, old).toMatchFileSnapshot(PAGE)
  })

  it('has the heading that each row of the ways names, in the page that the row names', async () => {
    for (const row of ways()) expect(await readFile(path.join(skillDir(), row.page.file), 'utf8'), row.id).toContain(`\n## ${row.page.heading}\n`)
  })

  it('shows files of the starter pack between its fences, each to the byte, and names every other file of the starter', async () => {
    const shown = fences(page())
    expect(shown.length).toBeGreaterThan(2)
    expect(page().match(/^```/gm)).toHaveLength(shown.length * 2)
    for (const { file, body } of shown) expect(body, file).toBe(await readFile(path.join(HELLO, file), 'utf8'))
    const files = (await readdir(HELLO, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).map((entry) => path.relative(HELLO, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    expect(files.length).toBeGreaterThan(shown.length)
    expect(files.filter((file) => !page().includes(`\`${file}\``))).toEqual([])
  })

  it('shows only commands, verbs and options that the command line has', () => {
    const shown = typed(page())
    expect(shown.length).toBeGreaterThan(6)
    for (const [name, ...words] of shown) {
      const line = [name, ...words].join(' ')
      const command = COMMANDS.find((known) => known.name === name)
      expect(command, line).toBeDefined()
      if (command?.verbs) expect(command.verbs.names, line).toContain(words[command.verbs.at])
      const options = words.filter((word) => word.startsWith('--')).map((word) => word.slice(2))
      expect(options.filter((option) => !(option in { ...command?.options, ...GLOBAL_OPTIONS })), line).toEqual([])
    }
  })

  it('shows no option that installs or adds without the person: no --yes and no --accept', () => {
    expect(page()).not.toMatch(/--yes|--accept/)
  })

  it('names the families of the Library as the app has them, and only outlines that the app draws', () => {
    expect(listed(page(), '`group` is one of')).toEqual([...CONCEPT_GROUPS])
    const outlines = listed(page(), '`kind` is the outline, such as')
    expect(outlines.length).toBeGreaterThan(3)
    expect(outlines.filter((outline) => !(outline in KINDS))).toEqual([])
  })

  it('says that no operation places a shape of a pack, which is so', () => {
    expect(sentences()).toContain('No operation places a shape of a pack today')
    expect(() => createFromOps('A drawing', [{ op: 'addShape', concept: 'x-my-pack.router' }])).toThrow('no operation takes such an id')
  })

  it('is short: 160 lines and 9,200 characters at the most', () => {
    expect(page().split('\n').length).toBeLessThanOrEqual(160)
    expect(page().length).toBeLessThanOrEqual(9200)
  })
})

describe('the check of the starter pack, as the page of the skill says it ends', () => {
  let root: string
  const [pack, workspace, home] = ['my-pack', 'workspace', 'home']

  /** `pack check` of the copy, in process: no server is asked and none is started. */
  async function check(...options: string[]): Promise<{ code: number; out: string }> {
    const out: string[] = []
    const io: Io = { out: (text) => out.push(text), err: (text) => out.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: path.join(root, home) }
    const code = await run(['pack', 'check', pack, '--dir', path.join(root, workspace), ...options], io)
    return { code, out: out.join('\n') }
  }

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'skill-extend-'))
    await cp(HELLO, path.join(root, pack), { recursive: true })
    for (const folder of [workspace, home]) await mkdir(path.join(root, folder))
  })

  afterAll(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('ends with the line that the page names, with nothing left out and no fault, and exits with 0', async () => {
    const { code, out } = await check()
    expect(/until the last line is `([^`]+)`/.exec(sentences())?.[1]).toBe(out.split('\n').at(-1))
    for (const word of ['Left out:', 'Fault:']) {
      expect(page()).toContain(`\`${word}\``)
      expect(out).not.toContain(word)
    }
    expect(sentences()).toContain('The exit code is then 0.')
    expect(code).toBe(EXIT.ok)
  })

  it('says with --json that the pack is taken and that nothing of it was left, as the page says', async () => {
    expect(sentences()).toContain('With `--json`: `taken` is `true` and every `left` is empty.')
    const said = JSON.parse((await check('--json')).out) as { taken: boolean; packs: { left: string[] }[] }
    expect([said.taken, said.packs.flatMap((one) => one.left)]).toEqual([true, []])
  })

  it('prints with --page the page that the starter holds as its README.md', async () => {
    expect(`${(await check('--page')).out}\n`).toBe(await readFile(path.join(HELLO, 'README.md'), 'utf8'))
  })

  it('writes nothing: not into the pack, not into the workspace, not into the home', async () => {
    const lies = async (folder: string): Promise<string[]> => (await readdir(path.join(root, folder), { recursive: true })).sort()
    expect(await lies(pack)).toEqual((await readdir(HELLO, { recursive: true })).sort())
    expect([await lies(workspace), await lies(home)]).toEqual([[], []])
  })
})

describe('how the page and the starter pack reach an agent', () => {
  it('the first page of the skill names the page: in the description that loads the skill, and among its pages', async () => {
    const [, head, body] = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(await readFile(path.join(skillDir(), 'SKILL.md'), 'utf8')) ?? []
    const description = /^description: (.*)$/m.exec(head)?.[1] ?? ''
    expect(description).toContain(FILE)
    // The head is YAML: a colon and a blank inside the sentence would end its value there.
    expect(description).not.toContain(': ')
    expect(body).toContain(`\`${FILE}\``)
  })

  it('the page and the page of the examples that it names are files of the skill, so whatever hands the skill out hands them out', async () => {
    const files = await listFiles(skillDir())
    for (const file of [FILE, EXAMPLES_PAGE]) expect(files).toContain(file)
  })

  it('the package ships the starter pack', () => {
    const { files } = JSON.parse(readFileSync(path.resolve(__dirname, '../package.json'), 'utf8')) as { files: string[] }
    expect(files).toContain(path.relative(path.resolve(__dirname, '..'), HELLO).split(path.sep).join('/'))
    expect(sentences()).toContain('`examples/packs/hello`, which comes with Superglass')
  })
})
