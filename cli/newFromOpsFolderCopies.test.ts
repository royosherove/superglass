import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { createFromOps } from '../src/api'
import { parseDocument } from '../src/model/validate'
import { TECH } from '../src/name.mjs'
import { copiesInFolder } from './commands/copiesInFolder'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/** `new --from-ops <folder>` where a file of the folder puts a copy of another diagram inside a shape: one of the folder is made first, one of the workspace is read. */

let root: string
let shelf: string
let server: RunningServer | undefined

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'new-from-ops-copies-'))
  shelf = path.join(root, 'shelf')
  await mkdir(path.join(root, 'ops'))
  await mkdir(shelf)
})
afterEach(async () => {
  await server?.close()
  server = undefined
  await rm(root, { recursive: true, force: true })
})

/** Runs one command line. Nothing listens on port 1, so no row finds a server it was not pointed at. */
async function typed(args: string[]) {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => '[]', env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: root, home: root }
  const exit = await run(args, io)
  return { exit, out: out.join('\n').split('\n'), err: err.join('\n'), json: () => JSON.parse(out.join('\n')) }
}
const make = (...more: string[]) => typed(['new', '--from-ops', 'ops', '--dir', shelf, ...more])

const box = (id: string) => ({ op: 'addShape', kind: 'box', id, label: id })
const holds = (...ids: string[]) => ids.flatMap((id) => [box(`shelf-${id}`), { op: 'insertDiagram', from: id, shape: `shelf-${id}` }])

async function lay(files: Record<string, unknown>): Promise<void> {
  for (const [id, ops] of Object.entries(files)) await writeFile(path.join(root, 'ops', `${id}.ops.json`), JSON.stringify(ops))
}
const fileOf = (id: string): string => path.join(shelf, `${id}${TECH.drawing.written}`)
const standing = async () => (await readdir(shelf)).filter((name) => !name.startsWith('.')).sort().map((name) => name.replace(TECH.drawing.written, ''))
const drawn = async (id: string) => parseDocument(JSON.parse(await readFile(fileOf(id), 'utf8'))).doc
/** The labels of the shapes in the diagrams inside a drawing. */
const inside = async (id: string) => Object.values((await drawn(id)).diagrams ?? {}).map(({ nodes }) => Object.values(nodes).map(({ label }) => label))

