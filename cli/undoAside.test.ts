import { chmodSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { earlierStateMovedAside, earlierStateNotMoved, earlierStateNotOpened } from '../server/history'
import { LIMITS } from '../src/model/validate'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/*
 * An undo of a file by its path whose newest earlier state is longer than a drawing file may be: the state is
 * moved aside in the folder of the earlier states, under a name that the command makes, and the undo is refused
 * in a sentence that names that file. The drawings are small: the length of a drawing file is lowered in memory
 * to one character under the state. And one whose newest earlier state may not be read: it is refused in a
 * sentence of its own, and nothing is moved or removed.
 */

const NOTHING_HELD_BACK = process.platform === 'win32' || process.getuid?.() === 0
const REAL = LIMITS.text
const aside = (number: number): string => `too-long-to-undo-${number}.json.aside`
const ASIDE = aside(1)
/** A quote, a less-than sign, the escape character and a space, as a file name may hold them. */
const MARKS = [34, 60, 27, 32].map((point) => String.fromCharCode(point)).join('')

let root: string

/** Runs the command in this process, in a folder of the row's own: its exit and what it wrote to the error stream and to the output. */
async function superglass(...args: string[]): Promise<{ code: number; err: string; out: string }> {
  const err: string[] = []
  const out: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: path.join(root, 'home') }
  return { code: await run(args, io), err: err.join('\n'), out: out.join('\n') }
}

/** A drawing of one shape under that name, with its one earlier state: the file, the folder of its states and the file of that state. */
async function drawingWithOneState(name: string): Promise<{ file: string; states: string; state: string }> {
  const file = path.join(root, `${name}.superglass.json`)
  expect((await superglass('new', 'Line', '--file', file)).code).toBe(EXIT.ok)
  const ops = path.join(root, 'first.ops.json')
  writeFileSync(ops, JSON.stringify([{ op: 'addShape', label: 'First' }]))
  expect((await superglass('apply', file, ops)).code).toBe(EXIT.ok)
  const states = path.join(root, '.history', name)
  return { file, states, state: path.join(states, readdirSync(states)[0]) }
}

/** Such a drawing whose one earlier state is laid longer than a drawing file may be, with the text of that state. */
async function drawingWithTooLongState(name: string): Promise<{ file: string; states: string; tooLong: string }> {
  const { file, states } = await drawingWithOneState(name)
  return { file, states, tooLong: newestTooLong(states) }
}

/** Lays the newest earlier state of that folder longer than a drawing file may be, and answers its text. */
function newestTooLong(states: string): string {
  const state = path.join(states, readdirSync(states).filter((name) => name.endsWith('.json')).sort().at(-1) ?? '')
  const tooLong = JSON.stringify({ ...JSON.parse(readFileSync(state, 'utf8')), name: 'Kept '.repeat(4000) })
  writeFileSync(state, tooLong)
  ;(LIMITS as { text: number }).text = tooLong.length - 1
  return tooLong
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-undo-aside-'))
})

afterEach(async () => {
  ;(LIMITS as { text: number }).text = REAL
  await rm(root, { recursive: true, force: true })
})

