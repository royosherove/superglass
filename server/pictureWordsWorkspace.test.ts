import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { FILL_BY_RULE, FILL_ONE, FILL_SEVERAL, filledInMemory, tanneryFile } from '../src/api/testing/tanneryPits'
import { parseDocument, serializeDocument } from '../src/model/validate'
import { TECH } from '../src/name.mjs'
import { Workspace } from './workspace'

/**
 * `picture` and `pictureTile` in the style of a shape, in a workspace: the file that a batch leaves is the file
 * of the same drawing after the batch in memory; a batch that lays a picture is one write, one revision and one
 * step to undo; a dry run and a batch that changes nothing write no file and still answer the sentence.
 */

const BATCH = [FILL_ONE, FILL_SEVERAL, FILL_BY_RULE]

let root: string
let made = 0

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'picture-words-workspace-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** A workspace of its own whose drawing `tannery` lies in a file with this text, and the changes that it announces. */
async function workspaceOf(text: string): Promise<{ workspace: Workspace; file: string; announced: number[] }> {
  const dir = path.join(root, `ws-${++made}`)
  await new Workspace(dir).create({ name: 'Tannery', id: 'tannery' })
  const file = path.join(dir, `tannery${TECH.drawing.read[0]}`)
  await writeFile(file, text)
  const workspace = new Workspace(dir)
  const announced: number[] = []
  workspace.onChange((event) => announced.push(event.revision ?? -1))
  return { workspace, file, announced }
}

describe('a picture on shapes by operation in a workspace', () => {
  it('writes once the file that the batch gives in memory: one revision, one change announced, and Undo brings the bytes back', async () => {
    const text = tanneryFile()
    const { workspace, file, announced } = await workspaceOf(text)
    const before = await workspace.get('tannery')
    const after = await workspace.applyOps('tannery', BATCH)
    const inMemory = filledInMemory(text, BATCH)
    expect(after.results).toEqual(inMemory.results)
    expect(after.results.map((result) => typeof result.say)).toEqual(['string', 'string', 'string'])
    expect(after.revision).toBe(before.revision + 1)
    expect(announced).toEqual([before.revision + 1])
    const written = await readFile(file, 'utf8')
    expect(written).toBe(inMemory.text)
    expect(written).not.toBe(text)
    // The file that this door wrote, opened and written again: the same bytes.
    const again = parseDocument(written)
    expect(again.repairs).toBe(0)
    expect(serializeDocument(again.doc)).toBe(written)
    const undone = await workspace.undo('tannery')
    expect(undone.remaining).toBe(0)
    expect(await readFile(file, 'utf8')).toBe(text)
  })

  it('a dry run answers the sentences and writes nothing: the same bytes, the same revision, no change announced', async () => {
    const text = tanneryFile()
    const { workspace, file, announced } = await workspaceOf(text)
    const before = await workspace.get('tannery')
    const { ino } = await stat(file)
    const tried = await workspace.applyOps('tannery', BATCH, { dryRun: true })
    expect(tried.results).toEqual(filledInMemory(text, BATCH).results)
    expect(tried.revision).toBe(before.revision)
    expect(await readFile(file, 'utf8')).toBe(text)
    expect((await stat(file)).ino).toBe(ino)
    expect(announced).toEqual([])
  })

  it('a batch that changes nothing writes no file and says so: the same bytes, the same revision, no change announced', async () => {
    const filled = filledInMemory(tanneryFile(), [FILL_SEVERAL]).text
    const { workspace, file, announced } = await workspaceOf(filled)
    const before = await workspace.get('tannery')
    const { ino } = await stat(file)
    const after = await workspace.applyOps('tannery', [FILL_SEVERAL])
    expect(after.results[0].say).toBe('Nothing changed: 3 shapes wear the picture "Hide.png" (file "f1"), one tile 40 units wide already.')
    expect(after.revision).toBe(before.revision)
    expect(await readFile(file, 'utf8')).toBe(filled)
    expect((await stat(file)).ino).toBe(ino)
    expect(announced).toEqual([])
  })
})