describe('a folder of operations in which one diagram holds a copy of another', () => {
  it('makes the original first and then the one that holds it, over more than one step, whatever their names', async () => {
    await lay({ bakery: holds('kitchen'), kitchen: holds('oven'), oven: [box('fire')], till: [box('coins')] })
    const { exit, out } = await make('--strict')
    expect(out.map((line) => line.split(' (')[0])).toEqual(['oven: created', 'kitchen: created', 'bakery: created', 'till: created', 'Made 4 of 4.'])
    expect(exit).toBe(EXIT.ok)
    expect(await inside('bakery')).toEqual(expect.arrayContaining([['shelf-oven'], ['fire']]))
  })

  it('reads an original that only the workspace has, and takes the one of the folder where both have it', async () => {
    await lay({ oven: [box('wood')], mill: [box('stone')] })
    await make()
    await rm(path.join(root, 'ops', 'mill.ops.json'))
    await lay({ oven: [box('gas')], bakery: holds('mill', 'oven') })
    expect((await make('--replace')).out.at(-1)).toBe('Made 2 of 2.')
    expect(await inside('bakery')).toEqual([['stone'], ['gas']])
  })

  it('makes them on a running server in the same order', async () => {
    server = await startServer({ dir: shelf, port: 0, appDir: path.join(root, 'no-app'), watch: false, agents: false })
    await lay({ bakery: holds('oven', 'mill'), oven: [box('fire')] })
    await typed(['new', 'Mill', '--id', 'mill', '--server', server.url])
    const { exit, out } = await typed(['new', '--from-ops', 'ops', '--server', server.url])
    expect([exit, out.at(-1)]).toEqual([EXIT.ok, 'Made 2 of 2.'])
    expect(await inside('bakery')).toEqual([['fire'], []])
  })

  it('a dry run says what each would hold and makes nothing, also where they stand already', async () => {
    await lay({ bakery: holds('oven'), oven: [box('fire')] })
    const dry = await make('--dry-run')
    expect(dry.out).toEqual(['oven: would hold 1 layer, 1 shape, 0 connectors', expect.stringMatching(/^bakery: would hold /), 'Dry run: nothing was made. 2 of 2 files can be made.'])
    expect(dry.exit).toBe(EXIT.ok)
    expect(await standing()).toEqual([])
    const said = dry.out[1].replace('would hold ', 'created (')
    expect((await make()).out[1]).toBe(`${said})`)
    expect((await make('--replace', '--dry-run')).out.slice(0, 2)).toEqual(['oven: is this drawing already, nothing would be written', 'bakery: is this drawing already, nothing would be written'])
    expect((await make('--replace')).out.at(-1)).toBe('Made 0 of 2, 2 already there.')
    await lay({ oven: [box('gas')] })
    expect((await make('--replace', '--dry-run', '--json')).json()).toMatchObject({ done: 2, results: [{ id: 'oven', changed: true }, { id: 'bakery', changed: true, results: [{ op: 'addShape' }, { op: 'insertDiagram' }] }] })
    expect(await inside('bakery')).toEqual([['fire']])
  })

  it('refuses a ring in words that name it, and makes nothing', async () => {
    await lay({ bakery: holds('kitchen'), kitchen: holds('oven'), oven: holds('kitchen'), till: [box('coins')] })
    const { exit, out } = await make()
    expect(out).toEqual([
      'oven: not done: It holds a copy of kitchen, kitchen one of oven: none of them can be made first. Take one of these copies out.',
      'kitchen: not done: It holds a copy of oven, oven one of kitchen: none of them can be made first. Take one of these copies out.',
      'bakery: not done: It holds a copy of kitchen, which was refused.',
      'Nothing was made: 3 of 4 files were refused (oven, kitchen, bakery). Mend them and run the same command again, or add --skip-refused to make the other 1.',
    ])
    expect(exit).toBe(EXIT.refused)
    expect(await standing()).toEqual([])
    await lay({ oven: [box('fire')], kitchen: holds('kitchen'), bakery: [] })
    expect((await make()).out[0]).toMatch(/^kitchen: not done: ops\[1\] \(insertDiagram\): a diagram cannot be put inside itself/)
  })

  it('refuses the one that holds a copy of one that is refused, and one that names no diagram at all', async () => {
    await lay({ bakery: holds('oven'), oven: [{ op: 'bake' }], shop: holds('ovens'), till: [box('coins')] })
    const { out } = await make('--skip-refused')
    expect(out[0]).toMatch(/^oven: not done: ops\[0\] \(bake\): /)
    expect(out[1]).toBe('bakery: not done: It holds a copy of oven, which was refused.')
    expect(out[2]).toMatch(/^shop: not done: ops\[1\] \(insertDiagram\): "from" "ovens": the workspace has no diagram of that id\./)
    expect(await standing()).toEqual(['till'])
  })

  it('refuses with --strict the one that holds a copy of one that would leave a warning', async () => {
    await lay({ bakery: holds('oven'), oven: [box('fire'), { op: 'addShape', concept: 'linked-diagram', label: 'Mill', linkedDiagram: 'mill' }] })
    const { exit, out } = await make('--strict')
    expect(out[1]).toBe('bakery: not done: It holds a copy of oven, which was refused.')
    expect(exit).toBe(EXIT.refused)
    expect((await make()).out.at(-1)).toBe('Made 2 of 2.')
  })

  it('holds what was drawn up to a bound, and says past it which are made first', async () => {
    const files = [{ id: 'bakery', ops: holds('oven', 'till') }, { id: 'oven', ops: [] }, { id: 'till', ops: [] }]
    const doc = createFromOps('Oven', [box('fire'), box('rack')]).doc
    const copies = copiesInFolder(files, 3)
    copies.hold('oven', doc, false)
    // Held anew it counts once, and what no other holds a copy of is not held.
    copies.drop('oven')
    copies.hold('oven', doc, false)
    copies.hold('bakery', doc, false)
    expect(() => copies.hold('till', doc, false)).toThrow(/more than 3 shapes and connectors together\. Make the originals first/)
  })
})
