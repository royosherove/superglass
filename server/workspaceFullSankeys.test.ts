import { readdirSync, readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { NO_MORE_SANKEYS_IN_ALL, full, inAll, oneMore } from '../src/api/testing/sankeysInAll'
import { Workspace, WorkspaceError } from './workspace'

/*
 * A drawing that holds as many Sankeys as a document may: an operation that would make one more is refused
 * before anything is written, and a dry run is answered as the call in earnest.
 */

let dir: string
let workspace: Workspace
let inside: string[]
let names: string[]
let file: Buffer

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-workspace-full-sankeys-'))
  workspace = new Workspace(dir)
  const drawing = full()
  inside = drawing.inside
  await workspace.create({ id: 'full', document: drawing.doc })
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

describe('a drawing that holds as many Sankeys as a document may', () => {
  it('refuses one more in earnest and in a dry run with the same sentence, and is to the byte what it was', async () => {
    const earnest = await refused(workspace.applyOps('full', [oneMore(inside[9])]))
    expect(earnest).toEqual({ code: 'invalid', message: `ops[0] (batch): ${NO_MORE_SANKEYS_IN_ALL}` })
    expect(await refused(workspace.applyOps('full', [oneMore(inside[9])], { dryRun: true }))).toEqual(earnest)
    expect(readdirSync(dir)).toEqual(names)
    expect(readFileSync(path.join(dir, names[0])).equals(file)).toBe(true)
  })

  it('shows a dry run that removes one and makes one the 2,000 that the call in earnest would leave', async () => {
    const answered = await workspace.applyOps('full', [{ op: 'removeSankey', sankey: 'sk1' }, oneMore(inside[9])], { dryRun: true })
    expect(answered.warnings).toEqual([])
    expect(inAll(answered.document)).toBe(2000)
  })
})
