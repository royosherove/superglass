import { readdirSync, readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { shapesNamed } from '../src/api/testing/large'
import { Workspace, WorkspaceError } from './workspace'

/*
 * A batch that the operations take and the reader of a file refuses: three scenarios whose steps bring more
 * shapes onto the stage, counted together, than a drawing's file may. A dry run is told what the call in
 * earnest is told, and neither writes anything.
 */

const SHAPES = 200
const STEPS = 400

const shown = Object.keys(shapesNamed(SHAPES, 'n').nodes)
const BATCH = ['One', 'Two', 'Three'].map((scenario) => ({
  op: 'setScenario',
  scenario,
  steps: Array.from({ length: STEPS }, (_, at) => ({ say: `Step ${at}`, shows: shown })),
}))

let dir: string
let workspace: Workspace
let names: string[]
let file: Buffer

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-workspace-dry-run-'))
  workspace = new Workspace(dir)
  await workspace.create({ id: 'stage', document: shapesNamed(SHAPES, 'n') })
  names = readdirSync(dir)
  file = readFileSync(path.join(dir, names[0]))
})

afterAll(async () => {
  await rm(dir, { recursive: true, force: true })
})

/** What a batch is refused with: its code and its sentence. */
async function refused(dryRun: boolean): Promise<{ code?: string; message: string }> {
  try {
    await workspace.applyOps('stage', BATCH, { dryRun })
  } catch (error) {
    return { code: error instanceof WorkspaceError ? error.code : undefined, message: (error as Error).message }
  }
  return { message: 'TAKEN' }
}

describe('a batch that leaves a drawing which the reader of a file would not open', () => {
  it('is refused in a dry run with the sentence of the call in earnest, and neither writes anything', async () => {
    const inEarnest = await refused(false)
    expect(inEarnest.code).toBe('invalid')
    expect(inEarnest.message).toMatch(/^This diagram has 240,000 shapes to bring onto the stage .* Nothing was written\.$/)
    expect(await refused(true)).toEqual(inEarnest)
    expect(readdirSync(dir)).toEqual(names)
    expect(readFileSync(path.join(dir, names[0])).equals(file)).toBe(true)
    expect((await workspace.get('stage')).revision).toBe(1)
  })
})
