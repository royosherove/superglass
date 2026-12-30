import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { shutDrawingMovedAside } from '../server/history'
import { shapesNamed } from '../src/api/testing/large'
import { LIMITS, serializeDocument } from '../src/model/validate'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/*
 * An undo of a file by its path that holds one shape more than a drawing may, as an older version could write
 * it, with one earlier state beside it: the command steps back to that state and the file that was too large
 * lies aside among the earlier states, to the byte. The file is made in memory, once.
 */

const ASIDE = 'too-large-to-open-1.json.aside'

let tooLarge: string
let root: string
let file: string
let states: string

/** Runs the command in this process, in the folder of the row: its exit and what it wrote to the error stream and to the output. */
async function superglass(...args: string[]): Promise<{ code: number; err: string; out: string }> {
  const err: string[] = []
  const out: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: path.join(root, 'home') }
  return { code: await run(args, io), err: err.join('\n'), out: out.join('\n') }
}

beforeAll(() => {
  tooLarge = serializeDocument(shapesNamed(LIMITS.nodes + 1, 'n'))
})

/** A drawing of one shape with its one earlier state, of none. */
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-undo-shut-'))
  file = path.join(root, 'line.superglass.json')
  expect((await superglass('new', 'Line', '--file', file)).code).toBe(EXIT.ok)
  const ops = path.join(root, 'first.ops.json')
  writeFileSync(ops, JSON.stringify([{ op: 'addShape', label: 'First' }]))
  expect((await superglass('apply', file, ops)).code).toBe(EXIT.ok)
  states = path.join(root, '.history', 'line')
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('an undo of a file by its path that is too large to open', () => {
  it('steps back to the earlier state and says where the file that was too large lies: that file holds its bytes, and the drawing is read again', async () => {
    writeFileSync(file, tooLarge)
    const undone = await superglass('undo', file)
    expect([undone.code, undone.err, undone.out.endsWith(shutDrawingMovedAside(ASIDE))]).toEqual([EXIT.ok, '', true])
    expect([readdirSync(states), readFileSync(path.join(states, ASIDE), 'utf8') === tooLarge]).toEqual([[ASIDE], true])
    expect(Object.keys(JSON.parse(readFileSync(file, 'utf8')).nodes)).toEqual([])
    expect((await superglass('undo', file)).err).toContain('There is nothing to undo')
  })

  it('is said as the way out by a batch on the file while an earlier state is kept, and no more once the undo took it', async () => {
    writeFileSync(file, tooLarge)
    const ops = path.join(root, 'first.ops.json')
    const refused = await superglass('apply', file, ops)
    expect([refused.code, refused.err.endsWith('more than the 20,000 Superglass can open. An undo steps back to the drawing as it was before. Nothing was changed.')]).toEqual([EXIT.refused, true])

    expect((await superglass('undo', file)).code).toBe(EXIT.ok)
    writeFileSync(file, tooLarge)
    const alone = await superglass('apply', file, ops)
    expect([alone.code, alone.err.endsWith('more than the 20,000 Superglass can open. Nothing was changed.')]).toEqual([EXIT.refused, true])
  })

  it('is refused as today where the file is no drawing: nothing is moved', async () => {
    writeFileSync(file, 'not a drawing {')
    const before = readdirSync(states)
    const refused = await superglass('undo', file)
    expect([refused.code, refused.err.includes('cannot be opened')]).toEqual([EXIT.refused, true])
    expect([readdirSync(states), readFileSync(file, 'utf8')]).toEqual([before, 'not a drawing {'])
  })
})

describe('an undo of a file by its path that is read whose newest earlier state is too large to open', () => {
  it('moves that state aside to the byte, says where it lies and leaves the file as it was; the undo after it finds no state before', async () => {
    writeFileSync(path.join(states, readdirSync(states)[0]), tooLarge)
    const drawing = readFileSync(file, 'utf8')
    const refused = await superglass('undo', file)
    const said = `The drawing was not changed: its newest earlier state was too large to open and was moved aside as ${ASIDE} among its earlier states, under .history beside the drawing; undo again to go back to the state before it, where one is kept.`
    expect([refused.code, refused.out, refused.err.endsWith(said)]).toEqual([EXIT.refused, '', true])
    expect([readdirSync(states), readFileSync(path.join(states, ASIDE), 'utf8') === tooLarge, readFileSync(file, 'utf8') === drawing]).toEqual([[ASIDE], true, true])
    expect((await superglass('undo', file)).err).toContain('There is nothing to undo')
  })
})
