import { readFileSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { holdPackSetsOf, PACKS_FOLDER } from '../server/packs'
import { createFromOps } from '../src/api'
import { EXTENSION_TOOLS } from '../src/api/extensions'
import { readArtwork } from '../src/art/parse'
import { registerBuiltInKinds } from '../src/extend/builtInKinds'
import { kinds } from '../src/extend/kinds'
import { EXAMPLES_PAGE } from '../src/extend/exampleTable'
import { PACK_FILE } from '../src/extend/packs/manifest'
import { checkedFirst, firings } from '../src/extend/packs/testing/potteryMembers'
import { everyWay, oneOf, ways } from '../src/extend/ways'
import type { WayRow } from '../src/extend/ways'
import { CONCEPT_GROUPS, KINDS } from '../src/model/defaults'
import { NAME } from '../src/name.mjs'
import { GLOBAL_OPTIONS } from './command'
import { EXIT } from './errors'
import type { Io } from './io'
import { skillDir } from './paths'
import { waysToExtendCommand } from './commands/waysToExtend'
import { listFiles } from './skillFiles'
import { COMMANDS, run } from './run'

/**
 * `extend.md`, the page of the skill that says how the app is extended, held to the code. Its table of what
 * can be added and its line for each kind are MADE from the one table of the ways (src/extend/ways.ts), and
 * its line of where the examples are listed from the name of that page: nobody types them, and
 * `WRITES_THE_PAGE` writes them anew. Its fences are files of the starter pack, its
 * commands are the command line's, and the check of the folder that its first step writes ends as the page says.
 */
const FILE = 'extend.md'
const PAGE = path.join(skillDir(), FILE)
const EXAMPLE_PACKS = path.resolve(__dirname, '../examples/packs')
const HELLO = path.join(EXAMPLE_PACKS, 'hello')
/** The example pack that brings an icon set. */
const WITH_ICON_SET = path.join(EXAMPLE_PACKS, 'chalk')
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

/** One line for every kind of the registry, in its order, whether the kind has a row of its own or stands on the pack's: what to read first, and where its steps are. */
const linesOfKinds = (): string =>
  kinds()
    .map((kind) => everyWay().find((row) => row.id === kind.id)!)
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

/** The words of the command of the first step of a pack, after the command's own name: it writes the starter into a new folder. */
const makesTheFolder = (): string[] => new RegExp(`\\*\\*Make the folder\\*\\*: \`${NAME.pattern.command} (pack new [^\`\\n]+)\` writes the starter into a new folder`).exec(sentences())?.[1].split(' ') ?? []

/** What the step for a view or a rule names: the file that holds one, and its name under "brings". */
const viewStep = (): string[] => /\*\*A view or a rule\*\* is one file, `([^`]+)`, with `([^`]+)` in `brings`\./.exec(sentences())?.slice(1) ?? []

/** Every command line that the page shows, as its words after the command's own name. */
const typed = (text: string): string[][] => [...text.matchAll(new RegExp(`\`${NAME.pattern.command} ([^\`\\n]+)\``, 'g'))].map(([, words]) => words.split(/\s+/))

/** The names that a sentence of the page lists after a word, each a span of code, up to the end of the sentence. */
const listed = (text: string, after: string): string[] => [...(new RegExp(`${after}((?:[\\s,]|and|\`[^\`\\n]+\`)+)`).exec(text)?.[1] ?? '').matchAll(/`([^`]+)`/g)].map(([, name]) => name)

describe('the page of the skill that says how the app is extended', () => {
  beforeAll(() => registerBuiltInKinds())

  it('holds the table of what can be added and a line for each kind as the one table of the ways gives them, and the line that names the page of the examples', async () => {
    const made = withMade(withMade(withMade(page(), 'ways', tableOfWays(ways())), 'examples', LINE_OF_EXAMPLES), 'kinds', linesOfKinds())
    expect(made, `${FILE} holds its made lines between one pair of marks "ways", one pair "examples" and one pair "kinds": put them back.`).toBeDefined()
    await expect(made, old).toMatchFileSnapshot(PAGE)
  })

  it('says of what a pack brings and is also made by itself, the icon set, that an agent makes one alone, with what the person says for it', () => {
    const alone = ways().flatMap((row) => row.madeAlone ?? [])
    expect(alone.map((part) => part.id)).toEqual(['icons'])
    for (const part of alone) expect(sentences(), part.id).toContain(`It also makes ${oneOf(part)} by itself ("${part.ask}")`)
  })

  it('has the heading that each row of the ways names, in the page that the row names', async () => {
    for (const row of everyWay()) expect(await readFile(path.join(skillDir(), row.page.file), 'utf8'), row.id).toContain(`\n## ${row.page.heading}\n`)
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

  it('says which command lists the shapes of an installed pack by id and that addShape places one by its id, which is so', async () => {
    const said = 'Once installed, `superglass catalogue --pack <folder>` lists its shapes by id: `addShape` with one as concept places it.'
    expect(sentences()).toContain(said)
    const dir = await mkdtemp(path.join(tmpdir(), 'skill-pack-placed-'))
    try {
      await mkdir(path.join(dir, PACKS_FOLDER, 'tannery', 'shapes'), { recursive: true })
      await writeFile(path.join(dir, PACKS_FOLDER, 'tannery', PACK_FILE), JSON.stringify({ format: 'superglass-pack', version: 1, name: 'The tannery', about: 'Made up for a row.', brings: { shapes: { contract: 1 } } }))
      await writeFile(path.join(dir, PACKS_FOLDER, 'tannery', 'shapes', 'hide.json'), JSON.stringify({ name: 'Hide', hint: 'What is tanned', group: 'Work and code', kind: 'hexagon' }))
      const out: string[] = []
      const io: Io = { out: (text) => out.push(text), err: (text) => out.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: dir, home: path.join(dir, 'home') }
      const [, command] = said.split('`')
      expect(await run([...command.replace('<folder>', 'tannery').split(' ').slice(1), '--dir', dir], io)).toBe(EXIT.ok)
      const line = out.join('\n').split('\n').find((one) => one.startsWith('- x-')) ?? ''
      expect(line).toBe('- x-tannery.hide: "Hide". "What is tanned" Drawn as an outline.')
      holdPackSetsOf(dir)
      const placed = Object.values(createFromOps('A drawing', [{ op: 'addShape', concept: line.slice('- '.length, line.indexOf(':')) }], { packsOf: dir }).doc.nodes)
      expect(placed.map(({ concept, kind, artSvg }) => ({ concept, kind, artSvg }))).toEqual([{ concept: 'x-tannery.hide', kind: 'hexagon', artSvg: undefined }])
    } finally {
      // The look of this row is of a folder that goes now: the next look of this process hands nothing of it.
      holdPackSetsOf(path.join(dir, 'nowhere'))
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('says that an element of a picture has a fill, a stroke or both, and that a closed one with no fill is black, as the app reads a picture', () => {
    expect(sentences()).toContain('each with `fill` (black if left out), `stroke` or both, as a hex colour or `none`')
    const read = readArtwork('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="8" y="8" width="20" height="20" stroke="#16335f"/><circle cx="44" cy="44" r="8" fill="#2f6fde"/></svg>')
    expect(read.artwork?.elements.map(({ fill, stroke }) => [fill, stroke])).toEqual([['#000000', '#16335f'], ['#2f6fde', null]])
  })

  it('says of the files that the first step wrote that they are changed, and of the page of the pack, which it did not write, that it is written', () => {
    expect(['**Change the small file**', '**Change or add a shape file**', '**Write the page of the pack**'].filter((step) => !sentences().includes(step))).toEqual([])
    expect(/\*\*Write (the small file|a file for each shape)\*\*/.test(sentences())).toBe(false)
  })

  it('says that the page of a pack is written only after the check took the pack, and that the pictures of an icon set are the maker\'s own', () => {
    expect(sentences()).toContain('**Write the page of the pack**, only after step 8 ends as said:')
    expect(sentences()).toContain('Draw every picture of an icon set yourself: copy no icon and no logo of a product.')
  })

  it('names iconSet and extensions among the folders that "brings" names, and has one step for an icon set: its files, and the command that says its rules', () => {
    expect(sentences()).toContain('`brings` names the folders that are read: `shapes`, `icons`, `iconSet`, `extensions`.')
    expect(sentences()).toContain(`**An icon set** is \`my-pack/iconSet/grammar.json\`, \`iconSet/<concept id>.svg\` or both, with \`iconSet\` in \`brings\`: \`${NAME.command} extension contract icons\` says the rules.`)
  })

  it('has one step for a view or a rule of a pack: its file and the key as it is written under "brings"; and says that the person answers both questions of the install', () => {
    expect(viewStep()).toEqual(['my-pack/extensions/<id>.superglass-ext.json', '"extensions": { "contract": 1 }'])
    expect(sentences()).toContain('Do not offer it too: the pack brings it.')
    expect(sentences()).toContain('The person answers both, never you.')
  })

  it('makes the folder of a pack by the command that writes the starter into a new one', () => {
    expect(makesTheFolder()).toEqual(['pack', 'new', 'my-pack'])
  })

  it('sends a reader whose command is not on the PATH to the first page of the skill, which says how to run it', async () => {
    expect(sentences()).toContain('If the command is not on the PATH: `SKILL.md`.')
    expect(await readFile(path.join(skillDir(), 'SKILL.md'), 'utf8')).toContain(`If \`${NAME.command}\` is not on the PATH, run it as`)
  })

  it('is short: 160 lines and 9,200 characters at the most', () => {
    expect(page().split('\n').length).toBeLessThanOrEqual(160)
    expect(page().length).toBeLessThanOrEqual(9200)
  })
})

describe('the folder that the first step of the page writes, and its check as the page says it ends', () => {
  let root: string
  /** The names under the new pack as the command left them. */
  let asWritten: string[]
  const [pack, workspace, home] = ['my-pack', 'workspace', 'home']

  /** A line of `pack`, in process: no server is asked and none is started. */
  async function packLine(...words: string[]): Promise<{ code: number; out: string }> {
    const out: string[] = []
    const io: Io = { out: (text) => out.push(text), err: (text) => out.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: path.join(root, home) }
    const code = await run([...words, '--dir', path.join(root, workspace)], io)
    return { code, out: out.join('\n') }
  }

  /** `pack check` of a folder. */
  const checkOf = (folder: string, ...options: string[]): Promise<{ code: number; out: string }> => packLine('pack', 'check', folder, ...options)

  /** Every name under a folder of these cases. */
  const lies = async (folder: string): Promise<string[]> => (await readdir(path.join(root, folder), { recursive: true })).sort()

  /** `pack check` of the new pack. */
  const check = (...options: string[]): Promise<{ code: number; out: string }> => checkOf(pack, ...options)

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'skill-extend-'))
    for (const folder of [workspace, home]) await mkdir(path.join(root, folder))
    expect((await packLine(...makesTheFolder())).code).toBe(EXIT.ok)
    asWritten = await lies(pack)
  })

  afterAll(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('holds every file that the page shows between its fences, to the byte', async () => {
    const shown = fences(page())
    expect(shown.length).toBeGreaterThan(2)
    for (const { file, body } of shown) expect(await readFile(path.join(root, pack, file), 'utf8'), file).toBe(body)
  })

  it('takes a pack of shapes alone whose one shape has no picture, written as the page says: the small file with its three musts, the shape with its four', async () => {
    const [brings] = /For shapes alone it is `([^`]+)`/.exec(sentences())?.slice(1) ?? []
    expect(brings).toBeDefined()
    const plain = path.join(root, 'plain-pack')
    await mkdir(path.join(plain, 'shapes'), { recursive: true })
    await writeFile(path.join(plain, 'superglass-pack.json'), `{ "format": "superglass-pack", "version": 1, "brings": ${brings} }`)
    await writeFile(path.join(plain, 'shapes', 'gate.json'), JSON.stringify({ name: 'Gate', hint: 'Lets work through when it is ready', group: 'Flow', kind: 'box' }))
    const { code, out } = await checkOf('plain-pack', '--json')
    const said = JSON.parse(out) as { taken: boolean; packs: { shapes: number; left: string[] }[] }
    expect([code, said.taken, said.packs.map((one) => [one.shapes, one.left])]).toEqual([EXIT.ok, true, [[1, []]]])
  })

  it('prints the samples of the starter on its card, as the page says of the samples', async () => {
    expect(sentences()).toContain('`samples` names up to six shapes by id: the pack\'s card shows them.')
    expect((await check()).out).toMatch(/^ *Samples: "Router", "Crate"\.$/m)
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

  it('takes the example pack that brings an icon set, laid out as the step says, and its card says what the set holds', async () => {
    const files = await readdir(path.join(WITH_ICON_SET, 'iconSet'))
    const pictures = files.filter((file) => file.endsWith('.svg'))
    expect(files.filter((file) => file !== 'grammar.json' && !pictures.includes(file))).toEqual([])
    expect([files.includes('grammar.json'), pictures.length > 0]).toEqual([true, true])
    const { code, out } = await checkOf(WITH_ICON_SET)
    expect(out).toMatch(new RegExp(`^ *Icon set: ${pictures.length} pictures of its own, \\d+ from its grammar\\.$`, 'm'))
    expect(['Left out:', 'Fault:'].filter((word) => out.includes(word))).toEqual([])
    expect(code).toBe(EXIT.ok)
  })

  it('takes a pack with a view and a rule laid out as the step says: the card names each, nothing is left out, and the check exits with 0', async () => {
    const [file, key] = viewStep()
    const folder = path.join(root, 'with-views')
    await mkdir(path.join(folder, 'shapes'), { recursive: true })
    await writeFile(path.join(folder, 'superglass-pack.json'), JSON.stringify({ format: 'superglass-pack', version: 1, brings: { shapes: { contract: 1 }, ...(JSON.parse(`{${key}}`) as object) } }))
    await writeFile(path.join(folder, 'shapes', 'gate.json'), JSON.stringify({ name: 'Gate', hint: 'Lets work through when it is ready', group: 'Flow', kind: 'box' }))
    for (const member of [firings(), checkedFirst()]) {
      const at = path.join(root, file.replace('my-pack', 'with-views').replace('<id>', String(member.id)))
      await mkdir(path.dirname(at), { recursive: true })
      await writeFile(at, JSON.stringify(member))
    }
    const { code, out } = await checkOf('with-views')
    expect(out.split('\n').filter((line) => /^ {2}(View|Rule) /.test(line))).toHaveLength(2)
    expect(['Left out:', 'Fault:'].filter((word) => out.includes(word))).toEqual([])
    expect(/until the last line is `([^`]+)`/.exec(sentences())?.[1]).toBe(out.split('\n').at(-1))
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
    expect(asWritten.length).toBeGreaterThan(3)
    expect(await lies(pack)).toEqual(asWritten)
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

  /** The page as a link names it from a folder of the repository, such as its root or `docs`. */
  const linkFrom = (folder: string): string => `(${path.relative(path.resolve(__dirname, '..', folder), PAGE).split(path.sep).join('/')})`

  it('the list of the pages of docs/ leads to the page, and its row of the page on extensions names every kind that can be added', async () => {
    registerBuiltInKinds()
    const rows = (await readFile(path.resolve(__dirname, '../docs/README.md'), 'utf8')).split('\n')
    expect(rows.filter((row) => row.includes(linkFrom('docs')))).toHaveLength(1)
    const [about] = rows.filter((row) => row.startsWith('| [extensions.md](extensions.md) |'))
    for (const kind of kinds()) expect(about?.toLowerCase(), kind.id).toContain(`${kind.name.toLowerCase()}s`)
  })

  it('the page for people who change the code leads to the page', async () => {
    expect(await readFile(path.resolve(__dirname, '../CONTRIBUTING.md'), 'utf8')).toContain(linkFrom('.'))
  })

  it('the first page of the repository leads to the entry in one line: the row of the Help menu by its title, the command as it is typed, and the page', async () => {
    const rows = (await readFile(path.resolve(__dirname, '../README.md'), 'utf8')).split('\n')
    const leading = rows.filter((row) => row.includes(linkFrom('.')))
    expect(leading).toHaveLength(1)
    const [line] = leading
    // The title of the row of the Help menu, made from the name of the product as the app makes it.
    expect(line).toContain(`"Extend ${NAME.display}"`)
    expect(line).toContain(`\`${NAME.command} ${waysToExtendCommand.name}\``)
    expect(line.startsWith('- **')).toBe(true)
    expect(line.length).toBeLessThanOrEqual(200)
    // It is a row of the list among its rows: the next line begins the next one.
    expect(rows[rows.indexOf(line) + 1].startsWith('- **')).toBe(true)
  })

  it('the package ships every example pack, the starter among them', async () => {
    const { files } = JSON.parse(readFileSync(path.resolve(__dirname, '../package.json'), 'utf8')) as { files: string[] }
    const packs = (await readdir(EXAMPLE_PACKS)).map((id) => `examples/packs/${id}`)
    expect(packs).toContain('examples/packs/hello')
    expect(packs.filter((folder) => !files.includes(folder))).toEqual([])
    expect(sentences()).toContain('`examples/packs/hello`, which comes with Superglass')
  })
})

describe('what the other pages of the skill say of extending', () => {
  /** The part of the reference under a heading, up to the next heading of its rank. */
  const under = (file: string, heading: string): string => readFileSync(path.join(skillDir(), file), 'utf8').split(`\n## ${heading}\n`)[1]?.split('\n## ')[0] ?? ''

  it('the reference has a row in its list of commands for pack, extension and example, each with every verb that the command has', () => {
    const rows = under('run-and-commands.md', 'The command line').split('\n')
    for (const name of ['pack', 'extension', 'example']) {
      const verbs = COMMANDS.find((known) => known.name === name)?.verbs?.names ?? []
      expect(verbs.length, name).toBeGreaterThan(2)
      expect(rows.filter((line) => line.startsWith(`| \`${name} <${verbs.join('\\|')}>`)), name).toHaveLength(1)
    }
  })

  it('the reference has a row in its list of tools for each tool of the extensions', () => {
    for (const tool of EXTENSION_TOOLS) expect(under('mcp-tools.md', 'The MCP tools'), tool).toContain(`\n| \`${tool}\` |`)
  })

  it('the page of the extensions says that an icon set can also come in a pack, as which files, and names the example pack that has one', async () => {
    const text = (await readFile(path.join(skillDir(), 'extensions.md'), 'utf8')).replace(/\s+/g, ' ')
    expect(text).toContain('**An icon set can also come in a pack**: the grammar as `iconSet/grammar.json`, each picture as `iconSet/<concept id>.svg`, by the same rules.')
    expect(text).toContain(`One to copy: \`examples/packs/${path.basename(WITH_ICON_SET)}\`.`)
  })

  it('the page of the extensions says that a view or a rule can also come in a pack, as which file, and that it is then not offered', async () => {
    const text = (await readFile(path.join(skillDir(), 'extensions.md'), 'utf8')).replace(/\s+/g, ' ')
    expect(text).toContain('**A view or a rule can also come in a pack**: the same file, in the pack\'s folder as `extensions/<id>.superglass-ext.json`. It is then not offered: the person installs the pack, and the command asks them for its views and rules. The steps: `extend.md`, "A pack".')
  })

  it('the first page of the skill names the page of the examples among its pages', async () => {
    expect(await readFile(path.join(skillDir(), 'SKILL.md'), 'utf8')).toContain(`\`${EXAMPLES_PAGE}\``)
  })
})
