import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { marketFile, TIDY_ALONE, tidiedInMemory } from '../src/api/testing/marketStalls'
import { parseDocument, serializeDocument } from '../src/model/validate'
import { TECH } from '../src/name.mjs'
import { Workspace } from './workspace'

/**
 * `layout` with "connectorsOnly" in a workspace: the file that a tidy leaves is the file of the same drawing
 * tidied in memory; a tidy that changes connectors is one write, one revision and one step to undo; a dry run
 * and a tidy that changes nothing write no file and still answer the sentence.
 */

let root: string
let made = 0

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'tidy-word-workspace-'))
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** A workspace of its own whose drawing `market` lies in a file with this text, and the changes that it announces. */
async function workspaceOf(text: string): Promise<{ workspace: Workspace; file: string; announced: number[] }> {
  const dir = path.join(root, `ws-${++made}`)
  await new Workspace(dir).create({ name: 'Market', id: 'market' })
  const file = path.join(dir, `market${TECH.drawing.read[0]}`)
  await writeFile(file, text)
  const workspace = new Workspace(dir)
  const announced: number[] = []
  workspace.onChange((event) => announced.push(event.revision ?? -1))
  return { workspace, file, announced }
}

describe('a tidy of the connectors alone in a workspace', () => {
  it('writes once the file that the operation gives in memory: one revision, one change announced, and Undo brings the bytes back', async () => {
    const text = marketFile()
    const { workspace, file, announced } = await workspaceOf(text)
    const before = await workspace.get('market')
    const after = await workspace.applyOps('market', [TIDY_ALONE])
    const inMemory = tidiedInMemory(text)
    expect(after.results).toEqual([inMemory.result])
    expect(after.results[0].rerouted?.length).toBeGreaterThan(0)
    expect(after.revision).toBe(before.revision + 1)
    expect(announced).toEqual([before.revision + 1])
    const written = await readFile(file, 'utf8')
    expect(written).toBe(inMemory.text)
    // The file that this door wrote, opened and written again: the same bytes.
    const again = parseDocument(written)
    expect(again.repairs).toBe(0)
    expect(serializeDocument(again.doc)).toBe(written)
    const undone = await workspace.undo('market')
    expect(undone.remaining).toBe(0)
    expect(await readFile(file, 'utf8')).toBe(text)
  })

  it('a dry run answers the sentence and the connectors and writes nothing: the same bytes, the same revision, no change announced', async () => {
    const text = marketFile()
    const { workspace, file, announced } = await workspaceOf(text)
    const before = await workspace.get('market')
    const { ino } = await stat(file)
    const tried = await workspace.applyOps('market', [TIDY_ALONE], { dryRun: true })
    expect(tried.results).toEqual([tidiedInMemory(text).result])
    expect(tried.revision).toBe(before.revision)
    expect(await readFile(file, 'utf8')).toBe(text)
    expect((await stat(file)).ino).toBe(ino)
    expect(announced).toEqual([])
  })

  it('a tidy that changes nothing writes no file and says so: the same bytes, the same revision, no change announced', async () => {
    const tidy = tidiedInMemory(marketFile()).text
    const { workspace, file, announced } = await workspaceOf(tidy)
    const before = await workspace.get('market')
    const { ino } = await stat(file)
    const after = await workspace.applyOps('market', [TIDY_ALONE])
    expect(after.results).toEqual([{ op: 'layout', ids: [], rerouted: [], say: 'The connectors are tidy already: nothing changed.' }])
    expect(after.revision).toBe(before.revision)
    expect(await readFile(file, 'utf8')).toBe(tidy)
    expect((await stat(file)).ino).toBe(ino)
    expect(announced).toEqual([])
  })
})
