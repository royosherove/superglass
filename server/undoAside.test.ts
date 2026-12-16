import { chmodSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDocument } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { LIMITS } from '../src/model/validate'
import { EARLIER_STATE_TOO_LONG_NOT_KEPT, earlierStateMovedAside, earlierStateNotMoved, earlierStateNotOpened } from './history'
import { Workspace } from './workspace'

/*
 * An undo of a drawing in a workspace whose newest earlier state is longer than a drawing file may be: the state
 * is moved aside in the folder of the earlier states, under a name that the server makes, and the undo is
 * refused in a sentence that names that file. The drawings are small: the length of a drawing file is lowered in
 * memory to one character under the state. And one whose newest earlier state cannot be opened: it is refused
 * in a sentence of its own, and nothing is moved or removed. What the system answers to a second name for a file
 * and to the opening of one is told where a row needs an answer that it cannot bring about.
 */

const system = vi.hoisted(() => ({
  beforeSecondName: undefined as ((name: string) => void) | undefined,
  beforeOpen: undefined as ((file: string) => void) | undefined,
}))

vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>()
  const link: typeof real.link = async (existing, second) => {
    system.beforeSecondName?.(String(second))
    return real.link(existing, second)
  }
  const open: typeof real.open = async (file, ...how) => {
    system.beforeOpen?.(String(file))
    return real.open(file, ...how)
  }
  return { ...real, link, open }
})

const NOTHING_HELD_BACK = process.platform === 'win32' || process.getuid?.() === 0
const REAL = LIMITS.text
const aside = (number: number): string => `too-long-to-undo-${number}.json.aside`

let dir: string
let states: string
let workspace: Workspace

const kept = (): string[] => readdirSync(states).sort()
const newest = (): string => path.join(states, kept().filter((name) => name.endsWith('.json')).at(-1) ?? '')
const names = (doc: ArchDocument): string[] => Object.values(doc.nodes).map((node) => node.label)

/** Lays a state that is longer than a drawing file may be as the newest earlier state, and answers its text. */
function newestTooLong(mark = ''): string {
  const tooLong = JSON.stringify({ ...JSON.parse(readFileSync(newest(), 'utf8')), name: `${mark}${'Kept '.repeat(4000)}` })
  writeFileSync(newest(), tooLong)
  ;(LIMITS as { text: number }).text = 20_000
  return tooLong
}

/** What an undo was refused with: its code, its status and its sentence. */
const refusal = (): Promise<unknown> =>
  workspace.undo('line').then(
    () => 'taken',
    ({ code, status, message }: { code: unknown; status: unknown; message: unknown }) => [code, status, message],
  )

beforeEach(async () => {
  system.beforeSecondName = undefined
  system.beforeOpen = undefined
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-undo-aside-'))
  states = path.join(dir, '.history', 'line')
  workspace = new Workspace(dir)
  await workspace.create({ id: 'line', document: createDocument('Line') })
  for (const label of ['First', 'Second', 'Third', 'Fourth', 'Fifth']) await workspace.applyOps('line', [{ op: 'addShape', label }])
})

afterEach(async () => {
  ;(LIMITS as { text: number }).text = REAL
  chmodSync(states, 0o755)
  await rm(dir, { recursive: true, force: true })
})

