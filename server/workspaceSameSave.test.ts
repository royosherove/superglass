import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { applyOps } from '../src/api/ops'
import { createDocument } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { documentAnswered, serializeDocument } from '../src/model/validate'
import { boxWithALine, savedBefore, STOOD_AFTER_A_QUARTER } from '../src/testing/savedBefore'
import { Workspace } from './workspace'

/**
 * The answer of a save speaks of that save. A document that the file's reader left something out of, and that
 * then reads as what the file holds already, changes nothing: its sender is still told what was left out. And a
 * save that changes nothing does not hand on what the reader said of the stored drawing at an earlier time.
 */

const LEFT_OUT = 'Diagram: Left out 1 decision that had no title, id or number of its own.'

let dir: string
let workspace: Workspace

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-workspace-same-'))
  workspace = new Workspace(dir)
})

afterAll(async () => {
  await rm(dir, { recursive: true, force: true })
})

/** A drawing with the decisions D1 and D2. */
function sound(): ArchDocument {
  return applyOps(createDocument('Same save'), [{ op: 'setDecision', title: 'first' }, { op: 'setDecision', title: 'second' }]).doc
}

/** That drawing as its sender wrote it down, with a second record of the number 2 behind the first: the reader keeps one record of a number. */
function withASecondD2(doc: ArchDocument): unknown {
  const written = JSON.parse(serializeDocument(doc)) as { decisions: { records: Array<Record<string, unknown>> } }
  written.decisions.records.push({ ...written.decisions.records[1], id: 'dec_twice', title: 'a second D2' })
  return written
}

describe('a save that changes nothing', () => {
  it('is answered with what the reader said of the document that was sent', async () => {
    const doc = sound()
    expect(await workspace.replace('sent-repaired', doc)).toMatchObject({ revision: 1, created: true, changed: true, warnings: [] })
    expect(await workspace.replace('sent-repaired', withASecondD2(doc))).toMatchObject({ revision: 1, created: false, changed: false, warnings: [LEFT_OUT] })
    expect((await workspace.get('sent-repaired')).warnings).toEqual([])
  })

  it('is not answered with what the reader said when the stored drawing was written', async () => {
    const doc = sound()
    expect(await workspace.replace('stored-repaired', withASecondD2(doc))).toMatchObject({ revision: 1, changed: true, warnings: [LEFT_OUT] })
    const held = await workspace.get('stored-repaired')
    expect(held.warnings).toEqual([LEFT_OUT])
    expect(await workspace.replace('stored-repaired', held.document)).toMatchObject({ revision: 1, changed: false, warnings: [] })
  })

  it('a drawing saved while the sides of an end turned with its shape is read without being written, and sent back as it was answered it changes nothing', async () => {
    // The workspace names the file; what it holds is then laid as a copy of the app saved it before.
    await workspace.replace('before', boxWithALine(0))
    const file = path.join(dir, readdirSync(dir).find((name) => name.startsWith('before.'))!)
    const before = savedBefore(boxWithALine(90))
    writeFileSync(file, before)
    const held = await workspace.get('before')
    expect(held.document.edges.line.source).toEqual(STOOD_AFTER_A_QUARTER)
    expect(held.warnings).toEqual([])
    expect(readFileSync(file, 'utf8')).toBe(before)
    // The drawing as the server holds it is an object with no mark: its sides are of the stage already.
    expect(await workspace.replace('before', JSON.parse(JSON.stringify(held.document)))).toMatchObject({ changed: false, warnings: [] })
    // As GET answers it, it carries the mark: sent back so, it changes nothing either.
    const answered = JSON.parse(JSON.stringify(documentAnswered(held.document))) as { edges: { line: Record<string, unknown> } }
    expect(answered.edges.line.sides).toBe('stage')
    expect(await workspace.replace('before', answered)).toMatchObject({ changed: false, warnings: [] })
    expect(readFileSync(file, 'utf8')).toBe(before)
  })

  it('the page of the API says whose sentences the answer carries, and what a tab of the app does with them', () => {
    const page = readFileSync(new URL('../docs/api.md', import.meta.url), 'utf8').replace(/\s+/g, ' ')
    expect(page).toContain('A document identical to what is stored changes nothing: same revision, `"changed": false`, no event. Its `warnings` are still those of the document that was sent, as after every `PUT`: what the reader had to repair in it.')
    expect(page).toContain(
      'Where the answer carries `warnings` (the file\'s reader left something out of what was sent), the tab says how many and the first of them, and the stage takes what the file holds; one Undo lays the person\'s own version back.',
    )
  })
})
