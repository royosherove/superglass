import { readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { applyOps } from '../src/api/ops'
import { parseDocument, serializeDocument } from '../src/model/validate'
import { asKept, asOpened, drawingKeeping, MIXED_FILES } from '../src/testing/keptFolders'
import { diagramFile, Workspace } from './workspace'

/** A drawing that keeps the files of a factory folder keeps them in a workspace: made, changed and replaced. */

let dir: string
let workspace: Workspace

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-workspace-kept-'))
  workspace = new Workspace(dir)
})

afterAll(async () => {
  await rm(dir, { recursive: true, force: true })
})

const onDisk = (id: string) => parseDocument(readFileSync(diagramFile(dir, id), 'utf8')).doc

describe('a workspace keeps the files of a factory folder', () => {
  it('in a drawing that is made from a document, changed by an operation and replaced', async () => {
    const made = await workspace.create({ id: 'kept', document: JSON.parse(serializeDocument(drawingKeeping())) })
    expect(asKept(made.document)).toEqual(asOpened(MIXED_FILES))

    await workspace.applyOps('kept', [{ op: 'addShape', id: 'orders', label: 'Orders' }])
    expect(asKept(onDisk('kept'))).toEqual(asOpened(MIXED_FILES))

    const changed = applyOps((await workspace.get('kept')).document, [{ op: 'addShape', id: 'billing', label: 'Billing' }]).doc
    const replaced = await workspace.replace('kept', JSON.parse(serializeDocument(changed)))
    expect(replaced.changed).toBe(true)
    expect(Object.keys(onDisk('kept').nodes)).toEqual(['orders', 'billing'])
    expect(asKept(onDisk('kept'))).toEqual(asOpened(MIXED_FILES))
  })

  it('a drawing that keeps none gains none', async () => {
    await workspace.create({ id: 'plain', name: 'Plain' })
    await workspace.applyOps('plain', [{ op: 'addShape', id: 'orders', label: 'Orders' }])
    expect(readFileSync(diagramFile(dir, 'plain'), 'utf8')).not.toContain('factoryFolder')
  })
})
