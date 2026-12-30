import { chmodSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { shapesNamed } from '../src/api/testing/large'
import { LIMITS, serializeDocument } from '../src/model/validate'
import { earlierStateTooLargeMovedAside, SHUT_DRAWING_NOT_KEPT_ASIDE, shutDrawingMovedAside } from './history'
import { Workspace, WorkspaceError } from './workspace'

/*
 * A drawing of a workspace whose file holds one shape more than a drawing may, as an older version could write
 * it, with one earlier state beside it: an undo steps back to that state and the file that was too large lies
 * aside among the earlier states, to the byte. The file is made in memory, once.
 */

const aside = (number: number): string => `too-large-to-open-${number}.json.aside`
/** The sentence of the reader, with which every door refuses the drawing. */
const TOO_LARGE = `big.superglass.json cannot be opened: This diagram has 20,001 shapes, more than the 20,000 Superglass can open.`
/** What the refusal ends with where an earlier state of the drawing is kept. */
const WAY_OUT = ' An undo steps back to the drawing as it was before.'

let tooLarge: string
let dir: string
let workspace: Workspace
let file: string
let states: string

beforeAll(() => {
  tooLarge = serializeDocument(shapesNamed(LIMITS.nodes + 1, 'n'))
})

/** A drawing of two shapes with its one earlier state, of one shape. */
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-workspace-shut-'))
  workspace = new Workspace(dir)
  await workspace.create({ id: 'big', document: shapesNamed(1, 'n') })
  await workspace.applyOps('big', [{ op: 'addShape', id: 'second', label: 'Second' }])
  file = path.join(dir, 'big.superglass.json')
  states = path.join(dir, '.history', 'big')
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

/** What an ask is refused with: its code and its sentence. */
async function refused(ask: Promise<unknown>): Promise<{ code?: string; message: string }> {
  try {
    await ask
  } catch (error) {
    return { code: error instanceof WorkspaceError ? error.code : undefined, message: (error as Error).message }
  }
  throw new Error('It was not refused.')
}

/** The folder of the workspace and the folder of the earlier states, name by name with the bytes of each file. */
const lying = (): Array<[string, string]> =>
  [dir, states].flatMap((folder) => readdirSync(folder, { withFileTypes: true }).filter((entry) => entry.isFile()).map((entry): [string, string] => [entry.name, readFileSync(path.join(folder, entry.name), 'utf8')]))

describe('an undo of a drawing of a workspace whose file is too large to open', () => {
  it('steps back to the earlier state: the answer names the file that was moved aside, which holds the bytes of the file that was too large, and the drawing is read again', async () => {
    writeFileSync(file, tooLarge)
    expect(await refused(workspace.get('big'))).toEqual({ code: 'unreadable', message: expect.stringContaining(TOO_LARGE) })

    const undone = await workspace.undo('big')
    expect([Object.keys(undone.document.nodes).length, undone.remaining, undone.note]).toEqual([1, 0, shutDrawingMovedAside(aside(1))])
    expect([readdirSync(states), readFileSync(path.join(states, aside(1)), 'utf8') === tooLarge]).toEqual([[aside(1)], true])
    expect([undone.note?.includes(path.sep), undone.note?.includes('big')]).toEqual([false, false])

    const read = await workspace.get('big')
    expect([Object.keys(read.document.nodes).length, read.revision]).toEqual([1, undone.revision])
    expect((await refused(workspace.undo('big'))).message).toContain('There is nothing to undo')
  })

  it('takes the first number that no file aside has, and writes over none', async () => {
    writeFileSync(path.join(states, aside(1)), 'of an undo before')
    writeFileSync(file, tooLarge)
    expect((await workspace.undo('big')).note).toBe(shutDrawingMovedAside(aside(2)))
    expect([readFileSync(path.join(states, aside(1)), 'utf8'), readFileSync(path.join(states, aside(2)), 'utf8') === tooLarge]).toEqual(['of an undo before', true])
  })

  it('is refused where three such files lie aside already: nothing is moved, removed or written', async () => {
    for (const number of [1, 2, 3]) writeFileSync(path.join(states, aside(number)), `aside ${number}`)
    writeFileSync(file, tooLarge)
    const before = lying()
    expect(await refused(workspace.undo('big'))).toEqual({ code: 'invalid', message: SHUT_DRAWING_NOT_KEPT_ASIDE })
    expect(lying()).toEqual(before)
  })

  it('is refused as the drawing is where no earlier state is kept, and where the caller names a revision: nothing is moved', async () => {
    writeFileSync(file, tooLarge)
    const before = lying()
    expect(await refused(workspace.undo('big', { ifRevision: 2 }))).toEqual({ code: 'unreadable', message: expect.stringContaining(TOO_LARGE) })
    expect(lying()).toEqual(before)

    const alone = path.join(dir, 'alone.superglass.json')
    writeFileSync(alone, tooLarge)
    expect((await refused(workspace.undo('alone'))).code).toBe('unreadable')
    expect([readFileSync(alone, 'utf8') === tooLarge, readdirSync(path.join(dir, '.history'))]).toEqual([true, ['big']])
  })

  it('moves a newest earlier state that is too large as well aside and leaves the drawing its bytes; the undo after it steps back to the state before, and both files lie aside to the byte', async () => {
    await workspace.applyOps('big', [{ op: 'addShape', id: 'third', label: 'Third' }])
    const [oldest, newest] = readdirSync(states).sort()
    const stateTooLarge = `${tooLarge}\n`
    writeFileSync(path.join(states, newest), stateTooLarge)
    writeFileSync(file, tooLarge)

    expect(await refused(workspace.undo('big'))).toEqual({ code: 'invalid', message: earlierStateTooLargeMovedAside(aside(1)) })
    expect([readdirSync(states).sort(), readFileSync(path.join(states, aside(1)), 'utf8') === stateTooLarge, readFileSync(file, 'utf8') === tooLarge]).toEqual([[oldest, aside(1)], true, true])

    const undone = await workspace.undo('big')
    expect([Object.keys(undone.document.nodes).length, undone.note]).toEqual([1, shutDrawingMovedAside(aside(2))])
    expect([readdirSync(states).sort(), readFileSync(path.join(states, aside(2)), 'utf8') === tooLarge]).toEqual([[aside(1), aside(2)], true])
  })

  it('is refused where its newest earlier state is too large as well and three such files lie aside already: the state and the drawing stay', async () => {
    for (const number of [1, 2, 3]) writeFileSync(path.join(states, aside(number)), `aside ${number}`)
    writeFileSync(path.join(states, readdirSync(states).sort()[0]), tooLarge)
    writeFileSync(file, tooLarge)
    const before = lying()
    expect(await refused(workspace.undo('big'))).toEqual({ code: 'invalid', message: SHUT_DRAWING_NOT_KEPT_ASIDE })
    expect(lying()).toEqual(before)
  })
})

describe('a drawing of a workspace whose file is too large to open', () => {
  it('is refused at every door that reads it with the sentence of the reader and the way out, asked once or again', async () => {
    writeFileSync(file, tooLarge)
    const asks = [
      () => workspace.get('big'),
      () => workspace.get('big'),
      () => workspace.replace('big', shapesNamed(1, 'n')),
    ]
    for (const ask of asks) expect(await refused(ask())).toEqual({ code: 'unreadable', message: `${TOO_LARGE}${WAY_OUT}` })
    for (const dryRun of [false, true]) {
      const batch = workspace.applyOps('big', [{ op: 'addShape', label: 'One more' }], { dryRun })
      expect(await refused(batch)).toEqual({ code: 'unreadable', message: `${TOO_LARGE}${WAY_OUT} Nothing was changed.` })
    }
  })

  it('is refused with the sentence of the reader alone where no earlier state is kept, and from the undo that took the last one on', async () => {
    writeFileSync(path.join(dir, 'alone.superglass.json'), tooLarge)
    expect((await refused(workspace.get('alone'))).message).toBe(TOO_LARGE.replace('big', 'alone'))

    writeFileSync(file, tooLarge)
    await workspace.undo('big')
    writeFileSync(file, tooLarge)
    expect((await refused(workspace.get('big'))).message).toBe(TOO_LARGE)
  })

  it('says no way out of a file that is no drawing, with an earlier state beside it', async () => {
    writeFileSync(file, 'not a drawing {')
    expect((await refused(workspace.get('big'))).message).not.toContain(WAY_OUT)
  })
})

describe('an undo of a file of a workspace that is no drawing', () => {
  it.each([
    ['holds no JSON', 'not a drawing {'],
    ['holds JSON that is no drawing', '{"shapes":[]}'],
  ])('is refused as today where the file %s, with an earlier state beside it: nothing is moved', async (_what, text) => {
    writeFileSync(file, text)
    const before = lying()
    expect((await refused(workspace.undo('big'))).code).toBe('unreadable')
    expect(lying()).toEqual(before)
  })

  it('is refused where the folder of the earlier states is a file: nothing is moved', async () => {
    const other = path.join(dir, 'other.superglass.json')
    writeFileSync(other, tooLarge)
    mkdirSync(path.join(dir, '.history'), { recursive: true })
    writeFileSync(path.join(dir, '.history', 'other'), 'no folder')
    expect((await refused(workspace.undo('other'))).code).toBe('unreadable')
    expect([readFileSync(other, 'utf8') === tooLarge, readFileSync(path.join(dir, '.history', 'other'), 'utf8')]).toEqual([true, 'no folder'])
  })
})

/** The three sentences of an undo of a drawing that is read whose newest earlier state is too large to open, to the letter. */
const STATE_MOVED_ASIDE =
  'The drawing was not changed: its newest earlier state was too large to open and was moved aside as too-large-to-open-1.json.aside among its earlier states, under .history beside the drawing; undo again to go back to the state before it, where one is kept.'
const STATE_NOT_KEPT_ASIDE =
  'The newest earlier state of this drawing is too large to open and was not moved aside: 3 such files already lie aside among its earlier states, under .history beside the drawing, so nothing was changed. Take one of them out of that folder, then undo again.'
const STATE_NOT_MOVED = 'The newest earlier state of this drawing is too large to open and could not be moved aside (EACCES), so nothing was changed. An undo goes no further back until it can be moved.'

/** A folder that refuses a new name holds nothing back from an administrator, and Windows has no such folder. */
const NOTHING_HELD_BACK = process.platform === 'win32' || process.getuid?.() === 0

describe('an undo of a drawing of a workspace that is read whose newest earlier state is too large to open', () => {
  it('moves that state aside to the byte and leaves the drawing as it was, at its revision; the undo after it steps back to the state before', async () => {
    await workspace.applyOps('big', [{ op: 'addShape', id: 'third', label: 'Third' }])
    const [oldest, newest] = readdirSync(states).sort()
    writeFileSync(path.join(states, newest), tooLarge)
    const drawing = readFileSync(file, 'utf8')

    expect(await refused(workspace.undo('big'))).toEqual({ code: 'invalid', message: STATE_MOVED_ASIDE })
    expect([readdirSync(states).sort(), readFileSync(path.join(states, aside(1)), 'utf8') === tooLarge]).toEqual([[oldest, aside(1)], true])
    expect([readFileSync(file, 'utf8') === drawing, (await workspace.get('big')).revision]).toEqual([true, 3])

    const undone = await workspace.undo('big')
    expect([Object.keys(undone.document.nodes).length, undone.note, readdirSync(states)]).toEqual([1, undefined, [aside(1)]])
  })

  it('is refused where three such files lie aside already: the state and the drawing stay, and nothing is removed', async () => {
    for (const number of [1, 2, 3]) writeFileSync(path.join(states, aside(number)), `aside ${number}`)
    writeFileSync(path.join(states, readdirSync(states).sort()[0]), tooLarge)
    const before = lying()
    expect(await refused(workspace.undo('big'))).toEqual({ code: 'invalid', message: STATE_NOT_KEPT_ASIDE })
    expect(lying()).toEqual(before)
  })

  it.skipIf(NOTHING_HELD_BACK)('is refused where the folder of the earlier states takes no new name: the state and the drawing stay', async () => {
    writeFileSync(path.join(states, readdirSync(states)[0]), tooLarge)
    const before = lying()
    chmodSync(states, 0o555)
    try {
      expect(await refused(workspace.undo('big'))).toEqual({ code: 'invalid', message: STATE_NOT_MOVED })
    } finally {
      chmodSync(states, 0o755)
    }
    expect(lying()).toEqual(before)
  })
})
