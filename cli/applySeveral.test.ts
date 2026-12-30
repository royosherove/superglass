import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { startServer } from '../server'
import { Workspace } from '../server/workspace'
import type { OpResult } from '../src/api'
import { originalsFirst, ringOf } from '../src/api/copyOrder'
import { toldOfSeveral } from './commands/applySeveral'
import type { Took } from './commands/applySeveral'
import { EXIT } from './errors'
import { arch3d } from './host/testing'
import { createDocument } from '../src/model/defaults'

/** `apply --all` and `apply --to`: one batch for several diagrams of a town, by a folder and by a server. */

let root: string
let dir: string
let round = 0

const box = (label: string, more: object = {}): object => ({ op: 'addShape', kind: 'box', label, ...more })
const insert = (from: string, shape: string): object => ({ op: 'insertDiagram', from, shape })
const UPDATE = [{ op: 'updateFromOriginal' }]
const NEXT = /^(Next: .*)?$/

type By = 'folder' | 'server'

async function typed(args: string[], ops?: unknown): Promise<{ code: number; out: string; err: string }> {
  return arch3d(root, args, ops === undefined ? {} : { stdin: JSON.stringify(ops) })
}

async function make(id: string, ops: object[]): Promise<void> {
  const made = await typed(['new', id, '--id', id, '--from-ops', '-', '--dir', dir], ops)
  expect([made.code, made.err]).toEqual([EXIT.ok, expect.stringMatching(NEXT)])
}

const change = (id: string, ops: object[]): Promise<{ code: number; out: string }> => typed(['apply', id, '-', '--dir', dir], ops)
const textOf = (id: string): Promise<string> => readFile(path.join(dir, `${id}.superglass.json`), 'utf8')
const kept = async (): Promise<string[]> => (await readdir(path.join(dir, '.history'), { recursive: true }).catch(() => [])).filter((name) => name.endsWith('.json')).sort()

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-apply-several-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

beforeEach(async () => {
  dir = path.join(root, `town-${(round += 1)}`)
  await mkdir(dir)
})

async function by<T>(where: By, work: (args: string[]) => Promise<T>): Promise<T> {
  if (where === 'folder') return work(['--dir', dir])
  const server = await startServer({ dir, port: 0, host: '127.0.0.1' })
  try {
    return await work(['--server', server.url])
  } finally {
    await server.close()
  }
}

