import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { startServer } from '../server'
import type { RunningServer } from '../server'
import { EXIT } from './errors'
import { commandName } from './host/installed'
import type { Io } from './io'
import { run } from './run'

/** `--strict`, which refuses a batch with a warning, and `new --dry-run`, which makes nothing: on a server, in a folder and for a file. */

let root: string
let shelf: string
let server: RunningServer | undefined
let stub: Server | undefined

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'strict-new-'))
  shelf = path.join(root, 'shelf')
  await mkdir(shelf)
  await writeFile(path.join(root, 'bakery.ops.json'), JSON.stringify(BAKERY))
  await writeFile(path.join(root, 'twice.ops.json'), JSON.stringify(TWICE))
})
afterEach(async () => {
  await server?.close()
  server = undefined
  stub?.close()
  stub = undefined
  await rm(root, { recursive: true, force: true })
})

/** Runs one command line. Nothing listens on port 1, so no row finds a server it was not pointed at. */
async function typed(args: string[], stdin = '[]') {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => {}, readStdin: async () => stdin, env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' }, cwd: root, home: root }
  const exit = await run(args, io)
  return { exit, out: out.join('\n'), err: err.join('\n') }
}
const step = (id: string, label: string) => ({ op: 'addShape', id, concept: 'service', label })
const BAKERY = [step('order', 'Order'), step('bake', 'Bake'), step('shop', 'Shop'), { op: 'connect', from: 'order', to: 'bake' }]
const TWICE = [...BAKERY, step('bake2', 'Bake')]
const HOLDS = '1 layer, 3 shapes, 1 connector'

/** Where a command works: the words that name it, and the diagrams that are there. */
const places = {
  folder: async () => ['--dir', shelf],
  server: async () => {
    server = await startServer({ dir: shelf, port: 0, appDir: path.join(root, 'no-app'), watch: false })
    return ['--server', server.url]
  },
}
const diagrams = async (): Promise<string[]> => (await readdir(shelf)).filter((name) => name.endsWith('.json'))

describe.each(Object.entries(places))('on a %s', (_where, open) => {
  it('new --dry-run says what the diagram would hold and makes nothing', async () => {
    const at = await open()
    const tried = await typed(['new', 'Bakery', '--from-ops', 'bakery.ops.json', '--dry-run', ...at])
    expect(tried).toEqual({ exit: EXIT.ok, out: `Dry run: nothing was made. It would hold ${HOLDS}.`, err: '' })
    expect(await diagrams()).toEqual([])
    const json = JSON.parse((await typed(['new', 'Bakery', '--from-ops', 'twice.ops.json', '--dry-run', '--json', ...at])).out)
    expect(json).toMatchObject({ id: 'bakery', dryRun: true, made: false, summary: { shapes: 4 } })
    expect(json.warnings).toHaveLength(1)
    expect(Object.keys(json)).not.toContain('url')
  })

  it('new --strict refuses a batch with a warning, and makes one without', async () => {
    const at = await open()
    const refused = await typed(['new', 'Bakery', '--from-ops', 'twice.ops.json', '--strict', ...at])
    expect(refused.exit).toBe(EXIT.refused)
    expect(refused.err).toMatch(/^superglass: ops\[4\] \(addShape\): a shape labelled "Bake" .* "strict" accepts none\. No diagram was made\.$/)
    expect(await diagrams()).toEqual([])
    expect((await typed(['new', 'Bakery', '--from-ops', 'bakery.ops.json', '--strict', ...at])).exit).toBe(EXIT.ok)
  })

  it('apply --strict and scenario --strict change nothing where a warning would be left', async () => {
    const at = await open()
    await typed(['new', 'Bakery', '--from-ops', 'bakery.ops.json', ...at])
    const [file] = await diagrams()
    const before = await readFile(path.join(shelf, file), 'utf8')
    const applied = await typed(['apply', 'bakery', '-', '--strict', ...at], JSON.stringify([step('bake2', 'Bake')]))
    expect(applied).toMatchObject({ exit: EXIT.refused, out: '' })
    expect(applied.err).toMatch(/"strict" accepts none\. Nothing was changed\.$/)
    const story = await typed(['scenario', 'bakery', 'One loaf', '--from', '-', '--strict', ...at], JSON.stringify([{ hop: 'Order -> Bake' }, { hop: 'Order -> Bake' }]))
    expect(story).toMatchObject({ exit: EXIT.refused, out: '' })
    expect(story.err).toContain('Scenario "One loaf": Step 2')
    expect(await readFile(path.join(shelf, file), 'utf8')).toBe(before)
  })
})

