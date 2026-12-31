import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startServer, Workspace } from '../server'
import type { RunningServer } from '../server'
import { notReplacedNotKept } from '../server/history'
import { parseDocument } from '../src/model/validate'
import { TECH } from '../src/name.mjs'
import { MOST_FILES } from './commands/newFromFolder'
import { EXIT } from './errors'
import { commandName } from './host/installed'
import type { Io } from './io'
import { run } from './run'

/** `new --from-ops <folder>`: each file of operations of a bakery's folder makes a diagram, and all that is wrong in them is said in one run. */

let root: string
/** The folder of operations, and the workspace that the diagrams go into. */
let ops: string
let shelf: string
let server: RunningServer | undefined

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'new-from-ops-folder-'))
  ops = path.join(root, 'ops')
  shelf = path.join(root, 'shelf')
  await mkdir(ops)
  await mkdir(shelf)
})
afterEach(async () => {
  await server?.close()
  server = undefined
  await rm(root, { recursive: true, force: true })
})

interface Ran {
  exit: number
  out: string[]
  err: string
  json: () => any
}

/** Runs one command line. Nothing listens on port 1, so no row finds a server it was not pointed at. */
async function typed(args: string[]): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => '[]', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: root, home: root }
  const exit = await run(args, io)
  return { exit, out: out.join('\n').split('\n'), err: err.join('\n'), json: () => JSON.parse(out.join('\n')) }
}
const make = (...more: string[]): Promise<Ran> => typed(['new', '--from-ops', 'ops', '--dir', shelf, ...more])

const box = (id: string, label = id) => ({ op: 'addShape', kind: 'box', id, label })
/** Lays files of operations: a text as it is, anything else as JSON. */
async function lay(files: Record<string, unknown>): Promise<void> {
  for (const [name, holds] of Object.entries(files)) await writeFile(path.join(ops, name), typeof holds === 'string' ? holds : JSON.stringify(holds))
}
const fileOf = (id: string): string => path.join(shelf, `${id}${TECH.drawing.written}`)
const standing = async (): Promise<string[]> => (await readdir(shelf)).filter((name) => !name.startsWith('.')).sort().map((name) => name.replace(TECH.drawing.written, ''))
const drawn = async (id: string) => parseDocument(JSON.parse(await readFile(fileOf(id), 'utf8'))).doc

const GOOD = { 'bread.ops.json': [box('oven'), box('rack')], 'cakes.ops.json': { ops: [box('icing')] } }

