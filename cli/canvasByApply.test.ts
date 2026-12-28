import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { canvasGradientSays } from '../src/look/words'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'
import { CANVAS_GRADIENT_IS, OPS } from './vocabulary'

/**
 * A gradient of the canvas on the command line: `superglass apply` sends the operation `setSettings` with the two
 * colours and the direction, turns the gradient, takes it off, and the help of the operations says the three
 * words. Run in-process on a file.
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

/** Sends one `setSettings` to the file through `superglass apply`. */
async function settings(fields: object): Promise<Ran> {
  const batch = path.join(root, 'batch.json')
  await writeFile(batch, JSON.stringify([{ op: 'setSettings', ...fields }]))
  return superglass(['apply', file, batch])
}

const saved = async (): Promise<any> => (JSON.parse(await readFile(file, 'utf8'))).settings
const runWords = (kept: any): unknown[] => [kept.backgroundFrom, kept.backgroundTo, kept.backgroundDirection]

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'canvas-by-apply-'))
  file = path.join(root, 'harbour.superglass.json')
  await writeFile(path.join(root, 'harbour.ops.json'), JSON.stringify([{ op: 'setSettings', background: '#e8eef4' }, { op: 'addShape', id: 'crane', kind: 'box', label: 'Crane' }]))
  expect((await superglass(['new', 'Harbour', '--file', file, '--from-ops', path.join(root, 'harbour.ops.json')])).code).toBe(EXIT.ok)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('a gradient of the canvas on the command line', () => {
  it('superglass apply lays the two colours, and the file keeps them with the canvas colour between them', async () => {
    expect((await settings({ backgroundFrom: '#12355b', backgroundTo: '#f4a261' })).code).toBe(EXIT.ok)
    const kept = await saved()
    expect(runWords(kept)).toEqual(['#12355b', '#f4a261', undefined])
    expect(kept.background).toMatch(/^#[0-9a-f]{6}$/)
    expect(kept.background).not.toBe('#e8eef4')
  })

  it('superglass apply turns it by the direction alone', async () => {
    expect((await settings({ backgroundDirection: 'left' })).code).toBe(EXIT.ok)
    expect(runWords(await saved())).toEqual(['#12355b', '#f4a261', 'left'])
  })

  it('superglass apply refuses one colour alone in the sentence of the operation, and the file stays', async () => {
    const before = await readFile(file, 'utf8')
    const refused = await settings({ backgroundTo: '#2a9d8f' })
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain(canvasGradientSays.together)
    expect(await readFile(file, 'utf8')).toBe(before)
  })

  it('superglass apply takes it off by null, and the canvas has its first colour again', async () => {
    expect((await settings({ backgroundTo: null })).code).toBe(EXIT.ok)
    const kept = await saved()
    expect(runWords(kept)).toEqual([undefined, undefined, undefined])
    expect(kept.background).toBe('#12355b')
  })

  it('under the look Dark superglass apply waits in the words of the command of a person, and the file stays', async () => {
    expect((await settings({ palette: 'dark' })).code).toBe(EXIT.ok)
    const before = await readFile(file, 'utf8')
    const refused = await settings({ backgroundFrom: '#12355b', backgroundTo: '#f4a261' })
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain(canvasGradientSays.waits('dark'))
    expect(await readFile(file, 'utf8')).toBe(before)
  })

  it('the help of setSettings says the three words', () => {
    expect(OPS.find((doc) => doc.op === 'setSettings')?.signature).toContain(CANVAS_GRADIENT_IS)
  })
})

describe('the background of one diagram inside a shape on the command line', () => {
  it('superglass apply gives it, the outline says it, and null takes it off', async () => {
    const batch = path.join(root, 'inside.json')
    await writeFile(batch, JSON.stringify([{ op: 'setSettings', palette: 'none' }, { op: 'createSubDiagram', shape: 'crane', name: 'Inside' }]))
    expect((await superglass(['apply', file, batch])).code).toBe(EXIT.ok)
    const inside = async () => JSON.parse(await readFile(file, 'utf8')).diagrams.g1.background
    const drawing = (await saved()).background

    const given = await settings({ diagram: 'Inside', background: '#14202e' })
    expect([given.code, await inside(), (await saved()).background]).toEqual([EXIT.ok, '#14202e', drawing])
    expect(given.out).toContain('The background of sub-diagram "Inside" (g1) is now #14202e')
    expect((await superglass(['outline', file])).out).toMatch(/^Sub-diagram "Inside" \(g1\).*, background #14202e$/m)

    const refused = await settings({ diagram: 'Inside', background: '#ffffff', showGrid: false })
    expect([refused.code === EXIT.ok, await inside()]).toEqual([false, '#14202e'])
    expect(refused.err).toContain('a sub-diagram says "background" for itself and no other setting')

    expect([(await settings({ diagram: 'g1', background: null })).code, await inside()]).toEqual([EXIT.ok, undefined])
  })
})
