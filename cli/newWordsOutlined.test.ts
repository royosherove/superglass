import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { HIDDEN_MARK, HOSTILE, SLATE, STRAW, YARD } from '../src/api/testing/kilnYard'
import { withCanvasRun } from '../src/model/fillRun'
import type { DocSettings } from '../src/model/types'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * What `superglass outline` prints for a drawing file that says cut corners and a gradient of the canvas, and
 * for one that says anything under those words. Run in-process on a file.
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

interface Typed {
  settings: DocSettings
  nodes: Record<string, { style: Record<string, unknown> }>
}

/** The outline of the file after something was typed into it, and the file put back as it was. */
async function outlineOf(type: (drawing: Typed) => void): Promise<Ran> {
  const written = await readFile(file, 'utf8')
  const drawing = JSON.parse(written) as Typed
  type(drawing)
  await writeFile(file, JSON.stringify(drawing))
  const ran = await superglass(['outline', file])
  await writeFile(file, written)
  return ran
}

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-new-words-'))
  file = path.join(root, 'yard.superglass.json')
  await writeFile(path.join(root, 'yard.ops.json'), JSON.stringify(YARD))
  expect((await superglass(['new', 'Yard', '--file', file, '--from-ops', path.join(root, 'yard.ops.json')])).code).toBe(EXIT.ok)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('cut corners and a gradient of the canvas, on the command line', () => {
  it('superglass outline says the corners on the line of the shape and the gradient on the line of the settings', async () => {
    const plain = await superglass(['outline', file])
    expect(plain.out).not.toMatch(/corners|gradient/)
    const said = await outlineOf((drawing) => {
      drawing.nodes.kiln.style.corner = 'cut'
      drawing.settings = withCanvasRun(drawing.settings, { from: SLATE, to: STRAW, direction: 'right' })
    })
    expect(said.code).toBe(EXIT.ok)
    expect(said.out).toMatch(/^ +kiln "Kiln" .*, corners cut$/m)
    expect(said.out).toMatch(new RegExp(`, background #[0-9a-f]{6}, canvas gradient ${SLATE} into ${STRAW} rightward, grid size `))
  })

  it.each(HOSTILE)('superglass outline prints no hidden mark for a file that says %s under those words', async (_what, value) => {
    const said = await outlineOf((drawing) => {
      drawing.nodes.kiln.style.corner = value
      Object.assign(drawing.settings, { backgroundFrom: value, backgroundTo: value, backgroundDirection: value })
    })
    expect(said.code).toBe(EXIT.ok)
    expect(`${said.out}\n${said.err}`.split('\n').filter((line) => HIDDEN_MARK.test(line))).toEqual([])
    expect(said.out).not.toMatch(/gradient/)
  })
})
