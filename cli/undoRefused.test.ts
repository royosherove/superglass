import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { drawingTooLong } from '../src/api/tooLongSaid'
import { EARLIER_STATE_NOT_READ } from '../server/history'
import type { ArchDocument } from '../src/model/types'
import type { WrittenTooLong } from '../src/model/validate'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/*
 * A file by its path that would be written longer than a drawing file may be, by an undo and by a kept run: the
 * command is refused, the file and its earlier states are what they were, and the same undo is taken once the
 * drawing fits. The drawings are small: the question of how long a file would be is told to answer a length once.
 * An undo whose newest earlier state is no drawing is refused in one sentence and that state is removed.
 */

const question = vi.hoisted(() => ({ next: undefined as WrittenTooLong | undefined }))

vi.mock('../src/model/validate', async (original) => {
  const real = await original<typeof import('../src/model/validate')>()
  const writtenTooLong = (doc: ArchDocument): WrittenTooLong | undefined => {
    const told = question.next
    question.next = undefined
    return told ?? real.writtenTooLong(doc)
  }
  return { ...real, writtenTooLong }
})

const OPS = path.resolve(__dirname, '../skills/superglass/examples/ticket-line.ops.json')
const STORY = path.resolve(__dirname, '../skills/superglass/examples/ticket-line.scenario.json')
const FOUND: WrittenTooLong = { characters: 106_485_905, moreThan: false }

let root: string
let file: string

/** Runs the command in this process, in a folder of the row's own: its exit and what it wrote to the error stream. */
async function superglass(...args: string[]): Promise<{ code: number; err: string }> {
  const err: string[] = []
  const io: Io = { out: () => undefined, err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: path.join(root, 'home') }
  return { code: await run(args, io), err: err.join('\n') }
}

/** Every file under the folder, by its path from it, with what it holds. */
function held(folder = root, under = ''): Array<[name: string, text: string]> {
  return readdirSync(folder, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => (entry.isDirectory() ? held(path.join(folder, entry.name), `${under}${entry.name}/`) : [[`${under}${entry.name}`, readFileSync(path.join(folder, entry.name), 'utf8')] as [string, string]]))
}

const earlierStates = (): string[] => held().map(([name]) => name).filter((name) => name.startsWith('.history/'))

beforeEach(async () => {
  question.next = undefined
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-undo-refused-'))
  file = path.join(root, 'line.superglass.json')
  expect((await superglass('new', 'Line', '--file', file, '--from-ops', OPS)).code).toBe(EXIT.ok)
  expect((await superglass('scenario', file, 'Story', '--from', STORY)).code).toBe(EXIT.ok)
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('a file by its path that would be written longer than a drawing file may be', () => {
  it('is not written by an undo, which keeps its earlier state: the same undo is taken once the drawing fits', async () => {
    const before = held()
    expect(earlierStates()).toHaveLength(1)

    question.next = FOUND
    const refused = await superglass('undo', file)
    expect([refused.code, refused.err]).toEqual([EXIT.refused, `superglass: ${drawingTooLong(FOUND)}`])
    expect(held()).toEqual(before)

    expect((await superglass('undo', file)).code).toBe(EXIT.ok)
    expect(earlierStates()).toEqual([])
    expect(readFileSync(file, 'utf8')).not.toContain('"Story"')
  })

  it('is not written by a run that is kept: nothing is kept', async () => {
    const before = held()

    question.next = FOUND
    const refused = await superglass('run', file, 'Story', '--keep', 'first try')
    expect([refused.code, refused.err]).toEqual([EXIT.refused, `superglass: ${drawingTooLong(FOUND)}`])
    expect(held()).toEqual(before)

    expect((await superglass('run', file, 'Story', '--keep', 'first try')).code).toBe(EXIT.ok)
    expect(readFileSync(file, 'utf8')).toContain('"first try"')
  })

  it('is not changed by an undo whose newest earlier state is no drawing: one sentence says that the state was removed, and the next undo finds none', async () => {
    const [state] = earlierStates()
    writeFileSync(path.join(root, state), 'no drawing')
    const drawing = readFileSync(file, 'utf8')

    const refused = await superglass('undo', file)
    expect([refused.code, refused.err]).toEqual([EXIT.refused, `superglass: ${EARLIER_STATE_NOT_READ}`])
    expect([readFileSync(file, 'utf8'), earlierStates()]).toEqual([drawing, []])

    const again = await superglass('undo', file)
    expect([again.code, again.err.includes('There is nothing to undo')]).toEqual([EXIT.refused, true])
  })
})
