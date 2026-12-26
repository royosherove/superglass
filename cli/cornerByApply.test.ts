import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'
import { CORNER_IS, OPS } from './vocabulary'

/**
 * Cut corners on the command line: `superglass apply` takes the word `corner` in the style of a shape, lays it and
 * takes it off, refuses what is no value without showing it, and the help of the operations says what the word is.
 * Run in-process on a file.
 */

let root: string
let file: string

interface Ran {
  code: number
  out: string
  err: string
}

async function superglass(args: string[]): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

/** Applies operations to the file through `superglass apply`. */
async function apply(ops: unknown[]): Promise<Ran> {
  const batch = path.join(root, 'batch.json')
  await writeFile(batch, JSON.stringify(ops))
  return superglass(['apply', file, batch])
}

const saved = async (): Promise<any> => JSON.parse(await readFile(file, 'utf8'))

/** A loom and a bench whose corners can be cut, and a spool that draws none. */
const START = [
  { op: 'addShape', id: 'loom', kind: 'box', label: 'Loom', style: { radius: 16 } },
  { op: 'addShape', id: 'bench', kind: 'roundedBox', label: 'Bench' },
  { op: 'addShape', id: 'spool', kind: 'ellipse', label: 'Spool' },
]

/** A text that is no value, with a mark that colours a terminal before it: neither may reach a stream. */
const SENT = `${String.fromCodePoint(0x1b)}[31mzigzag`

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-corner-'))
  file = path.join(root, 'weavery.superglass.json')
  await writeFile(path.join(root, 'weavery.ops.json'), JSON.stringify(START))
  expect((await superglass(['new', 'Weavery', '--file', file, '--from-ops', path.join(root, 'weavery.ops.json')])).code).toBe(EXIT.ok)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('cut corners on the command line', () => {
  it('superglass apply cuts the corners of a box and of a rounded box, and the file keeps the word beside the radius', async () => {
    const laid = await apply([
      { op: 'updateShape', shape: 'loom', style: { corner: 'cut' } },
      { op: 'updateWhere', shapes: { kind: 'roundedBox' }, set: { style: { corner: 'cut' } } },
    ])
    expect(laid.code).toBe(EXIT.ok)
    const weavery = await saved()
    expect([weavery.nodes.loom.style.corner, weavery.nodes.loom.style.radius, weavery.nodes.bench.style.corner]).toEqual(['cut', 16, 'cut'])
    expect(laid.out + laid.err).not.toContain('"corner"')
  })

  it('superglass apply rounds one again by the word round and the other by null, and leaves the radius', async () => {
    expect((await apply([{ op: 'updateShape', shape: 'loom', style: { corner: 'round' } }, { op: 'updateShape', shape: 'bench', style: { corner: null } }])).code).toBe(EXIT.ok)
    const weavery = await saved()
    expect(['corner' in weavery.nodes.loom.style, 'corner' in weavery.nodes.bench.style, weavery.nodes.loom.style.radius]).toEqual([false, false, 16])
  })

  it('superglass apply keeps the word on a kind that draws none and says so', async () => {
    const laid = await apply([{ op: 'updateShape', shape: 'spool', style: { corner: 'cut' } }])
    expect(laid.code).toBe(EXIT.ok)
    expect((await saved()).nodes.spool.style.corner).toBe('cut')
    expect(laid.out + laid.err).toContain('1 other shape keeps the word and draws no cut corner.')
  })

  it.each<[door: string, path: string, op: (corner: unknown) => object]>([
    ['addShape', 'style.corner', (corner) => ({ op: 'addShape', kind: 'box', label: 'Shuttle', style: { corner } })],
    ['updateShape', 'style.corner', (corner) => ({ op: 'updateShape', shape: 'loom', style: { corner } })],
    ['updateWhere', 'set.style.corner', (corner) => ({ op: 'updateWhere', shapes: { kind: 'box' }, set: { style: { corner } } })],
  ])('superglass apply refuses what is no value through %s by the one sentence, shows nothing of it on either stream, and the file stays', async (_door, field, op) => {
    const before = await readFile(file, 'utf8')
    const refused = await apply([op(SENT)])
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain(`"${field}" must be "cut", "round" or null.`)
    for (const stream of [refused.out, refused.err]) {
      expect(stream).not.toContain('zigzag')
      expect(stream).not.toContain(String.fromCodePoint(0x1b))
    }
    expect(await readFile(file, 'utf8')).toBe(before)
  })

  it.each(['addShape', 'updateShape'])('the help of %s names the field with its clause', (name) => {
    const fields = OPS.find((doc) => doc.op === name)?.signature ?? ''
    expect(fields).toContain(`corner: ${CORNER_IS}`)
  })
})
