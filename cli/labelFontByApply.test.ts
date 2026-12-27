import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { BAND_IN_MONO, bandRefusal, CABLE_AS_USUAL, CABLE_IN_MONO, cabled, cableRefusal, FERRY } from '../src/api/testing/labelFontAtTheDoors'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'
import { BAND_TAKES_NO_FONT, FONT_NONE_IS, LABEL_FONT_MONO_IS, LABEL_FONT_NULL_IS, OPS } from './vocabulary'

/**
 * The font of the label of a connector on the command line: `superglass apply` takes the word `font` in the
 * style of a connector, sets it and takes it back, `superglass outline` reads it back, and the help of the
 * operations says what the word is. Run in-process on a file.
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
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-label-font-'))
  file = path.join(root, 'ferry.superglass.json')
  await writeFile(path.join(root, 'ferry.ops.json'), JSON.stringify(FERRY))
  expect((await superglass(['new', 'Ferry', '--file', file, '--from-ops', path.join(root, 'ferry.ops.json')])).code).toBe(EXIT.ok)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('the font of the label of a connector, on the command line', () => {
  it('superglass apply sets mono, and superglass outline reads the line back', async () => {
    expect((await apply([cabled('mono')])).code).toBe(EXIT.ok)
    expect(await outline()).toContain(CABLE_IN_MONO)
  })

  it('superglass apply takes the word back by none, and the connector of the file says no font', async () => {
    expect((await apply([cabled('none')])).code).toBe(EXIT.ok)
    expect(await outline()).toContain(`${CABLE_AS_USUAL}\n`)
    expect(await readFile(file, 'utf8')).not.toContain('"font"')
  })

  it('superglass apply refuses the word in capitals and the word on a band in the sentences of the operation, and the file stays', async () => {
    const before = await readFile(file, 'utf8')
    const [wrong, band] = [await apply([cabled('MONO')]), await apply([BAND_IN_MONO])]
    expect([wrong.code, band.code].includes(EXIT.ok)).toBe(false)
    expect(wrong.err).toContain(cableRefusal('MONO'))
    expect(band.err).toContain(bandRefusal())
    expect(await readFile(file, 'utf8')).toBe(before)
  })

  it.each(['connect', 'updateConnector'])('the help of %s says what the word is', (name) => {
    const fields = OPS.find((doc) => doc.op === name)?.signature ?? ''
    expect(fields).toContain(`font: mono|none (mono: ${LABEL_FONT_MONO_IS}; none: ${FONT_NONE_IS}; ${LABEL_FONT_NULL_IS}; ${BAND_TAKES_NO_FONT})`)
  })
})
