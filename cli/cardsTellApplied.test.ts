import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { OpError } from '../src/api/fields'
import { applyOps, CARD_BY_ITS_ID, MAX_OPS, TOO_MUCH_WORK } from '../src/api/ops'
import { pngHead } from '../src/art/testing/madePhotos'
import { createDocument, createNode } from '../src/model/defaults'
import { parseDocument, serializeDocument } from '../src/model/validate'
import { TECH } from '../src/name.mjs'
import { roomFor } from '../src/testing/time'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * A batch whose cards take the work of the batch past its bound, by `apply` on the path of a file: the command
 * answers the refusal of the same batch in memory and leaves the folder as it was, also by a dry run.
 */

type Op = Parameters<typeof applyOps>[1][number]

const FILE = `dairy${TECH.drawing.read[0]}`
const HEAD = pngHead(8, 8)
/** The card of the nth label of a churn: the head of a PNG and a number, with its bytes inside. */
const label = (nth: number): object => ({ name: `Churn label ${nth}.png`, data: `data:image/png;base64,${Buffer.from(Uint8Array.from([...HEAD, nth & 255, (nth >> 8) & 255, 29])).toString('base64')}` })
const BATCH = Array.from({ length: MAX_OPS }, (_, nth) => ({ op: 'updateShape', shape: 'churn', style: { picture: label(nth) } }) as Op)

/** The file of a dairy of one shape. */
function dairyFile(): string {
  const doc = createDocument('Dairy')
  doc.nodes.churn = createNode({ id: 'churn', kind: 'box', layerId: doc.groundLayerId, x: 0, z: 0, label: 'Churn' })
  return serializeDocument(doc)
}

let root: string

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), 'cards-tell-applied-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** What the command answers in this folder. */
async function command(dir: string, args: string[], stdin: string): Promise<{ code: number; err: string }> {
  const err: string[] = []
  const io: Io = { out: () => undefined, err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => stdin, env: {}, cwd: dir, home: path.join(root, 'home') }
  return { code: await run(args, io), err: err.join('\n') }
}

/** Every file of the folder with what it holds: a step to undo would lie among them. */
const held = (dir: string): Record<string, string> =>
  Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => [entry.name, readFileSync(path.join(entry.parentPath, entry.name), 'utf8')]))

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

describe('apply by a path: a batch of 10,000 other cards on one shape', () => {
  // By measure 5 seconds a refusal on a busy machine of 2026; the row asks three.
  it('is refused as in memory, by a dry run too, and the folder holds the one file with the same bytes', async () => {
    const text = dairyFile()
    const dir = path.join(root, 'dairy')
    mkdirSync(dir)
    writeFileSync(path.join(dir, FILE), text)
    const inMemory = refusedInMemory(text)
    expect(inMemory.message).toBe(`ops[${inMemory.index}] (updateShape): ${TOO_MUCH_WORK} ${CARD_BY_ITS_ID}`)
    for (const flags of [[], ['--dry-run']]) {
      const ran = await command(dir, ['apply', FILE, '-', ...flags], JSON.stringify(BATCH))
      expect(ran.code).toBe(EXIT.refused)
      expect(ran.err).toContain(inMemory.message)
    }
    expect(held(dir)).toEqual({ [FILE]: text })
  }, roomFor(40))
})
