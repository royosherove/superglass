import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * A loop on the command line: `superglass apply` adds, changes and removes one, says it by its two shapes, or by
 * its trip where it passes more shapes, and hands on the refusal of the operation word for word; its help lists
 * the three, and `superglass outline` lists a loop under the shape it starts from. Run in-process on a file.
 */

let root: string
let file: string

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

/** Applies operations to the file through `superglass apply`, from standard input. */
const apply = (ops: unknown[]): Promise<Ran> => superglass(['apply', file, '-'], JSON.stringify(ops))

const saved = async (): Promise<any> => JSON.parse(await readFile(file, 'utf8'))

const START = [{ op: 'addShape', label: 'Coding agent' }, { op: 'addShape', label: 'Tests' }, { op: 'addShape', label: 'Review' }]

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cli-home-loop-'))
  await writeFile(path.join(root, 'start.ops.json'), JSON.stringify(START))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

let made = 0
beforeEach(async () => {
  file = path.join(root, `loops-${++made}.superglass.json`)
  expect((await superglass(['new', 'Loops', '--file', file, '--from-ops', path.join(root, 'start.ops.json')])).code).toBe(EXIT.ok)
})

describe('a loop, on the command line', () => {
  it('apply adds a loop by the labels of two shapes, says it, and the file has it', async () => {
    const added = await apply([{ op: 'addLoop', home: 'Coding agent', end: 'Tests' }])
    expect(added.err).toBe('')
    expect(added.code).toBe(EXIT.ok)
    expect(added.out).toContain('Added a loop from "Coding agent" to "Tests" (h1)')
    expect((await saved()).loops).toEqual({ h1: { id: 'h1', home: 'n1', end: 'n2', color: '#41e0ff' } })
  })

  it('apply changes and removes a loop, and a removed shape names the loop that went with it', async () => {
    await apply([{ op: 'addLoop', home: 'Coding agent', end: 'Tests' }, { op: 'addLoop', home: 'Coding agent', end: 'Review' }])
    expect((await apply([{ op: 'updateLoop', loop: 'h1', reverse: true }])).out).toContain('Updated the loop (h1): now from "Tests" to "Coding agent"')
    expect((await apply([{ op: 'removeLoop', loop: { home: 'Tests', end: 'Coding agent' } }])).out).toContain('Removed the loop from "Tests" to "Coding agent" (h1)')
    expect((await apply([{ op: 'removeShape', shape: 'Review' }])).out).toContain('Removed n3 (and 1 loop: h2)')
    expect('loops' in (await saved())).toBe(false)
  })

  it('hands on the refusal of the operation word for word, and writes nothing', async () => {
    await apply([{ op: 'addLoop', home: 'Coding agent', end: 'Tests' }])
    const before = await readFile(file, 'utf8')
    const twice = await apply([{ op: 'addLoop', home: 'Tests', end: 'Tests' }])
    expect(twice.code).not.toBe(EXIT.ok)
    expect(twice.err).toContain('ops[0] (addLoop): a loop goes from one shape out to another and back. To connect "Tests" (n2) to itself, use "connect" with "from" and "to" the same.')
    expect((await apply([{ op: 'addLoop', home: 'Coding agent', end: 'Tests' }])).err).toContain('ops[0] (addLoop): there is already a loop from "Coding agent" (n1) to "Tests" (n2) (h1).')
    expect(await readFile(file, 'utf8')).toBe(before)
  })

  it('outline lists a loop under the shape it starts from, with the id that removes it', async () => {
    await apply([{ op: 'connect', from: 'Coding agent', to: 'Review' }, { op: 'addLoop', home: 'Coding agent', end: 'Tests' }])
    const outline = (await superglass(['outline', file])).out
    expect(outline).toContain('  n1 "Coding agent" [roundedBox] at 0,0\n    -> n3 "Review" (e1)\n    loop to n2 "Tests" and back (h1)\n  n2 "Tests"')
    expect((await apply([{ op: 'removeLoop', loop: 'h1' }])).code).toBe(EXIT.ok)
    expect((await superglass(['outline', file])).out).not.toContain('loop to')
  })

  it('apply makes a loop of five shapes from one operation and says the trip; outline and show read it back', async () => {
    const added = await apply([{ op: 'addShape', label: 'Lint' }, { op: 'addShape', label: 'Build' }, { op: 'addLoop', home: 'Coding agent', end: 'Tests', out: ['Lint', 'Build'], back: ['Review'] }])
    expect(added.err).toBe('')
    expect(added.code).toBe(EXIT.ok)
    expect(added.out).toContain('Added a loop from "Coding agent" by "Lint", "Build" to "Tests" and back by "Review" (h1)')
    expect((await superglass(['outline', file])).out).toContain('\n    loop by n4 "Lint", n5 "Build" to n2 "Tests" and back by n3 "Review" (h1)\n')
    const LISTS = '      "out": ["n4", "n5"],\n      "back": ["n3"]\n'
    expect((await superglass(['show', file])).out).toContain(LISTS)
    expect(await readFile(file, 'utf8')).toContain(LISTS)
    expect((await saved()).loops).toEqual({ h1: { id: 'h1', home: 'n1', end: 'n2', color: '#41e0ff', out: ['n4', 'n5'], back: ['n3'] } })
  })

  it('a list that cannot stand is refused word for word, and the file keeps its bytes: an earlier operation of the batch is not kept', async () => {
    await apply([{ op: 'addShape', kind: 'zone', label: 'Stage' }])
    const before = await readFile(file, 'utf8')
    const refused = await apply([{ op: 'addShape', label: 'Extra' }, { op: 'addLoop', home: 'Coding agent', end: 'Tests', out: ['Review', 'Stage'] }])
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain('ops[1] (addLoop): "out[1]" is "Stage" (n4), a zone: a loop passes no zone.')
    expect(await readFile(file, 'utf8')).toBe(before)
  })

  it('apply --help all lists the two lists of addLoop, with the most shapes that they name', async () => {
    const help = (await superglass(['apply', '--help', 'all'])).out
    expect(help).toContain('out, back (lists of the shapes passed on the trip out and on the trip back, in order, each by id or label; 6 at the most in all)')
  })

  it('apply --help all lists the three operations with their fields', async () => {
    const help = (await superglass(['apply', '--help', 'all'])).out
    expect(help).toContain('addLoop: add a loop: a thing of its own that runs from one shape (its home) out to another (its end) and back; it is not a connector.')
    expect(help).toContain('loop! (id or {home, end}), home, end (another shape), out, back (a list replaces that list, an empty one empties it), color, outLabel, backLabel (the text on the way out and on the way back; null takes it away), wide (as in addLoop; null gives the usual width again), hidden: "out", "back" or "none" (the trip that is not drawn; "none" draws both again), reverse: true (swaps home with end and out with back; not together with any of the four)')
    expect(help).toContain('removeLoop: remove a loop.')
  })
})

