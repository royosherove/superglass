import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../../server'
import type { RunningServer } from '../../server'
import { follow } from '../../server/testing/follow'
import { slugify, Workspace } from '../../server/workspace'
import { variableWritten } from '../../src/api/variables.mjs'
import { parseDocument } from '../../src/model/validate'
import { TECH } from '../../src/name.mjs'
import { exampleCalled, exampleDocument, exampleHolds, examples } from '../../src/samples/list'
import { importsOf } from '../../src/testing/imports'
import { EXIT } from '../errors'
import { commandName } from '../host/installed'
import type { Io } from '../io'
import { commandHelp, COMMANDS, LONGEST_ARGUMENT, run } from '../run'

/** `superglass example`: the examples that come with the app, listed, shown and copied at a terminal. */

let root: string
/** The workspace that the rows of list, show and the refusals name: it holds a file of a person's own. Beside it lies a folder of theirs. */
let dir: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-example-'))
  dir = path.join(root, 'diagrams')
  await mkdir(dir)
  await writeFile(path.join(dir, `${LAYERED}${TECH.drawing.written}`), 'a note of a person’s own, under the id of an example')
  await mkdir(path.join(root, 'beside'))
  await writeFile(path.join(root, 'beside', 'own.txt'), 'a file of a person’s own')
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

interface Ran {
  code: number
  out: string
  err: string
  json: () => any
}

/** One command line, in a folder and a home of the rows' own, where no app of this computer is asked. */
async function line(args: string[], cwd = root): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: { [variableWritten('PORT')]: '1' }, cwd, home: cwd }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n'), json: () => JSON.parse(out.join('\n')) }
}

const example = (...args: string[]): Promise<Ran> => line(['example', '--dir', dir, ...args])

/** The line that lists the examples, as a refusal names it: the command as it is typed on this computer. */
const listsThem = (): string => `"${commandName()} example list" names every example.`

/** Every file and folder under a folder, by its name, a file with its bytes. */
async function lying(folder: string): Promise<Record<string, string>> {
  const found: Record<string, string> = {}
  for (const entry of await readdir(folder, { withFileTypes: true, recursive: true })) {
    const name = path.relative(folder, path.join(entry.parentPath, entry.name))
    found[name] = entry.isFile() ? (await readFile(path.join(folder, name))).toString('base64') : 'a folder'
  }
  return found
}

const LAYERED = 'layered-system'

/** Texts that are no id of the list, each with what it is. */
const NO_EXAMPLE: ReadonlyArray<readonly [string, string]> = [
  ['an empty text', ''],
  ['one dot', '.'],
  ['two dots', '..'],
  ['two names with a slash', 'a/b'],
  ['a path that climbs', '../beside'],
  ['a path from the root', '/etc/hostname'],
  ['an id with a slash after it', `${LAYERED}/`],
  ['an id with a dot and a slash before it', `./${LAYERED}`],
  ['an id in other capitals', 'Layered-System'],
  ['the name of an example', 'Layered system'],
  ['the id of a diagram for tests', 'tiny'],
  ['the id of another diagram for tests', 'kitchen'],
  ['a text as long as an argument may be', 'x'.repeat(LONGEST_ARGUMENT)],
]

/** The verbs that take the name of an example. */
const TAKE_A_NAME = ['show', 'copy']