describe('a folder of operations', () => {
  it('is tried whole with --dry-run: each with what it would hold', async () => {
    const tried = await typed(['new', '--from-ops', '.', '--dry-run', '--dir', shelf])
    expect(tried.out.split('\n')).toEqual([`bakery: would hold ${HOLDS}`, 'twice: would hold 1 layer, 4 shapes, 1 connector', 'Left out of the folder: 1 folder.', 'Dry run: nothing was made. 2 of 2 files can be made.'])
    expect(tried.exit).toBe(EXIT.ok)
    expect(await diagrams()).toEqual([])
  })

  it('makes nothing with --strict where one would have a warning, and names it', async () => {
    const refused = await typed(['new', '--from-ops', '.', '--strict', '--dir', shelf])
    expect(refused.exit).toBe(EXIT.refused)
    expect(refused.out).toMatch(/^twice: not done: ops\[4\] \(addShape\): /)
    expect(await diagrams()).toEqual([])
  })

  it('judges a link between its diagrams with all of them in sight', async () => {
    await writeFile(path.join(root, 'twice.ops.json'), JSON.stringify([{ op: 'addShape', id: 'plan', concept: 'linked-diagram', label: 'Plan', linkedDiagram: 'zest' }]))
    await writeFile(path.join(root, 'zest.ops.json'), JSON.stringify(BAKERY))
    expect(await typed(['new', '--from-ops', '.', '--strict', '--dir', shelf])).toMatchObject({ exit: EXIT.ok, err: `Next: ${commandName()} check --all --dir "${shelf}"` })
    expect(await diagrams()).toHaveLength(3)
  })

  it('counts an inner diagram that is empty and called as another of the workspace, or of the folder, as one file alone does', async () => {
    const inner = [step('shelf', 'Shelf'), { op: 'createSubDiagram', shape: 'shelf', name: 'Bakery' }]
    await mkdir(path.join(root, 'more'))
    await writeFile(path.join(root, 'more', 'street.ops.json'), JSON.stringify(inner))
    await typed(['new', 'Bakery', '--dir', shelf])
    const alone = await typed(['new', 'Street', '--from-ops', 'more/street.ops.json', '--strict', '--dir', shelf])
    const refused = await typed(['new', '--from-ops', 'more', '--strict', '--dir', shelf])
    expect([alone.exit, refused.exit]).toEqual([EXIT.refused, EXIT.refused])
    expect(refused.out).toMatch(/^street: not done: .*The workspace has a diagram "bakery" already/)
    expect(await diagrams()).toHaveLength(1)
    // Of the folder itself: the one that is called so comes after it.
    await writeFile(path.join(root, 'more', 'town.ops.json'), JSON.stringify([]))
    await writeFile(path.join(root, 'more', 'street.ops.json'), JSON.stringify([inner[0], { ...inner[1], name: 'Town' }]))
    expect((await typed(['new', '--from-ops', 'more', '--strict', '--dir', shelf])).out).toMatch(/^street: not done: .*The workspace has a diagram "town" already/)
  })
})

describe('a file of its own', () => {
  it('is not written by a dry run, and one that stands is left as it is', async () => {
    const file = path.join(root, 'plan.superglass.json')
    expect((await typed(['new', 'Plan', '--file', file, '--from-ops', 'bakery.ops.json', '--dry-run'])).out).toBe(`Dry run: nothing was made. It would hold ${HOLDS}.`)
    await expect(readFile(file)).rejects.toThrow()
    await typed(['new', 'Plan', '--file', file, '--from-ops', 'bakery.ops.json'])
    const before = await readFile(file, 'utf8')
    const tried = await typed(['new', 'Plan', '--file', file, '--from-ops', 'twice.ops.json', '--replace', '--dry-run'])
    expect(tried.out).toMatch(/^Dry run: nothing was replaced\. .* would hold 1 layer, 4 shapes, 1 connector \(now: "Plan", 1 layer, 3 shapes, 1 connector\)\.$/)
    expect(await readFile(file, 'utf8')).toBe(before)
  })
})

describe('equal warnings', () => {
  const LOAVES = Array.from({ length: 6 }, (_, at) => step(`loaf${at}`, 'Loaf'))
  const said = (index: number): string => `ops[${index}] (addShape): a shape labelled "Loaf" already exists (loaf0), so the label no longer says which one: refer to these two by id (loaf0, loaf1). The same goes for 4 more: loaf2, loaf3, loaf4 and 1 more.`

  it.each(['folder', 'server'] as const)('are said once with their count, by new and by apply: %s', async (where) => {
    await writeFile(path.join(root, 'loaves.json'), JSON.stringify(LOAVES))
    const at = await places[where]()
    expect((await typed(['new', 'Loaves', '--from-ops', 'loaves.json', ...at])).err).toBe(`Warning: ${said(1)}`)
    await typed(['new', 'Shelf', ...at])
    expect((await typed(['apply', 'shelf', 'loaves.json', ...at])).err).toBe(`Warning: ${said(1)}`)
  })

  it('are said once for a file of its own and for a folder of operations', async () => {
    const ops = path.join(root, 'ops')
    await mkdir(ops)
    await writeFile(path.join(ops, 'loaves.ops.json'), JSON.stringify(LOAVES))
    expect((await typed(['new', 'loaves.json', '--from-ops', path.join(ops, 'loaves.ops.json')])).err).toBe(`Warning: ${said(1)}`)
    expect((await typed(['new', '--from-ops', ops, '--dir', shelf])).err.split('\n')[0]).toBe(`Warning: loaves: ${said(1)}`)
  })
})

it('says that --strict goes with operations', async () => {
  expect(await typed(['new', 'Bakery', '--strict', '--dir', shelf])).toMatchObject({ exit: EXIT.usage, err: expect.stringContaining('--strict goes with --from-ops') })
})

it('says so where a server of an earlier version applied the batch all the same', async () => {
  const answers: Record<string, unknown> = { '/api/health': { ok: true, name: 'superglass', api: 1, workspace: shelf, diagrams: 1, app: false } }
  stub = createServer((request, response) => {
    request.resume()
    const summary = { name: 'Bakery', layers: 1, shapes: 1, connectors: 0, views: 0, subDiagrams: 0 }
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify(answers[request.url ?? ''] ?? { id: 'bakery', revision: 2, results: [{ op: 'addShape', id: 'n1' }], warnings: ['one'], summary }))
  })
  await new Promise<void>((ready) => stub?.listen(0, '127.0.0.1', ready))
  const at = `http://127.0.0.1:${(stub.address() as AddressInfo).port}`
  const { exit, err } = await typed(['apply', 'bakery', '-', '--strict', '--server', at], JSON.stringify([step('till', 'Till')]))
  expect(exit).toBe(EXIT.unavailable)
  expect(err).toContain('does not know "strict"')
  expect(err).toContain('It applied the operations whatever the warnings; an undo takes them back.')
})
