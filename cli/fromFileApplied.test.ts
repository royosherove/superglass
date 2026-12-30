import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import { arch3d } from './host/testing'

/** A copy of a diagram inside a shape by the command line alone: `explode --from`, and "fromFile" in a batch. */

let root: string
let dir: string
let round = 0

const box = (label: string): object => ({ op: 'addShape', kind: 'box', label })
const fileOf = (folder: string, id: string): string => path.join(folder, `${id}.superglass.json`)
const typed = (args: string[], ops?: unknown, cwd = root): ReturnType<typeof arch3d> => arch3d(root, args, { cwd, ...(ops === undefined ? {} : { stdin: JSON.stringify(ops) }) })

async function make(folder: string, id: string, ops: object[]): Promise<void> {
  expect((await typed(['new', `Our ${id}`, '--id', id, '--from-ops', '-', '--dir', folder], ops)).code).toBe(EXIT.ok)
}

const inside = async (id: string): Promise<{ name: string; copyOf?: string; nodes: Record<string, { label: string }> }> => JSON.parse(await readFile(fileOf(dir, id), 'utf8')).diagrams.g1
const labels = async (id: string): Promise<string[]> => Object.values((await inside(id)).nodes).map(({ label }) => label)

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-from-file-'))
  await make(path.join(root, 'shared'), 'bakery', [box('Oven')])
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

beforeEach(async () => {
  dir = path.join(root, `town-${(round += 1)}`)
  await mkdir(dir)
  await make(dir, 'town', [box('Bread')])
})

describe('superglass explode --from', () => {
  it('puts a copy of a diagram of the workspace inside, which remembers its original', async () => {
    await make(dir, 'bakery', [box('Oven')])
    const ran = await typed(['explode', 'town', 'Bread', '--from', 'bakery', '--dir', dir])
    expect(ran.out).toContain('Put a copy of "Our bakery" (bakery) inside "Bread" (n1) as g1: 1 shape')
    expect([await labels('town'), (await inside('town')).copyOf]).toEqual([['Oven'], 'bakery'])
  })

  it('puts a copy of a file inside, which has no original in the workspace', async () => {
    const ran = await typed(['explode', 'town', 'Bread', '--from', './shared/bakery.superglass.json', '--name', 'In the bread', '--dir', dir])
    expect([ran.code, await labels('town')]).toEqual([EXIT.ok, ['Oven']])
    const { name, copyOf } = await inside('town')
    expect([name, copyOf]).toEqual(['In the bread', undefined])
  })

  it('says its refusals in the words of the command, and --replace takes the place of what is there', async () => {
    await make(dir, 'bakery', [box('Oven')])
    await typed(['explode', 'town', 'Bread', '--dir', dir])
    await typed(['add-shape', 'town', '--kind', 'box', '--label', 'Crumb', '--in', 'g1', '--dir', dir])
    const refused = await typed(['explode', 'town', 'Bread', '--from', 'bakery', '--dir', dir])
    expect([refused.code, refused.err]).toEqual([EXIT.refused, expect.stringContaining('--replace puts the copy in its place.')])
    const none = await typed(['explode', 'town', 'Bread', '--from', 'bakry', '--dir', dir])
    expect(none.err).toContain('--from "bakry": the workspace has no diagram of that id. Did you mean "bakery"?')
    expect((await typed(['explode', 'town', 'Bread', '--from', 'bakery', '--replace', '--dir', dir])).code).toBe(EXIT.ok)
    expect((await typed(['explode', 'town', 'Bread', '--replace', '--dir', dir])).err).toContain('--replace goes with --from')
  })
})

