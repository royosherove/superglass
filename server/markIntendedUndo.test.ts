import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { factoryProblems } from '../src/api/factoryText'
import { kilnYardDoc, RUSH } from '../src/api/markEveryIntended.testkit'
import type { ArchDocument } from '../src/model/types'
import { Workspace } from './workspace'

/*
 * A batch that holds the operation markIntended alone is one step of the undo of a workspace, as every batch
 * is: one undo gives every shape the facts that it held and the findings are listed again.
 */

let dir: string
let workspace: Workspace

/** What stands under To fix: each finding by its code and its place. */
const toFix = (doc: ArchDocument): Array<{ code: string; at: unknown }> =>
  factoryProblems(doc)
    .filter((finding) => finding.level !== 'hint')
    .map(({ code, at }) => ({ code, at }))

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'mark-intended-undo-'))
  workspace = new Workspace(dir)
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('the undo of a workspace after markIntended', () => {
  it('takes every mark of the batch back in one step', async () => {
    const before = (await workspace.create({ id: 'kiln', document: kilnYardDoc(), ops: [RUSH] })).document
    const listed = toFix(before)
    expect(listed).toHaveLength(7)

    const marked = await workspace.applyOps('kiln', [{ op: 'markIntended' }])
    expect(marked.results).toMatchObject([{ op: 'markIntended', ids: ['wheel', 'glaze', 'pack', 'rack'], marked: 5 }])
    expect(toFix(marked.document)).toHaveLength(2)

    const undone = await workspace.undo('kiln')
    expect(undone.document).toEqual(before)
    expect(toFix(undone.document)).toEqual(listed)
  })
})