describe('one batch for several diagrams', () => {
  it.each<By>(['folder', 'server'])('gives it to every diagram, whole or not at all, and goes on past one that refuses it, by a %s', async (where) => {
    await make('bakery', [box('Oven')])
    await make('mill', [box('Stone')])
    await make('shop', [box('Oven'), box('Till')])
    const before = await textOf('mill')
    const ran = await by(where, (at) => typed(['apply', '--all', '-', ...at], [box('Lamp'), { op: 'updateShape', shape: 'Oven', label: 'Big oven' }]))
    expect(ran.code).toBe(EXIT.refused)
    const [head, ...lines] = ran.out.split('\n')
    expect(head).toBe('Applied the batch to 2 of 3 diagrams: each takes all of it or none.')
    expect(lines).toEqual(['Changed: bakery, shop.', expect.stringMatching(/^mill: not changed: ops\[1\] \(updateShape\): .*"Oven"/)])
    expect(ran.err).toBe('')
    expect(await textOf('mill')).toBe(before)
    for (const id of ['bakery', 'shop']) expect(await textOf(id)).toMatch(/"Lamp"[^]*"Big oven"|"Big oven"[^]*"Lamp"/)
  }, 60_000)

  it('gives it to those of --to alone, by an id or a name, each once, and says one that is missing in its place', async () => {
    await make('corner-shop', [box('Till')])
    await make('mill', [box('Stone')])
    const mill = await textOf('mill')
    const ran = await typed(['apply', '--to', 'corner-shop, Corner shop,harbour', '-', '--dir', dir], [box('Lamp')])
    expect(ran.code).toBe(EXIT.notFound)
    expect(ran.out.split('\n')[0]).toBe('Applied the batch to 1 of 2 diagrams: each takes all of it or none.')
    expect(ran.out).toMatch(/\nharbour: not changed: There is no diagram called "harbour"/)
    expect((await textOf('corner-shop')).match(/"Lamp"/g)).toHaveLength(1)
    expect(await textOf('mill')).toBe(mill)
  }, 60_000)

  it('makes no revision and no step of undo where nothing came, and counts what changed', async () => {
    await make('bakery', [box('Oven')])
    await make('mill', [box('Stone')])
    await make('town', [box('Bread'), insert('bakery', 'Bread')])
    await change('bakery', [box('Shelf')])
    const [mill, bakery, steps] = [await textOf('mill'), await textOf('bakery'), await kept()]
    const ran = await typed(['apply', '--all', '-', '--dir', dir], UPDATE)
    expect([ran.code, ran.out]).toEqual([EXIT.ok, 'Applied the batch to 3 of 3 diagrams: each takes all of it or none. 1 changed.\nChanged: town (g1 from bakery).'])
    expect([await textOf('mill'), await textOf('bakery')]).toEqual([mill, bakery])
    expect((await kept()).length).toBe(steps.length + 1)
    expect(await textOf('town')).toContain('"Shelf"')
    const again = await typed(['apply', '--all', '-', '--dir', dir], UPDATE)
    expect(again.out).toBe('Applied the batch to 3 of 3 diagrams: each takes all of it or none. Nothing in them changed.')
    expect((await kept()).length).toBe(steps.length + 1)
  }, 60_000)

  it('takes an original before the diagrams that hold its copy, so that one run brings a copy of a copy', async () => {
    // By the list the holders come first.
    await make('c-bakery', [box('Oven')])
    await make('b-street', [box('Bread'), insert('c-bakery', 'Bread')])
    await make('a-town', [box('Street'), insert('b-street', 'Street')])
    await change('c-bakery', [box('Shelf')])
    const tried = await typed(['apply', '--all', '-', '--dry-run', '--dir', dir], UPDATE)
    expect(tried.out.split('\n')).toEqual([
      'Dry run: nothing was changed. The batch would be applied to 3 of 3 diagrams. 1 would change.',
      'Would change: b-street (g1 from c-bakery).',
      'a-town: holds a copy of a diagram that would change, so more may come once that is changed.',
    ])
    expect(await textOf('b-street')).not.toContain('"Shelf"')
    const ran = await typed(['apply', '--all', '-', '--json', '--dir', dir], UPDATE)
    const { of, done, failed, results } = JSON.parse(ran.out)
    expect([of, done, failed, results.map(({ id, ok, changed }: Record<string, unknown>) => [id, ok, changed])]).toEqual([3, 3, 0, [['c-bakery', true, false], ['b-street', true, true], ['a-town', true, true]]])
    expect(await textOf('a-town')).toContain('"Shelf"')
  }, 60_000)

  it('says a ring of copies, changes none of it, and takes the others', async () => {
    await make('bakery', [box('Oven')])
    await make('harbour', [box('Quay')])
    await make('mill', [box('Stone'), insert('harbour', 'Stone')])
    await make('town', [box('Square'), box('Bread'), insert('mill', 'Square'), insert('bakery', 'Bread')])
    await change('harbour', [insert('town', 'Quay')])
    await make('street', [box('Bread'), insert('bakery', 'Bread')])
    await change('bakery', [box('Shelf')])
    const ring = ['harbour', 'mill', 'town']
    const before = await Promise.all(ring.map(textOf))
    const ran = await typed(['apply', '--all', '-', '--dir', dir], UPDATE)
    expect(ran.code).toBe(EXIT.refused)
    expect(ran.out).toContain('Applied the batch to 2 of 5 diagrams: each takes all of it or none. 1 changed.\n')
    expect(ran.out).toContain('town: not changed: it holds a copy of mill, mill one of harbour, harbour one of town. Each would grow at every update: take one of these copies out first.')
    expect(await Promise.all(ring.map(textOf))).toEqual(before)
    expect(await textOf('street')).toContain('"Shelf"')
    // An original outside the ring can still be taken alone.
    const from = await typed(['apply', '--to', 'town', '-', '--dir', dir], [{ op: 'updateFromOriginal', from: 'bakery' }])
    expect([from.code, from.out.split('\n')]).toEqual([EXIT.ok, ['Applied the batch to 1 of 1 diagram: each takes all of it or none.', 'Changed: town (g3 from bakery).', expect.stringMatching(/^Copies in harbour are behind their originals now\./)]])
  }, 60_000)

  it('leaves a file that is no diagram, and one that a stranger laid, to its own line', async () => {
    await make('mill', [box('Stone')])
    await writeFile(path.join(dir, 'torn.superglass.json'), '{ "nodes": ')
    const ran = await typed(['apply', '--all', '-', '--dir', dir], [box('Lamp')])
    expect(ran.code).toBe(EXIT.refused)
    expect(ran.out).toMatch(/^Applied the batch to 1 of 2 diagrams: each takes all of it or none\.\nChanged: mill\.\ntorn: not changed: [^\n]*cannot be opened[^\n]*$/)
  }, 60_000)

  it.each([
    [['apply', '--all', 'town', '-'], 'Give one diagram, --to or --all, and then the operations.'],
    [['apply', '--all', '--to', 'town', '-'], 'Give one diagram, --to or --all, and then the operations.'],
    [['apply', '--all'], 'Say where the operations are: a JSON file, or - for standard input.'],
    [['apply', 'town', 'mill', '-'], 'For several: superglass apply --to town,harbour <ops.json|->'],
    [['apply', '--to', 'town,./mill.superglass.json', '-'], '--to takes the ids of diagrams of the workspace, not the paths of files.'],
    [['apply', '--to', ' , ', '-'], '--to takes the ids of diagrams with commas between them: --to town,harbour'],
    [['apply', '--all', '--if-revision', '3', '-'], '--if-revision goes with one diagram: each has a revision of its own.'],
  ])('refuses %j', async (args, said) => {
    const ran = await typed([...args, '--dir', dir], [box('Lamp')])
    expect([ran.code, ran.out]).toEqual([EXIT.usage, ''])
    expect(ran.err.replace(/superglass|npx [^ ]+|node [^ ]+/g, 'superglass')).toContain(said)
  }, 60_000)
})