describe('"fromFile" of insertDiagram', () => {
  const FROM = { op: 'insertDiagram', fromFile: '../shared/bakery.superglass.json', shape: 'Bread' }

  it('is read from the folder of the file of operations, by apply and by new', async () => {
    const ops = path.join(root, `ops-${round}`)
    await mkdir(ops)
    await writeFile(path.join(ops, 'street.ops.json'), JSON.stringify([box('Bread'), FROM]))
    await writeFile(path.join(root, `one-${round}.json`), JSON.stringify([{ ...FROM, fromFile: 'shared/bakery.superglass.json' }]))
    expect((await typed(['apply', 'town', path.join(root, `one-${round}.json`), '--dir', dir], undefined, dir)).code).toBe(EXIT.ok)
    expect((await typed(['new', 'Lane', '--id', 'lane', '--from-ops', path.join(ops, 'street.ops.json'), '--dir', dir], undefined, dir)).code).toBe(EXIT.ok)
    expect((await typed(['new', '--from-ops', ops, '--dir', dir], undefined, dir)).code).toBe(EXIT.ok)
    for (const id of ['town', 'lane', 'street']) expect(await labels(id)).toEqual(['Oven'])
  })

  it('is named once by each command that reads it, by its path', async () => {
    const said = `Note: the diagram to copy was read from ${path.join(root, 'shared', 'bakery.superglass.json')}.`
    const lines = (err: string): string[] => err.split('\n').filter((line) => line.startsWith('Note: the diagram to copy'))
    const twice = [box('Milk'), FROM, { ...FROM, shape: 'Milk' }]
    expect(lines((await typed(['apply', '--all', '-', '--dry-run', '--json', '--dir', dir], twice, dir)).err)).toEqual([said])
    expect(lines((await typed(['new', 'Lane', '--from-ops', '-', '--dir', dir], [box('Bread'), FROM], dir)).err)).toEqual([said])
    expect(lines((await typed(['explode', 'town', 'Bread', '--from', './shared/bakery.superglass.json', '--dir', dir])).err)).toEqual(['Note: the diagram to copy was read from shared/bakery.superglass.json.'])
  })

  it.skipIf(process.platform === 'win32')('is given up where it is a pipe that nobody writes, and nothing is changed', async () => {
    const pipe = path.join(dir, 'pipe')
    execFileSync('mkfifo', [pipe])
    const before = await readFile(fileOf(dir, 'town'), 'utf8')
    const refusal = [EXIT.notFound, expect.stringContaining(`${pipe} is a pipe that nobody finished writing to within 0.05 seconds, not a diagram file.`)]
    const given = (args: string[], ops?: unknown) => arch3d(root, [...args, '--dir', dir], { cwd: root, pipeWithin: 50, ...(ops === undefined ? {} : { stdin: JSON.stringify(ops) }) }).then(({ code, err }) => [code, err])
    expect(await given(['explode', 'town', 'Bread', '--from', pipe])).toEqual(refusal)
    expect(await given(['apply', 'town', '-'], [{ ...FROM, fromFile: pipe }])).toEqual(refusal)
    expect(await readFile(fileOf(dir, 'town'), 'utf8')).toBe(before)
  })

  it('is read from the current folder where the operations come on standard input', async () => {
    expect((await typed(['apply', '--to', 'town', '-', '--dir', dir], [FROM], dir)).code).toBe(EXIT.ok)
    expect(await labels('town')).toEqual(['Oven'])
  })

  it.each([
    ['a second original', { ...FROM, from: 'bakery' }, 'give one of "from", "fromFile" and "document".'],
    ['no path', { ...FROM, fromFile: 7 }, '"fromFile" is the path of a diagram file'],
    ['a file that is not there', { ...FROM, fromFile: 'nowhere.superglass.json' }, 'nowhere.superglass.json'],
    ['another operation', { op: 'addShape', kind: 'box', fromFile: 'x.json' }, '"fromFile"'],
  ])('refuses %s and changes nothing', async (_, op, said) => {
    const before = await readFile(fileOf(dir, 'town'), 'utf8')
    const ran = await typed(['apply', 'town', '-', '--dir', dir], [box('Lamp'), op], dir)
    expect(ran.code).not.toBe(EXIT.ok)
    expect(ran.err).toContain(said)
    expect(await readFile(fileOf(dir, 'town'), 'utf8')).toBe(before)
  })
})