describe('the points that bend a side of a loop, on the command line', () => {
  it('apply lays a point on a side, outline says it back, and what cannot stand is refused by its place', async () => {
    expect((await apply([{ op: 'addLoop', home: 'Coding agent', end: 'Tests' }])).code).toBe(EXIT.ok)
    const bent = await apply([{ op: 'updateLoop', loop: 'h1', outBends: [{ at: 0.4, by: 2.5 }] }])
    expect(bent.code).toBe(EXIT.ok)
    expect(bent.out).toContain('Updated the loop (h1): outBends [{"at":0.4,"by":2.5}]\n')
    expect((await superglass(['outline', file])).out).toContain('\n    loop to n2 "Tests" and back (h1), outBends [{"at":0.4,"by":2.5}]\n')
    expect((await saved()).loops.h1.outBends).toEqual([{ at: 0.4, by: 2.5 }])
    const refused = await apply([{ op: 'updateLoop', loop: 'h1', backBends: [{ at: 0.05, by: 1 }] }])
    expect(refused.code).not.toBe(EXIT.ok)
    expect(refused.err).toContain('"backBends[0].at" must be from 0.1465 to 0.8535, not 0.05.')
    expect((await saved()).loops.h1.backBends).toBeUndefined()
  })

  it('apply --help all says the two fields of updateLoop with their bounds', async () => {
    const help = (await superglass(['apply', '--help', 'all'])).out
    expect(help).toContain('outBends, backBends (the points that bend the way out and the way back: a list of {at, by} replaces the points of that side, null or [] makes it plain again;')
    expect(help).toContain('at, from 0.1465 to 0.8535,')
    expect(help).toContain('6 a side at the most')
  })
})