describe('a folder of operations', () => {
  it('makes a diagram of each file, in the order of the names, called after its file, and says what to type next', async () => {
    await lay({ 'rye-loaf.ops.json': [box('sour')], ...GOOD, 'buns.ops.json': [{ op: 'rename', name: 'Buns of the day' }] })
    const { exit, out, err } = await make()
    expect(out).toEqual([
      'bread: created (1 layer, 2 shapes, 0 connectors)',
      'buns: created (1 layer, 0 shapes, 0 connectors)',
      'cakes: created (1 layer, 1 shape, 0 connectors)',
      'rye-loaf: created (1 layer, 1 shape, 0 connectors)',
      'Made 4 of 4.',
    ])
    expect([exit, err]).toEqual([EXIT.ok, `Next: ${commandName()} check --all --dir "${shelf}"`])
    expect(await standing()).toEqual(['bread', 'buns', 'cakes', 'rye-loaf'])
    expect([(await drawn('rye-loaf')).name, (await drawn('buns')).name]).toEqual(['Rye loaf', 'Buns of the day'])
  })

  it('makes nothing where files are refused, and says all that is wrong in one run: no JSON, a refused operation, an id in capitals, two files of one id', async () => {
    await lay({
      ...GOOD,
      'door.ops.json': [box('bell'), { op: 'connect', from: 'bell', to: 'nobody' }],
      'flour.ops.json': '[{ "op": ',
      'Mill.ops.json': [box('stone'), { op: 'bake' }],
      'Rye.ops.json': [box('sour')],
      'rye.ops.json': [box('sour')],
    })
    const { exit, out } = await make()
    expect(out).toEqual([
      expect.stringMatching(/^Mill\.ops\.json: not done: "Mill" cannot be the id of a new diagram: .* Name the file mill\.ops\.json\. ops\[1\] \(bake\): /),
      'Rye.ops.json: not done: 2 files would make "rye": Rye.ops.json, rye.ops.json. Give each a name of its own.',
      expect.stringMatching(/^door: not done: ops\[1\] \(connect\): .*nobody/),
      expect.stringMatching(/^flour: not done: flour\.ops\.json is not valid JSON \(/),
      'rye: not done: 2 files would make "rye": Rye.ops.json, rye.ops.json. Give each a name of its own.',
      'Nothing was made: 5 of 7 files were refused (Mill.ops.json, Rye.ops.json, door, flour, rye). Mend them and run the same command again, or add --skip-refused to make the other 2.',
    ])
    expect(exit).toBe(EXIT.refused)
    expect(await standing()).toEqual([])
  })

  it('with --skip-refused makes the others, and names in the last line what was not made', async () => {
    await lay({ ...GOOD, 'door.ops.json': [{ op: 'bake' }] })
    const { exit, out } = await make('--skip-refused')
    expect(out[2]).toMatch(/^door: not done: ops\[0\] \(bake\): /)
    expect(out.at(-1)).toBe('Made 2 of 3. Not made: door. A command on it finds no diagram.')
    expect(exit).toBe(EXIT.refused)
    expect(await standing()).toEqual(['bread', 'cakes'])
  })

  it('refuses an id that is taken before anything is made, and with --replace puts the new drawing in its place, one undo from the earlier', async () => {
    await lay({ 'bread.ops.json': [box('oven')] })
    await make()
    const first = await readFile(fileOf('bread'), 'utf8')
    await lay(GOOD)
    const refused = await make()
    expect(refused.out[0]).toBe('bread: not done: A diagram called "bread" is in the workspace already. --replace puts this one in its place, and undo brings the earlier one back. Or give the file another name.')
    expect(await standing()).toEqual(['bread'])
    const { exit, out } = await make('--replace')
    expect(out).toEqual([
      'bread: replaced (now 1 layer, 2 shapes, 0 connectors; before: "Bread", 1 layer, 1 shape, 0 connectors)',
      'cakes: created (1 layer, 1 shape, 0 connectors)',
      `What was changed by hand in a diagram that was replaced is in its earlier state: ${commandName()} undo bread --dir "${shelf}"`,
      'Made 2 of 2.',
    ])
    expect(exit).toBe(EXIT.ok)
    expect((await make('--replace')).out).toEqual(['bread: is this drawing already, nothing was written', 'cakes: is this drawing already, nothing was written', 'Made 0 of 2, 2 already there.'])
    await typed(['undo', 'bread', '--dir', shelf])
    expect(await readFile(fileOf('bread'), 'utf8')).toBe(first)
  })

  it('with --replace says of each diagram how many of its stories and explanations the new drawing has not', async () => {
    await lay({ 'bread.ops.json': [{ ...box('oven'), explanation: 'Bakes at night.' }, { op: 'setScenario', scenario: 'Early bread' }] })
    await make()
    await lay({ 'bread.ops.json': [box('rack')] })
    const held = '1 layer, 1 shape, 0 connectors'
    expect((await make('--replace', '--dry-run')).out[0]).toBe(`bread: would be replaced (then ${held}; now: "Bread", ${held}; 1 story and 1 explanation of it are not in the new one)`)
    expect((await make('--replace')).out[0]).toBe(`bread: replaced (now ${held}; before: "Bread", ${held}; 1 story and 1 explanation of it are not in this one)`)
  })

  it('leaves out links, hidden names, folders and other files, and counts them', async () => {
    await writeFile(path.join(root, 'outside.json'), JSON.stringify([box('secret')]))
    await symlink(path.join(root, 'outside.json'), path.join(ops, 'linked.ops.json'))
    await mkdir(path.join(ops, 'old.ops.json'))
    await lay({ ...GOOD, '.hidden.ops.json': [box('dough')], 'style.json': [], 'notes.txt': 'flour' })
    const { exit, out } = await make()
    expect(out.slice(2)).toEqual(['Left out of the folder: 1 link, 1 hidden name, 1 folder, 2 other files. Only files whose names end in .ops.json are read.', 'Made 2 of 2.'])
    expect(exit).toBe(EXIT.ok)
    expect(await standing()).toEqual(['bread', 'cakes'])
  })

  it('says of a folder without such a file how one is named', async () => {
    await lay({ 'bread.json': [box('oven')] })
    const { exit, err } = await make()
    expect(err).toBe(`superglass: No file in ${ops} ends in .ops.json, so nothing was made. A file holds the operations of one diagram and is named by its id: orders.ops.json. Left out of the folder: 1 other file.`)
    expect(exit).toBe(EXIT.notFound)
  })

  it('makes no more diagrams in one run than its bound', async () => {
    for (let at = 0; at <= MOST_FILES; at += 1) await writeFile(path.join(ops, `loaf-${at}.ops.json`), '[]')
    const { exit, err } = await make()
    expect(err).toBe(`superglass: ${ops} holds more than ${MOST_FILES} files of operations, so nothing was made: one command makes ${MOST_FILES} diagrams at the most. Lay them in several folders.`)
    expect(exit).toBe(EXIT.refused)
    expect(await standing()).toEqual([])
  })

  it('reads no more than its bound of bytes together, and asks for them before it opens a file', async () => {
    await lay(GOOD)
    for (const name of ['large-1', 'large-2']) {
      await writeFile(path.join(ops, `${name}.ops.json`), '')
      await truncate(path.join(ops, `${name}.ops.json`), 40 * 1024 * 1024)
    }
    const { exit, err } = await make('--skip-refused')
    expect(err).toBe(`superglass: The files of operations in ${ops} hold more than 64 MB together, so nothing was made. Lay them in several folders.`)
    expect(exit).toBe(EXIT.refused)
    expect(await standing()).toEqual([])
  })

  it('does not wait for a pipe, and counts it', async () => {
    execFileSync('mkfifo', [path.join(ops, 'slow.ops.json')])
    await lay(GOOD)
    expect((await make()).out[2]).toBe('Left out of the folder: 1 pipe or device.')
  })

  it('offers an id that would pass where the name has letters for one, and else says how one looks', async () => {
    await lay({ 'Rye & Oat.ops.json': [], [`${String.fromCodePoint(0x9ea6)}.ops.json`]: [], [`${String.fromCodePoint(0x7c89)}.ops.json`]: [] })
    const { out } = await make()
    expect(out[0]).toMatch(/ Name the file rye-oat\.ops\.json\.$/)
    for (const line of out.slice(1, 3)) expect(line).toMatch(/ Name the file by an id, such as bike-shop\.ops\.json\.$/)
  })

  it('with --replace asks of each diagram that stands before the first is made: what would be refused is said in one run, and nothing is made', async () => {
    await lay({ ...GOOD, 'buns.ops.json': [box('bun')], 'door.ops.json': [{ op: 'bake' }], 'mill.ops.json': [box('stone')] })
    await typed(['new', 'Bread', '--dir', shelf])
    for (const id of ['cakes', 'mill']) await writeFile(fileOf(id), 'flour')
    const stood = await readFile(fileOf('bread'), 'utf8')
    const { exit, out } = await make('--replace')
    expect(out).toEqual([
      expect.stringMatching(/^cakes: not done: cakes\.superglass\.json cannot be opened: /),
      expect.stringMatching(/^door: not done: ops\[0\] \(bake\): /),
      expect.stringMatching(/^mill: not done: mill\.superglass\.json cannot be opened: /),
      'Nothing was made or replaced: 3 of 5 files were refused (cakes, door, mill). Mend them and run the same command again, or add --skip-refused to make the other 2.',
    ])
    expect(out.join('\n')).not.toContain('No diagram was made')
    const answer = (await make('--replace', '--json')).json()
    expect([answer.made, answer.done, answer.results.map((one: object) => 'made' in one)]).toEqual([false, 0, [false, false, false]])
    expect([exit, await standing()]).toEqual([EXIT.refused, ['bread', 'cakes', 'mill']])
    expect(await readFile(fileOf('bread'), 'utf8')).toBe(stood)

    const others = await make('--replace', '--skip-refused')
    expect(others.out.at(-1)).toBe('Made 2 of 5. Not made: cakes, door, mill. A command on door finds no diagram.')
    expect([others.exit, await standing(), await readFile(fileOf('mill'), 'utf8')]).toEqual([EXIT.refused, ['bread', 'buns', 'cakes', 'mill'], 'flour'])
  })

  it('with --replace makes nothing where a drawing that stands cannot be kept for an undo', async () => {
    await lay(GOOD)
    await typed(['new', 'Bread', '--dir', shelf])
    await writeFile(path.join(shelf, '.history'), 'flour')
    const { out } = await make('--replace')
    expect(out).toEqual([`bread: not done: ${notReplacedNotKept('')}`, 'Nothing was made or replaced: 1 of 2 files was refused (bread). Mend it and run the same command again, or add --skip-refused to make the other 1.'])
    expect(await standing()).toEqual(['bread'])
  })

  it('with --replace names what stood there: the name of the file is the id that is typed for it', async () => {
    await lay({ 'bread.ops.json': [box('oven')] })
    await typed(['new', 'Loaves', '--id', 'bread', '--dir', shelf])
    expect((await make('--replace')).out[0]).toBe('bread: replaced (now 1 layer, 1 shape, 0 connectors; before: "Loaves", 1 layer, 0 shapes, 0 connectors)')
  })

  it('takes a link to a diagram of the same folder without a word, and says of one to a diagram that is not made that it is not there', async () => {
    const leads = (to: string) => [{ op: 'addShape', concept: 'linked-diagram', label: to, linkedDiagram: to }]
    await lay({ 'bread.ops.json': leads('cakes'), 'cakes.ops.json': [box('icing')] })
    expect((await make()).err).toBe(`Next: ${commandName()} check --all --dir "${shelf}"`)
    await lay({ 'cakes.ops.json': [{ op: 'bake' }], 'buns.ops.json': leads('cakes'), 'tarts.ops.json': leads('mill') })
    await rm(fileOf('cakes'))
    const { err } = await make('--replace', '--skip-refused')
    expect(err.split('\n').map((line) => line.replace(/ops\[.*?no diagram/, 'no diagram'))).toEqual([
      expect.stringMatching(/^Warning: bread: no diagram "cakes/),
      expect.stringMatching(/^Warning: buns: no diagram "cakes/),
      expect.stringMatching(/^Warning: tarts: no diagram "mill/),
      `Next: ${commandName()} check --all --dir "${shelf}"`,
    ])
  })

  it('answers --json with one object: an answer for each file, also where nothing was made', async () => {
    await lay({ ...GOOD, 'door.ops.json': [{ op: 'bake' }], 'style.json': [] })
    const refused = await make('--json')
    expect(refused.json()).toEqual({
      made: false,
      of: 3,
      done: 0,
      failed: 1,
      wouldMake: ['bread', 'cakes'],
      leftOut: { links: 0, hidden: 0, folders: 0, notFiles: 0, otherFiles: 1 },
      results: [{ id: 'door', from: 'door.ops.json', ok: false, error: expect.stringMatching(/^ops\[0\] \(bake\)/), exit: EXIT.refused, opIndex: 0 }],
    })
    const { exit, json } = await make('--json', '--skip-refused')
    expect(json()).toMatchObject({ of: 3, done: 2, failed: 1, leftOut: { otherFiles: 1 }, results: [{ id: 'bread', from: 'bread.ops.json', ok: true, name: 'Bread', file: fileOf('bread'), summary: { shapes: 2 } }, { id: 'cakes', ok: true }, { id: 'door', ok: false }] })
    expect(exit).toBe(EXIT.refused)
  })

  it('makes them on a running server, which is asked once whether an id is taken', async () => {
    server = await startServer({ dir: shelf, port: 0, appDir: path.join(root, 'no-app'), watch: false, agents: false })
    await lay(GOOD)
    const at = ['new', '--from-ops', 'ops', '--server', server.url]
    const { exit, out, err } = await typed(at)
    expect(out.at(-1)).toBe('Made 2 of 2.')
    expect(err).toBe(`Next: ${commandName()} check --all --server "${server.url}"`)
    expect(exit).toBe(EXIT.ok)
    expect((await typed(at)).out.at(-1)).toBe('Nothing was made: 2 of 2 files were refused (bread, cakes). Mend them and run the same command again.')
    expect((await typed([...at, '--replace', '--json'])).json()).toMatchObject({ done: 2, results: [{ created: false, changed: false }, { created: false, changed: false }] })
  })

  it('asks a running server once of each diagram that stands, and of none that is new', async () => {
    server = await startServer({ dir: shelf, port: 0, appDir: path.join(root, 'no-app'), watch: false, agents: false })
    const at = ['new', '--from-ops', 'ops', '--replace', '--server', server.url]
    await lay(GOOD)
    await typed(at)
    await lay({ 'buns.ops.json': [box('bun')], 'cakes.ops.json': [box('cream')] })
    const create = Workspace.prototype.create
    const calls: string[] = []
    const heard = vi.spyOn(Workspace.prototype, 'create').mockImplementation(function (this: Workspace, input, ...rest) {
      calls.push(`${input?.dryRun ? 'asks' : 'makes'} ${input?.id}`)
      return create.call(this, input, ...rest)
    })
    try {
      expect((await typed(at)).exit).toBe(EXIT.ok)
      expect(calls).toEqual(['asks bread', 'asks cakes', 'makes bread', 'makes buns', 'makes cakes'])
      calls.length = 0
      await typed(at.filter((word) => word !== '--replace'))
      expect(calls).toEqual([])
    } finally {
      heard.mockRestore()
    }
  })

  it('refuses what names one diagram beside a folder, and --skip-refused without one', async () => {
    await lay(GOOD)
    for (const more of [['Bakery'], ['--id', 'bakery'], ['--name', 'Bakery'], ['--file', 'bakery.json'], ['--if-revision', '1', '--replace'], ['--force']]) {
      const { exit } = await make(...more)
      expect([more[0], exit]).toEqual([more[0], EXIT.usage])
    }
    expect((await make('--id', 'bakery')).err).toContain('--id is of one diagram, and a folder makes one of each file, with the name of the file as its id: leave it out.')
    expect((await typed(['new', 'Bakery', '--skip-refused', '--dir', shelf])).err).toContain('--skip-refused goes with --from-ops and a folder.')
    for (const other of ['--from-drawio', '--from', '--from-open-factory']) expect((await typed(['new', other, 'ops', '--skip-refused', '--dir', shelf])).err).toContain('--skip-refused goes with --from-ops and a folder.')
    expect((await typed(['new', '--from-ops', 'ops/bread.ops.json', '--dir', shelf])).err).toContain('"new" needs 1 argument; got 0.')
    expect(await standing()).toEqual([])
  })
})