describe('an undo of a file by its path whose newest earlier state is longer than a drawing file may be', () => {
  it.each([
    ['a plain name', 'line'],
    ['marks in its name', `li${MARKS}ne`],
  ])('is refused for a file with %s: the state lies aside to the byte, the sentence names that file alone, the drawing is as it was, and the next undo finds no state', async (_what, name) => {
    const { file, states, tooLong } = await drawingWithTooLongState(name)
    const drawing = readFileSync(file, 'utf8')

    const refused = await superglass('undo', file)
    expect([refused.code, refused.err]).toEqual([EXIT.refused, `superglass: ${earlierStateMovedAside(ASIDE)}`])
    expect([readdirSync(states), readFileSync(path.join(states, ASIDE), 'utf8'), readFileSync(file, 'utf8')]).toEqual([[ASIDE], tooLong, drawing])
    expect([34, 60, 27].some((point) => refused.err.includes(String.fromCharCode(point)))).toBe(false)
    expect([refused.err.includes(path.sep), /^[ -~]+$/.test(refused.err)]).toEqual([false, true])

    const again = await superglass('undo', file)
    expect([again.code, again.err.includes('There is nothing to undo')]).toEqual([EXIT.refused, true])
  })

  it('moves the state once where two undos of the file are asked at once, and neither ends as a failure', async () => {
    const { file, states, tooLong } = await drawingWithTooLongState('line')

    const both = await Promise.all([superglass('undo', file), superglass('undo', file)])
    expect(both.map(({ code }) => code)).toEqual([EXIT.refused, EXIT.refused])
    expect(both.filter(({ err }) => err === `superglass: ${earlierStateMovedAside(ASIDE)}`).length).toBeGreaterThanOrEqual(1)
    expect([readdirSync(states), readFileSync(path.join(states, ASIDE), 'utf8')]).toEqual([[ASIDE], tooLong])
  })

  it('moves the state once where six undos of the file are asked at once with two states moved aside before it: it lies under one name, no answer says that it was removed, and none ends as a failure', async () => {
    const { file, states } = await drawingWithOneState('line')
    const ops = path.join(root, 'more.ops.json')
    writeFileSync(ops, JSON.stringify([{ op: 'addShape', label: 'More' }]))
    for (const number of [1, 2]) {
      expect((await superglass('apply', file, ops)).code).toBe(EXIT.ok)
      newestTooLong(states)
      expect((await superglass('undo', file)).err).toBe(`superglass: ${earlierStateMovedAside(aside(number))}`)
    }
    const tooLong = newestTooLong(states)

    const all = await Promise.all(Array.from({ length: 6 }, () => superglass('undo', file)))
    expect(all.map(({ code }) => code)).toEqual(Array.from({ length: 6 }, () => EXIT.refused))
    expect(all.filter(({ err }) => err.includes('removed'))).toEqual([])
    expect([readdirSync(states).sort(), readFileSync(path.join(states, aside(3)), 'utf8')]).toEqual([[aside(1), aside(2), aside(3)], tooLong])
  })

  it.skipIf(NOTHING_HELD_BACK)('is refused in a folder of earlier states that cannot be written to: the state stays where it is, and the sentence says so', async () => {
    const { file, states, tooLong } = await drawingWithTooLongState('line')
    const before = readdirSync(states)
    chmodSync(states, 0o555)

    const refused = await superglass('undo', file)
    chmodSync(states, 0o755)
    expect([refused.code, refused.err]).toEqual([EXIT.refused, `superglass: ${earlierStateNotMoved('EACCES')}`])
    expect([readdirSync(states), readFileSync(path.join(states, before[0]), 'utf8')]).toEqual([before, tooLong])
  })
})

describe.skipIf(NOTHING_HELD_BACK)('an undo of a file by its path whose newest earlier state may not be read', () => {
  it('is refused in one sentence with the short name of the refusal, and again when it is asked again: the drawing and its earlier state are as they were, and the same undo is taken once the state may be read', async () => {
    const { file, states, state } = await drawingWithOneState('line')
    const [drawing, kept, held] = [readFileSync(file, 'utf8'), readdirSync(states), readFileSync(state, 'utf8')]
    chmodSync(state, 0o000)

    const refused = await superglass('undo', file)
    const again = await superglass('undo', file)
    chmodSync(state, 0o644)
    expect([refused.code, refused.err]).toEqual([EXIT.refused, `superglass: ${earlierStateNotOpened('EACCES')}`])
    expect([again.code, again.err]).toEqual([refused.code, refused.err])
    expect([readFileSync(file, 'utf8'), readdirSync(states), readFileSync(state, 'utf8')]).toEqual([drawing, kept, held])

    expect((await superglass('undo', file)).code).toBe(EXIT.ok)
    expect([readdirSync(states), readFileSync(file, 'utf8').includes('First')]).toEqual([[], false])
  })
})

describe('an earlier state that an undo of a file by its path moved aside', () => {
  it('is read as the drawing that it was once a copy of it on one line lies outside the folder of the earlier states, and is refused as it lies', async () => {
    const { file, states } = await drawingWithOneState('line')
    const ops = path.join(root, 'second.ops.json')
    writeFileSync(ops, JSON.stringify([{ op: 'addShape', label: 'Second' }]))
    expect((await superglass('apply', file, ops)).code).toBe(EXIT.ok)
    const state = path.join(states, readdirSync(states).sort().at(-1) ?? '')
    const onManyLines = JSON.stringify(JSON.parse(readFileSync(state, 'utf8')), null, 10)
    writeFileSync(state, onManyLines)
    ;(LIMITS as { text: number }).text = onManyLines.length - 1
    expect(readFileSync(file, 'utf8').length).toBeLessThan(onManyLines.length)

    expect((await superglass('undo', file)).err).toBe(`superglass: ${earlierStateMovedAside(ASIDE)}`)
    const moved = path.join(states, ASIDE)
    const copy = path.join(root, 'back.superglass.json')
    writeFileSync(copy, JSON.stringify(JSON.parse(readFileSync(moved, 'utf8'))))

    const read = await superglass('outline', copy)
    expect([read.code, read.out.includes('First'), read.out.includes('Second')]).toEqual([EXIT.ok, true, false])
    expect((await superglass('outline', moved)).code).toBe(EXIT.refused)
    expect(readdirSync(states).filter((name) => name.endsWith('.json'))).toHaveLength(1)
  })
})
