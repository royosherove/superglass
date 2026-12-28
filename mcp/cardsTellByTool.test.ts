import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { OpError } from '../src/api/fields'
import { applyOps, CARD_BY_ITS_ID, MAX_OPS, TOO_MUCH_WORK } from '../src/api/ops'
import { pngHead } from '../src/art/testing/madePhotos'
import { parseDocument } from '../src/model/validate'
import { TECH } from '../src/name.mjs'
import { roomFor } from '../src/testing/time'
import { type McpSession, mcpSession } from './testing/mcpSession'

/**
 * A batch whose cards take the work of the batch past its bound, by the tool `apply_ops`: the tool answers the
 * refusal of the same batch in memory and leaves the drawing as it was, also by a dry run.
 */

type Op = Parameters<typeof applyOps>[1][number]

const HEAD = pngHead(8, 8)
/** The card of the nth label of a kiln: the head of a PNG and a number, with its bytes inside. */
const label = (nth: number): object => ({ name: `Kiln label ${nth}.png`, data: `data:image/png;base64,${Buffer.from(Uint8Array.from([...HEAD, nth & 255, (nth >> 8) & 255, 17])).toString('base64')}` })
const BATCH = Array.from({ length: MAX_OPS }, (_, nth) => ({ op: 'updateShape', shape: 'kiln', style: { picture: label(nth) } }) as Op)

let session: McpSession

beforeAll(async () => {
  session = await mcpSession('cards-tell-by-tool-')
  const made = await session.call('create_diagram', { name: 'Pottery', id: 'pottery', ops: [{ op: 'addShape', id: 'kiln', kind: 'box', label: 'Kiln' }] })
  expect(made.isError).toBeFalsy()
})

afterAll(async () => {
  await session.close()
})

/** Where the batch is refused in memory, and with what. */
function refusedInMemory(text: string): { index: number; message: string } {
  try {
    applyOps(parseDocument(text).doc, BATCH)
  } catch (error) {
    if (error instanceof OpError) return { index: error.index, message: error.message }
    throw error
  }
  throw new Error('the batch was carried out')
}

describe('apply_ops: a batch of 10,000 other cards on one shape', () => {
  // By measure 7 seconds a refusal on a busy machine of 2026; the row asks three.
  it('is refused as in memory, by a dry run too: the file is the same bytes and the revision the same', async () => {
    const file = path.join(session.dir, `pottery${TECH.drawing.read[0]}`)
    const text = await readFile(file, 'utf8')
    const revision = async (): Promise<number> => (await (await session.backend.connect()).client.get('pottery')).revision
    const before = await revision()
    const names = (await readdir(session.dir, { recursive: true })).sort()
    const inMemory = refusedInMemory(text)
    expect(inMemory.message).toBe(`ops[${inMemory.index}] (updateShape): ${TOO_MUCH_WORK} ${CARD_BY_ITS_ID}`)
    for (const dryRun of [false, true]) {
      const answer = await session.call('apply_ops', { id: 'pottery', ops: BATCH, dryRun })
      expect(answer.isError).toBe(true)
      expect(answer.text).toContain(inMemory.message)
    }
    expect(await readFile(file, 'utf8')).toBe(text)
    expect(await revision()).toBe(before)
    expect((await readdir(session.dir, { recursive: true })).sort()).toEqual(names)
  }, roomFor(40))
})
