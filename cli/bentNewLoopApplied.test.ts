import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * A loop that is bent from its first operation, on the command line: `superglass apply` makes it with `addLoop`
 * on a file, `superglass outline` says its points, and a point that cannot stand is refused with nothing written.
 * Run in-process on files of a folder of its own.
 */

let root: string

interface Ran {
  code: number
  out: string
  err: string
}

async function superglass(args: string[], stdin = ''): Promise<Ran> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => stdin,
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: root,
    home: path.join(root, 'home'),
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

const START = [{ op: 'addShape', label: 'Press' }, { op: 'addShape', label: 'Bindery' }]
const POINTS = [{ at: 0.7, by: 0.5 }, { at: 0.3, by: 2 }]
const SAID = '[{"at":0.3,"by":2},{"at":0.7,"by":0.5}]'

/** A new file of the two shapes, after these batches through `superglass apply`, each from standard input. */
async function fileAfter(name: string, ...batches: unknown[][]): Promise<{ file: string; ran: Ran[] }> {
  const file = path.join(root, `${name}.superglass.json`)
  expect((await superglass(['new', 'Printer', '--file', file, '--from-ops', path.join(root, 'start.ops.json')])).code).toBe(EXIT.ok)
  const ran: Ran[] = []
  for (const ops of batches) ran.push(await superglass(['apply', file, '-'], JSON.stringify(ops)))
  return { file, ran }
}

/** The text of the loop in a file, as the file writes it. */
const loopIn = async (file: string): Promise<string> => JSON.stringify(Object.values((JSON.parse(await readFile(file, 'utf8')) as { loops: object }).loops))

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-bent-new-loop-'))
  await writeFile(path.join(root, 'start.ops.json'), JSON.stringify(START))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('a loop made bent by superglass apply', () => {
  it('addLoop with points writes them, says them, and the outline says them', async () => {
    const { file, ran } = await fileAfter('one', [{ op: 'addLoop', id: 'h_run', home: 'Press', end: 'Bindery', outBends: POINTS }])
    expect(ran[0].code, ran[0].err).toBe(EXIT.ok)
    expect(ran[0].out).toContain(`outBends ${SAID}`)
    expect((await superglass(['outline', file])).out).toContain(`\n    loop to n2 "Bindery" and back (h_run), outBends ${SAID}\n`)
  })

  it('the loop in the file is, letter for letter, the loop after addLoop and updateLoop', async () => {
    const one = await fileAfter('bent', [{ op: 'addLoop', id: 'h_run', home: 'Press', end: 'Bindery', color: '#ff8fb1', outBends: POINTS, backBends: [{ at: 0.5, by: 3 }] }])
    const two = await fileAfter('plain', [{ op: 'addLoop', id: 'h_run', home: 'Press', end: 'Bindery', color: '#ff8fb1' }], [{ op: 'updateLoop', loop: 'h_run', outBends: POINTS, backBends: [{ at: 0.5, by: 3 }] }])
    expect(await loopIn(one.file)).toBe(await loopIn(two.file))
    expect(await loopIn(one.file)).toContain(`"outBends":${SAID},"backBends":[{"at":0.5,"by":3}]`)
  })

  it('a point that cannot stand is refused in one line, and the file stays the same bytes', async () => {
    const { file } = await fileAfter('kept')
    const before = await readFile(file)
    const refused = await superglass(['apply', file, '-'], JSON.stringify([{ op: 'addLoop', home: 'Press', end: 'Bindery', backBends: [{ at: 0.4, by: 1 }, { at: 0.41, by: 1 }] }]))
    expect(refused.code).toBe(EXIT.refused)
    expect(refused.err).toContain('ops[0] (addLoop): "backBends[1]" stands too near "backBends[0]"')
    expect((await readFile(file)).equals(before)).toBe(true)
  })

  it('a point as far out as 1,000,000 is written by addLoop and by updateLoop; the next number above it is refused by both in one line, and the file stays the same bytes', async () => {
    const { file, ran } = await fileAfter('far', [{ op: 'addLoop', id: 'h_run', home: 'Press', end: 'Bindery', outBends: [{ at: 0.5, by: 1_000_000 }] }, { op: 'updateLoop', loop: 'h_run', backBends: [{ at: 0.5, by: 1_000_000 }] }])
    expect(ran[0].code, ran[0].err).toBe(EXIT.ok)
    expect(await loopIn(file)).toContain('"outBends":[{"at":0.5,"by":1000000}],"backBends":[{"at":0.5,"by":1000000}]')
    const before = await readFile(file)
    for (const op of [{ op: 'addLoop', home: 'Bindery', end: 'Press' }, { op: 'updateLoop', loop: 'h_run' }]) {
      const refused = await superglass(['apply', file, '-'], JSON.stringify([{ ...op, outBends: [{ at: 0.5, by: 1000000.0000000001 }] }]))
      expect(refused.code).toBe(EXIT.refused)
      expect(refused.err.split('\n').filter((line) => line.includes('must be at most'))).toEqual([expect.stringContaining(`ops[0] (${op.op}): "outBends[0].by" must be at most 1,000,000, not 1000000.0000000001.`)])
    }
    expect((await readFile(file)).equals(before)).toBe(true)
  })

  it('the help of the operation names the two fields', async () => {
    const help = (await superglass(['apply', '--help'])).out
    expect(help).toContain('outBends, backBends (the points that bend the way out and the way back: a list of {at, by} for each side, as updateLoop takes it')
  })
})