describe('an undo of a drawing in a workspace whose newest earlier state is longer than a drawing file may be', () => {
  it('keeps three such states aside, numbered as they came: a fourth is removed, and its sentence says so and names no file', async () => {
    const moved = [newestTooLong('1'), '', '']
    expect(await refusal()).toEqual(['invalid', 400, earlierStateMovedAside(aside(1))])
    moved[1] = newestTooLong('2')
    expect(await refusal()).toEqual(['invalid', 400, earlierStateMovedAside(aside(2))])
    moved[2] = newestTooLong('3')
    expect(await refusal()).toEqual(['invalid', 400, earlierStateMovedAside(aside(3))])
    newestTooLong('4')
    expect(await refusal()).toEqual(['invalid', 400, EARLIER_STATE_TOO_LONG_NOT_KEPT])

    expect(kept().filter((name) => !name.endsWith('.json'))).toEqual([aside(1), aside(2), aside(3)])
    expect([1, 2, 3].map((number) => readFileSync(path.join(states, aside(number)), 'utf8'))).toEqual(moved)
    expect(kept().filter((name) => name.endsWith('.json'))).toHaveLength(1)
    const undone = await workspace.undo('line')
    expect([names(undone.document), undone.remaining]).toEqual([[], 0])
  })

  it('says nothing of the name that the state lay under, and no path, in a sentence of plain letters', async () => {
    const marks = [34, 60, 27, 32].map((point) => String.fromCharCode(point)).join('')
    writeFileSync(path.join(states, `9${marks}.json`), readFileSync(newest(), 'utf8'))
    newestTooLong()

    const [, , said] = (await refusal()) as [unknown, unknown, string]
    expect(said).toBe(earlierStateMovedAside(aside(1)))
    expect([34, 60, 27].some((point) => said.includes(String.fromCharCode(point)))).toBe(false)
    expect([said.includes(path.sep), said.includes('line'), /^[ -~]+$/.test(said)]).toEqual([false, false, true])
    expect(kept()).toContain(aside(1))
    expect(kept()).not.toContain(`9${marks}.json`)
  })

  it.each([
    ['moved', earlierStateMovedAside(aside(999_999_999))],
    ['removed, as three lie aside', EARLIER_STATE_TOO_LONG_NOT_KEPT],
    ['left where it is', earlierStateNotMoved('ENAMETOOLONG')],
    ['not opened', earlierStateNotOpened('ENAMETOOLONG')],
  ])('says in at most 300 plain letters that the state was %s', (_what, said) => {
    expect([said.length <= 300, /^[ -~]+$/.test(said)]).toEqual([true, true])
  })

  it('takes the number after the largest that stands there, whatever stands under it: a link, a folder and a file of another hand are left as they are', async () => {
    const outside = path.join(dir, 'outside.txt')
    writeFileSync(outside, 'outside')
    symlinkSync(outside, path.join(states, aside(1)))
    mkdirSync(path.join(states, aside(2)))
    writeFileSync(path.join(states, aside(3)), 'of another hand')
    writeFileSync(path.join(states, 'too-long-to-undo-12345678901.json.aside'), 'no name of that form')
    const tooLong = newestTooLong()

    expect(await refusal()).toEqual(['invalid', 400, earlierStateMovedAside(aside(4))])
    expect(readFileSync(path.join(states, aside(4)), 'utf8')).toBe(tooLong)
    expect([lstatSync(path.join(states, aside(1))).isSymbolicLink(), lstatSync(path.join(states, aside(2))).isDirectory()]).toEqual([true, true])
    expect([readFileSync(outside, 'utf8'), readFileSync(path.join(states, aside(3)), 'utf8')]).toEqual(['outside', 'of another hand'])
  })

  it('writes over no name that is laid between its look at the folder and the move: it looks again and takes the next number', async () => {
    const outside = path.join(dir, 'outside.txt')
    writeFileSync(outside, 'outside')
    const tooLong = newestTooLong()
    system.beforeSecondName = (name) => {
      system.beforeSecondName = undefined
      symlinkSync(outside, name)
    }

    expect(await refusal()).toEqual(['invalid', 400, earlierStateMovedAside(aside(2))])
    expect([lstatSync(path.join(states, aside(1))).isSymbolicLink(), readFileSync(outside, 'utf8')]).toEqual([true, 'outside'])
    expect(readFileSync(path.join(states, aside(2)), 'utf8')).toBe(tooLong)
  })

  it('leaves the state where it is where the system gives no second name for a file, and says so with the short name of the refusal', async () => {
    newestTooLong()
    const before = kept()
    system.beforeSecondName = () => {
      throw Object.assign(new Error('told'), { code: 'EPERM' })
    }

    expect(await refusal()).toEqual(['invalid', 400, earlierStateNotMoved('EPERM')])
    expect(await refusal()).toEqual(['invalid', 400, earlierStateNotMoved('EPERM')])
    expect(kept()).toEqual(before)

    system.beforeSecondName = undefined
    expect(await refusal()).toEqual(['invalid', 400, earlierStateMovedAside(aside(1))])
  })

  it.skipIf(NOTHING_HELD_BACK)('leaves the state where it is in a folder that cannot be written to: the undo is refused, and nothing is removed', async () => {
    const tooLong = newestTooLong()
    const before = kept()
    chmodSync(states, 0o555)

    expect(await refusal()).toEqual(['invalid', 400, earlierStateNotMoved('EACCES')])
    expect([kept(), readFileSync(newest(), 'utf8')]).toEqual([before, tooLong])
  })

  it('moves the state once where ten undos are asked at once: the others go on as undos after it do', async () => {
    const tooLong = newestTooLong()
    const states5 = kept().length

    const answers = await Promise.all(Array.from({ length: 10 }, refusal))
    expect(answers.filter((answer) => Array.isArray(answer) && answer[2] === earlierStateMovedAside(aside(1)))).toHaveLength(1)
    expect(answers.filter((answer) => answer === 'taken')).toHaveLength(states5 - 1)
    expect(answers.filter((answer) => Array.isArray(answer) && String(answer[2]).startsWith('There is nothing to undo'))).toHaveLength(10 - states5)
    expect([kept(), readFileSync(path.join(states, aside(1)), 'utf8')]).toEqual([[aside(1)], tooLong])
  })
})

