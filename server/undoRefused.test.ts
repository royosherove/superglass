import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { drawingTooLong } from '../src/api/tooLongSaid'
import { createDocument } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { LIMITS } from '../src/model/validate'
import type { SerializeOptions } from '../src/model/validate'
import { EARLIER_STATE_NOT_READ, earlierStateMovedAside } from './history'
import { Workspace, WorkspaceError } from './workspace'

/*
 * An undo that is refused keeps its earlier state, so the same undo can be asked again. The drawings are small:
 * the writer of a drawing file is told to hand back, for the drawing of one shape that the undo would leave, a
 * text of one character more than a drawing file holds. An undo whose newest earlier state is no drawing is
 * refused in one sentence and that state is removed; one whose newest earlier state is too long is refused and
 * that state is moved aside: for it, the length of a drawing file is lowered in memory to one character under
 * the state.
 */

const writer = vi.hoisted(() => ({ tooLongWithOneShape: false }))

vi.mock('../src/model/validate', async (original) => {
  const real = await original<typeof import('../src/model/validate')>()
  const serializeDocument = (doc: ArchDocument, options?: SerializeOptions): string =>
    writer.tooLongWithOneShape && Object.keys(doc.nodes).length === 1 ? ' '.repeat(real.LIMITS.text + 1) : real.serializeDocument(doc, options)
  return { ...real, serializeDocument }
})

const REAL = LIMITS.text
const bound = (most: number): void => {
  ;(LIMITS as { text: number }).text = most
}

let dir: string
let workspace: Workspace

/** Every file under the folder, by its path from it, with what it holds. */
function held(folder = dir, under = ''): Array<[name: string, text: string]> {
  return readdirSync(folder, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => (entry.isDirectory() ? held(path.join(folder, entry.name), `${under}${entry.name}/`) : [[`${under}${entry.name}`, readFileSync(path.join(folder, entry.name), 'utf8')] as [string, string]]))
}

const earlierStates = (): string[] => held().map(([name]) => name).filter((name) => name.startsWith('.history/'))

const besideThem = (): Array<[name: string, text: string]> => held().filter(([name]) => !name.startsWith('.history/'))

/** Lays `text` as the newest earlier state of the drawing. */
const asNewestState = (text: string): void => writeFileSync(path.join(dir, earlierStates().at(-1) ?? ''), text)

/** What an undo was refused with, and what the workspace told of it. */
async function refusedUndo(): Promise<{ refused: unknown; told: unknown[] }> {
  const told: unknown[] = []
  const stop = workspace.onChange((event) => told.push(event))
  const refused = await workspace.undo('line').catch((error: unknown) => error)
  stop()
  return { refused, told }
}

const names = (doc: ArchDocument): string[] => Object.values(doc.nodes).map((node) => node.label)

beforeEach(async () => {
  writer.tooLongWithOneShape = false
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-undo-refused-'))
  workspace = new Workspace(dir)
  await workspace.create({ id: 'line', document: createDocument('Line') })
  await workspace.applyOps('line', [{ op: 'addShape', id: 'a', label: 'First' }])
  await workspace.applyOps('line', [{ op: 'addShape', id: 'b', label: 'Second' }])
})

afterEach(async () => {
  bound(REAL)
  await rm(dir, { recursive: true, force: true })
})

describe('an undo of a drawing in a workspace', () => {
  it('keeps its earlier state where the drawing would be written longer than a drawing file may be, and is taken when it is asked again', async () => {
    const before = held()
    expect(earlierStates()).toHaveLength(2)

    writer.tooLongWithOneShape = true
    const refused = await workspace.undo('line').catch((error: unknown) => error)
    expect(refused).toBeInstanceOf(WorkspaceError)
    expect(refused).toMatchObject({ code: 'invalid', message: drawingTooLong({ characters: LIMITS.text + 1, moreThan: false }) })
    expect(held()).toEqual(before)

    writer.tooLongWithOneShape = false
    const undone = await workspace.undo('line')
    expect([names(undone.document), undone.remaining]).toEqual([['First'], 1])
    expect(earlierStates()).toEqual(before.map(([name]) => name).filter((name) => name.startsWith('.history/')).slice(0, -1))
  })

  it('forgets an earlier state that is no drawing, so that the next undo reaches the one before it', async () => {
    const newest = earlierStates().at(-1) ?? ''
    writeFileSync(path.join(dir, newest), 'no drawing')

    await expect(workspace.undo('line')).rejects.toThrow()
    expect(earlierStates()).toHaveLength(1)

    const undone = await workspace.undo('line')
    expect([names(undone.document), undone.remaining]).toEqual([[], 0])
  })

  it('is refused in one sentence where its newest earlier state is longer than a drawing file may be: that state is moved aside to the byte and the sentence names its file, the drawing is as it was, and the next undo goes to the state before it', async () => {
    const drawing = besideThem()
    const { revision } = await workspace.get('line')
    const [older, newest] = earlierStates()
    const tooLong = JSON.stringify({ ...JSON.parse(readFileSync(path.join(dir, newest), 'utf8')), name: 'Kept '.repeat(4000) })
    asNewestState(tooLong)
    bound(tooLong.length - 1)

    const { refused, told } = await refusedUndo()
    expect(refused).toBeInstanceOf(WorkspaceError)
    expect(refused).toMatchObject({ code: 'invalid', status: 400, message: earlierStateMovedAside('too-long-to-undo-1.json.aside') })
    expect([told, besideThem(), (await workspace.get('line')).revision]).toEqual([[], drawing, revision])
    expect(held().filter(([name]) => name.startsWith('.history/')).map(([name, text]) => [name, text === tooLong])).toEqual([[older, false], ['.history/line/too-long-to-undo-1.json.aside', true]])

    const undone = await workspace.undo('line')
    expect([names(undone.document), undone.remaining]).toEqual([[], 0])
  })

  it('is refused in the same sentence where its newest earlier state is no drawing, and the sentence says nothing of what that state held or where it lay', async () => {
    const drawing = besideThem()
    asNewestState(`no drawing: ${String.fromCharCode(60)}First${String.fromCharCode(62)}`)

    const { refused, told } = await refusedUndo()
    expect(refused).toBeInstanceOf(WorkspaceError)
    expect(refused).toMatchObject({ code: 'invalid', status: 400, message: EARLIER_STATE_NOT_READ })
    expect([told, besideThem(), earlierStates().length]).toEqual([[], drawing, 1])
    expect([EARLIER_STATE_NOT_READ.includes('First'), EARLIER_STATE_NOT_READ.includes(path.sep), EARLIER_STATE_NOT_READ.length <= 300, /^[ -~]+$/.test(EARLIER_STATE_NOT_READ)]).toEqual([false, false, true, true])
  })
})