describe('the order of a run that brings copies up to date', () => {
  const holds = (pairs: Record<string, string[]>): Map<string, string[]> => new Map(Object.entries(pairs))
  const any = (): boolean => true

  it('puts each after its originals and keeps the others where they were', () => {
    expect(originalsFirst(['a', 'b', 'c', 'd'], holds({ a: ['c'], c: ['d'] }))).toEqual(['d', 'c', 'a', 'b'])
    expect(originalsFirst(['a', 'b'], holds({ a: ['elsewhere'], b: ['a'] }))).toEqual(['a', 'b'])
  })

  it('ends on a ring, a diagram that names itself and a chain of 5,000', () => {
    expect(originalsFirst(['a', 'b'], holds({ a: ['b'], b: ['a'] })).sort()).toEqual(['a', 'b'])
    expect(ringOf('a', holds({ a: ['a'] }), any)).toEqual(['a'])
    expect(ringOf('a', holds({ a: ['b'], b: ['c', 'a'], c: ['b'] }), any)).toEqual(['a', 'b'])
    // It leads to a ring and is in none.
    expect(ringOf('x', holds({ x: ['a'], a: ['b'], b: ['a'] }), any)).toBeUndefined()
    const chain = Array.from({ length: 5_000 }, (_, at) => `d${at}`)
    const long = new Map(chain.map((id, at) => [id, chain.slice(at + 1, at + 2)]))
    expect(originalsFirst(chain, long)).toEqual(chain.toReversed())
  })
})