describe('an undo of a drawing in a workspace whose newest earlier state cannot be opened', () => {
  /** Every earlier state with what it holds. */
  const held = (): Array<[name: string, text: string]> => kept().map((name) => [name, readFileSync(path.join(states, name), 'utf8')])

  /** Tells the opening of that file that the system refuses it. */
  const refuseToOpen = (state: string): void => {
    system.beforeOpen = (file) => {
      if (file === state) throw Object.assign(new Error('told'), { code: 'EACCES' })
    }
  }

  it('is refused in one sentence with the short name of the refusal, and again when it is asked again: every earlier state is as it was, nothing is told, and the same undo is taken once the file can be read', async () => {
    const before = held()
    const { revision } = await workspace.get('line')
    const told: unknown[] = []
    const stop = workspace.onChange((event) => told.push(event))
    refuseToOpen(newest())

    expect(await refusal()).toEqual(['invalid', 400, earlierStateNotOpened('EACCES')])
    expect(await refusal()).toEqual(['invalid', 400, earlierStateNotOpened('EACCES')])
    stop()
    expect([told, held(), (await workspace.get('line')).revision]).toEqual([[], before, revision])

    system.beforeOpen = undefined
    const undone = await workspace.undo('line')
    expect([names(undone.document), undone.remaining]).toEqual([['First', 'Second', 'Third', 'Fourth'], 4])
  })

  it.skipIf(NOTHING_HELD_BACK)('is refused the same way for a file that may not be read, and taken once it may', async () => {
    const state = newest()
    chmodSync(state, 0o000)

    expect(await refusal()).toEqual(['invalid', 400, earlierStateNotOpened('EACCES')])
    expect(kept()).toHaveLength(5)

    chmodSync(state, 0o644)
    expect((await workspace.undo('line')).remaining).toBe(4)
  })

  it('goes to the state before it where the newest state is gone at the moment that it is opened', async () => {
    const state = newest()
    system.beforeOpen = (file) => {
      if (file !== state) return
      system.beforeOpen = undefined
      rmSync(state)
    }

    const undone = await workspace.undo('line')
    expect([names(undone.document), undone.remaining]).toEqual([['First', 'Second', 'Third'], 3])
  })
})
