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
import { Workspace, WorkspaceError } from './workspace'

/*
 * An undo that is refused keeps its earlier state, so the same undo can be asked again. The drawings are small:
 * the writer of a drawing file is told to hand back, for the drawing of one shape that the undo would leave, a
 * text of one character more than a drawing file holds.
 */

const writer = vi.hoisted(() => ({ tooLongWithOneShape: false }))

vi.mock('../src/model/validate', async (original) => {
  const real = await original<typeof import('../src/model/validate')>()
  const serializeDocument = (doc: ArchDocument, options?: SerializeOptions): string =>
    writer.tooLongWithOneShape && Object.keys(doc.nodes).length === 1 ? ' '.repeat(real.LIMITS.text + 1) : real.serializeDocument(doc, options)
  return { ...real, serializeDocument }
})

let dir: string
let workspace: Workspace

/** Every file under the folder, by its path from it, with what it holds. */
function held(folder = dir, under = ''): Array<[name: string, text: string]> {
  return readdirSync(folder, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => (entry.isDirectory() ? held(path.join(folder, entry.name), `${under}${entry.name}/`) : [[`${under}${entry.name}`, readFileSync(path.join(folder, entry.name), 'utf8')] as [string, string]]))
}

const earlierStates = (): string[] => held().map(([name]) => name).filter((name) => name.startsWith('.history/'))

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
})
