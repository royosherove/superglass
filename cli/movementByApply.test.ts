import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PIER, ROPE_MARCHES, ROPE_STANDS, ropeAnswer, roped, ropeRefusal } from '../src/api/testing/movementAtTheDoors'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'
import { MOVEMENT_IS, OPS } from './vocabulary'

/**
 * How the line of a connector moves on the command line: `superglass apply` takes the word `animate` in a style,
 * lays it and takes it off, `superglass outline` reads it back, and the help of the operations says what the
 * word is. Run in-process on a file.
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

const outline = async (): Promise<string> => (await superglass(['outline', file])).out

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-movement-'))
  file = path.join(root, 'pier.superglass.json')
  await writeFile(path.join(root, 'pier.ops.json'), JSON.stringify(PIER))
  expect((await superglass(['new', 'Pier', '--file', file, '--from-ops', path.join(root, 'pier.ops.json')])).code).toBe(EXIT.ok)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('how the line of a connector moves, on the command line', () => {
  it('superglass apply lays march, says what the operation answers, and superglass outline reads the line back', async () => {
    const laid = await apply([roped('march')])
    expect(laid.code).toBe(EXIT.ok)
    const [answer] = ropeAnswer('march')
    expect(answer).toContain('1 connector now has dashes that travel')
    expect(`${laid.out}\n${laid.err}`).toContain(answer)
    expect(await outline()).toContain(ROPE_MARCHES)
  })

  it('superglass apply takes the word off by still, and the file holds no word', async () => {
    expect((await apply([roped('still')])).code).toBe(EXIT.ok)
    expect(await outline()).toContain(`${ROPE_STANDS}\n`)
    expect(await readFile(file, 'utf8')).not.toContain('animate')
  })

  it('superglass apply refuses the word in capitals in the sentence of the operation, and the file stays', async () => {
    const before = await readFile(file, 'utf8')
    const refused = await apply([roped('MARCH')])
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain(ropeRefusal('MARCH'))
    expect(await readFile(file, 'utf8')).toBe(before)
  })

  it.each(['connect', 'updateConnector'])('the help of %s says what the word is', (name) => {
    const fields = OPS.find((doc) => doc.op === name)?.signature ?? ''
    expect(fields).toContain(`animate: ${MOVEMENT_IS}`)
  })
})
