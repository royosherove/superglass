import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'
import { OPS, RADIUS_IS } from './vocabulary'

/**
 * The corner radius of a shape on the command line: `superglass apply` takes the word `radius` in a style, lays
 * it and takes it off, and the help of the operations says what the word is. Run in-process on a file.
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

/** A press and a crate that draw a corner radius, and a pond that draws none. */
const START = [
  { op: 'addShape', id: 'press', kind: 'box', label: 'Press' },
  { op: 'addShape', id: 'crate', kind: 'roundedBox', label: 'Crate' },
  { op: 'addShape', id: 'pond', kind: 'ellipse', label: 'Pond' },
]

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-radius-'))
  file = path.join(root, 'orchard.superglass.json')
  await writeFile(path.join(root, 'orchard.ops.json'), JSON.stringify(START))
  expect((await superglass(['new', 'Orchard', '--file', file, '--from-ops', path.join(root, 'orchard.ops.json')])).code).toBe(EXIT.ok)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('a corner radius on the command line', () => {
  it('superglass apply lays a radius on a box and on a rounded box, and the file keeps both', async () => {
    const laid = await apply([
      { op: 'updateShape', shape: 'press', style: { radius: 12 } },
      { op: 'updateWhere', shapes: { kind: 'roundedBox' }, set: { style: { radius: 7.5 } } },
    ])
    expect(laid.code).toBe(EXIT.ok)
    const orchard = await saved()
    expect([orchard.nodes.press.style.radius, orchard.nodes.crate.style.radius]).toEqual([12, 7.5])
    expect(laid.out + laid.err).not.toContain('no corner radius')
  })

  it('superglass apply takes one off by null and leaves the other', async () => {
    expect((await apply([{ op: 'updateShape', shape: 'press', style: { radius: null } }])).code).toBe(EXIT.ok)
    const orchard = await saved()
    expect('radius' in orchard.nodes.press.style).toBe(false)
    expect(orchard.nodes.crate.style.radius).toBe(7.5)
  })

  it('superglass apply keeps the word on a kind that draws none and says so', async () => {
    const laid = await apply([{ op: 'updateShape', shape: 'pond', style: { radius: 9 } }])
    expect(laid.code).toBe(EXIT.ok)
    expect((await saved()).nodes.pond.style.radius).toBe(9)
    expect(laid.out + laid.err).toContain('1 other shape keeps the word and draws no corner radius.')
  })

  it('superglass apply refuses a radius past the most in the sentence of the operation, and the file stays', async () => {
    const before = await readFile(file, 'utf8')
    const refused = await apply([{ op: 'addShape', kind: 'box', label: 'Shed', style: { radius: 50_001 } }])
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain('"style.radius" must be between 0 and 50000, not 50001.')
    expect(await readFile(file, 'utf8')).toBe(before)
  })

  it.each(['addShape', 'updateShape'])('the help of %s says what the word is', (name) => {
    const fields = OPS.find((doc) => doc.op === name)?.signature ?? ''
    expect(fields).toContain(`radius: ${RADIUS_IS}`)
  })
})