describe('what goes of the own work of a diagram', () => {
  const WAREHOUSE = [box('Mixer', { id: 'mixer', position: { x: 300, z: 0 } }), box('Oven', { id: 'oven', position: { x: 0, z: 0 } })]
  const NO_MIXER = [{ op: 'removeShape', shape: 'mixer' }]

  /** A street with a copy of the bakery in it, where somebody drew: a connector to the mixer, and a diagram inside the oven. */
  async function street(...drew: object[]): Promise<void> {
    await make('bakery', WAREHOUSE)
    await make('street', [box('Bread'), insert('bakery', 'Bread')])
    expect((await change('street', drew)).code).toBe(EXIT.ok)
  }
  const LINE = { op: 'connect', id: 'round', from: 'oven', to: 'mixer', label: 'Morning round', diagram: 'g1' }
  const LINE_WENT = 'street: g1: 1 connector of this drawing went with a shape that it joined: round "Morning round". Undo brings it back.'
  const INSIDE = [{ op: 'createSubDiagram', shape: 'mixer', name: 'My week', diagram: 'g1' }, box('Monday', { diagram: 'g2' })]
  const INSIDE_WENT = 'street: g1: gone, though made or changed here, because no shape opens it any more: "My week" (g2), with 1 shape. Undo brings it back.'

  /** The lines under the count, tried and in earnest. */
  async function both(where: By, ops: object[], names = ['--all']): Promise<string[]> {
    return by(where, async (at) => {
      const before = await textOf('street')
      const tried = await typed(['apply', ...names, '-', '--dry-run', ...at], ops)
      expect([tried.code, await textOf('street')]).toEqual([EXIT.ok, before])
      const ran = await typed(['apply', ...names, '-', ...at], ops)
      expect([ran.code, ran.out.split('\n').slice(1)]).toEqual([EXIT.ok, tried.out.replace('\nWould change: ', '\nChanged: ').split('\n').slice(1)])
      return ran.out.split('\n').slice(1)
    })
  }

  it.each<By>(['folder', 'server'])('names a connector that goes with a shape of the original, in the dry run too, by a %s', async (where) => {
    await street(LINE)
    await change('bakery', NO_MIXER)
    expect(await both(where, UPDATE)).toContain(LINE_WENT)
    expect(await textOf('street')).not.toContain('Morning round')
  }, 60_000)

  it('gives each loss a line, a diagram before a connector', async () => {
    await street(LINE, ...INSIDE)
    await change('bakery', NO_MIXER)
    const lines = await both('folder', [{ ...UPDATE[0], overwrite: true }], ['--to', 'street'])
    expect(lines.filter((line) => line.startsWith('street:'))).toEqual([INSIDE_WENT, LINE_WENT])
  }, 60_000)

  it('gives a loss its line before the warning of an operation that came before it', async () => {
    await street(LINE, ...INSIDE)
    await change('bakery', NO_MIXER)
    const twin = box('Twin', { position: { x: 900, z: 900 } })
    const lines = await both('folder', [twin, twin, { ...UPDATE[0], overwrite: true }], ['--to', 'street'])
    expect(lines.filter((line) => line.startsWith('street:'))).toEqual([INSIDE_WENT, LINE_WENT, expect.stringMatching(/^street: 1 more warning: .*Twin/)])
  }, 60_000)
})

describe('the line of the diagrams that changed', () => {
  const took = (at: number, results: unknown[] = [], changed = true): Took => ({ id: `shop-${at}`, label: `shop-${at}`, applied: { results: results as OpResult[], warnings: [], changed } })
  const lineOf = (all: Took[], dryRun = false): string => toldOfSeveral(all, [], { ops: [], originals: new Map(), dryRun, notTried: 0 }).lines[0]

  it('names twenty, then counts', () => {
    expect(lineOf(Array.from({ length: 23 }, (_, at) => took(at)))).toMatch(/^Changed: shop-0, shop-1, .*shop-19 and 3 more\.$/)
    expect(lineOf([took(1), took(2, [], false)], true)).toBe('Would change: shop-1.')
    expect(lineOf([took(2, [], false)])).toBeUndefined()
  })

  it('names the original of each copy, and passes over what an answer says in another form', () => {
    expect(lineOf([took(1, [{ op: 'updateFromOriginal', updated: [{ diagram: 'g1', from: 'bakery' }, { diagram: 'g2', from: 'mill' }] }, { op: 'updateFromOriginal', updated: 'all' }, { op: 'updateFromOriginal', updated: [7, { diagram: 'g3' }] }])])).toBe('Changed: shop-1 (g1 from bakery, g2 from mill).')
  })
})

