import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Workspace } from './workspace'

/*
 * A batch with the operation fix is one step of the undo of a workspace: one undo gives the file that stood
 * before it, whatever the fix changed in how many diagrams; and a fix that finds nothing writes nothing.
 */

let dir: string
let workspace: Workspace

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'fix-undone-'))
  workspace = new Workspace(dir)
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

/** Three shapes in a row and a straight connector from the first to the last, through the middle one. */
const row = (of: string, where: Record<string, unknown>): unknown[] => [
  ...['mill', 'oven', 'shop'].map((label, at) => ({ op: 'addShape', id: `${label}${of}`, kind: 'roundedBox', label, position: { x: at * 220, z: 0 }, size: { width: 120, depth: 80 }, ...where })),
  { op: 'connect', id: `flour${of}`, from: `mill${of}`, to: `shop${of}`, routing: 'straight', ...where },
]

describe('the undo of a workspace after fix', () => {
  it('takes every cure of the batch back in one step, to the bytes of the file', async () => {
    const { document: before } = await workspace.create({ id: 'bakery', name: 'Bakery', ops: [...row('', {}), { op: 'createSubDiagram', shape: 'mill' }, ...row('1', { diagram: 'g1' })] })
    const file = path.join(dir, (await readdir(dir)).find((name) => name.startsWith('bakery.'))!)
    const bytes = await readFile(file, 'utf8')
    const fixed = await workspace.applyOps('bakery', [{ op: 'fix', everywhere: true }])
    expect(fixed.results).toMatchObject([{ op: 'fix', ids: ['flour', 'flour1'], fixed: 2, findings: 0 }])
    expect((await workspace.check('bakery')).findings).toEqual([])
    expect(await readFile(file, 'utf8')).not.toBe(bytes)

    const undone = await workspace.undo('bakery')
    expect(undone.document).toEqual(before)
    const savedAt = /"(savedAt|updatedAt|modified)": ?"[^"]*"/g
    expect((await readFile(file, 'utf8')).replace(savedAt, '')).toBe(bytes.replace(savedAt, ''))
  })

  it('has no step for a fix that found nothing', async () => {
    const { revision } = await workspace.create({ id: 'bakery', name: 'Bakery', ops: row('', {}).slice(0, 3) })
    const fixed = await workspace.applyOps('bakery', [{ op: 'fix' }])
    expect([fixed.revision, fixed.results[0].say]).toEqual([revision, 'Nothing to fix: the check finds nothing in the main diagram.'])
  })
})
