import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { pngHead } from '../src/art/testing/madePhotos'
import { OpError } from '../src/api/fields'
import { applyOps, CARD_BY_ITS_ID, MAX_OPS, TOO_MUCH_WORK } from '../src/api/ops'
import { parseDocument } from '../src/model/validate'
import { TECH } from '../src/name.mjs'
import { roomFor } from '../src/testing/time'
import { Workspace, WorkspaceError } from './workspace'

/**
 * A batch whose cards take the work of the batch past its bound, in a workspace: it is answered as in memory,
 * and the workspace keeps everything as it was, also by a dry run.
 */

type Op = Parameters<typeof applyOps>[1][number]

const HEAD = pngHead(8, 8)
/** The card of the nth label of a jar: the head of a PNG and a number, with its bytes inside. */
const label = (nth: number): object => ({ name: `Jar label ${nth}.png`, data: `data:image/png;base64,${Buffer.from(Uint8Array.from([...HEAD, nth & 255, (nth >> 8) & 255, 43])).toString('base64')}` })
const BATCH = Array.from({ length: MAX_OPS }, (_, nth) => ({ op: 'updateShape', shape: 'shelf', style: { picture: label(nth) } }) as Op)

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'cards-tell-workspace-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** Every file under a folder with its size, by its path. */
async function everyFile(folder: string): Promise<string[]> {
  const names = await readdir(folder, { recursive: true })
  const sized = await Promise.all(names.map(async (name) => `${name}: ${(await stat(path.join(folder, name))).size}`))
  return sized.sort()
}

/** Where a batch is refused and with what. */
function refusedInMemory(text: string): { index: number; message: string } {
  try {
    applyOps(parseDocument(text).doc, BATCH)
  } catch (error) {
    if (error instanceof OpError) return { index: error.index, message: error.message }
    throw error
  }
  throw new Error('the batch was carried out')
}

describe('a batch of 10,000 other cards on one shape in a workspace', () => {
  // By measure 5 seconds a refusal on a busy machine of 2026; the row asks three.
  it('is refused as in memory, by a dry run too: the file is the same bytes, the revision the same, nothing is announced and nothing is laid under its history', async () => {
    const dir = path.join(root, 'pantry')
    const workspace = new Workspace(dir)
    await workspace.create({ name: 'Pantry', id: 'pantry' })
    await workspace.applyOps('pantry', [{ op: 'addShape', id: 'shelf', kind: 'box', label: 'Shelf' }])
    const file = path.join(dir, `pantry${TECH.drawing.read[0]}`)
    const text = await readFile(file, 'utf8')
    const before = await workspace.get('pantry')
    const files = await everyFile(dir)
    const announced: number[] = []
    workspace.onChange((event) => announced.push(event.revision ?? -1))
    const inMemory = refusedInMemory(text)
    expect(inMemory.index).toBeGreaterThan(0)
    expect(inMemory.message).toBe(`ops[${inMemory.index}] (updateShape): ${TOO_MUCH_WORK} ${CARD_BY_ITS_ID}`)
    for (const options of [undefined, { dryRun: true }]) {
      const refused = await workspace.applyOps('pantry', BATCH, options).then(
        () => undefined,
        (error: unknown) => error,
      )
      expect(refused).toBeInstanceOf(WorkspaceError)
      expect([(refused as WorkspaceError).opIndex, (refused as WorkspaceError).message]).toEqual([inMemory.index, `${inMemory.message} Nothing was changed.`])
    }
    expect(await readFile(file, 'utf8')).toBe(text)
    expect((await workspace.get('pantry')).revision).toBe(before.revision)
    expect(announced).toEqual([])
    expect(await everyFile(dir)).toEqual(files)
  }, roomFor(40))
})