describe('superglass example list and show', () => {
  it('lists every example by its id, with its name, its kind and its sentence, in the order of the app', async () => {
    const { code, out } = await example('list')
    expect(code).toBe(EXIT.ok)
    expect(out.split('\n')).toEqual(examples().flatMap(({ id, name, category, description }) => [`${id}: ${name} (${category})`, `  ${description}`]))
    expect(out).toContain(`${LAYERED}: Layered system (Architecture)\n  `)
  })

  it('lists the same as rows of data', async () => {
    const { rows } = (await example('list', '--json')).json()
    expect(rows).toEqual(examples())
    expect(Object.keys(rows[0])).toEqual(['id', 'name', 'category', 'description'])
  })

  it('shows one example: its name, its kind, its sentence, what it holds and the line that copies it', async () => {
    const { code, out } = await example('show', LAYERED)
    const { description } = exampleCalled(LAYERED) ?? { description: '' }
    const { layers, shapes, connectors } = exampleHolds(examples().find(({ id }) => id === LAYERED) ?? examples()[0])
    expect(code).toBe(EXIT.ok)
    expect(out.split('\n')).toEqual([`${LAYERED}: Layered system (Architecture)`, `  ${description}`, `  It holds ${layers} layers, ${shapes} shapes, ${connectors} connectors.`, `  To start from it: ${commandName()} example copy ${LAYERED} --dir "${dir}"`])
  })

  it.each(examples())('says what $id holds: its phases and the diagrams inside only where it has some', async (listed) => {
    const holds = exampleHolds(listed)
    const said = (await example('show', listed.id)).out.split('\n')[2]
    expect(said.startsWith(holds.phases > 0 ? `  It holds ${holds.phases} phase` : `  It holds ${holds.layers} layer`)).toBe(true)
    expect(said.endsWith(holds.diagrams > 0 ? `, ${holds.diagrams} diagram${holds.diagrams === 1 ? '' : 's'} inside.` : `, ${holds.connectors} connector${holds.connectors === 1 ? '' : 's'}.`)).toBe(true)
    expect((await example('show', listed.id, '--json')).json()).toEqual({ ...listed, ...holds })
  })

  it('has examples with phases and with diagrams inside to say so of', () => {
    expect(examples().some((listed) => exampleHolds(listed).phases > 0)).toBe(true)
    expect(examples().some((listed) => exampleHolds(listed).diagrams > 0)).toBe(true)
  })

  it('takes at show every id that list prints, as the word to type', async () => {
    const ids = (await example('list')).out.split('\n').filter((printed) => !printed.startsWith(' ')).map((printed) => printed.slice(0, printed.indexOf(': ')))
    expect(ids).toEqual(examples().map(({ id }) => id))
    for (const id of ids) expect([id, (await example('show', id)).code]).toEqual([id, EXIT.ok])
  })

  it.each(['list', `show ${LAYERED}`])('"%s" reads no folder and asks no server: it says the same where the folder is not there, but for the folder in the line that copies, and no folder is made', async (typed) => {
    const there = await example(...typed.split(' '))
    const empty = await mkdtemp(path.join(root, 'empty-'))
    const notThere = path.join(empty, 'not-there')
    const nowhere = await line(['example', ...typed.split(' '), '--dir', notThere], empty)
    const unsaid = await line(['example', ...typed.split(' ')], empty)
    expect([nowhere.code, nowhere.out, nowhere.err]).toEqual([EXIT.ok, there.out.replace(dir, notThere), ''])
    expect([unsaid.code, unsaid.out, unsaid.err]).toEqual([EXIT.ok, there.out.replace(` --dir "${dir}"`, ''), ''])
    expect(await lying(empty)).toEqual({})
  })

  describe.each(TAKE_A_NAME)('%s, asked for an example that is none', (verb) => {
    it.each(NO_EXAMPLE)('%s is no such example: exit 3, and no file or folder is touched', async (_what, text) => {
      const before = await lying(root)
      const refused = await example(verb, '--', text)
      expect([refused.code, refused.out]).toEqual([EXIT.notFound, ''])
      expect(refused.err).toMatch(/^superglass: There is no example called "[^\n]{0,80}"\. [^\n]{0,160}$/)
      expect(refused.err.endsWith(` ${listsThem()}`)).toBe(true)
      expect(await lying(root)).toEqual(before)
    })

    it('makes no folder where the workspace is not there, named or not', async () => {
      const empty = await mkdtemp(path.join(root, 'empty-'))
      expect((await line(['example', verb, '..', '--dir', path.join(empty, 'not-there')], empty)).code).toBe(EXIT.notFound)
      const unsaid = await line(['example', verb, 'tiny'], empty)
      expect([unsaid.code, unsaid.err.split('\n').length]).toEqual([EXIT.notFound, 1])
      expect(await lying(empty)).toEqual({})
    })

    it('names an id that is near, and says the refusal as data where data is asked for', async () => {
      expect((await example(verb, 'layered-sytem')).err).toBe(`superglass: There is no example called "layered-sytem". Did you mean "${LAYERED}"? ${listsThem()}`)
      expect((await example(verb, 'Layered-System')).err).toContain(`Did you mean "${LAYERED}"?`)
      const asData = await example(verb, 'tiny', '--json')
      expect([asData.code, JSON.parse(asData.err)]).toEqual([EXIT.notFound, { error: `There is no example called "tiny". ${listsThem()}`, exit: EXIT.notFound }])
    })

    it('asks for a name where none is typed', async () => {
      const bare = await example(verb)
      expect([bare.code, bare.err.split('\n')[0]]).toEqual([EXIT.usage, `superglass: Say which example: ${commandName()} example ${verb} <name>. ${listsThem()}`])
    })
  })

  it('refuses a word after list, and a verb that is none', async () => {
    const after = await example('list', LAYERED)
    expect([after.code, after.err.split('\n')[0]]).toEqual([EXIT.usage, 'superglass: "example list" takes no name: it lists every example.'])
    const other = await example('open', LAYERED)
    expect([other.code, other.err.split('\n')[0]]).toEqual([EXIT.usage, `superglass: "example open" is not something this command does: use "example list", "example show" or "example copy".`])
  })

  it('names in its help an example of the list', () => {
    const help = commandHelp(COMMANDS.find((command) => command.name === 'example') ?? COMMANDS[0])
    const named = [...help.matchAll(/example (?:show|copy) ([a-z0-9-]+)/g)].map(([, id]) => id)
    expect(named).toContain(LAYERED)
    expect(named.filter((id) => !exampleCalled(id))).toEqual([])
  })
})

