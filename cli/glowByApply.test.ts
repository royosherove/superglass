import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'
import { GLOW_IS, OPS } from './vocabulary'

/**
 * The glow of a shape and of a connector on the command line: `superglass apply` takes the word `glow` in a
 * style, lays it and takes it off, and the help of the operations says what the word is. Run in-process on a file.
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

/** A lamp and a post with a wire between them. */
const START = [
  { op: 'addShape', id: 'lamp', label: 'Lamp' },
  { op: 'addShape', id: 'post', label: 'Post' },
  { op: 'connect', id: 'wire', from: 'lamp', to: 'post' },
]

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-glow-'))
  file = path.join(root, 'street.superglass.json')
  await writeFile(path.join(root, 'street.ops.json'), JSON.stringify(START))
  expect((await superglass(['new', 'Street', '--file', file, '--from-ops', path.join(root, 'street.ops.json')])).code).toBe(EXIT.ok)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('a glow on the command line', () => {
  it('superglass apply lays a glow on a shape and on a connector, and the file keeps both', async () => {
    const laid = await apply([
      { op: 'updateShape', shape: 'lamp', style: { glow: 0.7 } },
      { op: 'updateConnector', connector: 'wire', style: { glow: 0.3 } },
    ])
    expect(laid.code).toBe(EXIT.ok)
    const street = await saved()
    expect([street.nodes.lamp.style.glow, street.edges.wire.style.glow]).toEqual([0.7, 0.3])
  })

  it('superglass apply takes one off by null and leaves the other', async () => {
    expect((await apply([{ op: 'updateShape', shape: 'lamp', style: { glow: null } }])).code).toBe(EXIT.ok)
    const street = await saved()
    expect('glow' in street.nodes.lamp.style).toBe(false)
    expect(street.edges.wire.style.glow).toBe(0.3)
  })

  it('superglass apply refuses a glow out of bounds in the sentence of the operation, and the file stays', async () => {
    const before = await readFile(file, 'utf8')
    const refused = await apply([{ op: 'updateConnector', connector: 'wire', style: { glow: 1.5 } }])
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain('"style.glow" must be between 0 and 1, not 1.5.')
    expect(await readFile(file, 'utf8')).toBe(before)
  })

  it.each(['addShape', 'updateShape', 'connect', 'updateConnector'])('the help of %s says what the word is', (name) => {
    const fields = OPS.find((doc) => doc.op === name)?.signature ?? ''
    expect(fields).toContain(`glow: ${GLOW_IS}`)
  })
})
