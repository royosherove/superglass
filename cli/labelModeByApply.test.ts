import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'
import { LABEL_MODE_IS, OPS } from './vocabulary'

/**
 * How the name of one shape is shown, on the command line: `superglass apply` takes the word `labelMode` in the
 * style of a shape, lays it, the file keeps it, null takes it off, what is no value is refused without being
 * shown, and the help of the operations says what the word is. Run in-process on a file.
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
/** The word of each of these shapes in the file; the text `no key` where its style holds none. */
const words = async (ids: string[]): Promise<unknown[]> => {
  const orchard = await saved()
  return ids.map((id) => ('labelMode' in orchard.nodes[id].style ? orchard.nodes[id].style.labelMode : 'no key'))
}

/** An orchard: a press, a cellar and a ladder, none of which says how its name is shown. */
const START = [
  { op: 'addShape', id: 'press', kind: 'box', label: 'Press' },
  { op: 'addShape', id: 'cellar', kind: 'roundedBox', label: 'Cellar' },
  { op: 'addShape', id: 'ladder', kind: 'cylinder', label: 'Ladder' },
]

/** A text that is no value, with the mark 27 (an escape) before it: neither may reach a stream. */
const SENT = `${String.fromCodePoint(27)}[31msideways`

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-label-mode-'))
  file = path.join(root, 'orchard.superglass.json')
  await writeFile(path.join(root, 'orchard.ops.json'), JSON.stringify(START))
  expect((await superglass(['new', 'Orchard', '--file', file, '--from-ops', path.join(root, 'orchard.ops.json')])).code).toBe(EXIT.ok)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('the label mode of one shape on the command line', () => {
  it('superglass apply lays the word by all three operations, and the file keeps it', async () => {
    const laid = await apply([
      { op: 'updateShape', shape: 'press', style: { labelMode: 'flat' } },
      { op: 'updateWhere', shapes: { kind: 'roundedBox' }, set: { style: { labelMode: 'billboard' } } },
      { op: 'addShape', id: 'basket', kind: 'box', label: 'Basket', style: { labelMode: 'flat' } },
    ])
    expect(laid.code).toBe(EXIT.ok)
    expect(await words(['press', 'cellar', 'ladder', 'basket'])).toEqual(['flat', 'billboard', 'no key', 'flat'])
    expect(laid.out + laid.err).not.toContain('labelMode')
  })

  it('superglass outline says the word on the line of each shape that has one, and on no other', async () => {
    const lines = (await superglass(['outline', file])).out.split('\n')
    const said = (id: string): string => (lines.find((line) => line.trimStart().startsWith(`${id} "`)) ?? '').replace(/^.*?(, name [a-z ]+)?$/, '$1')
    expect(['press', 'cellar', 'ladder', 'basket'].map(said)).toEqual([', name lies flat', ', name floats', '', ', name lies flat'])
  })

  it('superglass apply takes the word off one shape by null, and off every shape by updateWhere with null', async () => {
    expect((await apply([{ op: 'updateShape', shape: 'press', style: { labelMode: null } }])).code).toBe(EXIT.ok)
    expect(await words(['press', 'cellar', 'basket'])).toEqual(['no key', 'billboard', 'flat'])
    expect((await apply([{ op: 'updateWhere', shapes: {}, everywhere: true, set: { style: { labelMode: null } } }])).code).toBe(EXIT.ok)
    expect(await words(['press', 'cellar', 'ladder', 'basket'])).toEqual(['no key', 'no key', 'no key', 'no key'])
  })

  it.each<[door: string, path: string, op: (labelMode: unknown) => object]>([
    ['addShape', 'style.labelMode', (labelMode) => ({ op: 'addShape', kind: 'box', label: 'Crate', style: { labelMode } })],
    ['updateShape', 'style.labelMode', (labelMode) => ({ op: 'updateShape', shape: 'press', style: { labelMode } })],
    ['updateWhere', 'set.style.labelMode', (labelMode) => ({ op: 'updateWhere', shapes: { kind: 'box' }, set: { style: { labelMode } } })],
  ])('superglass apply refuses what is no value through %s by the one sentence, shows nothing of it on either stream, and the file stays', async (_door, field, op) => {
    const before = await readFile(file, 'utf8')
    const refused = await apply([op(SENT)])
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain(`"${field}" must be "flat", "billboard" or null.`)
    for (const stream of [refused.out, refused.err]) {
      expect(stream).not.toContain('sideways')
      expect(stream).not.toContain(String.fromCodePoint(27))
    }
    expect(await readFile(file, 'utf8')).toBe(before)
  })

  it.each(['addShape', 'updateShape'])('the help of %s names the field with its clause', (name) => {
    const fields = OPS.find((doc) => doc.op === name)?.signature ?? ''
    expect(fields).toContain(`labelMode: ${LABEL_MODE_IS}`)
  })

  it('the clause is short: 260 letters at the most with the name of the field', () => {
    expect(`labelMode: ${LABEL_MODE_IS}`.length).toBeLessThanOrEqual(260)
  })
})