describe('a stop in the middle', () => {
  it.each([['in earnest', []], ['of a dry run', ['--dry-run']]])('%s ends after the diagram in hand, and says how many are left', async (_, more) => {
    for (const id of ['bakery', 'mill', 'shop', 'town']) await make(id, [box('Door')])
    const real = Workspace.prototype.applyOps
    const stood = process.listeners('SIGINT')
    // The number that a stopped command ends with is no matter of the process of these rows.
    const once = vi.spyOn(process, 'once').mockReturnValue(process)
    const apply = vi.spyOn(Workspace.prototype, 'applyOps').mockImplementation(async function (this: Workspace, id, ...rest) {
      if (id === 'mill') process.listeners('SIGINT').filter((each) => !stood.includes(each)).forEach((hears) => hears('SIGINT'))
      return real.call(this, id, ...rest)
    })
    const ran = await typed(['apply', '--all', '-', ...more, '--dir', dir], [box('Lamp')]).finally(() => {
      apply.mockRestore()
      once.mockRestore()
    })
    const tried = more.length > 0
    expect(ran.out.split('\n')).toEqual([
      tried ? 'Dry run: nothing was changed. The batch would be applied to 2 of 4 diagrams. Stopped with 2 left.' : 'Applied the batch to 2 of 4 diagrams: each takes all of it or none. Stopped with 2 left: those are as they were.',
      `${tried ? 'Would change' : 'Changed'}: bakery, mill.`,
    ])
    expect(ran.code).toBe(EXIT.failed)
    expect(await Promise.all(['bakery', 'mill', 'shop', 'town'].map(async (id) => (await textOf(id)).includes('"Lamp"')))).toEqual(tried ? [false, false, false, false] : [true, true, false, false])
    expect(process.listeners('SIGINT')).toEqual(stood)
  }, 60_000)
})

describe('a server of an earlier version', () => {
  it('that does not know the noted copies is named before anything is sent to it', async () => {
    const asked: unknown[] = []
    const old = createServer(async (req, res) => {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk as Buffer)
      const { pathname } = new URL(req.url ?? '/', 'http://127.0.0.1')
      if (req.method === 'POST') asked.push(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      const answer = pathname === '/api/health' ? health : pathname === '/api/diagrams' ? { diagrams: [{ id: 'town' }, { id: 'mill' }] } : req.method === 'POST' ? { id: 'town', revision: 1, results: [], warnings: [], changed: false } : { document: createDocument('Town'), revision: 1, warnings: [] }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(answer))
    })
    const server = await startServer({ dir, port: 0, host: '127.0.0.1' })
    const health = await (await fetch(`${server.url}/api/health`)).json()
    await server.close()
    await new Promise<void>((resolve) => old.listen(0, '127.0.0.1', resolve))
    try {
      const url = `http://127.0.0.1:${(old.address() as AddressInfo).port}`
      const ran = await typed(['apply', '--all', '-', '--server', url], UPDATE)
      expect(ran.code).toBe(EXIT.unavailable)
      expect(ran.out).toMatch(/^Applied the batch to 0 of 2 diagrams: .* 1 not tried\.\ntown: not changed: .* runs an older build than this command and does not know a batch for the copies of every diagram: .* Nothing was changed\.$/)
      expect(asked).toEqual([{ ops: [], dryRun: true, notedCopies: true }])
      // A batch that follows no copies is sent as ever.
      await typed(['apply', '--all', '-', '--server', url], [box('Lamp')])
      expect(asked.slice(1)).toEqual([{ ops: [box('Lamp')] }])
    } finally {
      await new Promise((resolve) => old.close(resolve))
    }
  }, 60_000)
})