describe('superglass example copy', () => {
  /** A workspace folder of a row's own, not made yet. */
  const fresh = async (): Promise<string> => path.join(await mkdtemp(path.join(root, 'copy-')), 'diagrams')
  const copy = (folder: string, ...args: string[]): Promise<Ran> => line(['example', '--dir', folder, 'copy', ...args])
  const FILE = `${LAYERED}${TECH.drawing.written}`
  const SECOND = `${LAYERED}-2${TECH.drawing.written}`

  it('puts a copy into a workspace that is not there yet, as a new diagram, and says its id, where it is and how to open it', async () => {
    const folder = await fresh()
    const { code, out, err } = await copy(folder, LAYERED)
    expect([code, err]).toEqual([EXIT.ok, ''])
    expect(out.split('\n')).toEqual([`Created "${LAYERED}" in ${folder}`, `No server is running. To open it in the app, start one: ${commandName()} serve --dir "${folder}" --background`])
    expect(await readdir(folder)).toEqual([FILE])
  })

  it('gives the second copy of an example the next number, and leaves the first file byte for byte', async () => {
    const folder = await fresh()
    await copy(folder, LAYERED)
    const first = await readFile(path.join(folder, FILE))
    const again = await copy(folder, LAYERED, '--json')
    expect([again.code, again.json()]).toEqual([EXIT.ok, { id: `${LAYERED}-2`, dir: folder, example: LAYERED }])
    expect((await readdir(folder)).sort()).toEqual([SECOND, FILE].sort())
    expect((await readFile(path.join(folder, FILE))).equals(first)).toBe(true)
  })

  it.each(TECH.drawing.read.map((ending) => [ending]))('leaves a file of a person’s own that lies under the first id with the ending %s byte for byte, and takes the next number', async (ending) => {
    const folder = await fresh()
    await mkdir(folder)
    const own = path.join(folder, `${LAYERED}${ending}`)
    await writeFile(own, 'not a drawing: a note of my own\n')
    expect((await copy(folder, LAYERED)).out.split('\n')[0]).toBe(`Created "${LAYERED}-2" in ${folder}`)
    expect(await readFile(own, 'utf8')).toBe('not a drawing: a note of my own\n')
    expect((await readdir(folder)).sort()).toEqual([SECOND, `${LAYERED}${ending}`].sort())
  })

  it.each(examples())('copies $id as the document that the app opens: the workspace stores it with no warning and no repair', async (listed) => {
    const folder = await fresh()
    const { id } = (await copy(folder, listed.id, '--json')).json()
    expect(id).toBe(slugify(listed.name))
    const stored = await new Workspace(folder).get(id)
    expect(stored.warnings).toEqual([])
    const written = parseDocument(await readFile(path.join(folder, `${id}${TECH.drawing.written}`), 'utf8'))
    expect([written.repairs, written.warnings]).toEqual([0, []])
    expect(written.doc).toEqual(stored.document)
    expect({ ...written.doc, id: '' }).toEqual({ ...parseDocument(JSON.stringify(exampleDocument(listed))).doc, id: '' })
  })

  it('takes every id that list prints', async () => {
    const folder = await fresh()
    for (const { id } of examples()) expect([id, (await copy(folder, id)).code]).toEqual([id, EXIT.ok])
    expect((await readdir(folder)).length).toBe(examples().length)
  })

  describe('against a running server', () => {
    let running: RunningServer
    let workspace: string

    beforeAll(async () => {
      workspace = await fresh()
      const appDir = await mkdtemp(path.join(root, 'app-'))
      await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><head><title>A test app</title></head><body></body></html>')
      running = await startServer({ dir: workspace, port: 0, appDir, watch: false, agents: false })
    })

    afterAll(async () => {
      await running.close()
    })

    it('puts the copy into the server’s workspace and says where to open it, the second with the next number', async () => {
      const first = await line(['example', 'copy', LAYERED, '--server', running.url])
      expect(first.code).toBe(EXIT.ok)
      expect(first.out.split('\n')).toEqual([`Created "${LAYERED}" on ${running.url}`, `Not opened yet. Open it with: ${commandName()} open "${LAYERED}" --server "${running.url}", or give this address: ${running.url}/?doc=${LAYERED}`])
      const second = (await line(['example', 'copy', LAYERED, '--server', running.url, '--json'])).json()
      expect(second).toEqual({ id: `${LAYERED}-2`, server: running.url, url: expect.stringContaining(`${LAYERED}-2`), example: LAYERED })
      expect((await readdir(workspace)).filter((name) => name.endsWith(TECH.drawing.written)).sort()).toEqual([SECOND, FILE].sort())
    })

    it('says that the open app adds the copy as a tab, with its address and no command, where a tab of the app was told of it', async () => {
      const tab = await follow(running.url, null, 'browser-abc123')
      const [first, taken, second] = (await line(['example', 'copy', LAYERED, '--server', running.url])).out.split('\n')
      tab.close()
      const id = /^Created "(.+)" on /.exec(first)?.[1]
      expect(taken).toBe(`"${LAYERED}" was taken, so this one is "${id}".`)
      expect(second).toBe(`The open app adds it as a tab behind the one in front, up to 4 new tabs at a time: click its tab to see it. Address: ${running.url}/?doc=${id}`)
      await running.workspace.remove(id as string)
    })

    it('asks no server for a name that is no example: exit 3, and the workspace is as it lay', async () => {
      const before = await lying(workspace)
      expect((await line(['example', 'copy', 'tiny', '--server', running.url])).code).toBe(EXIT.notFound)
      expect(await lying(workspace)).toEqual(before)
    })
  })

  it('ends with exit 1 where the folder of --dir is a file, and leaves the file as it lay', async () => {
    const file = path.join(await mkdtemp(path.join(root, 'copy-')), 'a-file')
    await writeFile(file, 'a file of a person’s own')
    const refused = await copy(file, LAYERED)
    expect([refused.code, refused.out]).toEqual([EXIT.failed, ''])
    expect(await readFile(file, 'utf8')).toBe('a file of a person’s own')
  })

  it('ends with exit 5 where the address of --server does not answer, and with exit 3 before it is asked where the name is no example', async () => {
    expect((await line(['example', 'copy', LAYERED, '--server', 'http://127.0.0.1:1'])).code).toBe(EXIT.unavailable)
    expect((await line(['example', 'copy', 'tiny', '--server', 'http://127.0.0.1:1'])).code).toBe(EXIT.notFound)
  })

  it('writes no file itself: neither the command nor the list reads the module of files', () => {
    for (const file of ['cli/commands/examples.ts', 'src/samples/list.ts']) expect([file, importsOf(file).filter(({ from }) => /^(node:|fs$|fs\/)/.test(from))]).toEqual([file, []])
  })
})
