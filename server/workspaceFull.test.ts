import { readdirSync, readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { shapesNamed } from '../src/api/testing/large'
import { LIMITS } from '../src/model/validate'
import { Workspace, WorkspaceError } from './workspace'

/*
 * A drawing that holds as many shapes as a drawing may: an operation that would add one more is refused before
 * anything is written. The drawing is made in memory, once, and every row leaves it as it was.
 */

const ONE_MORE = { op: 'addShape', id: 'onemore', label: 'One more' }

let dir: string
let workspace: Workspace
let names: string[]
let file: Buffer

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-workspace-full-'))
  workspace = new Workspace(dir)
  await workspace.create({ id: 'full', document: shapesNamed(LIMITS.nodes, 'n') })
  names = readdirSync(dir)
  file = readFileSync(path.join(dir, names[0]))
})

afterAll(async () => {
  await rm(dir, { recursive: true, force: true })
})

/** What a write is refused with: its code and its sentence. */
async function refused(write: Promise<unknown>): Promise<{ code?: string; message: string }> {
  try {
    await write
  } catch (error) {
    return { code: error instanceof WorkspaceError ? error.code : undefined, message: (error as Error).message }
  }
  return { message: 'WRITTEN' }
}

describe('a drawing that holds as many shapes as a drawing may', () => {
  it('refuses one more shape as a mistake of the caller, in a sentence that names both counts', async () => {
    const { code, message } = await refused(workspace.applyOps('full', [ONE_MORE]))
    expect(code).toBe('invalid')
    expect(message).toContain('20,001 shapes')
    expect(message).toContain('20,000')
  })

  it('says the same to a dry run', async () => {
    const { code, message } = await refused(workspace.applyOps('full', [ONE_MORE], { dryRun: true }))
    expect(code).toBe('invalid')
    expect(message).toContain('20,001 shapes')
  })

  it('is to the byte what it was after the refusal, at its revision, with no earlier state kept, and opens', async () => {
    await refused(workspace.applyOps('full', [ONE_MORE]))
    expect(readdirSync(dir)).toEqual(names)
    expect(readFileSync(path.join(dir, names[0])).equals(file)).toBe(true)
    const opened = await workspace.get('full')
    expect(opened.revision).toBe(1)
    expect(Object.keys(opened.document.nodes)).toHaveLength(LIMITS.nodes)
    await expect(workspace.undo('full')).rejects.toThrow(/nothing to undo/)
  })

  it('takes a batch that adds one shape and removes another', async () => {
    const answered = await workspace.applyOps('full', [{ op: 'removeShape', shape: 's10000' }, ONE_MORE], { dryRun: true })
    expect(Object.keys(answered.document.nodes)).toHaveLength(LIMITS.nodes)
    expect(answered.document.nodes.onemore.label).toBe('One more')
  })
})
