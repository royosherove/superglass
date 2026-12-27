import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { FILL_BY_RULE, FILL_ONE, FILL_SEVERAL, filledInMemory, tanneryFile } from '../src/api/testing/tanneryPits'
import { parseDocument, serializeDocument } from '../src/model/validate'
import { TECH } from '../src/name.mjs'
import { EXIT } from './errors'
import { resultLine } from './format'
import type { Io } from './io'
import { run } from './run'
import { SHAPE_PICTURE_IS, shapeStyleWords } from './vocabulary'

/**
 * `picture` and `pictureTile` in the style of a shape by `apply` on the path of a file: the file that a batch
 * leaves is the file of the same drawing after the batch in memory, the command shows the sentence of each
 * operation, a batch that lays a picture is one write and one step to undo, and a dry run and a batch that
 * changes nothing write no file.
 */

const FILE = `tannery${TECH.drawing.read[0]}`
const BATCH = [FILL_ONE, FILL_SEVERAL, FILL_BY_RULE]

let root: string
let made = 0

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), 'picture-words-applied-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** A folder of its own that holds the tannery's file with this text. */
function folderOf(text: string): string {
  const dir = path.join(root, `case-${++made}`)
  mkdirSync(dir)
  writeFileSync(path.join(dir, FILE), text)
  return dir
}

/** What the command answers in this folder. */
async function command(dir: string, args: string[], stdin = ''): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => stdin, env: {}, cwd: dir, home: path.join(root, 'home') }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

const apply = (dir: string, ops: readonly object[], ...flags: string[]): ReturnType<typeof command> => command(dir, ['apply', FILE, '-', ...flags], JSON.stringify(ops))
/** Every file of the folder with what it holds: a step to undo lies among them. */
const held = (dir: string): Record<string, string> =>
  Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => [entry.name, readFileSync(path.join(entry.parentPath, entry.name), 'utf8')]))

describe('apply by a path: a picture on shapes', () => {
  it('writes the file that the batch gives in memory, shows the sentence for one shape, for several and for a rule, and undo brings the bytes back', async () => {
    const text = tanneryFile()
    const dir = folderOf(text)
    const ran = await apply(dir, BATCH)
    expect(ran.code, ran.err).toBe(EXIT.ok)
    const inMemory = filledInMemory(text, BATCH)
    for (const result of inMemory.results) {
      expect(ran.out).toContain(`${result.say?.slice(0, -1)}`)
      expect(resultLine(result)).toContain(`; ${result.say?.slice(0, -1)}`)
    }
    const written = readFileSync(path.join(dir, FILE), 'utf8')
    expect(written).toBe(inMemory.text)
    // The file that this door wrote, opened and written again: the same bytes.
    const again = parseDocument(written)
    expect(again.repairs).toBe(0)
    expect(serializeDocument(again.doc)).toBe(written)
    expect(Object.keys(held(dir))).toHaveLength(2)
    expect((await command(dir, ['undo', FILE])).code).toBe(EXIT.ok)
    expect(readFileSync(path.join(dir, FILE), 'utf8')).toBe(text)
  })

  it('a dry run shows the sentences and writes nothing', async () => {
    const text = tanneryFile()
    const dir = folderOf(text)
    const ran = await apply(dir, BATCH, '--dry-run')
    expect(ran.code, ran.err).toBe(EXIT.ok)
    for (const result of filledInMemory(text, BATCH).results) expect(ran.out).toContain(`${result.say?.slice(0, -1)}`)
    expect(held(dir)).toEqual({ [FILE]: text })
  })

  it('a batch that changes nothing writes no file and says so', async () => {
    const filled = filledInMemory(tanneryFile(), [FILL_SEVERAL]).text
    const dir = folderOf(filled)
    const ran = await apply(dir, [FILL_SEVERAL])
    expect(ran.code, ran.err).toBe(EXIT.ok)
    expect(ran.out).toContain('Nothing changed: 3 shapes wear the picture "Hide.png" (file "f1"), one tile 40 units wide already')
    expect(held(dir)).toEqual({ [FILE]: filled })
  })
})

describe('the two words of a picture in the help of a style', () => {
  it('are said in 400 letters at the most, each by its name', () => {
    const item = `picture, pictureTile: ${SHAPE_PICTURE_IS}`
    expect(item.length).toBeLessThanOrEqual(400)
    expect(shapeStyleWords(', ', '')).toContain(item)
  })
})
