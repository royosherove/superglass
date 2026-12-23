import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'
import { OPS } from './vocabulary'

/**
 * The slow turn that a drawing may open with, on the command line: `superglass apply` lays the word `slowTurn` on
 * the start view and takes it off, prints where the turn went, and `superglass outline` says it. Run in-process on a file.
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

/** A bench, with two saved views of it. */
const START = [
  { op: 'addShape', id: 'bench', label: 'Bench' },
  { op: 'saveView', name: 'Path' },
  { op: 'saveView', name: 'Pond', look: 'side' },
]

/** The saved views that say the word in the file, by their names. */
const turning = async (): Promise<string[]> => (await saved()).views.filter((view: any) => view.slowTurn === true && view.start === true).map((view: any) => view.name)

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-slowturn-'))
  file = path.join(root, 'park.superglass.json')
  await writeFile(path.join(root, 'park.ops.json'), JSON.stringify(START))
  expect((await superglass(['new', 'Park', '--file', file, '--from-ops', path.join(root, 'park.ops.json')])).code).toBe(EXIT.ok)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('a slow turn on the command line', () => {
  it('superglass apply lays the word with start true, the file keeps it and the outline says it', async () => {
    const laid = await apply([{ op: 'saveView', name: 'Path', start: true, slowTurn: true }])
    expect(laid.code).toBe(EXIT.ok)
    expect(laid.out).toContain('"Path" (v1) is the start view. The drawing opens turning slowly, once round')
    expect(await turning()).toEqual(['Path'])
    expect((await superglass(['outline', file])).out).toContain('"Path" (v1, start view, slow turn), "Pond" (v2)')
  })

  it('superglass apply prints where the turn went when the mark moves', async () => {
    const moved = await apply([{ op: 'saveView', name: 'Pond', start: true }])
    expect(moved.code).toBe(EXIT.ok)
    expect(moved.out).toContain('"Pond" (v2) is the start view. The slow turn moved here from "Path" (v1)')
    expect(await turning()).toEqual(['Pond'])
  })

  it('superglass apply refuses the word for a view that is not the start view, and the file stays', async () => {
    const before = await readFile(file, 'utf8')
    const refused = await apply([{ op: 'saveView', name: 'Path', slowTurn: true }])
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain('"slowTurn" is for the start view: send "start": true with it.')
    expect(await readFile(file, 'utf8')).toBe(before)
  })

  it('superglass apply takes the word off by false and the mark stays', async () => {
    const taken = await apply([{ op: 'saveView', name: 'Pond', slowTurn: false }])
    expect(taken.code).toBe(EXIT.ok)
    expect(taken.out).toContain('The drawing no longer opens turning')
    const park = await saved()
    expect(park.views.map((view: any) => [view.name, view.start === true, 'slowTurn' in view])).toEqual([['Path', false, false], ['Pond', true, false]])
  })

  it('superglass apply prints that the turn ended with the start view that removeView took', async () => {
    expect((await apply([{ op: 'saveView', name: 'Pond', slowTurn: true }])).code).toBe(EXIT.ok)
    const removed = await apply([{ op: 'removeView', view: 'Pond' }])
    expect(removed.code).toBe(EXIT.ok)
    expect(removed.out).toContain('Removed view v2; The drawing no longer opens turning')
    expect(await turning()).toEqual([])
  })

  it('the help of saveView names the word', () => {
    const help = OPS.find((doc) => doc.op === 'saveView')
    expect(help?.fields).toContain('slowTurn')
    expect(help?.signature).toContain('slowTurn: true (with start: true or on the start view: the drawing opens turning slowly once round; false: it opens still)')
  })
})
